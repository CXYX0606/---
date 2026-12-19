/* app.js —— 前台主应用：bootstrap → 注册路由 → 启动 → 降级横幅 + 未读轮询
 * 浏览类页面（论坛/委托/闲置/用户主页/搜索）访客可直接浏览；
 * 写操作与「我的」相关页需登录，登录后自动跳回原目标页。
 */
(function(){
  const cur = ()=>S.Auth.current();

  // 需要登录：未登录跳登录页，并记录目标
  function requireLogin(fn){ return (ctx)=>{ const u=cur(); if(!u){ sessionStorage.setItem('after_login', location.hash.slice(1)||'/forum'); return AuthPage.login(); } return fn(ctx); }; }

  /* ============ bootstrap：健康检查 + 会话恢复 + 降级横幅 ============ */
  async function bootstrap(){
    const cfg = window.CAMPUSHUB_CONFIG||{};
    /* 降级横幅：仅在"配了后端却连不上"时提示；演示模式/纯离线不打扰 */
    if(!cfg.backend){
      if(!cfg.demo) showDegradedBanner('离线模式 · 数据仅存本机，不跨设备共享（填写 js/config.js 可启用在线多用户共享）');
    }else{
      /* 在线模式：健康检查 + 会话校验。
       * 健康检查只做提示，不用它切换只读模式：后端冷启动/瞬时超时如果被误判为 degraded，
       * 会连带跳过 syncFromCloud / syncUserData，页面只剩本机缓存，表现为"服务不可用"。 */
      if(window.Sess && Sess.mode==='degraded') Sess.patch({mode:'online'});
      const staleBanner=document.querySelector('[data-degraded-banner]');
      if(staleBanner) staleBanner.remove();
      try{
        if(window.API) await API.health();
      }catch(e){
        console.warn('[health] 健康检查未通过，等待实际请求重试', e&&e.message);
        showDegradedBanner('暂时无法连接云端：当前只显示本机已缓存内容，恢复网络后会自动同步');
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
            Store.syncUserData(Sess.user.id).then(function(){ if(window.Router) Router.render(); }).catch(function(e){ console.warn('[session]用户数据同步失败', e&&e.message); });
          } else if(!Store.find('users', Sess.user.id) && window.API){
            /* 降级：无 syncUserData 时仅拉 me */
            try{ const profile = await API.me(); if(profile){ if(window.S) S.Auth._upsert&&S.Auth._upsert(profile); } }catch(e){ /* 忽略 */ }
          }
        }
      }
      /* 云端数据同步：拉帖子填充本地 Store，实现多用户共享 */
      try{
        if(window.Store && Store.syncFromCloud){
          const st = await Store.syncFromCloud();
          if(st && st.ok) removeDegradedBanner();
          else showDegradedBanner('云端数据暂时拉取失败：当前只显示本机已缓存内容，恢复后会自动刷新');
          if(window.Router) Router.render();
        }
      }catch(e){ console.warn('[syncFromCloud]', e); }
      /* 校园区域以服务端配置为准；登录后拉取课表与推荐，保证多设备一致 */
      try{
        if(window.Campus){
          await Campus.refreshAreas();
          if(window.Sess && Sess.isLogin() && Sess.user) await Campus.ensureSchedule(true);
          if(window.Router) Router.render();
        }
      }catch(e){ console.warn('[campus]', e); }
    }
  }
  function showDegradedBanner(text){
    const app=document.getElementById('app'); if(!app) return;
    const old=document.querySelector('[data-degraded-banner]');
    if(old){ old.textContent=text; return; }
    const bar=document.createElement('div');
    bar.setAttribute('data-degraded-banner','1');
    bar.className='card'; bar.style.cssText='background:#fff7e0;border:1px solid #ffe0b3;color:#b07b1a;padding:10px 12px;margin:8px 12px;font-size:12px;border-radius:12px;';
    bar.textContent=text;
    app.parentNode.insertBefore(bar, app);
  }
  function removeDegradedBanner(){ const bar=document.querySelector('[data-degraded-banner]'); if(bar) bar.remove(); }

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
          Store.syncUserData(u.id).then(function(){ if(window.Router) Router.render(); }).catch(function(e){ console.warn('[poll]数据同步失败', e&&e.message); });
        }
        /* 课表 / 推荐同样定期刷新，其他设备修改后本机可自动看到 */
        if(window.Campus && Campus.ensureSchedule){
          Campus.ensureSchedule(true).then(function(){ if(window.Router) Router.render(); }).catch(function(){});
        }
      }
    };
    _pollTimer=setInterval(tick, (window.CAMPUSHUB_CONFIG&&CAMPUSHUB_CONFIG.pollInterval)||30000);
    document.addEventListener('visibilitychange', ()=>{ if(!document.hidden){ _lastSyncAt=0; tick(); } /* 切回前台立即同步一次 */ });
  }

  /* ============ 云端定时同步：每 4s 拉帖子/委托/闲置，有新增才刷新 ============ */
  let _cloudSyncTimer=null;
  function startCloudSync(){
    if(_cloudSyncTimer) return;
    if(!(window.API && API.isOnline())) return;
    const tick=async ()=>{
      if(document.hidden) return;
      try{
        if(window.Store && Store.syncFromCloud){
          const stats = await Store.syncFromCloud();
          if(stats && stats.ok) removeDegradedBanner();
          else if(stats && stats.offline===false) showDegradedBanner('云端数据暂时拉取失败：当前只显示本机已缓存内容，恢复后会自动刷新');
          if(stats && (stats.newPosts||stats.newComms||stats.newGoods||stats.newComments) && window.Router){
            Router.render();
          }
        }
      }catch(e){ /* ignore */ }
    };
    _cloudSyncTimer=setInterval(tick, 4000);
    document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) tick(); });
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