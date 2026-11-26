/* app.js —— 前台主应用：注册路由并启动
 * 浏览类页面（论坛/委托/闲置/用户主页/搜索）访客可直接浏览；
 * 写操作与「我的」相关页需登录，登录后自动跳回原目标页。
 */
(function(){
  const cur = ()=>S.Auth.current();

  // 需要登录：未登录跳登录页，并记录目标
  function requireLogin(fn){ return (ctx)=>{ const u=cur(); if(!u){ sessionStorage.setItem('after_login', location.hash.slice(1)||'/forum'); return AuthPage.login(); } return fn(ctx); }; }

  // 根路径：默认进入论坛
  Router.on('/', ()=>{ if(cur()){ Router.go('/forum'); return ''; } Router.go('/forum'); return Components.loadingState(); });
  Router.on('/login', ()=>AuthPage.login());
  Router.on('/register', ()=>AuthPage.register());

  // 论坛（浏览公开 / 写需登录）
  Router.on('/forum', ForumPage.list);
  Router.on('/forum/kw/:kw', ForumPage.list);
  Router.on('/forum/tag/:tag', ForumPage.list);
  Router.on('/forum/college/:college', ForumPage.list);
  Router.on('/forum/sort/:sort', ForumPage.list);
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
  Router.on('/mine/about', requireLogin(MinePage.about));

  // 他人主页、通知、搜索
  Router.on('/user/:id', MinePage.user);
  Router.on('/notifications', requireLogin(MinePage.notifications));
  Router.on('/search/:kw', MinePage.search);
  Router.on('/search', MinePage.search);

  Router.on('/404', ()=>'<div class="empty"><span class="ic">🚫</span>页面不存在</div>');

  Router.start();
})();