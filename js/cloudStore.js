/* cloudStore.js —— CloudBase / Supabase 托管数据层（独立于 Store/API，不替换现有数据层）
 * 用途：按《联机改造手册》路线 A 接入腾讯云开发 CloudBase，提供帖子多端共享读写。
 * 三路线并存：cloudbase > txc > supabase；本文件只在 backend=cloudbase 或 supabase 时生效。
 * 接口（均返回 Promise）：
 *   CloudStore.read(table?, opts?)   拉取列表，默认表 campus_posts
 *   CloudStore.addPost(post)         写入一条帖子
 *   CloudStore.onRefresh(fn, ms?)    定时刷新，默认 4000ms，返回 stop 函数
 *   CloudStore.isOnline()            是否已配置可用云端
 * 离线兜底：未配置或请求失败时，回退读取 localStorage 的 campushub_db_v4 帖子。
 * 零依赖：仅依赖 fetch + window.CAMPUSHUB_CONFIG。
 */
(function () {
  var CFG = (window.CAMPUSHUB_CONFIG || {});
  var LOCAL_KEY = 'campushub_db_v4';

  function pickEndpoint() {
    // CloudBase 优先（PostgREST 风格端点）
    if (CFG.cloudbaseRestBase && CFG.cloudbaseKey) {
      return { restBase: CFG.cloudbaseRestBase, key: CFG.cloudbaseKey, type: 'cloudbase' };
    }
    // Supabase 回滚（同样是 PostgREST）
    if (CFG.supabaseUrl && CFG.supabaseAnonKey) {
      return { restBase: CFG.supabaseUrl + '/rest/v1', key: CFG.supabaseAnonKey, type: 'supabase' };
    }
    return null;
  }

  function isOnline() {
    return !!pickEndpoint();
  }

  function headers(key) {
    return {
      'Content-Type': 'application/json',

      'Authorization': 'Bearer ' + key
    };
  }

  // 本地兜底：从 localStorage 读帖子
  function readLocalPosts() {
    try {
      var raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return [];
      var db = JSON.parse(raw);
      return Array.isArray(db.posts) ? db.posts : [];
    } catch (e) { return []; }
  }

  // 拉取列表
  // table: 表名，默认 campus_posts
  // opts: { select, order, limit, filters }
  function read(table, opts) {
    table = table || 'campus_posts';
    opts = opts || {};
    var ep = pickEndpoint();
    if (!ep) {
      // 离线兜底
      return Promise.resolve(readLocalPosts());
    }
    var select = opts.select || '*';
    var order = opts.order || 'created_at.desc';
    var limit = opts.limit || 100;
    var qs = ['select=' + encodeURIComponent(select), 'order=' + encodeURIComponent(order), 'limit=' + limit];
    if (opts.filters && typeof opts.filters === 'object') {
      Object.keys(opts.filters).forEach(function (k) {
        // 形如 { status: 'eq.active' } → status=eq.active
        qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(opts.filters[k]));
      });
    }
    var url = ep.restBase + '/' + table + '?' + qs.join('&');
    return fetch(url, { method: 'GET', headers: headers(ep.key) })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .catch(function (err) {
        console.warn('[CloudStore.read] 拉取失败，回退本地:', err.message);
        return readLocalPosts();
      });
  }

  // 写入一条帖子
  // post: { college, author, title, content, ... }
  function addPost(post) {
    var ep = pickEndpoint();
    if (!ep) {
      // 离线兜底：写入本地 Store（若存在）
      return Promise.resolve({ offline: true, local: true, post: post });
    }
    var body = Object.assign({
      created_at: new Date().toISOString()
    }, post);
    var url = ep.restBase + '/campus_posts';
    return fetch(url, { method: 'POST', headers: headers(ep.key), body: JSON.stringify(body) })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        // PostgREST 默认返回空 body，需 Prefer: return=representation 才返回数据；空响应当成功
        return res.text().then(function (t) { return t ? JSON.parse(t) : { ok: true }; });
      })
      .catch(function (err) {
        console.warn('[CloudStore.addPost] 写入失败:', err.message);
        return { offline: true, error: err.message, post: post };
      });
  }

  // 定时刷新
  // fn: 回调，接收拉取到的数组
  // interval: 毫秒，默认 4000
  // 返回 stop 函数
  function onRefresh(fn, interval) {
    interval = interval || 4000;
    if (typeof fn !== 'function') throw new Error('onRefresh 需要回调函数');
    var timer = null;
    var stopped = false;
    function tick() {
      if (stopped) return;
      read().then(fn).catch(function (e) { console.warn('[CloudStore.onRefresh] 轮询失败:', e); });
    }
    tick();
    timer = setInterval(tick, interval);
    return function stop() {
      stopped = true;
      if (timer) { clearInterval(timer); timer = null; }
    };
  }

  window.CloudStore = {
    isOnline: isOnline,
    read: read,
    addPost: addPost,
    onRefresh: onRefresh,
    type: function () { var ep = pickEndpoint(); return ep ? ep.type : ''; }
  };
})();