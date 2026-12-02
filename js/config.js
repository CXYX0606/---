/* config.js —— 前端环境配置（仅含可公开的 anon key，严禁放 service_role / AI Key）
 * 填写方式：把下面的 supabaseUrl 与 supabaseAnonKey 替换为你自己的项目值。
 * 未填写时 apiBase 为空，前端自动进入只读降级模式，不会白屏。
 */
(function () {
  var PROJECT = {
    dev: {
      supabaseUrl: 'https://khgzgdceshssmhjokdea.supabase.co',
      supabaseAnonKey: 'sb_publishable_3GO4NK5Im5nIXKKbOzD2rw_n79cOzpi'
    },
    prod: {
      supabaseUrl: 'https://khgzgdceshssmhjokdea.supabase.co',
      supabaseAnonKey: 'sb_publishable_3GO4NK5Im5nIXKKbOzD2rw_n79cOzpi'
    }
  };

  var host = (location.hostname || '').toLowerCase();
  var env = 'dev';
  if (/\.github\.io$/.test(host) || /\.pages\.dev$/.test(host) || /\.netlify\.app$/.test(host)) {
    env = 'prod';
  } else if (host !== 'localhost' && host !== '127.0.0.1' && host !== '') {
    env = 'prod';
  }

  var override = window.__CAMPUSHUB_OVERRIDE__ || {};
  var picked = PROJECT[env] || PROJECT.dev;

  var supabaseUrl = (override.supabaseUrl || picked.supabaseUrl || '').replace(/\/+$/, '');
  var supabaseAnonKey = override.supabaseAnonKey || picked.supabaseAnonKey || '';
  var functionsBase = override.functionsBase || (supabaseUrl ? supabaseUrl + '/functions/v1' : '');
  var restBase = override.restBase || (supabaseUrl ? supabaseUrl + '/rest/v1' : '');
  var authBase = override.authBase || (supabaseUrl ? supabaseUrl + '/auth/v1' : '');

  window.CAMPUSHUB_CONFIG = {
    version: 'p0',
    env: env,
    supabaseUrl: supabaseUrl,
    supabaseAnonKey: supabaseAnonKey,
    functionsBase: functionsBase,
    restBase: restBase,
    authBase: authBase,
    apiBase: override.apiBase || functionsBase,
    features: Object.assign({ write: true, ai: true, upload: true, invite: false }, override.features || {}),
    pollInterval: 30000,
    cacheTTL: { list: 60, detail: 120, dict: 86400 },
    requestTimeout: 15000
  };

  if (!supabaseUrl) {
    console.warn('[CampusHub] 未配置 supabaseUrl，当前为只读降级模式（编辑 js/config.js 填入项目地址）');
  } else {
    console.log('[CampusHub] env=' + env + ' version=' + window.CAMPUSHUB_CONFIG.version);
  }
})();