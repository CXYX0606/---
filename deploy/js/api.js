/* api.js —— 唯一出网口：腾讯云后端 REST / 认证
 * 职责：拼地址、注入令牌、超时重试、401 单飞刷新、DTO 映射、GET 缓存、能力降级与网络诊断。
 */
window.API = (function () {
  var cache = Object.create(null);
  var refreshing = null;
  var lastFailure = null;
  var failureHistory = [];

  function cfg() { return window.CAMPUSHUB_CONFIG || {}; }

  /* ============ 环境能力探测（老内核降级用） ============
   * 微信 X5 旧内核、夸克等定制内核可能缺 fetch / AbortController；
   * 能力只做「有则用、无则退」，任何探测失败都不允许让关键路径抛异常。 */
  var CAPS = (function () {
    var caps = {
      fetch: false, xhr: false, abortController: false, abortSignal: false, promiseAny: false,
      replaceAll: false, arrayAt: false, randomUUID: false, structuredClone: false, resizeObserver: false
    };
    function probe(fn) { try { return !!fn(); } catch (e) { return false; } }
    caps.fetch = probe(function () { return typeof window.fetch === 'function'; });
    caps.xhr = probe(function () { return typeof window.XMLHttpRequest === 'function'; });
    caps.abortController = probe(function () { return typeof window.AbortController === 'function'; });
    caps.abortSignal = caps.abortController && probe(function () { return !!new window.AbortController().signal; });
    caps.promiseAny = probe(function () { return typeof Promise.any === 'function'; });
    caps.replaceAll = probe(function () { return typeof String.prototype.replaceAll === 'function'; });
    caps.arrayAt = probe(function () { return typeof Array.prototype.at === 'function'; });
    caps.randomUUID = probe(function () { return !!(window.crypto && typeof window.crypto.randomUUID === 'function'); });
    caps.structuredClone = probe(function () { return typeof window.structuredClone === 'function'; });
    caps.resizeObserver = probe(function () { return typeof window.ResizeObserver === 'function'; });
    return caps;
  })();

  /* 网络诊断：最后一次失败 + 最近若干次，供横幅展开页 / window.CampusHubDiag() 使用 */
  function recordFailure(info) {
    lastFailure = info;
    failureHistory.push(info);
    if (failureHistory.length > 10) failureHistory.shift();
    try { window.__CAMPUSHUB_NET__ = { last: info, history: failureHistory.slice(-5), caps: CAPS }; } catch (e) { /* ignore */ }
    return info;
  }

  function targetHost(url) {
    try { return (new URL(url)).host; } catch (e) { return String(url || '').split('/')[2] || ''; }
  }

  function pageOrigin() { try { return location.origin; } catch (e) { return ''; } }

  function diagnostics() {
    return { last: lastFailure, history: failureHistory.slice(-5), caps: CAPS, origin: pageOrigin() };
  }

  function apiError(code, message, status, details) {
    var err = new Error(message || code || 'REQUEST_FAILED');
    err.code = code || 'INTERNAL_ERROR';
    err.status = status || 0;
    err.details = details || null;
    return err;
  }

  /* ============ 超时与传输层 ============ */
  /* 老内核没有 AbortController 时返回 signal:null，由 raceTimeout 兜底，绝不抛 ReferenceError */
  function timeoutSignal(ms) {
    var wait = Number(ms) || Number(cfg().requestTimeout) || 15000;
    if (!CAPS.abortController) return { signal: null, supported: false, clear: function () {} };
    try {
      var controller = new AbortController();
      var timer = setTimeout(function () { try { controller.abort(); } catch (e) { /* ignore */ } }, wait);
      return { signal: controller.signal, supported: true, clear: function () { clearTimeout(timer); } };
    } catch (e) {
      return { signal: null, supported: false, clear: function () {} };
    }
  }

  function raceTimeout(promise, ms, onTimeout) {
    var wait = Number(ms) || 15000;
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { if (onTimeout) onTimeout(); } catch (e) { /* ignore */ }
        var err = new Error('请求超时');
        err.name = 'AbortError';
        reject(err);
      }, wait);
      promise.then(function (v) { if (done) return; done = true; clearTimeout(timer); resolve(v); },
        function (e) { if (done) return; done = true; clearTimeout(timer); reject(e); });
    });
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* XHR 响应垫片：与 fetch 的 Response 保持同一套调用面（ok/status/json/text/headers） */
  function xhrResponse(xhr) {
    var text = '';
    try { text = xhr.responseText || ''; } catch (e) { text = ''; }
    return {
      ok: xhr.status >= 200 && xhr.status < 300,
      status: xhr.status,
      statusText: xhr.statusText || '',
      url: xhr.responseURL || '',
      headers: { get: function (name) { try { return xhr.getResponseHeader(name); } catch (e) { return null; } } },
      text: function () { return Promise.resolve(text); },
      json: function () {
        try { return Promise.resolve(text ? JSON.parse(text) : null); } catch (e) { return Promise.reject(e); }
      }
    };
  }

  function xhrSend(url, options) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      var headers = options.headers || {};
      try { xhr.open(options.method || 'GET', url, true); } catch (e) { reject(e); return; }
      Object.keys(headers).forEach(function (key) {
        if (headers[key] === undefined || headers[key] === null) return;
        try { xhr.setRequestHeader(key, headers[key]); } catch (e) { /* 老内核忽略不认识的请求头 */ }
      });
      xhr.timeout = Number(options.timeout) || Number(cfg().requestTimeout) || 15000;
      xhr.onload = function () { resolve(xhrResponse(xhr)); };
      xhr.onerror = function () { var e = new Error('网络请求失败'); e.name = 'NetworkError'; reject(e); };
      xhr.ontimeout = function () { var e = new Error('请求超时'); e.name = 'AbortError'; reject(e); };
      xhr.onabort = function () { var e = new Error('请求被中断'); e.name = 'AbortError'; reject(e); };
      try { xhr.send(options.body === undefined ? null : options.body); } catch (e) { reject(e); }
    });
  }

  function fetchSend(url, options) {
    var timer = timeoutSignal(options.timeout);
    var request;
    try {
      request = fetch(url, {
        method: options.method || 'GET',
        headers: options.headers || {},
        body: options.body,
        signal: timer.signal || undefined
      });
    } catch (e) { timer.clear(); return Promise.reject(e); }
    if (!timer.supported) {
      return raceTimeout(request, Number(options.timeout) || Number(cfg().requestTimeout) || 15000, null)
        .then(function (res) { timer.clear(); return res; }, function (e) { timer.clear(); throw e; });
    }
    return request.then(function (res) { timer.clear(); return res; }, function (e) { timer.clear(); throw e; });
  }

  function isIdempotent(method) { return /^(GET|HEAD|OPTIONS)$/i.test(method || 'GET'); }

  /* 单次发送：优先 fetch；缺 fetch 或 fetch 在只读请求上直接抛错时回退 XHR。
   * 写请求（POST/PATCH/DELETE）不做跨通道重放，避免重复提交。 */
  function sendOnce(url, options) {
    if (CAPS.fetch) {
      return fetchSend(url, options).catch(function (err) {
        var aborted = err && err.name === 'AbortError';
        if (CAPS.xhr && isIdempotent(options.method) && !aborted) return xhrSend(url, options);
        throw err;
      });
    }
    if (CAPS.xhr) return xhrSend(url, options);
    var e = new Error('当前浏览器不支持 fetch / XMLHttpRequest');
    e.name = 'NotSupportedError';
    return Promise.reject(e);
  }

  /* 可达性探测：no-cors 请求只要拿到响应（哪怕 403/404）就会 resolve。
   * resolve ⇒ 主机可达，问题在跨域/拦截层；reject ⇒ 请求根本没出去（断网/域名被屏蔽/被拦截）。 */
  function probeReachable(url) {
    if (!CAPS.fetch) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (done) return; done = true; resolve(v); }
      var timer = setTimeout(function () { finish(null); }, 5000);
      var init = { mode: 'no-cors', method: 'GET', cache: 'no-store' };
      if (CAPS.abortController) {
        try {
          var ctrl = new AbortController();
          init.signal = ctrl.signal;
          setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, 4500);
        } catch (e) { /* ignore */ }
      }
      try {
        fetch(url, init).then(function () { clearTimeout(timer); finish(true); },
          function () { clearTimeout(timer); finish(false); });
      } catch (e) { clearTimeout(timer); finish(null); }
    });
  }

  /* 失败归类：超时 / 离线 / 被拦截或跨域 / 不可达 / 能力缺失，供横幅给出不同文案 */
  function classifyFailure(err, probe) {
    var name = (err && err.name) || 'Error';
    var online = (typeof navigator === 'undefined' || navigator.onLine !== false);
    if (name === 'AbortError') return { kind: 'timeout', reason: '请求超时（网络较慢或服务器响应慢）' };
    if (!online) return { kind: 'offline', reason: '设备当前没有联网' };
    if (name === 'NotSupportedError') return { kind: 'unsupported', reason: '当前浏览器不支持必要的网络接口' };
    if (probe === true) return { kind: 'blocked', reason: '请求被浏览器跨域策略或拦截插件阻止' };
    return { kind: 'unreachable', reason: '请求没有到达服务器（网络中断、域名被屏蔽或被浏览器拦截）' };
  }

  /* ============ DTO 映射 ============ */
  var KEY_ALIAS = {
    description: 'desc',
    class_name: 'class',
    is_read: 'read',
    from_user: 'from',
    to_user: 'to'
  };

  function mapKey(key) {
    if (KEY_ALIAS[key]) return KEY_ALIAS[key];
    return String(key).replace(/_([a-z0-9])/g, function (_, c) { return c.toUpperCase(); });
  }

  function mapValue(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
      var ts = Date.parse(value);
      if (!isNaN(ts)) return ts;
    }
    return value;
  }

  function mapDto(input, depth) {
    depth = depth || 0;
    if (input === null || input === undefined || depth > 6) return input;
    if (Array.isArray(input)) return input.map(function (item) { return mapDto(item, depth + 1); });
    if (typeof input !== 'object') return input;

    var out = {};
    Object.keys(input).forEach(function (key) {
      out[mapKey(key)] = mapValue(mapDto(input[key], depth + 1));
    });

    if (out.role === 'admin') out.isAdmin = true;
    if (out.authorId === null && out.anonymous) out.author = null;

    var me = window.Sess && Sess.user ? Sess.user.id : null;
    if (me) {
      if (out.likedByMe !== undefined && !Array.isArray(out.likes)) {
        out.likes = out.likedByMe ? [me] : [];
      }
      if (out.collectedByMe !== undefined && !Array.isArray(out.collects)) {
        out.collects = out.collectedByMe ? [me] : [];
      }
    }
    return out;
  }

  /* ============ 缓存 ============ */
  function cacheGet(key) {
    var entry = cache[key];
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      delete cache[key];
      return null;
    }
    return entry.value;
  }

  function cacheSet(key, value, ttlSeconds) {
    cache[key] = { value: value, expiresAt: Date.now() + (ttlSeconds || 60) * 1000 };
  }

  function invalidate(prefix) {
    Object.keys(cache).forEach(function (key) {
      if (!prefix || key.indexOf(prefix) === 0) delete cache[key];
    });
  }

  /* ============ 令牌刷新（单飞，腾讯云后端） ============ */
  async function doRefresh() {
    var c = cfg();
    var token = window.Sess ? Sess.refreshToken : null;
    var base = (c.txcApiBase || '').replace(/\/+$/, '');
    if (!token || !base) throw apiError('UNAUTHORIZED', '登录已过期', 401);

    /* 腾讯云后端：POST /api/auth/refresh {refreshToken}，返回 {data:{accessToken,expiresIn}} */
    var res = await sendOnce(base + '/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: token }),
      timeout: Number(c.requestTimeout) || 15000
    });
    var body = await res.json().catch(function () { return null; });
    var data = body && body.data;
    var accessToken = data && data.accessToken;
    if (!res.ok || !accessToken) {
      throw apiError('UNAUTHORIZED', '登录已过期，请重新登录', 401);
    }
    Sess.patch({
      accessToken: accessToken,
      refreshToken: token,
      expiresAt: Date.now() + (Number(data && data.expiresIn) || 3600) * 1000 - 30000
    });
    return accessToken;
  }

  function ensureRefresh() {
    if (!refreshing) {
      refreshing = doRefresh().finally(function () { refreshing = null; });
    }
    return refreshing;
  }

  /* 统一刷新重放：登录态过期先刷新；401 且可刷新时只重放一次。
   * doRequest 每次调用都会重新构建 headers，确保刷新后的新 token 生效。 */
  async function withAuthRetry(doRequest, opts) {
    opts = opts || {};
    var enabled = opts.enabled !== false;
    var canRefresh = !!(window.Sess && Sess.refreshToken);
    if (enabled && canRefresh && Sess.isExpired()) {
      try { await ensureRefresh(); } catch (e) { /* 交给下面的 401 分支 */ }
    }
    var res = await doRequest();
    if (res.status === 401 && enabled && canRefresh && !opts.retried) {
      try {
        await ensureRefresh();
      } catch (e) {
        if (opts.clearOnRefreshFail && window.Sess) Sess.clear();
        /* 刷新因网络失败时保留原始错误，避免把网络问题误报成登录失效 */
        if (opts.clearOnRefreshFail || (e && (e.status === 401 || e.code === 'UNAUTHORIZED'))) {
          throw apiError('UNAUTHORIZED', '登录已过期，请重新登录', 401);
        }
        throw e;
      }
      return withAuthRetry(doRequest, { enabled: enabled, clearOnRefreshFail: opts.clearOnRefreshFail, retried: true });
    }
    return res;
  }

  /* ============ 底层请求（带超时/重试/失败归类） ============ */
  async function fetchWithRetry(url, options) {
    var startedAt = Date.now();
    var limit = options.retries === undefined
      ? Math.max(0, (Number(cfg().retryAttempts) || 3) - 1)
      : Math.max(0, Number(options.retries) || 0);
    var attempt = 0;
    while (true) {
      var attemptAt = Date.now();
      try {
        var res = await sendOnce(url, options);
        return res;
      } catch (err) {
        attempt += 1;
        var offline = (typeof navigator !== 'undefined' && navigator.onLine === false);
        if (attempt > limit || offline) {
          var probe = (offline || (err && err.name === 'AbortError')) ? null : await probeReachable(url);
          var verdict = classifyFailure(err, probe);
          var info = recordFailure({
            kind: verdict.kind, reason: verdict.reason, url: url, host: targetHost(url),
            method: options.method || 'GET', status: 0, errorName: (err && err.name) || 'Error',
            errorMessage: (err && err.message) || '', elapsed: Date.now() - attemptAt,
            totalElapsed: Date.now() - startedAt, online: !offline, probe: probe,
            at: Date.now(), origin: pageOrigin()
          });
          var netErr = apiError('NETWORK_ERROR', verdict.reason, 0, info);
          netErr.kind = verdict.kind;
          throw netErr;
        }
        await sleep(attempt === 1 ? (Number(cfg().retryDelay) || 500) : 1500);
      }
    }
  }

  function toQuery(query) {
    if (!query) return '';
    var parts = [];
    Object.keys(query).forEach(function (key) {
      var value = query[key];
      if (value === undefined || value === null || value === '') return;
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
    });
    return parts.join('&');
  }

  async function request(opts) {
    opts = opts || {};
    var path = opts.path;
    var c = cfg();
    if (!path) throw apiError('NOT_IMPLEMENTED', '接口尚未接入：' + (path || '(unknown)'), 0);

    var cacheKey = path + '?' + toQuery(opts.query);
    if ((opts.method || 'GET') === 'GET' && opts.cache !== false) {
      var cached = cacheGet(cacheKey);
      if (cached) return cached;
    }

    var useAuth = opts.auth !== false && window.Sess && Sess.accessToken;

    // 腾讯云后端：txcApiBase 已含 /api，path 去掉前缀 /api 后拼接
    var base = (c.txcApiBase || '').replace(/\/+$/, '');
    if (!base) throw apiError('DEGRADED', '未配置后端，当前为只读模式', 0);
    var txcPath = (path || '').replace(/^\/api/, '');
    var url = base + txcPath;
    var txcQs = toQuery(opts.query);
    if (txcQs) url += '?' + txcQs;
    var payload = opts.body === undefined ? undefined : JSON.stringify(opts.body);

    var res = await withAuthRetry(function () {
      /* 只读请求不带 Content-Type 时属于「简单请求」，浏览器不会发 OPTIONS 预检；
       * 部分 WebView（微信 X5 / 夸克）对预检的缓存与拦截很容易把整站请求判死，故按需下发。 */
      var headers = {};
      if (payload !== undefined) headers['Content-Type'] = 'application/json';
      if (useAuth && Sess.accessToken) headers['Authorization'] = 'Bearer ' + Sess.accessToken;
      if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
      return fetchWithRetry(url, {
        method: opts.method || 'GET',
        headers: headers,
        body: payload,
        timeout: opts.timeout,
        retries: opts.retries
      });
    }, { enabled: useAuth, clearOnRefreshFail: true });

    var body = await res.json().catch(function () { return null; });

    if (!res.ok) {
      var code = body && body.code ? body.code : 'HTTP_' + res.status;
      var message = body && body.message ? body.message : '请求失败';
      if (res.status >= 500 || res.status === 403) {
        recordFailure({
          kind: 'http', reason: '云端返回 HTTP ' + res.status + (message ? '：' + message : ''),
          url: url, host: targetHost(url), method: opts.method || 'GET', status: res.status,
          errorName: code, errorMessage: message, elapsed: 0, online: true, probe: null,
          at: Date.now(), origin: pageOrigin()
        });
      }
      var failure = apiError(code, message, res.status, body ? body.details : null);
      if (res.status === 429 && body && body.details) failure.details = body.details;
      throw failure;
    }

    if (window.Sess && Sess.mode !== 'online' && (cfg().txcApiBase || cfg().restBase)) Sess.patch({ mode: 'online' });

    /* envelope=true：保留后端分页信封 {data,page,pageSize,total}，供后台列表使用 */
    var raw = opts.envelope ? body : (body && Object.prototype.hasOwnProperty.call(body, 'data') ? body.data : body);
    var mapped = mapDto(raw);

    if ((opts.method || 'GET') === 'GET' && opts.cache !== false) {
      var ttl = opts.cacheTtl || (cfg().cacheTTL ? cfg().cacheTTL.detail : 120);
      cacheSet(cacheKey, mapped, ttl);
    }
    return mapped;
  }

  /* ============ PostgREST 读 ============ */
  async function rest(table, opts) {
    opts = opts || {};
    var c = cfg();
    if (!c.restBase) throw apiError('DEGRADED', '未配置后端，当前为只读模式', 0);

    var query = Object.assign({}, opts.filters || {});
    if (opts.select) query.select = opts.select;
    if (opts.order) query.order = opts.order;
    if (opts.limit) query.limit = opts.limit;

    var cacheKey = 'rest:' + table + '?' + toQuery(query);
    if (!opts.noCache) {
      var cached = cacheGet(cacheKey);
      if (cached) return cached;
    }

    var key = c.cloudbaseKey || '';
    var token = window.Sess && Sess.accessToken ? Sess.accessToken : key;
    /* 无令牌时不发 Authorization：避免无意义的预检，也避免部分内核把空 Bearer 当非法头 */
    var readHeaders = {};
    if (token) readHeaders.Authorization = 'Bearer ' + token;
    if (key) readHeaders.apikey = key;
    var url = c.restBase.replace(/\/+$/, '') + '/' + table + '?' + toQuery(query);
    var res = await fetchWithRetry(url, {
      method: 'GET',
      headers: readHeaders
    });

    var body = await res.json().catch(function () { return null; });
    if (!res.ok) {
      var restMsg = (body && (body.message || body.hint)) || '查询失败';
      if (res.status >= 500 || res.status === 403) {
        recordFailure({
          kind: 'http', reason: '云端返回 HTTP ' + res.status + (restMsg ? '：' + restMsg : ''),
          url: url, host: targetHost(url), method: 'GET', status: res.status,
          errorName: (body && body.code) || ('HTTP_' + res.status), errorMessage: restMsg,
          elapsed: 0, online: true, probe: null, at: Date.now(), origin: pageOrigin()
        });
      }
      throw apiError(body && body.code ? body.code : 'HTTP_' + res.status, restMsg, res.status);
    }

    var mapped = mapDto(body);
    /* 后端统一分页信封 {data:[...], page, pageSize, total}：解包成数组，保持调用方（syncFromCloud 等）按数组使用 */
    if (mapped && typeof mapped === 'object' && !Array.isArray(mapped) && Array.isArray(mapped.data)) {
      mapped = mapped.data;
    }
    if (!opts.noCache) cacheSet(cacheKey, mapped, opts.cacheTtl || 60);
    return mapped;
  }

  /* ============ JS 字段 → DB 列名（camelCase → snake_case） ============ */
  var KEY_ALIAS_REV = {
    desc:'description', class:'class_name', read:'is_read', from:'from_user', to:'to_user',
    college:'college_id', authorId:'author_id', sellerId:'seller_id', publisherId:'publisher_id',
    likeCount:'like_count', collectCount:'collect_count', commentCount:'comment_count', reportCount:'report_count',
    isNotice:'is_notice', userId:'user_id', postId:'post_id', parentId:'parent_id',
    targetId:'target_id', targetType:'target_type', createdAt:'created_at', updatedAt:'updated_at',
    orderNo:'order_no', acceptedBy:'accepted_by', cancelReason:'cancel_reason', cancelBy:'cancel_by',
    realNameStatus:'real_name_status', idCardType:'id_card_type', idCardNo:'id_card_no',
    realNameSubmitAt:'real_name_submit_at', realNameAuditAt:'real_name_audit_at',
    realNameAuditor:'real_name_auditor', realNameRejectReason:'real_name_reject_reason',
    followerId:'follower_id', followeeId:'followee_id', verified:'verified', banned:'banned',
    collegeId:'college_id', className:'class_name', avatarUrl:'avatar_url', legacyId:'legacy_id'
  };
  function toDbKey(key){ if(KEY_ALIAS_REV[key]) return KEY_ALIAS_REV[key]; return String(key).replace(/([A-Z])/g, function(_,c){ return '_'+c.toLowerCase(); }); }
  function toDbDto(obj){
    if(!obj||typeof obj!=='object') return obj;
    var out={}; Object.keys(obj).forEach(function(k){ out[toDbKey(k)]=obj[k]; });
    return out;
  }

  /* ============ PostgREST 写 ============ */
  function restHeaders(){
    var c=cfg(); var key=c.cloudbaseKey||'';
    var token = window.Sess&&Sess.accessToken ? Sess.accessToken : key;
    var headers = { 'Content-Type':'application/json', Prefer:'return=representation' };
    if(token) headers.Authorization = 'Bearer '+token;
    if(key) headers.apikey = key;
    return headers;
  }
  /* 后端 PATCH/DELETE 只按 id 定位单条记录，且会把 id 直接当 uuid 比较：
   * 这里剥掉 PostgREST 风格的 "eq." 前缀，避免后端 500（本地调用统一写 {id:'eq.'+cloudId}）。 */
  function writeFilters(filters){
    var out = Object.assign({}, filters||{});
    if(typeof out.id==='string'){ out.id = out.id.replace(/^eq\./, ''); }
    return out;
  }
  /* 写接口响应统一解包：后端 ok(data) → {data:{...}}；兼容 PostgREST 风格 [{...}] */
  function unwrapEntity(input){
    var value = input;
    if(value && typeof value==='object' && !Array.isArray(value)
       && Object.prototype.hasOwnProperty.call(value,'data')){
      value = value.data;
    }
    if(Array.isArray(value)) value = value[0];
    return value===undefined ? value : mapDto(value);
  }
  /* 写请求统一入口：每次重建 headers（配合 401 刷新重放），统一解包 data 信封 */
  async function restWrite(table, method, query, body, errMsg){
    var c=cfg(); if(!c.restBase) throw apiError('DEGRADED','未配置后端',0);
    var q = writeFilters(query);
    var url = c.restBase.replace(/\/+$/,'')+'/'+table + (Object.keys(q).length ? ('?'+toQuery(q)) : '');
    var res = await withAuthRetry(function(){
      return fetchWithRetry(url, {
        method: method,
        headers: restHeaders(),
        body: body===undefined ? undefined : JSON.stringify(toDbDto(body))
      });
    }, {});
    var data = await res.json().catch(function(){ return null; });
    if(!res.ok) throw apiError(data&&data.code?data.code:'HTTP_'+res.status, (data&&(data.message||data.hint))||errMsg, res.status);
    invalidate('rest:'+table);
    return unwrapEntity(data);
  }
  async function restCreate(table, body){
    return restWrite(table, 'POST', null, body, '创建失败');
  }
  async function restUpdate(table, filters, patch){
    return restWrite(table, 'PATCH', Object.assign({},filters||{}), patch, '更新失败');
  }
  async function restDelete(table, filters){
    var c=cfg(); if(!c.restBase) throw apiError('DEGRADED','未配置后端',0);
    var url = c.restBase.replace(/\/+$/,'')+'/'+table+'?'+toQuery(writeFilters(filters));
    var res = await withAuthRetry(function(){
      return fetchWithRetry(url, { method:'DELETE', headers:restHeaders() });
    }, {});
    if(!res.ok){ var data=await res.json().catch(function(){return null;}); throw apiError(data&&data.code?data.code:'HTTP_'+res.status,(data&&(data.message||data.hint))||'删除失败',res.status); }
    invalidate('rest:'+table);
    return { ok:true };
  }
  /* 是否在线模式：只看是否配置了后端基址。
   * 不再参考 Sess.mode（旧版本网络连续失败会把它置为 degraded，导致同步永久停摆、横幅再也下不来）。 */
  function isOnline(){ var c=cfg(); return !!(c.apiBase && c.restBase); }

  /* ============ 会话校验（登录态被吊销检测） ============ */
  /* 检查当前 session 是否已被吊销（被其他设备踢出），返回 true 表示已被踢出 */
  async function checkSessionRevoked(){
    if(!window.Sess || !Sess.sessionId) return false;
    try{
      var rows = await rest('sessions', {
        select:'id,revoked',
        filters:{ id:'eq.'+Sess.sessionId },
        noCache:true
      });
      var s = Array.isArray(rows)?rows[0]:rows;
      return !!(s && s.revoked);
    }catch(e){ return false; /* 查询失败不强制登出，避免误伤 */ }
  }

  /* ============ 会话相关 ============ */
  function login(sid, password) {
    return request({ path: '/api/auth/login', method: 'POST', body: { sid: sid, password: password }, auth: false });
  }

  function register(payload) {
    return request({ path: '/api/auth/register', method: 'POST', body: payload, auth: false });
  }

  function logout() {
    return request({ path: '/api/auth/logout', method: 'POST', body: {} });
  }

  function changePassword(oldPassword, newPassword) {
    return request({ path: '/api/auth/change-password', method: 'POST', body: { oldPassword: oldPassword, newPassword: newPassword } });
  }

  function resetPassword(sid, phone, newPassword) {
    return request({ path: '/api/auth/reset-password', method: 'POST', body: { sid: sid, phone: phone, newPassword: newPassword } });
  }

  /* ============ 后台实名审核 ============ */
  /* realname-list 是服务端分页接口，响应是 {data:[...],page,pageSize,total} 信封。
   * 必须带 envelope:true，否则 request 会把信封里的 data 直接解包成「行数组」，
   * 管理页再读 res.data / res.total 就永远是空列表（所有实名申请都看不到）。 */
  function adminRealNameList(params) {
    return request({ path: '/api/admin/realname-list', method: 'GET', query: params || {}, envelope: true, cache: false });
  }
  function adminRealNameDetail(userId) {
    return request({ path: '/api/admin/realname-detail/' + encodeURIComponent(userId), method: 'GET' });
  }
  function adminRealNameApprove(userId) {
    return request({ path: '/api/admin/realname-approve', method: 'POST', body: { userId: userId } });
  }
  function adminRealNameReject(userId, reason) {
    return request({ path: '/api/admin/realname-reject', method: 'POST', body: { userId: userId, reason: reason } });
  }
  function adminCreditAdjust(userId, delta, reason) {
    return request({ path: '/api/admin/users/' + encodeURIComponent(userId) + '/credit', method: 'PATCH', body: { delta: delta, reason: reason } });
  }
  function adminHandleReport(id, status, result, penalize) {
    return request({ path: '/api/admin/reports/' + encodeURIComponent(id), method: 'PATCH', body: { status: status, result: result, penalize: !!penalize } });
  }

  /* ============ 后台列表与操作（服务端分页：保留 {data,page,pageSize,total} 信封） ============ */
  function adminList(path, params) {
    return request({ path: path, method: 'GET', query: params || {}, envelope: true, cache: false });
  }
  function adminStats() {
    return request({ path: '/api/admin/stats', method: 'GET', cache: false });
  }
  function adminContent(params) { return adminList('/api/admin/content', params); }
  function adminComments(params) { return adminList('/api/admin/comments', params); }
  function adminUsers(params) { return adminList('/api/admin/users', params); }
  function adminOrders(params) { return adminList('/api/admin/orders', params); }
  function adminReports(params) { return adminList('/api/admin/reports', params); }
  function adminAuditLogs(params) { return adminList('/api/admin/audit-logs', params); }
  function adminDeletePost(id) {
    return request({ path: '/api/admin/posts/' + encodeURIComponent(id), method: 'DELETE' });
  }
  function adminDeleteComment(id) {
    return request({ path: '/api/admin/comments/' + encodeURIComponent(id), method: 'DELETE' });
  }
  function adminOffshelfGoods(id) {
    return request({ path: '/api/admin/goods/' + encodeURIComponent(id) + '/offshelf', method: 'PATCH', body: {} });
  }
  function adminOffshelfCommission(id) {
    return request({ path: '/api/admin/commissions/' + encodeURIComponent(id) + '/offshelf', method: 'PATCH', body: {} });
  }
  function adminBan(userId, banned, reason) {
    return request({ path: '/api/admin/users/' + encodeURIComponent(userId) + '/ban', method: 'PATCH', body: { banned: !!banned, reason: reason || '' } });
  }

  /* ============ 后台信用管理 ============ */
  function adminCreditOverview() {
    return request({ path: '/api/admin/credit/overview', method: 'GET', cache: false });
  }
  function adminCreditLogs(params) { return adminList('/api/admin/credit/logs', params); }
  function adminCreditRuleCreate(rule) {
    return request({ path: '/api/admin/credit/rules', method: 'POST', body: rule });
  }
  function adminCreditRuleUpdate(code, patch) {
    return request({ path: '/api/admin/credit/rules/' + encodeURIComponent(code), method: 'PATCH', body: patch });
  }
  function adminCreditRuleDelete(code) {
    return request({ path: '/api/admin/credit/rules/' + encodeURIComponent(code), method: 'DELETE' });
  }
  function adminCreditConfigSave(patch) {
    return request({ path: '/api/admin/credit/config', method: 'PATCH', body: patch });
  }
  /* 信用变动受信入口：后端按规则与证据校验，返回云端最新信用分 */
  function creditApply(payload) {
    return request({ path: '/api/credit/apply', method: 'POST', body: payload });
  }

  /* ============ AI 助手（后端代理 DeepSeek 大模型，密钥仅存服务端） ============ */
  function aiChat(payload) {
    return request({ path: '/api/ai/chat', method: 'POST', body: payload || {}, cache: false, timeout: 65000 });
  }
  function aiStatus() {
    return request({ path: '/api/ai/status', method: 'GET', cache: false, timeout: 8000 });
  }
  /* AI 一句话发单 / 帖子转委托：后端把自然语言整理成结构化草稿，只返回草稿不落库 */
  function aiCommissionDraft(payload) {
    return request({ path: '/api/ai/commission-draft', method: 'POST', body: payload || {}, cache: false, timeout: 65000 });
  }

  function health() {
    /* 单次短超时：失败交给 app.js 的后台重试循环，避免一次冷启动/弱网就叠加重试把首屏拖死 */
    return request({
      path: '/api/health', auth: false, cache: false,
      timeout: Number(cfg().healthTimeout) || 8000,
      retries: 0
    });
  }

  function maskIdCardNo(value) {
    var s = String(value || '');
    if (!s) return '';
    if (s.length <= 6) return '****';
    return s.slice(0, 3) + '****' + s.slice(-4);
  }

  /* 公开作者资料（昵称/头像）：无需登录，供跨设备同步帖子/评论作者展示 */
  async function publicProfiles(ids) {
    if (!ids || !ids.length) return [];
    return request({ path: '/api/users/public', query: { ids: ids.join(',') }, auth: false, cache: false });
  }

  async function me() {
    if (!window.Sess || !Sess.user) throw apiError('UNAUTHORIZED', '请先登录', 401);
    var profiles = await rest('profiles', {
      select: 'id,name,sid,class_name,phone,college_id,verified,role,banned,credit,bio,avatar_url,created_at,nickname,real_name_status,real_name_submit_at,real_name_audit_at,real_name_auditor,real_name_reject_reason,id_card_type,id_card_no',
      filters: { id: 'eq.' + Sess.user.id },
      noCache: true
    });
    var profile = Array.isArray(profiles) ? profiles[0] : profiles;
    if (!profile) throw apiError('NOT_FOUND', '用户不存在', 404);

    /* 证件号只在内存中转为脱敏值，避免完整号码进入 localStorage / DOM */
    if (profile.idCardNo) {
      profile.idCardNoMasked = maskIdCardNo(profile.idCardNo);
      profile.idCardNo = '';
    }

    var wallets = await rest('wallets', {
      select: '*',
      filters: { user_id: 'eq.' + Sess.user.id },
      noCache: true
    });
    var wallet = Array.isArray(wallets) ? wallets[0] : wallets;
    if (wallet) {
      profile.balance = wallet.balance;
      profile.frozen = wallet.frozen;
    }
    return profile;
  }

  /* 修改本人资料（专用写入口，服务端按白名单过滤） */
  async function updateMyProfile(patch) {
    return request({ path: '/api/users/me/profile', method: 'PATCH', body: patch });
  }

  /* 闲置预订取消：卖家/买家都可操作，服务端把商品放回「在售」并关闭预订记录 */
  function cancelGoodsReservation(goodsId) {
    return request({ path: '/api/goods/' + encodeURIComponent(goodsId) + '/cancel-reservation', method: 'POST', body: {} });
  }
  /* 买家撤回自己尚未被确认的预订申请 */
  function withdrawWant(wantId) {
    return request({ path: '/api/wants/' + encodeURIComponent(wantId) + '/withdraw', method: 'POST', body: {} });
  }
  /* 接单者撤回自己尚未被选中的接单申请 */
  function withdrawBid(bidId) {
    return request({ path: '/api/bids/' + encodeURIComponent(bidId) + '/withdraw', method: 'POST', body: {} });
  }
  /* 撤回后重新提交接单申请（服务端复用同一条记录，避开唯一约束） */
  function reapplyBid(bidId, quote, note) {
    return request({ path: '/api/bids/' + encodeURIComponent(bidId) + '/reapply', method: 'POST', body: { quote: quote, note: note || '' } });
  }

  /* ============ 闲置交易闭环（还价 / 面交确认 / 互评，全部以服务端为准） ============ */
  function goodsNegotiation(goodsId) {
    return request({ path: '/api/goods/' + encodeURIComponent(goodsId) + '/negotiation', cache: false });
  }
  function goodsOffer(goodsId, amount, message) {
    return request({ path: '/api/goods/' + encodeURIComponent(goodsId) + '/offers', method: 'POST', body: { amount: amount, message: message || '' }, cache: false });
  }
  function goodsOfferAction(offerId, action, body) {
    return request({ path: '/api/goods/offers/' + encodeURIComponent(offerId) + '/' + action, method: 'POST', body: body || {}, cache: false });
  }
  function goodsOpenTrade(goodsId) {
    return request({ path: '/api/goods/' + encodeURIComponent(goodsId) + '/trade', method: 'POST', body: {}, cache: false });
  }
  function goodsTradeConfirm(tradeId) {
    return request({ path: '/api/goods/trades/' + encodeURIComponent(tradeId) + '/confirm', method: 'POST', body: {}, cache: false });
  }
  function goodsTradeReview(tradeId, rating, content) {
    return request({ path: '/api/goods/trades/' + encodeURIComponent(tradeId) + '/review', method: 'POST', body: { rating: rating, content: content || '' }, cache: false });
  }

  /* ============ 私信（服务端校验会话归属 + 未关注只允许 3 条文字） ============ */
  function dmConversations() {
    return request({ path: '/api/dm/conversations', cache: false });
  }
  function dmOpenConversation(peerId) {
    return request({ path: '/api/dm/conversations/with/' + encodeURIComponent(peerId), cache: false });
  }
  function dmMessages(conversationId, params) {
    return request({ path: '/api/dm/conversations/' + encodeURIComponent(conversationId) + '/messages', query: params || {}, cache: false });
  }
  function dmSend(conversationId, payload) {
    return request({ path: '/api/dm/conversations/' + encodeURIComponent(conversationId) + '/messages', method: 'POST', body: payload || {}, cache: false });
  }
  function dmRead(conversationId) {
    return request({ path: '/api/dm/conversations/' + encodeURIComponent(conversationId) + '/read', method: 'POST', body: {}, cache: false });
  }

  /* ============ 校园区域 / 课表 / 顺路推荐 ============ */
  function campusAreas() {
    return request({ path: '/api/campus/areas', auth: false, cache: false });
  }
  function campusSchedule() {
    return request({ path: '/api/campus/schedule', cache: false });
  }
  function campusSaveSchedule(patch) {
    /* 用 PATCH 部分更新：与后端 PUT/PATCH 双注册一致，且避开浏览器缓存的旧 PUT 预检结果 */
    return request({ path: '/api/campus/schedule', method: 'PATCH', body: patch || {}, cache: false });
  }
  function campusAddCourse(payload) {
    return request({ path: '/api/campus/schedule/courses', method: 'POST', body: payload || {}, cache: false });
  }
  function campusDeleteCourse(courseId) {
    return request({ path: '/api/campus/schedule/courses/' + encodeURIComponent(courseId), method: 'DELETE', cache: false });
  }
  function campusImportSchedule(format, content) {
    return request({ path: '/api/campus/schedule/import', method: 'POST', body: { format: format, content: content }, cache: false, timeout: 30000 });
  }
  function campusRecommendations() {
    return request({ path: '/api/campus/recommendations', cache: false });
  }
  /* 急单一键接单：服务端原子抢占，只有第一个请求能成功 */
  function grabCommission(commissionId) {
    return request({ path: '/api/commissions/' + encodeURIComponent(commissionId) + '/grab', method: 'POST', body: {}, cache: false });
  }

  /* ============ 委托状态流程（选定/提交完成/核验/取消申请/仲裁） ============ */
  function commissionFlow(commissionId) {
    return request({ path: '/api/commissions/' + encodeURIComponent(commissionId) + '/flow', cache: false });
  }
  function commissionSelectBidder(commissionId, bidId) {
    return request({ path: '/api/commissions/' + encodeURIComponent(commissionId) + '/select-bidder', method: 'POST', body: { bidId: bidId }, cache: false });
  }
  function commissionSubmitCompletion(commissionId, proofText, proofImages) {
    return request({
      path: '/api/commissions/' + encodeURIComponent(commissionId) + '/submit-completion',
      method: 'POST', body: { proofText: proofText, proofImages: proofImages || [] }, cache: false
    });
  }
  function commissionReviewCompletion(commissionId, action, reason) {
    return request({
      path: '/api/commissions/' + encodeURIComponent(commissionId) + '/review-completion',
      method: 'POST', body: { action: action, reason: reason || '' }, cache: false
    });
  }
  function commissionCancelRequest(commissionId, reason) {
    return request({ path: '/api/commissions/' + encodeURIComponent(commissionId) + '/cancel-request', method: 'POST', body: { reason: reason || '' }, cache: false });
  }
  function commissionCancelRespond(commissionId, requestId, agree, note) {
    return request({
      path: '/api/commissions/' + encodeURIComponent(commissionId) + '/cancel-request/respond',
      method: 'POST', body: { requestId: requestId, agree: !!agree, note: note || '' }, cache: false
    });
  }
  function commissionArbitration(commissionId, reason) {
    return request({ path: '/api/commissions/' + encodeURIComponent(commissionId) + '/arbitration', method: 'POST', body: { reason: reason || '' }, cache: false });
  }
  function adminArbitrations(params) { return adminList('/api/admin/arbitrations', params); }
  function adminArbitrationDetail(id) {
    return request({ path: '/api/admin/arbitrations/' + encodeURIComponent(id), cache: false });
  }
  function adminArbitrationDecide(id, result, note) {
    return request({ path: '/api/admin/arbitrations/' + encodeURIComponent(id) + '/decide', method: 'POST', body: { result: result, note: note || '' }, cache: false });
  }

  /* ============ 已发布内容：作者编辑 / 删除（后端校验作者、24 小时与接单/预订状态） ============ */
  function updatePost(id, patch) {
    return request({ path: '/api/posts/' + encodeURIComponent(id), method: 'PATCH', body: patch || {}, cache: false });
  }
  function deletePost(id) {
    return request({ path: '/api/posts/' + encodeURIComponent(id), method: 'DELETE', cache: false });
  }
  function updateCommission(id, patch) {
    return request({ path: '/api/commissions/' + encodeURIComponent(id), method: 'PATCH', body: patch || {}, cache: false });
  }
  function deleteCommission(id) {
    return request({ path: '/api/commissions/' + encodeURIComponent(id), method: 'DELETE', cache: false });
  }
  function updateGoods(id, patch) {
    return request({ path: '/api/goods/' + encodeURIComponent(id), method: 'PATCH', body: patch || {}, cache: false });
  }
  function deleteGoods(id) {
    return request({ path: '/api/goods/' + encodeURIComponent(id), method: 'DELETE', cache: false });
  }

  return {
    request: request,
    rest: rest,
    updateMyProfile: updateMyProfile,
    restCreate: restCreate,
    restUpdate: restUpdate,
    restDelete: restDelete,
    unwrapEntity: unwrapEntity,
    toDbDto: toDbDto,
    isOnline: isOnline,
    login: login,
    register: register,
    logout: logout,
    changePassword: changePassword,
    resetPassword: resetPassword,
    adminRealNameList: adminRealNameList,
    adminRealNameDetail: adminRealNameDetail,
    adminRealNameApprove: adminRealNameApprove,
    adminRealNameReject: adminRealNameReject,
    adminCreditAdjust: adminCreditAdjust,
    adminHandleReport: adminHandleReport,
    adminStats: adminStats,
    adminContent: adminContent,
    adminComments: adminComments,
    adminUsers: adminUsers,
    adminOrders: adminOrders,
    adminReports: adminReports,
    adminAuditLogs: adminAuditLogs,
    adminDeletePost: adminDeletePost,
    adminDeleteComment: adminDeleteComment,
    adminOffshelfGoods: adminOffshelfGoods,
    adminOffshelfCommission: adminOffshelfCommission,
    adminBan: adminBan,
    adminCreditOverview: adminCreditOverview,
    adminCreditLogs: adminCreditLogs,
    adminCreditRuleCreate: adminCreditRuleCreate,
    adminCreditRuleUpdate: adminCreditRuleUpdate,
    adminCreditRuleDelete: adminCreditRuleDelete,
    adminCreditConfigSave: adminCreditConfigSave,
    creditApply: creditApply,
    aiChat: aiChat,
    aiStatus: aiStatus,
    aiCommissionDraft: aiCommissionDraft,
    health: health,
    publicProfiles: publicProfiles,
    me: me,
    cancelGoodsReservation: cancelGoodsReservation,
    updatePost: updatePost,
    deletePost: deletePost,
    updateCommission: updateCommission,
    deleteCommission: deleteCommission,
    updateGoods: updateGoods,
    deleteGoods: deleteGoods,
    withdrawWant: withdrawWant,
    withdrawBid: withdrawBid,
    reapplyBid: reapplyBid,
    goodsNegotiation: goodsNegotiation,
    goodsOffer: goodsOffer,
    goodsOfferAction: goodsOfferAction,
    goodsOpenTrade: goodsOpenTrade,
    goodsTradeConfirm: goodsTradeConfirm,
    goodsTradeReview: goodsTradeReview,
    campusAreas: campusAreas,
    grabCommission: grabCommission,
    commissionFlow: commissionFlow,
    commissionSelectBidder: commissionSelectBidder,
    commissionSubmitCompletion: commissionSubmitCompletion,
    commissionReviewCompletion: commissionReviewCompletion,
    commissionCancelRequest: commissionCancelRequest,
    commissionCancelRespond: commissionCancelRespond,
    commissionArbitration: commissionArbitration,
    adminArbitrations: adminArbitrations,
    adminArbitrationDetail: adminArbitrationDetail,
    adminArbitrationDecide: adminArbitrationDecide,
    dmConversations: dmConversations,
    dmOpenConversation: dmOpenConversation,
    dmMessages: dmMessages,
    dmSend: dmSend,
    dmRead: dmRead,
    campusSchedule: campusSchedule,
    campusSaveSchedule: campusSaveSchedule,
    campusAddCourse: campusAddCourse,
    campusDeleteCourse: campusDeleteCourse,
    campusImportSchedule: campusImportSchedule,
    campusRecommendations: campusRecommendations,
    checkSessionRevoked: checkSessionRevoked,
    invalidate: invalidate,
    mapDto: mapDto,
    apiError: apiError,
    diagnostics: diagnostics,
    caps: CAPS
  };
})();