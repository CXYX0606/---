/* app.js —— 前台主应用：bootstrap → 注册路由 → 启动 → 降级横幅 + 未读轮询
 * 浏览类页面（论坛/委托/闲置/用户主页/搜索）访客可直接浏览；
 * 写操作与「我的」相关页需登录，登录后自动跳回原目标页。
 */
(function(){
  const cur = ()=>S.Auth.current();

  // 需要登录：未登录跳登录页，并记录目标
  function requireLogin(fn){ return (ctx)=>{ const u=cur(); if(!u){ sessionStorage.setItem('after_login', location.hash.slice(1)||'/forum'); return AuthPage.login(); } return fn(ctx); }; }

  /* ============ 网络健康、降级横幅与诊断 ============
   * 判定原则（弱网 / 旧内核不误报）：
   * 1) 单次失败不提示：连续 N 次失败且持续超过 X 秒才显示横幅（config.js 可调）；
   * 2) 文案按原因区分：超时 / 离线 / 被拦截或跨域 / 无法到达 / 服务端异常；
   * 3) 任一请求成功即自动隐藏，并在后台继续重试，无需刷新页面；
   * 4) 横幅可展开诊断（目标域名、HTTP 状态、错误名、耗时、浏览器能力），也可手动重试。
   */
  var NET = { failures:0, firstFailAt:0, shown:false, graceTimer:null, retryTimer:null, retryStep:0, last:null };

  function netCfg(){
    const c = window.CAMPUSHUB_CONFIG||{};
    return {
      failures: Number(c.bannerFailures)||2,
      graceMs: Number(c.bannerGraceMs)||8000,
      backoff: (c.healthRetryBackoff && c.healthRetryBackoff.length) ? c.healthRetryBackoff : [4000,8000,15000,30000,60000]
    };
  }
  function apiDiag(){ try{ return (window.API && API.diagnostics) ? API.diagnostics() : null; }catch(e){ return null; } }
  function diagLast(){ const d=apiDiag(); return d && d.last ? d.last : null; }
  function originText(){ try{ return location.origin; }catch(e){ return ''; } }
  function uaText(){ try{ return navigator.userAgent||''; }catch(e){ return ''; } }
  function timeText(ts){ try{ return new Date(ts||Date.now()).toLocaleString(); }catch(e){ return ''; } }
  function mark(v){ return (v===undefined||v===null) ? '?' : (v ? '✓' : '✗'); }

  function bannerTextFor(diag, status){
    const kind = diag && diag.kind;
    if(kind==='timeout') return '云端响应较慢（请求超时）：先显示本机缓存，网络好转后会自动同步';
    if(kind==='offline') return '当前设备没有联网：先显示本机缓存，联网后会自动同步';
    if(kind==='blocked') return '云端请求被浏览器拦截（跨域限制或拦截插件）：先显示本机缓存，可点「查看原因」排查';
    if(kind==='unsupported') return '当前浏览器缺少必要的网络接口：先显示本机缓存';
    if(kind==='http' || status) return '云端服务暂时异常（HTTP ' + (status || (diag && diag.status) || '?') + '）：先显示本机缓存，正在自动重试';
    return '暂时连不上云端（网络或浏览器拦截）：先显示本机缓存，正在自动重试';
  }

  function detailText(){
    const diag = diagLast() || {};
    const caps = (apiDiag()||{}).caps || {};
    return [
      '目标域名：' + (diag.host || '未记录'),
      '请求地址：' + (diag.url || '未记录'),
      '失败原因：' + (diag.reason || '未知') + (diag.kind ? '（'+diag.kind+'）' : ''),
      'HTTP 状态：' + (diag.status || 0) + '　错误名：' + (diag.errorName || '-'),
      '耗时：' + (diag.elapsed===undefined||diag.elapsed===null ? '-' : diag.elapsed+' ms') + '　发生时间：' + timeText(diag.at),
      '可达性探测：' + (diag.probe===true ? '主机可达（跨域/拦截层失败）' : diag.probe===false ? '未拿到响应（请求没有出去）' : '未执行'),
      '页面来源：' + originText(),
      '浏览器能力：fetch=' + mark(caps.fetch) + '  XHR=' + mark(caps.xhr) + '  AbortController=' + mark(caps.abortController),
      'UA：' + uaText()
    ].join('\n');
  }

  /* 横幅：一个 div + 汇总文案 + 「重试」「查看原因」按钮 + 可展开的诊断块 */
  function ensureBanner(){
    let bar = document.querySelector('[data-degraded-banner]');
    if(bar) return bar;
    const app = document.getElementById('app'); if(!app || !app.parentNode) return null;
    bar = document.createElement('div');
    bar.setAttribute('data-degraded-banner','1');
    bar.className='card';
    bar.style.cssText='background:#fff7e0;border:1px solid #ffe0b3;color:#8a6413;padding:10px 12px;margin:8px 12px;font-size:12px;border-radius:12px;line-height:1.5;cursor:pointer;';
    bar.innerHTML = '<div data-net-summary></div>'
      + '<div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap">'
      +   '<button type="button" data-net-retry style="border:1px solid #e7c98a;background:#fff;color:#8a6413;border-radius:999px;padding:3px 10px;font-size:12px;">重试</button>'
      +   '<button type="button" data-net-toggle style="border:1px solid #e7c98a;background:#fff;color:#8a6413;border-radius:999px;padding:3px 10px;font-size:12px;">查看原因</button>'
      + '</div>'
      + '<pre data-net-detail hidden style="white-space:pre-wrap;word-break:break-all;margin:8px 0 0;font-size:11px;color:#6b5310;background:#fffdf5;border-radius:8px;padding:8px;max-height:220px;overflow:auto;"></pre>';
    bar.addEventListener('click', function(ev){
      const t = ev.target;
      const hit = function(sel){ return t && t.closest ? t.closest(sel) : null; };
      if(hit('[data-net-retry]')){ ev.preventDefault(); retryNow(); return; }
      if(hit('[data-net-toggle]')){ ev.preventDefault(); toggleDetail(); return; }
      if(hit('[data-net-detail]')) return;
      toggleDetail();
    });
    app.parentNode.insertBefore(bar, app);
    return bar;
  }

  function showDegradedBanner(text, opts){
    opts = opts || {};
    const bar = ensureBanner(); if(!bar) return;
    const summary = bar.querySelector('[data-net-summary]');
    if(summary) summary.textContent = text;
    bar.setAttribute('data-net-kind', opts.kind || (diagLast() && diagLast().kind) || 'unknown');
    const detail = bar.querySelector('[data-net-detail]');
    if(detail && !detail.hidden) detail.textContent = detailText();
    const actions = bar.querySelectorAll('[data-net-retry],[data-net-toggle]');
    for(let i=0;i<actions.length;i++) actions[i].style.display = (opts.retry===false) ? 'none' : '';
    NET.shown = true;
  }
  function removeDegradedBanner(){
    const bar = document.querySelector('[data-degraded-banner]');
    /* 离线模式（未配置后端）的常驻提示不随网络恢复移除 */
    if(bar && bar.getAttribute('data-net-kind')!=='offline-mode') bar.remove();
    NET.shown = false;
  }
  function toggleDetail(){
    const bar = document.querySelector('[data-degraded-banner]'); if(!bar) return;
    const detail = bar.querySelector('[data-net-detail]'); if(!detail) return;
    if(detail.hidden){ detail.textContent = detailText(); detail.hidden = false; }
    else detail.hidden = true;
  }

  async function retryNow(){
    const bar = document.querySelector('[data-degraded-banner]');
    const summary = bar && bar.querySelector('[data-net-summary]');
    if(summary) summary.textContent = '正在重试…';
    try{
      if(window.API) await API.health();
      noteNetSuccess();
      if(window.Store && Store.syncFromCloud){
        const st = await Store.syncFromCloud();
        /* 后台刷新统一走 Router.refresh()：用户正在填表时跳过重绘，避免清空未提交输入 */
        if(st && st.ok && window.Router) Router.refresh();
      }
    }catch(e){
      noteNetFailure('manual', e);
    }
  }

  function armGrace(){
    clearTimeout(NET.graceTimer);
    NET.graceTimer = setTimeout(function(){
      if(NET.failures>0 && !NET.shown && NET.failures >= netCfg().failures){
        showDegradedBanner(bannerTextFor(diagLast()||NET.last));
      }
    }, netCfg().graceMs);
  }

  function noteNetFailure(source, err){
    NET.failures += 1;
    if(!NET.firstFailAt){ NET.firstFailAt = Date.now(); armGrace(); }
    const diag = diagLast() || NET.last;
    NET.last = diag;
    const conf = netCfg();
    /* 连续失败达到 N 次且持续超过 X 秒才提示；已显示的横幅只刷新文案，不叠加 */
    if(NET.shown || (NET.failures >= conf.failures && (Date.now()-NET.firstFailAt) >= conf.graceMs)){
      showDegradedBanner(bannerTextFor(diag, err && err.status));
    }
    /* 只要还在失败就保持一个后台探测（4s 起退避），既加快判定也加快恢复 */
    if(!NET.retryTimer) scheduleHealthRetry();
  }

  function noteNetSuccess(){
    const wasFailing = NET.failures>0 || NET.shown;
    NET.failures = 0; NET.firstFailAt = 0; NET.retryStep = 0; NET.last = null;
    clearTimeout(NET.graceTimer);
    if(NET.retryTimer){ clearTimeout(NET.retryTimer); NET.retryTimer = null; }
    if(wasFailing) removeDegradedBanner();
  }

  /* 后台自愈：健康检查失败后按指数退避重试；横幅在显示期间最多 10s 重试一次 */
  function scheduleHealthRetry(){
    if(NET.retryTimer || !window.API) return;
    const backoff = netCfg().backoff;
    let delay = backoff[Math.min(NET.retryStep, backoff.length-1)];
    NET.retryStep += 1;
    if(NET.shown) delay = Math.min(delay, 10000);
    NET.retryTimer = setTimeout(async function(){
      NET.retryTimer = null;
      if(!window.API) return;
      try{
        await API.health();
        noteNetSuccess();
        if(window.Store && Store.syncFromCloud){
          Store.syncFromCloud().then(function(){ if(window.Router) Router.refresh(); }).catch(function(){});
        }
      }catch(e){
        noteNetFailure('health-retry', e);
        scheduleHealthRetry();
      }
    }, delay);
  }

  /* 系统网络恢复事件：立即重试一次，不用等退避 */
  window.addEventListener('online', function(){ if(NET.failures>0 && window.API) retryNow(); });

  /* 手动诊断入口：控制台执行 CampusHubDiag() 可拿到最近失败明细 */
  window.CampusHubDiag = function(){
    const diag = apiDiag() || {};
    const report = {
      时间: timeText(), 页面: originText(), UA: uaText(),
      横幅是否显示: NET.shown, 连续失败次数: NET.failures,
      最近失败: diag.last || null, 历史: diag.history || [], 能力: diag.caps || null
    };
    try{ console.log('[CampusHubDiag]', report); }catch(e){}
    return report;
  };

  /* ============ bootstrap：健康检查 + 会话恢复 + 降级横幅 ============ */
  async function bootstrap(){
    const cfg = window.CAMPUSHUB_CONFIG||{};
    /* 降级横幅：仅在"配了后端却连不上"时提示；演示模式/纯离线不打扰 */
    if(!cfg.backend){
      if(!cfg.demo) showDegradedBanner('离线模式 · 数据仅存本机，不跨设备共享（填写 js/config.js 可启用在线多用户共享）', {kind:'offline-mode', retry:false});
    }else{
      /* 在线模式：健康检查只做提示，不用它切换只读模式；失败在后台重试，不阻塞首屏。 */
      if(window.Sess && Sess.mode==='degraded') Sess.patch({mode:'online'});
      const staleBanner=document.querySelector('[data-degraded-banner]');
      if(staleBanner) staleBanner.remove();
      try{
        if(window.API) await API.health();
        noteNetSuccess();
      }catch(e){
        console.warn('[health] 健康检查未通过，转入后台自动重试', e&&e.message);
        noteNetFailure('health', e);
        scheduleHealthRetry();
      }
      /* 会话恢复 + 多设备互通：从云端全量同步该用户个人数据，使本机数据与云端一致 */
      if(window.Sess && Sess.isLogin() && Sess.user){
        /* 旧版本地种子账号已清理：本机缓存的会话用户不存在时直接退出，避免展示失效数据 */
        if(!Store.find('users', Sess.user.id)){
          console.warn('[session] 本地会话账号已失效，清除会话');
          try{ Sess.clear(); Store.clearSession(); }catch(e){}
          if(window.Router) Router.render();
        }
      }
      if(window.Sess && Sess.isLogin() && Sess.user){
        /* 先检查本机是否已被其他设备踢出，是则强制登出，不再同步 */
        await checkKicked();
        if(window.Sess && Sess.isLogin() && Sess.user){
          if(window.Store && Store.syncUserData){
            /* 全量同步个人数据（通知/收藏/关注/钱包/我的帖子委托闲置等），完成后重渲染 */
            Store.syncUserData(Sess.user.id).then(function(){ if(window.Router) Router.refresh(); }).catch(function(e){ console.warn('[session]用户数据同步失败', e&&e.message); });
          } else if(!Store.find('users', Sess.user.id) && window.API){
            /* 降级：无 syncUserData 时仅拉 me */
            try{ const profile = await API.me(); if(profile){ if(window.S) S.Auth._upsert&&S.Auth._upsert(profile); } }catch(e){ /* 忽略 */ }
          }
        }
      }
      /* 云端数据同步：拉帖子填充本地 Store，实现多用户共享；失败只累计次数，不立即改文案 */
      try{
        if(window.Store && Store.syncFromCloud){
          const st = await Store.syncFromCloud();
          if(st && st.ok) noteNetSuccess();
          else if(st && !st.offline) noteNetFailure('sync', null);
          if(window.Router) Router.refresh();
        }
      }catch(e){ console.warn('[syncFromCloud]', e); noteNetFailure('sync', e); }
      /* 校园区域以服务端配置为准；登录后拉取课表与推荐，保证多设备一致 */
      try{
        if(window.Campus){
          await Campus.refreshAreas();
          if(window.Sess && Sess.isLogin() && Sess.user) await Campus.ensureSchedule(true);
          if(window.Router) Router.refresh();
        }
      }catch(e){ console.warn('[campus]', e); }
    }
  }

  /* ============ 被踢出检测：本机会话被其他设备吊销时强制登出 ============ */
  let _kickedChecking = false;
  async function checkKicked(){
    if(_kickedChecking) return;
    if(!window.Sess || !Sess.isLogin() || !window.API || !API.checkSessionRevoked) return;
    _kickedChecking = true;
    try{
      const revoked = await API.checkSessionRevoked();
      if(revoked){
        console.warn('[session] 本机会话已被其他设备踢出，强制登出');
        if(window.S) S.Auth.logout();
        if(window.U) U.toast('你的账号在其他设备登录，本机已退出');
        if(window.Router) Router.go('/login');
      }
    }catch(e){ /* 忽略，避免误登出 */ }
    finally{ _kickedChecking = false; }
  }

  /* ============ 未读轮询 + 增量数据同步：页面可见时每 30s 轮询，每 2min 全量同步 ============ */
  let _pollTimer=null, _lastSyncAt=0;
  const SYNC_INTERVAL = 2*60*1000; /* 多设备互通：每 2 分钟从云端同步一次该用户数据 */
  function startUnreadPolling(){
    if(_pollTimer) return;
    const tick=()=>{
      if(document.hidden) return;
      const u=cur(); if(!u) return;
      /* 被踢出检测：每次轮询检查本机会话是否被其他设备吊销 */
      checkKicked();
      try{
        const c=S.Notif.unreadCount(u.id);
        if(window.Sess) Sess.patch({unreadCount:c});
        const dot=document.querySelector('#bell .dot');
        if(dot){ dot.textContent = c>99?'99+':c; if(!c) dot.remove(); }
        else if(c){ const bell=document.getElementById('bell'); if(bell){ const d=document.createElement('span'); d.className='dot'; d.textContent=c>99?'99+':c; bell.appendChild(d); } }
      }catch(e){ /* ignore */ }
      /* 多设备互通：节流全量同步该用户数据，使本机数据与云端/其他设备保持一致 */
      const nowTs=Date.now();
      if(nowTs - _lastSyncAt >= SYNC_INTERVAL){
        _lastSyncAt = nowTs;
        if(window.Store && Store.syncUserData){
          Store.syncUserData(u.id).then(function(){ if(window.Router) Router.refresh(); }).catch(function(e){ console.warn('[poll]数据同步失败', e&&e.message); });
        }
        /* 课表 / 推荐同样定期刷新，其他设备修改后本机可自动看到 */
        if(window.Campus && Campus.ensureSchedule){
          Campus.ensureSchedule(true).then(function(){ if(window.Router) Router.refresh(); }).catch(function(){});
        }
      }
    };
    _pollTimer=setInterval(tick, (window.CAMPUSHUB_CONFIG&&CAMPUSHUB_CONFIG.pollInterval)||30000);
    document.addEventListener('visibilitychange', ()=>{ if(!document.hidden){ _lastSyncAt=0; tick(); } /* 切回前台立即同步一次 */ });
  }

  /* ============ 云端定时同步：正常每 4s；失败后退避到 20s，避免弱网下连环失败 ============ */
  let _cloudSyncTimer=null, _cloudNextAt=0;
  function startCloudSync(){
    if(_cloudSyncTimer) return;
    if(!(window.API && API.isOnline())) return;
    const tick=async ()=>{
      if(document.hidden) return;
      if(Date.now() < _cloudNextAt) return;
      try{
        if(window.Store && Store.syncFromCloud){
          const stats = await Store.syncFromCloud();
          if(stats && stats.ok){ noteNetSuccess(); _cloudNextAt = Date.now()+4000; }
          else { if(stats && !stats.offline) noteNetFailure('sync', null); _cloudNextAt = Date.now()+20000; }
          if(stats && (stats.newPosts||stats.newComms||stats.newGoods||stats.newComments) && window.Router){
            Router.refresh();
          }
        }
      }catch(e){ noteNetFailure('sync', e); _cloudNextAt = Date.now()+20000; }
    };
    _cloudSyncTimer=setInterval(tick, 4000);
    document.addEventListener('visibilitychange', ()=>{ if(!document.hidden){ _cloudNextAt=0; tick(); } });
  }

  // 根路径：默认进入论坛
  Router.on('/', ()=>{ if(cur()){ Router.go('/forum'); return ''; } Router.go('/forum'); return Components.loadingState(); });
  Router.on('/login', ()=>AuthPage.login());
  Router.on('/login/reset', ()=>AuthPage.reset());
  Router.on('/register', ()=>AuthPage.register());

  // 论坛（浏览公开 / 写需登录）
  Router.on('/forum', ForumPage.list);
  Router.on('/forum/kw/:kw', ForumPage.list);
  Router.on('/forum/tag/:tag', ForumPage.list);
  Router.on('/forum/sort/:sort', ForumPage.list);
  Router.on('/forum/notices', ForumPage.notices);
  Router.on('/forum/notices/college/:college', ForumPage.notices);
  Router.on('/forum/college/:college/sort/:sort', ForumPage.collegeHome);
  Router.on('/forum/college/:college', ForumPage.collegeHome);
  Router.on('/forum/new', requireLogin(ForumPage.newPost));
  Router.on('/forum/:id', ForumPage.detail);            // 放在 /forum/new 之后

  // 委托
  Router.on('/commission', CommPage.list);
  Router.on('/commission/kw/:kw', CommPage.list);
  Router.on('/commission/cat/:cat', CommPage.list);
  Router.on('/commission/status/:status', CommPage.list);
  Router.on('/commission/sort/:sort', CommPage.list);
  Router.on('/commission/new', requireLogin(CommPage.newComm));
  Router.on('/commission/:id', CommPage.detail);

  // 闲置
  Router.on('/goods', GoodsPage.list);
  Router.on('/goods/kw/:kw', GoodsPage.list);
  Router.on('/goods/cat/:cat', GoodsPage.list);
  Router.on('/goods/quality/:quality', GoodsPage.list);
  Router.on('/goods/sort/:sort', GoodsPage.list);
  Router.on('/goods/new', requireLogin(GoodsPage.newGoods));
  Router.on('/goods/:id', GoodsPage.detail);

  // 我的（全部需登录）
  Router.on('/mine', requireLogin(MinePage.mine));
  Router.on('/mine/profile', requireLogin(MinePage.profile));
  Router.on('/mine/password', requireLogin(MinePage.password));
  Router.on('/mine/verify', requireLogin(MinePage.verify));
  Router.on('/mine/follows', requireLogin(MinePage.follows));
  Router.on('/mine/fans', requireLogin(MinePage.fans));
  Router.on('/mine/likes', requireLogin(MinePage.likes));
  Router.on('/mine/discuss', requireLogin(MinePage.discuss));
  Router.on('/mine/collect', requireLogin(MinePage.collect));
  Router.on('/mine/commission', requireLogin(MinePage.myCommission));
  Router.on('/mine/commission/:tab', requireLogin(MinePage.myCommission));
  Router.on('/mine/goods', requireLogin(MinePage.myGoods));
  Router.on('/mine/goods/:tab', requireLogin(MinePage.myGoods));
  Router.on('/mine/wallet', requireLogin(MinePage.wallet));
  Router.on('/mine/credit', requireLogin(MinePage.credit));
  Router.on('/mine/schedule', requireLogin(SchedulePage.schedule));
  Router.on('/mine/about', requireLogin(MinePage.about));

  // 他人主页、私信、通知、搜索
  Router.on('/user/:id', MinePage.user);
  Router.on('/dm/:id', requireLogin(DMPage.chat));
  Router.on('/notifications', requireLogin(MinePage.notifications));
  Router.on('/search/:kw', MinePage.search);
  Router.on('/search', MinePage.search);

  Router.on('/404', ()=>'<div class="empty"><span class="ic">🚫</span>页面不存在</div>');

  /* 启动：Router 立即启动（不阻塞），bootstrap 异步并行，轮询随后 */
  try{ U.initInputCompat(); }catch(e){ console.error('[inputCompat]', e); }
  try{ U.initDragScroll(); }catch(e){ console.error('[dragScroll]', e); }
  Router.start();
  try{ bootstrap(); }catch(e){ console.error('[bootstrap]', e); }
  try{ startUnreadPolling(); }catch(e){ console.error('[poll]', e); }
  try{ startCloudSync(); }catch(e){ console.error('[cloudSync]', e); }
})();