/* config.js —— 前端环境配置（仅含可公开信息，严禁放 service_role / AI Key）
 * 填写方式：
 *   - 腾讯云后端：把 txcApiBase 替换为腾讯云后端域名（如 https://campushub.example.com/api）
 *   - CloudBase 托管 PostgREST 数据直连：填 cloudbaseUrl / cloudbaseKey
 *   - 未填写时 apiBase 为空，前端自动进入只读降级模式，不会白屏
 */
(function () {
  var PROJECT = {
    dev: {
      // CloudBase 托管 PostgREST 基址（可选；一般留空，由 txc-backend 统一访问数据库）
      cloudbaseUrl: '',
      cloudbaseKey: '',
      // 腾讯云自建后端基址（主路径；带 /api 后缀）
      txcApiBase: 'https://campushub-backend-363011-11-1555753050.sh.run.tcloudbase.com/api'
    },
    prod: {
      // CloudBase 托管 PostgREST 基址（可选；一般留空）
      cloudbaseUrl: '',
      cloudbaseKey: '',
      // 腾讯云自建后端基址（线上域名，带 /api 后缀）
      txcApiBase: 'https://campushub-backend-363011-11-1555753050.sh.run.tcloudbase.com/api'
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

  // CloudBase 托管基址（可选）
  var cloudbaseUrl = (override.cloudbaseUrl || picked.cloudbaseUrl || '').replace(/\/+$/, '');
  var cloudbaseKey = override.cloudbaseKey || picked.cloudbaseKey || '';
  // 腾讯云自建后端基址（主路径）
  var txcApiBase = (override.txcApiBase || override.apiBase || picked.txcApiBase || '').replace(/\/+$/, '');

  /* 演示模式（默认关闭）：开启后只用本地演示数据，零网络请求。
   * 演示/答辩当天最稳：不依赖后端是否启动、不出现"服务不可用"降级横幅、登录与发帖全部本地即时完成。
   * 需要切回真实后端联调时保持默认即可；要回到纯本地演示，在加载 config.js 之前设置
   * window.__CAMPUSHUB_OVERRIDE__ = { demo: true }，或把下面的 false 改成 true。 */
  var demo = override.demo !== undefined ? !!override.demo : false;
  if (demo) {
    cloudbaseUrl = ''; cloudbaseKey = '';
    txcApiBase = '';
  }

  // CloudBase 派生基址（PostgREST 规范端点：/v1/rdb/rest/<table>）
  var cloudbaseRestBase = cloudbaseUrl ? cloudbaseUrl + '/v1/rdb/rest' : '';

  // 最终生效基址：cloudbase > txc
  var apiBase = cloudbaseRestBase || txcApiBase;
  var restBase = override.restBase || (cloudbaseRestBase || txcApiBase);
  var authBase = override.authBase || (txcApiBase ? txcApiBase + '/auth' : '');

  window.CAMPUSHUB_CONFIG = {
    version: 'p0-demo',
    env: env,
    // 演示模式：仅本地数据
    demo: demo,
    // CloudBase 托管基址（可选）
    cloudbaseUrl: cloudbaseUrl,
    cloudbaseKey: cloudbaseKey,
    cloudbaseRestBase: cloudbaseRestBase,
    // 腾讯云后端基址（主路径）
    txcApiBase: txcApiBase,
    apiBase: apiBase,
    restBase: restBase,
    authBase: authBase,
    // 后端模式标识：cloudbase=CloudBase 托管，txc=腾讯云自建，空=降级
    backend: cloudbaseUrl ? 'cloudbase' : (txcApiBase ? 'txc' : ''),
    features: Object.assign({ write: true, ai: true, upload: true, invite: false }, override.features || {}),
    pollInterval: 30000,
    cacheTTL: { list: 60, detail: 120, dict: 86400 },
    /* 网络超时与重试（移动端弱网可调大；横幅判定见 banner* 两项）
     * requestTimeout：普通接口单次超时
     * healthTimeout：健康检查单次超时（不重试，失败由 app.js 后台循环接管）
     * retryAttempts：网络层失败时的总尝试次数（含首次），仅用于传输层错误
     * bannerFailures / bannerGraceMs：连续失败 N 次且持续 X 毫秒才显示降级横幅，避免弱网误报
     * healthRetryBackoff：横幅显示前后台自动重试的退避序列（毫秒） */
    requestTimeout: 15000,
    healthTimeout: 8000,
    retryAttempts: 3,
    retryDelay: 500,
    bannerFailures: 2,
    bannerGraceMs: 8000,
    healthRetryBackoff: [4000, 8000, 15000, 30000, 60000]
  };

  /* 允许通过 window.__CAMPUSHUB_OVERRIDE__.net 覆盖上面的网络参数（现场排障用） */
  if (override.net && typeof override.net === 'object') {
    Object.assign(window.CAMPUSHUB_CONFIG, override.net);
  }

  if (!apiBase) {
    if (demo) console.log('[CampusHub] 演示模式：本地演示数据，零网络请求（改 config.js 中 demo 可切换后端）');
    else console.warn('[CampusHub] 未配置 cloudbaseUrl / txcApiBase，当前为只读降级模式（编辑 js/config.js 填入后端地址）');
  } else {
    console.log('[CampusHub] env=' + env + ' backend=' + window.CAMPUSHUB_CONFIG.backend + ' version=' + window.CAMPUSHUB_CONFIG.version);
  }
})();
