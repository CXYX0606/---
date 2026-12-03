/* session.js —— 会话快照（同步可读），持久化到 localStorage，支持多标签同步 */
window.Sess = (function () {
  var KEY = 'campushub_session_v2';
  var LEGACY_KEY = 'campushub_session';
  var TTL_DEFAULT = 60 * 60 * 1000;

  var Sess = {
    user: null,
    accessToken: null,
    refreshToken: null,
    expiresAt: 0,
    unreadCount: 0,
    mode: 'online',
    lastLoginAt: null,
    sessionId: null
  };

  function readRaw() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function apply(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    Sess.user = snapshot.user || null;
    Sess.accessToken = snapshot.accessToken || null;
    Sess.refreshToken = snapshot.refreshToken || null;
    Sess.expiresAt = Number(snapshot.expiresAt) || 0;
    Sess.unreadCount = Number(snapshot.unreadCount) || 0;
    Sess.lastLoginAt = Number(snapshot.lastLoginAt) || null;
    Sess.mode = snapshot.mode || 'online';
    Sess.sessionId = snapshot.sessionId || null;
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        user: Sess.user,
        accessToken: Sess.accessToken,
        refreshToken: Sess.refreshToken,
        expiresAt: Sess.expiresAt,
        unreadCount: Sess.unreadCount,
        lastLoginAt: Sess.lastLoginAt,
        mode: Sess.mode,
        sessionId: Sess.sessionId
      }));
    } catch (e) {
      /* 存储超限时忽略，保持内存态可用 */
    }
  }

  Sess.set = function (data) {
    if (!data) return Sess.clear();
    var expiresIn = Number(data.expiresIn) || 3600;
    Sess.user = data.user || null;
    Sess.accessToken = data.accessToken || null;
    Sess.refreshToken = data.refreshToken || null;
    Sess.expiresAt = data.expiresAt || (Date.now() + expiresIn * 1000 - 30000);
    Sess.lastLoginAt = Date.now();
    Sess.mode = 'online';
    Sess.sessionId = data.sessionId || null;
    persist();
    return Sess;
  };

  Sess.patch = function (patch) {
    if (!patch) return Sess;
    if (patch.user !== undefined) Sess.user = patch.user;
    if (patch.accessToken !== undefined) Sess.accessToken = patch.accessToken;
    if (patch.refreshToken !== undefined) Sess.refreshToken = patch.refreshToken;
    if (patch.expiresAt !== undefined) Sess.expiresAt = Number(patch.expiresAt) || 0;
    if (patch.unreadCount !== undefined) Sess.unreadCount = Number(patch.unreadCount) || 0;
    if (patch.mode !== undefined) Sess.mode = patch.mode;
    if (patch.sessionId !== undefined) Sess.sessionId = patch.sessionId;
    persist();
    return Sess;
  };

  Sess.clear = function () {
    Sess.user = null;
    Sess.accessToken = null;
    Sess.refreshToken = null;
    Sess.expiresAt = 0;
    Sess.unreadCount = 0;
    Sess.lastLoginAt = null;
    Sess.mode = 'online';
    Sess.sessionId = null;
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) { /* ignore */ }
    return Sess;
  };

  Sess.isExpired = function () {
    return !!Sess.expiresAt && Sess.expiresAt <= Date.now();
  };

  Sess.isLogin = function () {
    return !!Sess.user && !!Sess.accessToken;
  };

  Sess.hasLegacy = function () {
    try {
      return !!localStorage.getItem('campushub_db_v1');
    } catch (e) {
      return false;
    }
  };

  /* 拒绝 URL 查询串携带 token（防止令牌经 Referer / 历史记录泄漏） */
  try {
    var params = new URLSearchParams(location.search);
    if (params.has('token')) {
      params.delete('token');
      var next = location.pathname + (params.toString() ? '?' + params.toString() : '') + location.hash;
      history.replaceState(null, '', next);
      console.warn('[CampusHub] 已移除 URL 中的 token 参数');
    }
  } catch (e) { /* ignore */ }

  apply(readRaw());

  window.addEventListener('storage', function (evt) {
    if (evt.key !== KEY) return;
    if (!evt.newValue) {
      apply(null);
      Sess.clear();
      if (location.hash.indexOf('#/login') !== 0) location.hash = '#/login';
      return;
    }
    apply(readRaw());
    if (window.Store && Store.refreshSessionView) {
      try { Store.refreshSessionView(); } catch (e) { /* ignore */ }
    }
  });

  return Sess;
})();