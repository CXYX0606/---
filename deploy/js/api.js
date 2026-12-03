/* api.js —— 唯一出网口：Edge Function / PostgREST / Supabase Auth
 * 职责：拼地址、注入令牌、超时重试、401 单飞刷新、DTO 映射、GET 缓存、降级标记。
 */
window.API = (function () {
  var ROUTES = {
    '/api/auth/register': 'auth-register',
    '/api/auth/login': 'auth-login',
    '/api/auth/logout': 'auth-logout',
    '/api/users/me': 'users-me',
    '/api/users/me/verify': 'users-me',
    '/api/health': 'health'
  };

  var cache = Object.create(null);
  var refreshing = null;
  var consecutiveFailures = 0;

  function cfg() { return window.CAMPUSHUB_CONFIG || {}; }

  function apiError(code, message, status, details) {
    var err = new Error(message || code || 'REQUEST_FAILED');
    err.code = code || 'INTERNAL_ERROR';
    err.status = status || 0;
    err.details = details || null;
    return err;
  }

  function timeoutSignal(ms) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, ms || cfg().requestTimeout || 15000);
    return { signal: controller.signal, clear: function () { clearTimeout(timer); } };
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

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

<<<<<<< HEAD
  /* ============ 令牌刷新（单飞） ============ */
=======
  /* ============ 令牌刷新（单飞，兼容腾讯云与 Supabase） ============ */
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
  async function doRefresh() {
    var c = cfg();
    var token = window.Sess ? Sess.refreshToken : null;
    if (!token || !c.authBase) throw apiError('UNAUTHORIZED', '登录已过期', 401);

    var timer = timeoutSignal();
    try {
<<<<<<< HEAD
      var res = await fetch(c.authBase + '/token?grant_type=refresh_token', {
=======
      /* 腾讯云后端：POST /api/auth/refresh {refreshToken}
       * Supabase 回滚：POST /auth/v1/token?grant_type=refresh_token {refresh_token} */
      var isTxc = c.backend === 'txc';
      var url = isTxc ? (c.apiBase + '/auth/refresh') : (c.authBase + '/token?grant_type=refresh_token');
      var payload = isTxc ? { refreshToken: token } : { refresh_token: token };
      var res = await fetch(url, {
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: c.supabaseAnonKey
        },
<<<<<<< HEAD
        body: JSON.stringify({ refresh_token: token }),
        signal: timer.signal
      });
      var body = await res.json().catch(function () { return null; });
      if (!res.ok || !body || !body.access_token) {
        throw apiError('UNAUTHORIZED', '登录已过期，请重新登录', 401);
      }
      Sess.patch({
        accessToken: body.access_token,
        refreshToken: body.refresh_token || token,
        expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000 - 30000
      });
      return body.access_token;
=======
        body: JSON.stringify(payload),
        signal: timer.signal
      });
      var body = await res.json().catch(function () { return null; });
      /* 腾讯云返回 {data:{accessToken,expiresIn}}，Supabase 返回 {access_token,refresh_token,expires_in} */
      var data = isTxc ? (body && body.data) : body;
      var accessToken = isTxc ? (data && data.accessToken) : (body && body.access_token);
      if (!res.ok || !accessToken) {
        throw apiError('UNAUTHORIZED', '登录已过期，请重新登录', 401);
      }
      Sess.patch({
        accessToken: accessToken,
        refreshToken: (isTxc ? token : (body && body.refresh_token)) || token,
        expiresAt: Date.now() + (Number(isTxc ? (data && data.expiresIn) : (body && body.expires_in)) || 3600) * 1000 - 30000
      });
      return accessToken;
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
    } finally {
      timer.clear();
    }
  }

  function ensureRefresh() {
    if (!refreshing) {
      refreshing = doRefresh().finally(function () { refreshing = null; });
    }
    return refreshing;
  }

  /* ============ 底层请求 ============ */
  async function fetchWithRetry(url, options) {
    var attempt = 0;
    var maxRetry = 2;
    while (true) {
      var timer = timeoutSignal(options.timeout);
      try {
        var res = await fetch(url, {
          method: options.method,
          headers: options.headers,
          body: options.body,
          signal: timer.signal
        });
        timer.clear();
        return res;
      } catch (err) {
        timer.clear();
        attempt += 1;
        var isAbort = err && err.name === 'AbortError';
        if (attempt > maxRetry) {
          consecutiveFailures += 1;
          if (consecutiveFailures >= 3 && window.Sess) Sess.patch({ mode: 'degraded' });
          throw apiError('NETWORK_ERROR', isAbort ? '请求超时' : '网络异常', 0);
        }
        await sleep(attempt === 1 ? 300 : 900);
      }
    }
  }

  function buildFunctionUrl(name, query) {
    var c = cfg();
    var base = c.functionsBase || c.apiBase;
    if (!base) throw apiError('DEGRADED', '未配置后端，当前为只读模式', 0);
    var url = base.replace(/\/+$/, '') + '/' + name;
    var qs = toQuery(query);
    return qs ? url + '?' + qs : url;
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
<<<<<<< HEAD
    var name = opts.fn || (path && ROUTES[path]);
    if (!name) throw apiError('NOT_IMPLEMENTED', '接口尚未接入：' + (path || '(unknown)'), 0);

    var c = cfg();
=======
    var c = cfg();
    var name = opts.fn || (path && ROUTES[path]);
    // txc 模式直连后端，path 即真实路径，无需 ROUTES 映射
    if (!name && c.backend !== 'txc') throw apiError('NOT_IMPLEMENTED', '接口尚未接入：' + (path || '(unknown)'), 0);
    if (!path && !name) throw apiError('NOT_IMPLEMENTED', '接口尚未接入：' + (path || '(unknown)'), 0);

>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
    var cacheKey = path + '?' + toQuery(opts.query);
    if ((opts.method || 'GET') === 'GET' && opts.cache !== false) {
      var cached = cacheGet(cacheKey);
      if (cached) return cached;
    }

    var useAuth = opts.auth !== false && window.Sess && Sess.accessToken;
    if (useAuth && Sess.isExpired() && Sess.refreshToken) {
      try { await ensureRefresh(); } catch (e) { /* 交给下面的 401 处理 */ }
    }

    var headers = { 'Content-Type': 'application/json' };
    headers['apikey'] = c.supabaseAnonKey;
    if (useAuth) headers['Authorization'] = 'Bearer ' + Sess.accessToken;
    if (window.Sess && Sess.accessToken) headers['Authorization'] = 'Bearer ' + Sess.accessToken;
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;

<<<<<<< HEAD
    var url = buildFunctionUrl(name, opts.query);
=======
    var url;
    if (c.backend === 'txc') {
      // txc 后端：apiBase 已含 /api，path 去掉前缀 /api 后拼接
      var txcPath = (path || '').replace(/^\/api/, '');
      url = (c.apiBase || '').replace(/\/+$/, '') + txcPath;
      var txcQs = toQuery(opts.query);
      if (txcQs) url += '?' + txcQs;
    } else {
      url = buildFunctionUrl(name, opts.query);
    }
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
    var payload = opts.body === undefined ? undefined : JSON.stringify(opts.body);

    var res = await fetchWithRetry(url, {
      method: opts.method || 'GET',
      headers: headers,
      body: payload,
      timeout: opts.timeout
    });

    if (res.status === 401 && useAuth && Sess.refreshToken && !opts._retried) {
      try {
        await ensureRefresh();
      } catch (e) {
        if (window.Sess) Sess.clear();
        throw apiError('UNAUTHORIZED', '登录已过期，请重新登录', 401);
      }
      return request(Object.assign({}, opts, { _retried: true }));
    }

    var body = await res.json().catch(function () { return null; });

    if (!res.ok) {
      if (res.status >= 500) {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3 && window.Sess) Sess.patch({ mode: 'degraded' });
      }
      var code = body && body.code ? body.code : 'HTTP_' + res.status;
      var message = body && body.message ? body.message : '请求失败';
      var failure = apiError(code, message, res.status, body ? body.details : null);
      if (res.status === 429 && body && body.details) failure.details = body.details;
      throw failure;
    }

    consecutiveFailures = 0;
    if (window.Sess && Sess.mode !== 'online' && cfg().supabaseUrl) Sess.patch({ mode: 'online' });

    var data = body && Object.prototype.hasOwnProperty.call(body, 'data') ? body.data : body;
    var mapped = mapDto(data);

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

<<<<<<< HEAD
    var token = window.Sess && Sess.accessToken ? Sess.accessToken : c.supabaseAnonKey;
=======
    var token = window.Sess && Sess.accessToken ? Sess.accessToken : (c.cloudbaseKey || c.supabaseAnonKey);
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
    var url = c.restBase.replace(/\/+$/, '') + '/' + table + '?' + toQuery(query);
    var res = await fetchWithRetry(url, {
      method: 'GET',
      headers: {
<<<<<<< HEAD
        apikey: c.supabaseAnonKey,
=======
        apikey: (c.cloudbaseKey || c.supabaseAnonKey),
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      }
    });

    var body = await res.json().catch(function () { return null; });
    if (!res.ok) {
      throw apiError(body && body.code ? body.code : 'HTTP_' + res.status,
        (body && (body.message || body.hint)) || '查询失败', res.status);
    }

    var mapped = mapDto(body);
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
<<<<<<< HEAD
    realNameStatus:'real_name_status', idCardType:'id_card_type', idCardNo:'id_card_no',
    realNameSubmitAt:'real_name_submit_at', realNameAuditAt:'real_name_audit_at',
    realNameAuditor:'real_name_auditor', realNameRejectReason:'real_name_reject_reason',
=======
    realNameStatus:'verified', idCardType:'id_card_type', idCardNo:'id_card_no',
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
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
<<<<<<< HEAD
    var c=cfg(); var token = window.Sess&&Sess.accessToken ? Sess.accessToken : c.supabaseAnonKey;
    return { apikey:c.supabaseAnonKey, Authorization:'Bearer '+token, 'Content-Type':'application/json', Prefer:'return=representation' };
=======
    var c=cfg(); var token = window.Sess&&Sess.accessToken ? Sess.accessToken : (c.cloudbaseKey || c.supabaseAnonKey);
    return { apikey:(c.cloudbaseKey || c.supabaseAnonKey), Authorization:'Bearer '+token, 'Content-Type':'application/json', Prefer:'return=representation' };
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
  }
  async function restCreate(table, body){
    var c=cfg(); if(!c.restBase) throw apiError('DEGRADED','未配置后端',0);
    var url = c.restBase.replace(/\/+$/,'')+'/'+table;
    var res = await fetchWithRetry(url, { method:'POST', headers:restHeaders(), body: JSON.stringify(toDbDto(body)) });
    var data = await res.json().catch(function(){ return null; });
    if(!res.ok) throw apiError(data&&data.code?data.code:'HTTP_'+res.status, (data&&(data.message||data.hint))||'创建失败', res.status);
    invalidate('rest:'+table);
    return mapDto(Array.isArray(data)?data[0]:data);
  }
  async function restUpdate(table, filters, patch){
    var c=cfg(); if(!c.restBase) throw apiError('DEGRADED','未配置后端',0);
    var url = c.restBase.replace(/\/+$/,'')+'/'+table+'?'+toQuery(Object.assign({},filters||{}));
    var res = await fetchWithRetry(url, { method:'PATCH', headers:restHeaders(), body: JSON.stringify(toDbDto(patch)) });
    var data = await res.json().catch(function(){ return null; });
    if(!res.ok) throw apiError(data&&data.code?data.code:'HTTP_'+res.status, (data&&(data.message||data.hint))||'更新失败', res.status);
    invalidate('rest:'+table);
    return mapDto(Array.isArray(data)?data[0]:data);
  }
  async function restDelete(table, filters){
    var c=cfg(); if(!c.restBase) throw apiError('DEGRADED','未配置后端',0);
    var url = c.restBase.replace(/\/+$/,'')+'/'+table+'?'+toQuery(Object.assign({},filters||{}));
    var res = await fetchWithRetry(url, { method:'DELETE', headers:restHeaders() });
    if(!res.ok){ var data=await res.json().catch(function(){return null;}); throw apiError(data&&data.code?data.code:'HTTP_'+res.status,(data&&(data.message||data.hint))||'删除失败',res.status); }
    invalidate('rest:'+table);
    return { ok:true };
  }
<<<<<<< HEAD
  /* 是否在线模式 */
  function isOnline(){ var c=cfg(); return !!(c.supabaseUrl && c.restBase && window.Sess && Sess.mode!=='degraded'); }

  /* ============ PostgREST RPC 调用 ============ */
  async function rpc(fn, params){
    var c=cfg(); if(!c.restBase) throw apiError('DEGRADED','未配置后端',0);
    var url = c.restBase.replace(/\/+$/,'')+'/rpc/'+fn;
    var token = window.Sess&&Sess.accessToken ? Sess.accessToken : c.supabaseAnonKey;
    var res = await fetchWithRetry(url, {
      method:'POST',
      headers:{ apikey:c.supabaseAnonKey, Authorization:'Bearer '+token, 'Content-Type':'application/json' },
      body: JSON.stringify(params||{})
    });
    var data = await res.json().catch(function(){ return null; });
    if(!res.ok) throw apiError(data&&data.code?data.code:'HTTP_'+res.status, (data&&(data.message||data.hint))||'RPC调用失败', res.status);
    return mapDto(data);
  }

  /* ============ 多设备会话管理 ============ */
  /* 拉取当前用户的活跃会话列表（多设备登录记录） */
  function sessions(){
    return rest('sessions', {
      select:'id,user_id,expires_at,revoked,ip,user_agent,created_at,last_used_at',
      filters:{ revoked:'eq.false' },
      order:'created_at.desc', noCache:true
    });
  }
  /* 吊销会话：sessionId 省略则吊销该用户全部其他会话（踢出其他设备） */
  function revokeSession(sessionId){
    if(!window.Sess || !Sess.user) throw apiError('UNAUTHORIZED','请先登录',401);
    var params = { p_user: Sess.user.id };
    if(sessionId) params.p_session_id = sessionId;
    return rpc('revoke_session', params);
  }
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
=======
  /* 是否在线模式（腾讯云 apiBase 或 Supabase supabaseUrl 任一生效即可） */
  function isOnline(){ var c=cfg(); return !!((c.apiBase || c.supabaseUrl) && c.restBase && window.Sess && Sess.mode!=='degraded'); }
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)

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

<<<<<<< HEAD
=======
  function changePassword(oldPassword, newPassword) {
    return request({ path: '/api/auth/change-password', method: 'POST', body: { oldPassword: oldPassword, newPassword: newPassword } });
  }

  /* ============ 后台实名审核 ============ */
  function adminRealNameList(params) {
    var qs = [];
    if (params && params.page) qs.push('page=' + params.page);
    if (params && params.pageSize) qs.push('pageSize=' + params.pageSize);
    if (params && params.status) qs.push('status=' + encodeURIComponent(params.status));
    if (params && params.kw) qs.push('kw=' + encodeURIComponent(params.kw));
    return request({ path: '/api/admin/realname-list' + (qs.length ? '?' + qs.join('&') : ''), method: 'GET' });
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

>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
  function health() {
    return request({ path: '/api/health', auth: false, cache: false, timeout: 5000 });
  }

  async function me() {
    if (!window.Sess || !Sess.user) throw apiError('UNAUTHORIZED', '请先登录', 401);
    var profiles = await rest('profiles', {
<<<<<<< HEAD
      select: 'id,name,sid,class_name,phone,college_id,verified,role,banned,credit,bio,avatar_url,created_at,nickname,real_name_status,real_name_submit_at,real_name_audit_at,real_name_reject_reason,id_card_type',
=======
      select: 'id,name,sid,class_name,phone,college_id,verified,role,banned,credit,bio,avatar_url,created_at',
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
      filters: { id: 'eq.' + Sess.user.id },
      noCache: true
    });
    var profile = Array.isArray(profiles) ? profiles[0] : profiles;
    if (!profile) throw apiError('NOT_FOUND', '用户不存在', 404);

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

  return {
    request: request,
    rest: rest,
    restCreate: restCreate,
    restUpdate: restUpdate,
    restDelete: restDelete,
    toDbDto: toDbDto,
    isOnline: isOnline,
    login: login,
    register: register,
    logout: logout,
<<<<<<< HEAD
    health: health,
    me: me,
    rpc: rpc,
    sessions: sessions,
    revokeSession: revokeSession,
    checkSessionRevoked: checkSessionRevoked,
=======
    changePassword: changePassword,
    adminRealNameList: adminRealNameList,
    adminRealNameDetail: adminRealNameDetail,
    adminRealNameApprove: adminRealNameApprove,
    adminRealNameReject: adminRealNameReject,
    health: health,
    me: me,
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
    invalidate: invalidate,
    mapDto: mapDto,
    apiError: apiError,
    ROUTES: ROUTES
  };
})();