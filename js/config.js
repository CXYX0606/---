/* config.js —— 前端环境配置（仅含可公开的 anon key，严禁放 service_role / AI Key）
 * 填写方式：
 *   - 腾讯云后端：把 txcApiBase 替换为腾讯云后端域名（如 https://campushub.example.com/api）
 *   - 兼容回滚：supabaseUrl 保留作为 Supabase 回滚兜底，txcApiBase 优先生效
 *   - 未填写时 apiBase 为空，前端自动进入只读降级模式，不会白屏
 */
(function () {
  var PROJECT = {
    dev: {
      // CloudBase 托管（最高优先；填了即走 CloudBase PostgREST，无需 txc/supabase）
      cloudbaseUrl: '',
      cloudbaseKey: '',
      // 腾讯云自建后端基址（次优先；留空则降级到 Supabase）
      txcApiBase: 'http://localhost:8080/api',
      // Supabase 兼容字段（最后回滚兜底）
      supabaseUrl: 'https://khgzgdceshssmhjokdea.supabase.co',
      supabaseAnonKey: 'sb_publishable_3GO4NK5Im5nIXKKbOzD2rw_n79cOzpi'
    },
    prod: {
      // CloudBase 托管（最高优先；填了即走 CloudBase PostgREST，无需 txc/supabase）
      cloudbaseUrl: '',
      cloudbaseKey: '',
      // 腾讯云自建后端基址（次优先；留空则降级到 Supabase）
      txcApiBase: '',
      // Supabase 兼容字段（最后回滚兜底）
      supabaseUrl: 'https://khgzgdceshssmhjokdea.supabase.co',
      supabaseAnonKey: 'sb_publishable_3GO4NK5Im5nIXKKbOzD2rw_n79cOzpi'
    }
  };

  var host = (location.hostname || '').toLowerCase();
  var env = 'dev';
  // 环境识别：GitHub Pages / Cloudflare Pages / Netlify / 腾讯云 COS 静态域名
  if (/\.github\.io$/.test(host) || /\.pages\.dev$/.test(host) || /\.netlify\.app$/.test(host) || /\.cos-website\..*\.myqcloud\.com$/.test(host)) {
    env = 'prod';
  } else if (host !== 'localhost' && host !== '127.0.0.1' && host !== '') {
    env = 'prod';
  }

  var override = window.__CAMPUSHUB_OVERRIDE__ || {};
  var picked = PROJECT[env] || PROJECT.dev;

  // CloudBase 托管基址（最高优先）
  var cloudbaseUrl = (override.cloudbaseUrl || picked.cloudbaseUrl || '').replace(/\/+$/, '');
  var cloudbaseKey = override.cloudbaseKey || picked.cloudbaseKey || '';
  // 腾讯云自建后端基址（次优先）
  var txcApiBase = (override.txcApiBase || override.apiBase || picked.txcApiBase || '').replace(/\/+$/, '');
  // Supabase 兼容字段（最后回滚兜底）
  var supabaseUrl = (override.supabaseUrl || picked.supabaseUrl || '').replace(/\/+$/, '');
  var supabaseAnonKey = override.supabaseAnonKey || picked.supabaseAnonKey || '';

  /* 演示模式（默认开启）：只用本地演示数据，零网络请求。
   * 演示/答辩当天最稳：不依赖后端是否启动、不出现"服务不可用"降级横幅、登录与发帖全部本地即时完成。
   * 需要切回真实后端联调时，在 index.html 里加 window.__CAMPUSHUB_OVERRIDE__={demo:false} 即可，
   * 或把下面的 true 改成 false。 */
  var demo = override.demo !== undefined ? !!override.demo : true;
  if (demo) {
    cloudbaseUrl = ''; cloudbaseKey = '';
    txcApiBase = '';
    supabaseUrl = ''; supabaseAnonKey = '';
  }

  // CloudBase 派生基址（PostgREST 规范端点：/v1/rdb/rest/<table>）
  var cloudbaseRestBase = cloudbaseUrl ? cloudbaseUrl + '/v1/rdb/rest' : '';
  // Supabase 派生基址（兼容回滚）
  var functionsBase = override.functionsBase || (supabaseUrl ? supabaseUrl + '/functions/v1' : '');
  var supabaseRestBase = supabaseUrl ? supabaseUrl + '/rest/v1' : '';
  var supabaseAuthBase = supabaseUrl ? supabaseUrl + '/auth/v1' : '';

  // 最终生效基址：cloudbase > txc > supabase
  var apiBase = cloudbaseRestBase || txcApiBase || functionsBase;
  var restBase = override.restBase || (cloudbaseRestBase ? cloudbaseRestBase : (txcApiBase ? txcApiBase : supabaseRestBase));
  var authBase = override.authBase || (cloudbaseUrl ? cloudbaseUrl + '/auth/v1' : (txcApiBase ? txcApiBase + '/auth' : supabaseAuthBase));

  window.CAMPUSHUB_CONFIG = {
    version: 'p0-demo',
    env: env,
    // 演示模式：仅本地数据
    demo: demo,
    // CloudBase 托管基址（最高优先）
    cloudbaseUrl: cloudbaseUrl,
    cloudbaseKey: cloudbaseKey,
    cloudbaseRestBase: cloudbaseRestBase,
    // 腾讯云后端基址（次优先）
    txcApiBase: txcApiBase,
    apiBase: apiBase,
    // Supabase 兼容字段（回滚兜底）
    supabaseUrl: supabaseUrl,
    supabaseAnonKey: supabaseAnonKey,
    functionsBase: functionsBase,
    restBase: restBase,
    authBase: authBase,
    // 后端模式标识：cloudbase=CloudBase托管，txc=腾讯云自建，supabase=Supabase，空=降级
    backend: cloudbaseUrl ? 'cloudbase' : (txcApiBase ? 'txc' : (supabaseUrl ? 'supabase' : '')),
    features: Object.assign({ write: true, ai: true, upload: true, invite: false }, override.features || {}),
    pollInterval: 30000,
    cacheTTL: { list: 60, detail: 120, dict: 86400 },
    requestTimeout: 15000
  };

  if (!apiBase) {
    if (demo) console.log('[CampusHub] 演示模式：本地演示数据，零网络请求（改 config.js 中 demo 可切换后端）');
    else console.warn('[CampusHub] 未配置 cloudbaseUrl / txcApiBase / supabaseUrl，当前为只读降级模式（编辑 js/config.js 填入后端地址）');
  } else {
    console.log('[CampusHub] env=' + env + ' backend=' + window.CAMPUSHUB_CONFIG.backend + ' version=' + window.CAMPUSHUB_CONFIG.version);
  }
})();