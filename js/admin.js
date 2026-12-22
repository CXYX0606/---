/* admin.js —— 后台管理（独立单页，全部数据走云端 /api/admin/*）
 * 功能：鉴权、数据看板、内容审计(含匿名追溯)、用户管理、订单管理、举报处理、实名认证、信用管理、操作留痕。
 * 列表统一服务端分页/筛选；操作成功后重新拉取；加载/错误/空态均有反馈。
 */
window.Admin = (function(){
  const PAGE_SIZE = 20;
  const ACTION_LABELS = {
    ban_user:'禁言/解禁', credit_adjust:'信用调整', handle_report:'处理举报',
    delete_post:'删除帖子', delete_comment:'删除评论', offshelf_goods:'下架闲置',
    offshelf_commission:'下架委托', realname_approve:'实名通过', realname_reject:'实名驳回',
    credit_rule_create:'新增信用规则', credit_rule_update:'更新信用规则', credit_rule_delete:'删除信用规则',
    credit_config_update:'更新信用配置'
  };
  const COMM_STATUS = ['待接单','已接单','进行中','待验收','已完成','已取消','已过期'];
  const GOODS_STATUS = ['在售','已预订','已售出','已下架'];
  const REPORT_TYPES = [['','全部类型'],['post','帖子'],['comment','评论'],['commission','委托'],['goods','闲置']];

  let cur = 'dashboard';
  const state = {
    content: { tab:'posts', kw:'', page:1, pageSize:PAGE_SIZE },
    user: { kw:'', status:'', page:1, pageSize:PAGE_SIZE },
    order: { type:'commission', status:'', kw:'', page:1, pageSize:PAGE_SIZE },
    report: { status:'', type:'', kw:'', page:1, pageSize:PAGE_SIZE },
    realname: { kw:'', status:'', page:1, pageSize:PAGE_SIZE },
    arbitration: { status:'待处理', kw:'', page:1, pageSize:PAGE_SIZE },
    credit: { kw:'', ruleCode:'', page:1, pageSize:PAGE_SIZE },
    audit: { action:'', kw:'', page:1, pageSize:PAGE_SIZE }
  };
  const cache = { content: [], user: [], report: [], credit: null };

  const me = ()=>S.Auth.current();
  const errMsg = (e)=> (e && e.message) || '操作失败，请稍后重试';

  function render(){
    const app=document.getElementById('app'); const u=me();
    if(!u || !u.isAdmin){ app.innerHTML=loginView(); bindLogin(); return; }
    app.innerHTML=layout(u); bindNav(); show(cur);
  }

  function loginView(){
    const online = !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.txcApiBase);
    return `<div class="admin-login">
      <h2 style="text-align:center;margin-bottom:6px">校园帮 · 后台管理</h2>
      <p class="muted" style="text-align:center;margin-bottom:16px">仅管理员可进入</p>
      <div class="card card-pad" style="max-width:360px;margin:0 auto">
        <div class="field"><label>管理员学号</label><input id="ad_sid" placeholder="管理员学号" autocomplete="username"></div>
        <div class="field"><label>密码</label><input id="ad_pwd" type="password" placeholder="密码" autocomplete="current-password" onkeydown="if(event.key==='Enter')document.getElementById('ad_login').click()"></div>
        <button class="btn btn-block" id="ad_login">登录</button>
        <p class="muted mt8" style="text-align:center">${online?'在线模式 · 管理员账号由初始化脚本创建':'未配置后端 · 后台需要云端接口支持'}</p>
        <p class="muted" style="text-align:center;font-size:12px"><a href="index.html">← 返回前台</a></p>
      </div></div>`;
  }
  function bindLogin(){ document.getElementById('ad_login').onclick=async ()=>{
    const sid=document.getElementById('ad_sid').value.trim(), pwd=document.getElementById('ad_pwd').value;
    if(!sid||!pwd){ U.toast('请输入学号和密码'); return; }
    const btn=document.getElementById('ad_login'); btn.classList.add('btn-disable'); btn.textContent='登录中…';
    try{
      const r=await S.Auth.login(sid,pwd);
      if(!r.ok||!r.user||!r.user.isAdmin){ U.toastError('管理员账号或密码错误'); await S.Auth.logout(); btn.classList.remove('btn-disable'); btn.textContent='登录'; return; }
      U.toastSuccess('登录成功'); render();
    }catch(e){
      U.toastError((e&&e.message)||'登录失败');
      btn.classList.remove('btn-disable'); btn.textContent='登录';
    }
  }; }

  function layout(u){
    return `<div class="admin-layout">
      <div class="admin-side">
        <div class="admin-brand">校园帮后台</div>
        <a class="a ${cur==='dashboard'?'active':''}" data-p="dashboard">数据看板</a>
        <a class="a ${cur==='content'?'active':''}" data-p="content">内容审计</a>
        <a class="a ${cur==='user'?'active':''}" data-p="user">用户管理</a>
        <a class="a ${cur==='order'?'active':''}" data-p="order">订单管理</a>
        <a class="a ${cur==='report'?'active':''}" data-p="report">举报处理</a>
        <a class="a ${cur==='realname'?'active':''}" data-p="realname">实名认证</a>
        <a class="a ${cur==='arbitration'?'active':''}" data-p="arbitration">争议仲裁</a>
        <a class="a ${cur==='credit'?'active':''}" data-p="credit">信用管理</a>
        <a class="a ${cur==='audit'?'active':''}" data-p="audit">操作留痕</a>
        <div class="admin-foot">${U.esc(u.name)} · <a onclick="Admin._logout()">退出</a> · <a href="index.html">前台</a></div>
      </div>
      <div class="admin-main" id="ad_main"></div>
    </div>`;
  }
  function bindNav(){ document.querySelectorAll('.admin-side .a').forEach(a=>{
    a.onclick=()=>{ cur=a.dataset.p; document.querySelectorAll('.admin-side .a').forEach(x=>x.classList.remove('active')); a.classList.add('active'); show(cur); };
  }); }

  /* ===== 通用：加载 / 错误 / 空态 / 分页 ===== */
  function loadingView(label){
    return `<div class="card card-pad" style="text-align:center;padding:40px 16px">
      <div class="muted">正在加载${label?(' '+U.esc(label)):''}…</div>
    </div>`;
  }
  function errorView(p, e){
    const status = (e && e.status) || 0;
    let title='加载失败', msg=errMsg(e);
    if(status===401){ title='登录已过期'; msg='请重新登录管理员账号后再继续操作。'; }
    else if(status===403){ title='无权限'; msg='当前账号没有后台管理权限。'; }
    else if(status===0){ title='无法连接后端'; msg='网络异常或后端未配置，请检查后重试。'; }
    else if(status>=500){ title='服务端异常'; msg='后端返回 '+status+'，请稍后重试。'; }
    const relogin = status===401 ? `<button class="btn" onclick="Admin._relogin()">重新登录</button>` : '';
    return `<div class="card card-pad" style="max-width:520px;margin:40px auto;text-align:center">
      <h3 style="margin-bottom:8px">${U.esc(title)}</h3>
      <p class="muted" style="margin-bottom:16px">${U.esc(msg)}</p>
      <div class="row gap8" style="justify-content:center">${relogin}<button class="btn btn-line" onclick="Admin._reload('${p}')">重试</button></div>
    </div>`;
  }
  function emptyRow(cols, text){ return `<tr><td colspan="${cols}" class="muted" style="text-align:center;padding:18px">${U.esc(text||'暂无数据')}</td></tr>`; }
  function pager(total, page, pageSize){
    const size = pageSize || PAGE_SIZE;
    const pages = Math.max(1, Math.ceil((Number(total)||0)/size));
    const p = Math.max(1, Math.min(pages, Number(page)||1));
    return `<div class="row between mt8">
      <button class="btn btn-sm btn-line" ${p<=1?'disabled style="opacity:.5"':''} onclick="Admin._page(-1)">上一页</button>
      <span class="muted">第 ${p} / ${pages} 页 · 共 ${Number(total)||0} 条</span>
      <button class="btn btn-sm btn-line" ${p>=pages?'disabled style="opacity:.5"':''} onclick="Admin._page(1)">下一页</button>
    </div>`;
  }
  function queryBar(inner){ return `<div class="card card-pad"><div class="row gap8" style="flex-wrap:wrap">${inner}</div></div>`; }
  function inputStyle(){ return 'flex:1;min-width:160px;padding:8px 12px;border:1px solid var(--border);border-radius:10px'; }
  function selectStyle(){ return 'padding:8px 12px;border:1px solid var(--border);border-radius:10px'; }
  /* 前台详情入口：后台列表数据来自 /api/admin/*（云端 UUID），前台详情页已支持按云端 id 查找。
   * 用真实 <a target="_blank"> 在新标签页打开，保留当前列表与筛选状态；
   * 部分移动端 WebView 不支持新标签页时会退化为当前页跳转，浏览器返回即可回到后台。 */
  const FRONT_ROUTES = { post:'/forum/', commission:'/commission/', goods:'/goods/', user:'/user/' };
  function frontLink(type, id, text, tip){
    const route = FRONT_ROUTES[type];
    if(!route || !id) return U.esc(text||'');
    return `<a class="admin-link" href="index.html#${route}${encodeURIComponent(id)}" target="_blank" rel="noopener" title="${U.esc(tip||'在新标签页打开前台详情')}">${U.esc(text||'（无标题）')}<span class="admin-link-ic">↗</span></a>`;
  }
  /* 举报目标 → 前台入口：帖子/委托/闲置可直接打开；评论没有独立详情页，只展示内容片段 */
  function reportTarget(r){
    if(r.targetType==='post' || r.targetType==='commission' || r.targetType==='goods')
      return frontLink(r.targetType, r.targetId, r.targetTitle||'打开内容', '在新标签页打开被举报内容');
    if(r.targetType==='user' && r.ownerId)
      return frontLink('user', r.ownerId, r.ownerName||'用户主页', '在新标签页打开该用户主页');
    if(r.targetType==='comment')
      return `${U.esc(r.targetTitle||'已删除')}<span class="muted" style="font-size:11px">（评论无独立详情）</span>`;
    return U.esc(r.targetTitle||'已删除');
  }

  async function show(p){
    cur = p;
    const m = document.getElementById('ad_main'); if(!m) return; m.scrollTop=0;
    m.innerHTML = loadingView(labelOf(p));
    try{
      const data = await fetchView(p);
      m.innerHTML = renderView(p, data);
    }catch(e){
      m.innerHTML = errorView(p, e);
    }
  }
  function labelOf(p){
    return ({dashboard:'数据看板',content:'内容审计',user:'用户管理',order:'订单管理',report:'举报处理',realname:'实名认证',arbitration:'争议仲裁',credit:'信用管理',audit:'操作留痕'})[p]||'';
  }
  async function fetchView(p){
    if(p==='dashboard') return API.adminStats();
    if(p==='content'){
      const st=state.content;
      if(st.tab==='comments') return API.adminComments({ page:st.page, pageSize:st.pageSize, kw:st.kw });
      if(st.tab==='commissions') return API.adminOrders({ type:'commission', page:st.page, pageSize:st.pageSize, kw:st.kw });
      if(st.tab==='goods') return API.adminOrders({ type:'goods', page:st.page, pageSize:st.pageSize, kw:st.kw });
      return API.adminContent({ page:st.page, pageSize:st.pageSize, kw:st.kw });
    }
    if(p==='user'){ const st=state.user; return API.adminUsers({ page:st.page, pageSize:st.pageSize, kw:st.kw, status:st.status }); }
    if(p==='order'){ const st=state.order; return API.adminOrders({ page:st.page, pageSize:st.pageSize, type:st.type, status:st.status, kw:st.kw }); }
    if(p==='report'){ const st=state.report; return API.adminReports({ page:st.page, pageSize:st.pageSize, status:st.status, type:st.type, kw:st.kw }); }
    if(p==='realname'){ const st=state.realname; return API.adminRealNameList({ page:st.page, pageSize:st.pageSize, kw:st.kw, status:st.status }); }
    if(p==='arbitration'){ const st=state.arbitration; return API.adminArbitrations({ page:st.page, pageSize:st.pageSize, kw:st.kw, status:st.status }); }
    if(p==='credit'){
      const st=state.credit;
      const results = await Promise.all([
        API.adminCreditOverview(),
        API.adminCreditLogs({ page:st.page, pageSize:st.pageSize, kw:st.kw, ruleCode:st.ruleCode })
      ]);
      return { overview: results[0], logs: results[1] };
    }
    if(p==='audit'){ const st=state.audit; return API.adminAuditLogs({ page:st.page, pageSize:st.pageSize, action:st.action, kw:st.kw }); }
    return {};
  }
  function renderView(p, data){
    if(p==='dashboard') return viewDashboard(data||{});
    if(p==='content') return viewContent(data||{});
    if(p==='user') return viewUser(data||{});
    if(p==='order') return viewOrder(data||{});
    if(p==='report') return viewReport(data||{});
    if(p==='realname') return viewRealName(data||{});
    if(p==='arbitration') return viewArbitration(data||{});
    if(p==='credit') return viewCredit(data||{});
    if(p==='audit') return viewAudit(data||{});
    return '';
  }

  /* ===== 数据看板 ===== */
  function viewDashboard(s){
    const stColor={'待接单':'#ffb454','已接单':'#3a7afe','进行中':'#ff9f43','待验收':'#f7c948','已完成':'#3cc68a','已取消':'#999','已过期':'#bbb'};
    const gColor={'在售':'#3cc68a','已预订':'#3a7afe','已售出':'#7c5cff','已下架':'#bbb'};
    const comm = s.commByStatus||{}, goods = s.goodsByStatus||{};
    const commTotal = Object.values(comm).reduce((a,b)=>a+(Number(b)||0),0) || 1;
    const goodsTotal = Object.values(goods).reduce((a,b)=>a+(Number(b)||0),0) || 1;
    const tags = s.hotTags||[];
    const txs = s.recentTransactions||[];
    return `<h2>数据看板</h2>
    <div class="kpi">
      <div class="k"><b>${Number(s.users)||0}</b><span>用户数</span></div>
      <div class="k"><b>${Number(s.posts)||0}</b><span>帖子数</span></div>
      <div class="k"><b>${Number(s.commissions)||0}</b><span>委托数</span></div>
      <div class="k"><b>${Number(s.goods)||0}</b><span>闲置数</span></div>
      <div class="k"><b>${U.money(s.txAmount)}</b><span>成交金额</span></div>
      <div class="k"><b>${Number(s.reports)||0}</b><span>待处理举报</span></div>
      <div class="k"><b>${Number(s.txCount)||0}</b><span>交易笔数</span></div>
      <div class="k"><b>${Number(s.reviewCount)||0}</b><span>评价数</span></div>
    </div>
    <div class="admin-panels">
      <div class="card card-pad"><b>委托状态分布</b><div class="bars mt8">${Object.keys(comm).length?Object.entries(comm).map(([k,v])=>`<div class="bar-row"><span class="bar-label">${U.esc(U.statusLabel(k))}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round((Number(v)||0)/commTotal*100)}%;background:${stColor[k]||'#7c5cff'}"></div></div><span class="bar-val">${Number(v)||0}</span></div>`).join(''):'<span class="muted">暂无</span>'}</div></div>
      <div class="card card-pad"><b>闲置状态分布</b><div class="bars mt8">${Object.keys(goods).length?Object.entries(goods).map(([k,v])=>`<div class="bar-row"><span class="bar-label">${U.esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round((Number(v)||0)/goodsTotal*100)}%;background:${gColor[k]||'#7c5cff'}"></div></div><span class="bar-val">${Number(v)||0}</span></div>`).join(''):'<span class="muted">暂无</span>'}</div></div>
    </div>
    <div class="card card-pad"><b>热门标签</b><div class="mt8">${tags.length?tags.map(t=>`<span class="tag">${U.esc(t[0])} ×${Number(t[1])||0}</span>`).join(''):'<span class="muted">暂无</span>'}</div></div>
    <div class="card card-pad"><b>最近交易</b><table class="admin-table mt8"><tr><th>类型</th><th>付款方</th><th>收款方</th><th>金额</th><th>时间</th><th>订单号</th></tr>
      ${txs.length?txs.map(t=>`<tr><td>${U.esc(t.type)}</td><td>${U.esc(t.fromName||'-')}</td><td>${U.esc(t.toName||'-')}</td><td>${U.money(t.amount)}</td><td>${t.createdAt?U.fmtTime(t.createdAt):'-'}</td><td>${U.esc(t.orderNo||'-')}</td></tr>`).join(''):emptyRow(6,'暂无交易')}
    </table></div>`;
  }

  /* ===== 内容审计（匿名追溯） ===== */
  function viewContent(res){
    const st = state.content;
    const rows = res.data || [];
    const total = Number(res.total)||0;
    cache.content = rows;
    const tabs = [['posts','帖子'],['comments','评论'],['commissions','委托'],['goods','闲置']];
    const tabBar = tabs.map(([k,name])=>`<button class="btn btn-sm ${st.tab===k?'':'btn-line'}" onclick="Admin._contentTab('${k}')">${name}${st.tab===k?`（${total}）`:''}</button>`).join('');
    let table = '';
    if(st.tab==='posts'){
      table = `<table class="admin-table mt8"><tr><th>标题</th><th>真实作者</th><th>学号</th><th>班级</th><th>手机</th><th>匿名</th><th>状态</th><th>时间</th><th>操作</th></tr>
        ${rows.length?rows.map(p=>`<tr><td>${frontLink('post',p.id,p.title,'在新标签页打开该帖子的前台详情')}</td><td>${U.esc(p.authorName||'')}</td><td>${U.esc(p.authorSid||'')}</td><td>${U.esc(p.class||'')}</td><td>${U.esc(p.phone||'')}</td><td>${p.anonymous?'<span class="tag tag-orange">匿名</span>':''}</td><td>${p.status==='active'?'正常':(p.status==='deleted'?'已删除':'隐藏')}</td><td>${p.createdAt?U.fmtTime(p.createdAt):'-'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._trace('post','${p.id}')">审计</button> <button class="btn btn-sm btn-danger" onclick="Admin._delPost('${p.id}')">删除</button></td></tr>`).join(''):emptyRow(9,'暂无帖子')}
      </table>`;
    } else if(st.tab==='comments'){
      table = `<table class="admin-table mt8"><tr><th>内容</th><th>真实作者</th><th>学号</th><th>所属帖子</th><th>状态</th><th>时间</th><th>操作</th></tr>
        ${rows.length?rows.map(c=>`<tr><td><a onclick="Admin._trace('comment','${c.id}')" style="cursor:pointer">${U.esc((c.content||'').slice(0,24))}${(c.content||'').length>24?'…':''}</a></td><td>${U.esc(c.authorName||'')}</td><td>${U.esc(c.authorSid||'')}</td><td>${c.postId?frontLink('post',c.postId,c.postTitle||'查看所属帖子','在新标签页打开该评论所属的帖子'):U.esc(c.postTitle||'已删')}</td><td>${c.status==='active'?'正常':(c.status==='deleted'?'已删除':'隐藏')}</td><td>${c.createdAt?U.fmtTime(c.createdAt):'-'}</td><td><button class="btn btn-sm btn-danger" onclick="Admin._delComment('${c.id}')">删除</button></td></tr>`).join(''):emptyRow(7,'暂无评论')}
      </table>`;
    } else if(st.tab==='commissions'){
      table = `<table class="admin-table mt8"><tr><th>标题</th><th>发布人</th><th>学号</th><th>接单人</th><th>金额</th><th>状态</th><th>发布时间</th><th>操作</th></tr>
        ${rows.length?rows.map(c=>{const off=c.status==='已取消'||c.status==='已过期';return `<tr><td>${frontLink('commission',c.id,c.title,'在新标签页打开该委托的前台详情')}</td><td>${U.esc(c.publisherName||'')}</td><td>${U.esc(c.publisherSid||'')}</td><td>${U.esc(c.acceptedName||'-')}</td><td>${U.money(c.price)}</td><td>${U.statusTag(c.status)}</td><td>${c.createdAt?U.fmtTime(c.createdAt):'-'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._trace('commission','${c.id}')">审计</button> ${off?'<span class="muted">已关闭</span>':`<button class="btn btn-sm btn-danger" onclick="Admin._offComm('${c.id}')">下架</button>`}</td></tr>`;}).join(''):emptyRow(8,'暂无委托')}
      </table>`;
    } else {
      table = `<table class="admin-table mt8"><tr><th>标题</th><th>真实卖家</th><th>学号</th><th>价格</th><th>状态</th><th>发布时间</th><th>操作</th></tr>
        ${rows.length?rows.map(g=>`<tr><td>${frontLink('goods',g.id,g.title,'在新标签页打开该闲置的前台详情')}</td><td>${U.esc(g.sellerName||'')}</td><td>${U.esc(g.sellerSid||'')}</td><td>${U.money(g.price)}</td><td>${U.statusTag(g.status)}</td><td>${g.createdAt?U.fmtTime(g.createdAt):'-'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._trace('goods','${g.id}')">审计</button> ${g.status!=='已下架'?`<button class="btn btn-sm btn-danger" onclick="Admin._offGoods('${g.id}')">下架</button>`:'<span class="muted">已下架</span>'}</td></tr>`).join(''):emptyRow(7,'暂无闲置')}
      </table>`;
    }
    return `<h2>内容审计 <span class="muted" style="font-size:13px">（匿名帖也显示真实作者 · 点击标题在新标签页打开前台详情）</span></h2>
    ${queryBar(`<input id="content_kw" style="${inputStyle()}" placeholder="按真实姓名 / 学号 / 班级 / 手机检索" value="${U.esc(st.kw)}" onkeydown="if(event.key==='Enter')Admin._search('content',this.value)">
      <button class="btn btn-sm" onclick="Admin._search('content',document.getElementById('content_kw').value)">检索</button>
      ${st.kw?`<button class="btn btn-sm btn-line" onclick="Admin._search('content','')">清除</button>`:''}`)}
    <div class="card card-pad"><div class="row gap8" style="flex-wrap:wrap">${tabBar}</div>
      ${table}
      ${pager(total, res.page||st.page, st.pageSize)}
    </div>`;
  }
  function _detail(title, rows, content){
    const kv=rows.map(r=>`<div class="info-row"><span>${U.esc(r[0])}</span><b>${U.esc(r[1])}</b></div>`).join('');
    const body=content?`<div style="margin-top:10px;padding:10px;background:#f6f3ee;border-radius:8px;white-space:pre-wrap;word-break:break-all;font-size:13px;line-height:1.6">${U.esc(content)}</div>`:'';
    U.modal({ title, html:`<div>${kv}${body}</div>`, buttons:[{text:'关闭',cls:'btn-line'}] });
  }
  function _trace(type,id){
    const row = (cache.content||[]).find(x=>x.id===id);
    if(!row){ U.toastError('数据已刷新，请重新打开'); return; }
    if(type==='post'){
      _detail('帖子详情', [
        ['标题', row.title],
        ['真实作者', (row.authorName||'')+'（'+(row.authorSid||'')+'，'+(row.class||'')+'）'],
        ['手机', row.phone||''],
        ['匿名发布', row.anonymous?'是':'否'],
        ['状态', row.status||''],
        ['标签', (row.tags||[]).join('、')||'无'],
        ['图片', (row.images||[]).length+' 张'],
        ['活动通知', row.isNotice?'是':'否'],
        ['点赞 / 评论', (row.likeCount||0)+' / '+(row.commentCount||0)],
        ['发布时间', row.createdAt?U.fmtTime(row.createdAt):'-']
      ], row.content||'');
    } else if(type==='comment'){
      _detail('评论详情', [
        ['所属帖子', row.postTitle||'已删除'],
        ['真实作者', (row.authorName||'')+'（'+(row.authorSid||'')+'，'+(row.class||'')+'）'],
        ['手机', row.phone||''],
        ['状态', row.status||''],
        ['时间', row.createdAt?U.fmtTime(row.createdAt):'-']
      ], row.content||'');
    } else if(type==='commission'){
      _detail('委托详情', [
        ['标题', row.title],
        ['发布人', (row.publisherName||'')+'（'+(row.publisherSid||'')+'）'],
        ['接单人', row.acceptedName||'未接单'],
        ['分类', row.category||''],
        ['金额', U.money(row.price)],
        ['截止时间', row.deadline?U.fmtTime(row.deadline):'无'],
        ['状态', row.status||''],
        ['发布时间', row.createdAt?U.fmtTime(row.createdAt):'-']
      ], row.desc||'');
    } else if(type==='goods'){
      _detail('闲置详情', [
        ['标题', row.title],
        ['卖家', (row.sellerName||'')+'（'+(row.sellerSid||'')+'）'],
        ['分类', row.category||''],
        ['成色', row.quality||''],
        ['价格', U.money(row.price)],
        ['原价', row.origin?U.money(row.origin):'无'],
        ['位置', row.location || (row.locationArea ? row.locationArea+(row.locationDetail?'（'+row.locationDetail+'）':'') : '未设置')],
        ['联系方式', row.contact||''],
        ['状态', row.status||''],
        ['发布时间', row.createdAt?U.fmtTime(row.createdAt):'-']
      ], row.desc||'');
    }
  }
  function _contentTab(tab){ state.content.tab=tab; state.content.page=1; show('content'); }
  function _delPost(id){ U.confirm('确认删除该帖子？',async()=>{
    try{ await API.adminDeletePost(id); U.toastSuccess('已删除'); show('content'); }
    catch(e){ U.toastError(errMsg(e)); }
  }); }
  function _delComment(id){ U.confirm('确认删除该评论？',async()=>{
    try{ await API.adminDeleteComment(id); U.toastSuccess('已删除'); show('content'); }
    catch(e){ U.toastError(errMsg(e)); }
  }); }
  function _offGoods(id){ U.confirm('确认下架该闲置？',async()=>{
    try{ await API.adminOffshelfGoods(id); U.toastSuccess('已下架'); show('content'); }
    catch(e){ U.toastError(errMsg(e)); }
  }); }
  function _offComm(id){
    const row=(cache.content||[]).find(x=>x.id===id);
    const extra=row&&row.acceptedName?'该委托已被接单，下架后双方都会收到通知。':'';
    U.confirm(`确认下架委托${row?`《${row.title}》`:''}？${extra}`,async()=>{
      try{ await API.adminOffshelfCommission(id); U.toastSuccess('已下架'); show('content'); }
      catch(e){ U.toastError(errMsg(e)); }
    });
  }

  /* ===== 用户管理 ===== */
  function viewUser(res){
    const st=state.user, rows=res.data||[], total=Number(res.total)||0;
    cache.user = rows;
    return `<h2>用户管理 <span class="muted" style="font-size:12px">（点击姓名查看前台个人主页）</span></h2>
    ${queryBar(`<input id="user_kw" style="${inputStyle()}" placeholder="按姓名 / 学号 / 班级 / 手机检索" value="${U.esc(st.kw)}" onkeydown="if(event.key==='Enter')Admin._search('user',this.value)">
      <select style="${selectStyle()}" onchange="Admin._filter('user','status',this.value)">
        ${[['','全部状态'],['normal','正常'],['banned','禁言'],['verified','已实名'],['unverified','未实名']].map(o=>`<option value="${o[0]}" ${st.status===o[0]?'selected':''}>${o[1]}</option>`).join('')}
      </select>
      <button class="btn btn-sm" onclick="Admin._search('user',document.getElementById('user_kw').value)">搜索</button>
      ${st.kw?`<button class="btn btn-sm btn-line" onclick="Admin._search('user','')">清除</button>`:''}`)}
    <div class="card card-pad"><table class="admin-table"><tr><th>姓名</th><th>学号</th><th>班级</th><th>手机</th><th>认证</th><th>信用</th><th>状态</th><th>操作</th></tr>
      ${rows.length?rows.map(u=>`<tr><td>${frontLink('user',u.id,u.name,'在新标签页打开该用户的前台个人主页')}</td><td>${U.esc(u.sid)}</td><td>${U.esc(u.class||'')}</td><td>${U.esc(u.phone||'')}</td><td>${u.verified?'✅':'❌'}</td><td>${Number(u.credit)||0}</td><td>${u.banned?'<span class="tag tag-red">禁言</span>':'正常'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._credit('${u.id}')">信用</button> <button class="btn btn-sm ${u.banned?'':'btn-danger'}" onclick="Admin._ban('${u.id}',${!u.banned})">${u.banned?'启用':'禁言'}</button></td></tr>`).join(''):emptyRow(8,'暂无用户')}
    </table>${pager(total, res.page||st.page, st.pageSize)}</div>`;
  }
  function _ban(id, ban){
    U.confirm(ban?'确认禁言该用户？':'确认解除该用户的禁言？',async()=>{
      try{ await API.adminBan(id, ban, ban?'管理员操作':''); U.toastSuccess(ban?'已禁言':'已启用'); show('user'); }
      catch(e){ U.toastError(errMsg(e)); }
    });
  }
  function _credit(id){
    const u=(cache.user||[]).find(x=>x.id===id);
    if(!u){ U.toastError('数据已刷新，请重新打开'); return; }
    let close=null;
    close=U.modal({ title:'调整信用分', html:`
      <div class="field"><label>用户</label><div style="padding:6px 0;font-weight:600">${U.esc(u.name)}（${U.esc(u.sid)}）</div></div>
      <div class="field"><label>当前信用分</label><div style="padding:6px 0;font-weight:600;color:${U.creditLevel(Number(u.credit)||0).color}">${Number(u.credit)||0}（${U.creditLevel(Number(u.credit)||0).level}）</div></div>
      <div class="field"><label>变动值（正数加分 / 负数扣分）</label><input id="_cr_delta" type="number" placeholder="如 +5 或 -10" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;"></div>
      <div class="field"><label>原因（必填）</label><input id="_cr_reason" placeholder="调整原因" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;"></div>`,
      buttons:[
        {text:'取消',cls:'btn-line'},
        {text:'确定',handler:()=>{ submitCredit(u, close); return false; }}
      ] });
  }
  async function submitCredit(u, close){
    const d=document.getElementById('_cr_delta').value.trim();
    const r=document.getElementById('_cr_reason').value.trim();
    if(d===''||isNaN(d)){ U.toastError('请输入变动值'); return; }
    if(!r){ U.toastError('请填写原因'); return; }
    try{
      await API.adminCreditAdjust(u.id, Number(d), r);
      U.toastSuccess('已调整信用分'); close&&close(); show(cur);
    }catch(e){ U.toastError(errMsg(e)); }
  }

  /* ===== 订单管理 ===== */
  function viewOrder(res){
    const st=state.order, rows=res.data||[], total=Number(res.total)||0;
    const isGoods=st.type==='goods';
    const statusOptions = isGoods?GOODS_STATUS:COMM_STATUS;
    const tabs=[['commission','委托订单'],['goods','闲置成交']].map(([k,name])=>`<button class="btn btn-sm ${st.type===k?'':'btn-line'}" onclick="Admin._orderTab('${k}')">${name}</button>`).join('');
    const table = isGoods
      ? `<table class="admin-table mt8"><tr><th>物品</th><th>卖家</th><th>买家</th><th>金额</th><th>状态</th><th>售出时间</th><th>订单号</th></tr>
          ${rows.length?rows.map(g=>`<tr><td>${frontLink('goods',g.id,g.title,'在新标签页打开该闲置的前台详情')}</td><td>${U.esc(g.sellerName||'')}</td><td>${U.esc(g.buyerName||'-')}</td><td>${U.money(g.price)}</td><td>${U.statusTag(g.status)}</td><td>${g.soldAt?U.fmtTime(g.soldAt):'-'}</td><td>${U.esc(g.orderNo||'-')}</td></tr>`).join(''):emptyRow(7,'暂无闲置订单')}
        </table>`
      : `<table class="admin-table mt8"><tr><th>标题</th><th>发布人</th><th>接单人</th><th>金额</th><th>状态</th><th>订单号</th><th>时间</th></tr>
          ${rows.length?rows.map(c=>`<tr><td>${frontLink('commission',c.id,c.title,'在新标签页打开该委托的前台详情')}</td><td>${U.esc(c.publisherName||'')}</td><td>${U.esc(c.acceptedName||'-')}</td><td>${U.money(c.price)}</td><td>${U.statusTag(c.status)}</td><td>${U.esc(c.orderNo||'-')}</td><td>${c.createdAt?U.fmtTime(c.createdAt):'-'}</td></tr>`).join(''):emptyRow(7,'暂无委托订单')}
        </table>`;
    return `<h2>订单管理 <span class="muted" style="font-size:12px">（点击标题查看前台详情）</span></h2>
    ${queryBar(`<input id="order_kw" style="${inputStyle()}" placeholder="按标题 / 订单号 / 发布人检索" value="${U.esc(st.kw)}" onkeydown="if(event.key==='Enter')Admin._search('order',this.value)">
      <select style="${selectStyle()}" onchange="Admin._filter('order','status',this.value)">
        <option value="">全部状态</option>
        ${statusOptions.map(s=>`<option value="${s}" ${st.status===s?'selected':''}>${U.statusLabel(s)}</option>`).join('')}
      </select>
      <button class="btn btn-sm" onclick="Admin._search('order',document.getElementById('order_kw').value)">搜索</button>
      ${st.kw?`<button class="btn btn-sm btn-line" onclick="Admin._search('order','')">清除</button>`:''}`)}
    <div class="card card-pad"><div class="row gap8">${tabs}</div>${table}${pager(total, res.page||st.page, st.pageSize)}</div>`;
  }
  function _orderTab(type){ state.order.type=type; state.order.status=''; state.order.page=1; show('order'); }

  /* ===== 举报处理 ===== */
  function viewReport(res){
    const st=state.report, rows=res.data||[], total=Number(res.total)||0;
    cache.report = rows;
    return `<h2>举报处理 <span class="muted" style="font-size:12px">（点击目标查看被举报内容；评论类举报暂无可跳转的前台详情）</span></h2>
    ${queryBar(`<input id="report_kw" style="${inputStyle()}" placeholder="按举报人 / 原因 / 目标标题检索" value="${U.esc(st.kw)}" onkeydown="if(event.key==='Enter')Admin._search('report',this.value)">
      <select style="${selectStyle()}" onchange="Admin._filter('report','status',this.value)">
        ${[['','全部状态'],['待处理','待处理'],['已处理','已处理']].map(o=>`<option value="${o[0]}" ${st.status===o[0]?'selected':''}>${o[1]}</option>`).join('')}
      </select>
      <select style="${selectStyle()}" onchange="Admin._filter('report','type',this.value)">
        ${REPORT_TYPES.map(o=>`<option value="${o[0]}" ${st.type===o[0]?'selected':''}>${o[1]}</option>`).join('')}
      </select>
      <button class="btn btn-sm" onclick="Admin._search('report',document.getElementById('report_kw').value)">搜索</button>
      ${st.kw?`<button class="btn btn-sm btn-line" onclick="Admin._search('report','')">清除</button>`:''}`)}
    <div class="card card-pad"><table class="admin-table"><tr><th>类型</th><th>目标</th><th>被举报人</th><th>举报人</th><th>原因</th><th>状态</th><th>时间</th><th>操作</th></tr>
      ${rows.length?rows.map(r=>`<tr><td>${U.esc(r.targetType)}</td><td>${reportTarget(r)}</td><td>${U.esc(r.ownerName||'-')}</td><td>${U.esc(r.reporterName||'')}</td><td>${U.esc(r.reason||'')}</td><td>${U.statusTag(r.status)}</td><td>${r.createdAt?U.fmtTime(r.createdAt):'-'}</td><td>${r.status==='待处理'?`<button class="btn btn-sm" onclick="Admin._handleReport('${r.id}')">处理</button>`:'<span class="muted">已处理</span>'}</td></tr>`).join(''):emptyRow(8,'暂无举报')}
    </table>${pager(total, res.page||st.page, st.pageSize)}</div>`;
  }
  function _handleReport(id){
    const r=(cache.report||[]).find(x=>x.id===id);
    if(!r){ U.toastError('数据已刷新，请重新打开'); return; }
    let close=null;
    close=U.modal({ title:'处理举报', html:`
      <div class="info-row"><span>类型</span><b>${U.esc(r.targetType)}</b></div>
      <div class="info-row"><span>目标</span><b>${U.esc(r.targetTitle||'已删除')}</b></div>
      <div class="info-row"><span>被举报人</span><b>${U.esc(r.ownerName||'-')}</b></div>
      <div class="info-row"><span>举报人</span><b>${U.esc(r.reporterName||'')}</b></div>
      <div class="info-row"><span>原因</span><b>${U.esc(r.reason||'')}</b></div>
      <p class="muted mt8" style="font-size:12px">核实通过会扣减被举报人信用分、下架违规内容，并给举报人发送系统通知。</p>`,
      buttons:[
        {text:'取消',cls:'btn-line'},
        {text:'驳回举报',cls:'btn-line',handler:()=>{ handleReportAction(id,false,'经核实举报不成立',close); return false; }},
        {text:'核实通过扣分',cls:'btn-danger',handler:()=>{ handleReportAction(id,true,'经核实确有违规',close); return false; }}
      ] });
  }
  async function handleReportAction(id, penalize, result, close){
    try{
      await API.adminHandleReport(id,'已处理',result,penalize);
      U.toastSuccess(penalize?'已核实并扣减信用分，已通知举报人':'已驳回，已通知举报人');
      close&&close(); show('report');
    }catch(e){ U.toastError(errMsg(e)); }
  }

  /* ===== 实名认证管理 ===== */
  function viewRealName(res){
    const st=state.realname, rows=res.data||[], total=Number(res.total)||0;
    return `<h2>实名认证管理</h2>
    ${queryBar(`<input id="rn_kw" style="${inputStyle()}" placeholder="按姓名 / 学号搜索" value="${U.esc(st.kw)}" onkeydown="if(event.key==='Enter')Admin._search('realname',this.value)">
      <select style="${selectStyle()}" onchange="Admin._filter('realname','status',this.value)">
        ${['','未提交','待审核','已通过','已驳回'].map(s=>`<option value="${s}" ${st.status===s?'selected':''}>${s||'全部状态'}</option>`).join('')}
      </select>
      <button class="btn btn-sm" onclick="Admin._search('realname',document.getElementById('rn_kw').value)">搜索</button>
      ${st.kw?`<button class="btn btn-sm btn-line" onclick="Admin._search('realname','')">清除</button>`:''}`)}
    <div class="card card-pad"><table class="admin-table"><tr><th>姓名</th><th>学号</th><th>证件类型</th><th>证件号</th><th>状态</th><th>提交时间</th><th>审核时间</th><th>操作</th></tr>
      ${rows.length?rows.map(u=>`<tr><td>${U.esc(u.name)}</td><td>${U.esc(u.sid)}</td><td>${U.esc(u.idCardType||'-')}</td><td>${U.esc(U.maskIdCard(u.idCardNo)||'-')}</td><td>${U.statusTag(u.realNameStatus)}</td><td>${u.realNameSubmitAt?U.fmtTime(u.realNameSubmitAt):'-'}</td><td>${u.realNameAuditAt?U.fmtTime(u.realNameAuditAt):'-'}</td><td><button class="btn btn-sm ${u.realNameStatus==='待审核'?'':'btn-line'}" onclick="Admin._rnDetail('${u.id}')">${u.realNameStatus==='待审核'?'审核':'详情'}</button></td></tr>`).join(''):emptyRow(8,'暂无实名申请')}
    </table>${pager(total, res.page||st.page, st.pageSize)}</div>`;
  }
  async function _rnDetail(userId){
    try{
      const u = await API.adminRealNameDetail(userId);
      if(!u){ U.toastError('用户不存在'); return; }
      let close=null;
      close=U.modal({ title:'实名详情 - '+u.name, html:`
        <div class="info-row"><span>姓名</span><b>${U.esc(u.name)}</b></div>
        <div class="info-row"><span>学号</span><b>${U.esc(u.sid)}</b></div>
        <div class="info-row"><span>班级</span><b>${U.esc(u.class||'')}</b></div>
        <div class="info-row"><span>手机号</span><b>${U.esc(u.phone||'')}</b></div>
        <div class="info-row"><span>证件类型</span><b>${U.esc(u.idCardType||'-')}</b></div>
        <div class="info-row"><span>证件号</span><b>${U.esc(U.maskIdCard(u.idCardNo)||'-')}</b></div>
        <div class="info-row"><span>状态</span>${U.statusTag(u.realNameStatus)}</div>
        ${u.realNameRejectReason?`<div class="info-row"><span>驳回原因</span><b style="color:var(--danger)">${U.esc(u.realNameRejectReason)}</b></div>`:''}
        ${u.realNameStatus==='待审核'?`<div class="mt8"><input id="rn_reject_reason" placeholder="驳回原因（驳回时必填）" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;margin-bottom:8px"></div>`:''}
      `, buttons: u.realNameStatus==='待审核'?[
        {text:'取消',cls:'btn-line'},
        {text:'驳回',cls:'btn-danger',handler:()=>{ submitRealName(userId, false, close); return false; }},
        {text:'通过',handler:()=>{ submitRealName(userId, true, close); return false; }}
      ]:[{text:'关闭',cls:'btn-line'}] });
    }catch(e){ U.toastError(errMsg(e)); }
  }
  async function submitRealName(userId, pass, close){
    let reason='';
    if(!pass){
      reason=(document.getElementById('rn_reject_reason')||{}).value;
      reason=(reason||'').trim();
      if(!reason){ U.toastError('驳回必须填写原因'); return; }
    }
    try{
      if(pass) await API.adminRealNameApprove(userId);
      else await API.adminRealNameReject(userId, reason);
      U.toastSuccess(pass?'已通过':'已驳回'); close&&close(); show('realname');
    }catch(e){ U.toastError(errMsg(e)); }
  }

  /* ===== 信用管理 ===== */
  function viewCredit(data){
    const ov=data.overview||{}, logsRes=data.logs||{};
    const st=state.credit, rows=logsRes.data||[], total=Number(logsRes.total)||0;
    const stt=ov.stats||{dist:{}};
    const dist=stt.dist||{};
    const cfg=ov.config||{};
    const rules=ov.rules||[];
    const low=ov.lowUsers||[];
    cache.credit = { rules:rules, lowUsers:low };
    const ruleName=code=>{ if(code==='MANUAL'||code==='MANUAL_SET') return code==='MANUAL_SET'?'手动设置':'手动调整'; const r=rules.find(x=>x.code===code); return r?r.name:code; };
    return `<h2>信用管理</h2>
    <div class="card card-pad"><b>信用概览</b>
      <div class="row gap8 mt8" style="flex-wrap:wrap">
        <div class="k" style="min-width:90px"><b>${Number(stt.total)||0}</b><span>总用户</span></div>
        <div class="k" style="min-width:90px"><b style="color:#3cc68a">${Number(dist.excellent)||0}</b><span>优秀</span></div>
        <div class="k" style="min-width:90px"><b style="color:#3a7afe">${Number(dist.good)||0}</b><span>良好</span></div>
        <div class="k" style="min-width:90px"><b style="color:#ff6b6b">${Number(dist.poor)||0}</b><span>待改进</span></div>
        <div class="k" style="min-width:90px"><b style="color:#ff6b6b">${Number(dist.warn)||0}</b><span>预警(&lt;${cfg.warnThreshold??60})</span></div>
        <div class="k" style="min-width:90px"><b style="color:#ff6b6b">${Number(dist.blocked)||0}</b><span>受限(&lt;${cfg.lowThreshold??40})</span></div>
        <div class="k" style="min-width:90px"><b>${Number(stt.recent7)||0}</b><span>近7日变动</span></div>
        <div class="k" style="min-width:90px"><b>${Number(stt.totalLogs)||0}</b><span>流水总数</span></div>
      </div>
      ${(stt.ruleTop||[]).length?`<div class="mt8 muted">扣分原因 Top：${stt.ruleTop.map(([code,n])=>U.esc(ruleName(code))+' ×'+n).join('，')}</div>`:''}
    </div>

    <div class="card card-pad"><div class="between"><b>信用规则（${rules.length}）</b><button class="btn btn-sm" onclick="Admin._addRule()">+ 新增规则</button></div>
      <table class="admin-table mt8"><tr><th>编码</th><th>名称</th><th>场景</th><th>变动值</th><th>状态</th><th>操作</th></tr>
        ${rules.length?rules.map(r=>{const core=['TRADE_CANCEL','REPORT_VERIFIED'].includes(r.code);return `<tr><td>${U.esc(r.code)}</td><td>${U.esc(r.name)}${r.desc?`<div class="muted" style="font-size:12px">${U.esc(r.desc)}</div>`:''}</td><td>${U.esc(r.scene||'')}</td><td style="color:${(Number(r.delta)||0)<0?'var(--danger)':'#3cc68a'};font-weight:600">${(Number(r.delta)||0)>0?'+':''}${Number(r.delta)||0}</td><td>${r.enabled?'<span class="tag">启用</span>':'<span class="tag" style="background:#eee;color:#999">停用</span>'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._editRule('${r.code}')">编辑</button> <button class="btn btn-sm btn-line" onclick="Admin._toggleRule('${r.code}',${!r.enabled})">${r.enabled?'停用':'启用'}</button> <button class="btn btn-sm ${core?'btn-line':'btn-danger'}" ${core?'disabled style="opacity:.5"':''} onclick="Admin._delRule('${r.code}')">删除</button></td></tr>`;}).join(''):emptyRow(6,'暂无规则')}
      </table>
    </div>

    <div class="card card-pad"><b>阈值与门槛配置</b>
      <div class="row gap8 mt8" style="flex-wrap:wrap;align-items:center">
        <label class="muted" style="font-size:13px">初始分</label><input id="cc_initial" type="number" value="${cfg.initial??100}" style="width:70px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">下限</label><input id="cc_min" type="number" value="${cfg.min??0}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">上限</label><input id="cc_max" type="number" value="${cfg.max??100}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">优秀≥</label><input id="cc_excellent" type="number" value="${cfg.excellent??85}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">良好≥</label><input id="cc_good" type="number" value="${cfg.good??60}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">预警&lt;</label><input id="cc_warn" type="number" value="${cfg.warnThreshold??60}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">受限&lt;</label><input id="cc_low" type="number" value="${cfg.lowThreshold??40}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <button class="btn btn-sm" onclick="Admin._saveCreditConfig()">保存配置</button>
      </div>
      <div class="muted mt8" style="font-size:12px">说明：低于"预警"门槛进入预警名单；低于"受限"门槛禁止发布帖子/委托/闲置与接单。</div>
    </div>

    <div class="card card-pad"><b>低信用预警用户（${low.length}）</b>
      ${low.length?`<table class="admin-table mt8"><tr><th>姓名</th><th>学号</th><th>信用分</th><th>等级</th><th>状态</th><th>操作</th></tr>
        ${low.map(u=>`<tr><td>${U.esc(u.name)}</td><td>${U.esc(u.sid)}</td><td style="color:${U.creditLevel(Number(u.credit)||0).color};font-weight:600">${Number(u.credit)||0}</td><td>${U.creditLevel(Number(u.credit)||0).level}</td><td>${(Number(u.credit)||0)<(cfg.lowThreshold??40)?'<span class="tag tag-red">受限</span>':'<span class="tag">预警</span>'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._creditLow('${u.id}')">调整</button></td></tr>`).join('')}
      </table>`:'<div class="muted mt8">暂无预警用户</div>'}
    </div>

    <div class="card card-pad"><div class="between"><b>信用流水（${total}）</b></div>
      ${queryBar(`<input id="cr_kw" style="${inputStyle()}" placeholder="按姓名 / 学号搜索" value="${U.esc(st.kw)}" onkeydown="if(event.key==='Enter')Admin._search('credit',this.value)">
        <select style="${selectStyle()}" onchange="Admin._filter('credit','ruleCode',this.value)">
          <option value="">全部规则</option>
          ${rules.map(r=>`<option value="${r.code}" ${st.ruleCode===r.code?'selected':''}>${U.esc(r.name)}</option>`).join('')}
          <option value="MANUAL_SET" ${st.ruleCode==='MANUAL_SET'?'selected':''}>手动设置</option>
        </select>
        <button class="btn btn-sm" onclick="Admin._search('credit',document.getElementById('cr_kw').value)">搜索</button>
        ${st.kw?`<button class="btn btn-sm btn-line" onclick="Admin._search('credit','')">清除</button>`:''}`)}
      <table class="admin-table mt8"><tr><th>用户</th><th>规则</th><th>变动</th><th>变动前</th><th>变动后</th><th>原因</th><th>操作人</th><th>时间</th></tr>
        ${rows.length?rows.map(l=>`<tr><td>${U.esc(l.userName||l.userId)}<span class="muted" style="font-size:12px"> ${U.esc(l.userSid||'')}</span></td><td>${U.esc(ruleName(l.ruleCode))}</td><td style="color:${(Number(l.delta)||0)<0?'var(--danger)':'#3cc68a'};font-weight:600">${(Number(l.delta)||0)>0?'+':''}${Number(l.delta)||0}</td><td>${l.beforeVal!=null?l.beforeVal:'-'}</td><td>${l.afterVal!=null?l.afterVal:'-'}</td><td>${U.esc(l.reason||'')}</td><td>${U.esc(l.operatorName||(l.operator==='system'?'系统':'系统'))}</td><td>${l.ts?U.fmtTime(l.ts):'-'}</td></tr>`).join(''):emptyRow(8,'暂无流水')}
      </table>${pager(total, logsRes.page||st.page, st.pageSize)}</div>`;
  }
  function _creditLow(id){
    const u=(cache.credit&&cache.credit.lowUsers||[]).find(x=>x.id===id);
    if(!u){ U.toastError('数据已刷新，请重新打开'); return; }
    cache.user=[u];
    _credit(id);
  }
  function _addRule(){
    let close=null;
    close=U.modal({ title:'新增信用规则', html:`
      <div class="field"><label>规则编码（大写下划线，唯一）</label><input id="_r_code" placeholder="如 ORDER_TIMEOUT" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>名称</label><input id="_r_name" placeholder="规则名称" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>场景</label><input id="_r_scene" placeholder="如 委托/论坛/闲置" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>变动值（负数扣分 / 正数加分）</label><input id="_r_delta" type="number" placeholder="如 -5 或 +2" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>说明</label><input id="_r_desc" placeholder="规则说明（选填）" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'新增',handler:()=>{ submitAddRule(close); return false; }}] });
  }
  async function submitAddRule(close){
    const o={code:document.getElementById('_r_code').value.trim(),name:document.getElementById('_r_name').value.trim(),scene:document.getElementById('_r_scene').value.trim(),delta:Number(document.getElementById('_r_delta').value)||0,desc:document.getElementById('_r_desc').value.trim()};
    if(!o.code||!o.name){ U.toastError('编码与名称必填'); return; }
    try{ await API.adminCreditRuleCreate(o); U.toastSuccess('已新增规则'); close&&close(); show('credit'); }
    catch(e){ U.toastError(errMsg(e)); }
  }
  function _editRule(code){
    const r=((cache.credit&&cache.credit.rules)||[]).find(x=>x.code===code);
    if(!r){ U.toastError('规则不存在'); return; }
    let close=null;
    close=U.modal({ title:'编辑规则：'+code, html:`
      <div class="field"><label>名称</label><input id="_r_name" value="${U.esc(r.name)}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>场景</label><input id="_r_scene" value="${U.esc(r.scene||'')}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>变动值</label><input id="_r_delta" type="number" value="${Number(r.delta)||0}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>说明</label><input id="_r_desc" value="${U.esc(r.desc||'')}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'保存',handler:()=>{ submitEditRule(code, close); return false; }}] });
  }
  async function submitEditRule(code, close){
    const patch={name:document.getElementById('_r_name').value.trim(),scene:document.getElementById('_r_scene').value.trim(),delta:Number(document.getElementById('_r_delta').value)||0,desc:document.getElementById('_r_desc').value.trim()};
    try{ await API.adminCreditRuleUpdate(code, patch); U.toastSuccess('已保存'); close&&close(); show('credit'); }
    catch(e){ U.toastError(errMsg(e)); }
  }
  async function _toggleRule(code, enabled){
    try{ await API.adminCreditRuleUpdate(code, { enabled: !!enabled }); U.toastSuccess(enabled?'已启用':'已停用'); show('credit'); }
    catch(e){ U.toastError(errMsg(e)); }
  }
  function _delRule(code){ U.confirm('确定删除该规则？',async()=>{
    try{ await API.adminCreditRuleDelete(code); U.toastSuccess('已删除'); show('credit'); }
    catch(e){ U.toastError(errMsg(e)); }
  }); }
  async function _saveCreditConfig(){
    const patch={
      initial:Number(document.getElementById('cc_initial').value)||0,
      min:Number(document.getElementById('cc_min').value)||0,
      max:Number(document.getElementById('cc_max').value)||100,
      excellent:Number(document.getElementById('cc_excellent').value)||85,
      good:Number(document.getElementById('cc_good').value)||60,
      warnThreshold:Number(document.getElementById('cc_warn').value)||60,
      lowThreshold:Number(document.getElementById('cc_low').value)||40
    };
    if(patch.good>=patch.excellent){ U.toastError('良好阈值须小于优秀阈值'); return; }
    if(patch.lowThreshold>=patch.warnThreshold){ U.toastError('受限门槛须小于预警门槛'); return; }
    try{ await API.adminCreditConfigSave(patch); U.toastSuccess('配置已保存'); show('credit'); }
    catch(e){ U.toastError(errMsg(e)); }
  }

  /* ===== 操作留痕 ===== */
  function viewAudit(res){
    const st=state.audit, rows=res.data||[], total=Number(res.total)||0;
    return `<h2>操作留痕 <span class="muted" style="font-size:13px">共 ${total} 条</span></h2>
    ${queryBar(`<input id="audit_kw" style="${inputStyle()}" placeholder="按详情 / 操作人检索" value="${U.esc(st.kw)}" onkeydown="if(event.key==='Enter')Admin._search('audit',this.value)">
      <select style="${selectStyle()}" onchange="Admin._filter('audit','action',this.value)">
        <option value="">全部操作</option>
        ${Object.keys(ACTION_LABELS).map(k=>`<option value="${k}" ${st.action===k?'selected':''}>${ACTION_LABELS[k]}</option>`).join('')}
      </select>
      <button class="btn btn-sm" onclick="Admin._search('audit',document.getElementById('audit_kw').value)">搜索</button>
      ${st.kw?`<button class="btn btn-sm btn-line" onclick="Admin._search('audit','')">清除</button>`:''}`)}
    <div class="card card-pad"><table class="admin-table"><tr><th>操作</th><th>详情</th><th>操作人</th><th>时间</th></tr>
      ${rows.length?rows.map(l=>`<tr><td>${U.esc(ACTION_LABELS[l.action]||l.action)}</td><td>${U.esc(l.detail||'')}</td><td>${U.esc(l.operatorName||'已注销账号')}</td><td>${l.createdAt?U.fmtTime(l.createdAt):'-'}</td></tr>`).join(''):emptyRow(4,'暂无记录')}
    </table>${pager(total, res.page||st.page, st.pageSize)}</div>`;
  }

  /* ===== 通用交互 ===== */
  function _search(p, value){
    if(!state[p]) return;
    state[p].kw = value||'';
    state[p].page = 1;
    show(p);
  }
  function _filter(p, field, value){
    if(!state[p]) return;
    state[p][field] = value||'';
    state[p].page = 1;
    show(p);
  }
  function _page(delta){
    const st=state[cur]; if(!st) return;
    st.page = Math.max(1, (Number(st.page)||1)+delta);
    show(cur);
  }
  function _reload(p){ show(p||cur); }
  async function _relogin(){ try{ await S.Auth.logout(); }catch(e){} render(); }
  async function _logout(){ await S.Auth.logout(); render(); }

  /* ===== 争议仲裁：查看聊天与凭证，判定「确认完成 / 取消订单」 ===== */
  function viewArbitration(res){
    const st=state.arbitration, rows=res.data||[], total=res.total||0;
    const statusOpts=[['待处理','待处理'],['已判定','已判定'],['','全部']];
    return `<h2>争议仲裁</h2>
    ${queryBar(`<select id="arb_status" onchange="Admin._arbFilter(1)" style="${selectStyle()}">${statusOpts.map(o=>`<option value="${o[0]}" ${st.status===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select>
      <input id="arb_kw" placeholder="订单号 / 标题 / 申请人" value="${U.esc(st.kw||'')}" style="${inputStyle()}" onkeydown="if(event.key==='Enter')Admin._arbFilter(1)">
      <button class="btn btn-sm" onclick="Admin._arbFilter(1)">查询</button>`)}
    <div class="card card-pad"><table class="admin-table">
      <tr><th>订单</th><th>申请人</th><th>争议说明</th><th>订单状态</th><th>仲裁状态</th><th>结果</th><th>提交时间</th><th>操作</th></tr>
      ${rows.length?rows.map(r=>`<tr>
        <td>${frontLink('commission', r.commission_id, r.title)}<div class="muted">${U.esc(r.order_no||'')}</div></td>
        <td>${U.esc(r.applicant_name||'-')}</td>
        <td style="max-width:240px">${U.esc((r.reason||'').slice(0,80))}</td>
        <td>${U.statusTag(r.commission_status)}</td>
        <td>${U.statusTag(r.status)}</td>
        <td>${r.result?U.esc(r.result):'-'}${r.decision_note?`<div class="muted">${U.esc(r.decision_note)}</div>`:''}</td>
        <td>${r.created_at?U.fmtTime(r.created_at):'-'}</td>
        <td><button class="btn btn-sm" onclick="Admin._arbDetail('${U.esc(r.id)}')">查看并判定</button></td>
      </tr>`).join(''):emptyRow(8,'暂无仲裁记录')}
    </table>${pager(total, res.page||st.page, st.pageSize)}</div>`;
  }
  function _arbFilter(reset){
    const st=state.arbitration;
    st.status=(document.getElementById('arb_status')||{}).value||'';
    st.kw=((document.getElementById('arb_kw')||{}).value||'').trim();
    if(reset) st.page=1;
    show('arbitration');
  }
  async function _arbDetail(id){
    try{
      const d=await API.adminArbitrationDetail(id);
      const a=(d&&d.arbitration)||{}, subs=(d&&d.submissions)||[], chats=(d&&d.chat)||[], cancels=(d&&d.cancelRequests)||[];
      const chatHtml=chats.length?chats.map(m=>`<div class="info-row"><span>${U.esc(m.sender_name||'用户')} · ${m.created_at?U.fmtTime(m.created_at):''}</span><b style="font-weight:400;max-width:68%;text-align:right;white-space:pre-wrap">${U.esc(m.content||'')}</b></div>`).join(''):'<div class="muted">暂无聊天记录</div>';
      const subHtml=subs.length?subs.map(s=>`<div class="mt8" style="border-top:1px solid var(--border);padding-top:8px">
        <div class="row between"><b>${U.esc(s.submitter_name||'接单人')}</b>${U.statusTag(s.status)}</div>
        <div class="muted">${s.created_at?U.fmtTime(s.created_at):''}</div>
        <div style="white-space:pre-wrap">${U.esc(s.proof_text||'')}</div>
        <div class="row" style="flex-wrap:wrap">${(s.proof_images||[]).map(img=>`<a href="${U.esc(img)}" target="_blank" rel="noopener"><img src="${U.safeImg(img)}" style="width:72px;height:72px;object-fit:cover;border-radius:8px;margin:4px 4px 0 0"></a>`).join('')}</div>
        ${s.reject_reason?`<div class="muted">驳回原因：${U.esc(s.reject_reason)}</div>`:''}
      </div>`).join(''):'<div class="muted">暂无交付凭证</div>';
      const pending=a.status==='待处理';
      const close=U.modal({ title:'争议仲裁 · '+(a.title||''), html:`
        <div class="info-row"><span>订单号</span><b>${U.esc(a.order_no||'-')}</b></div>
        <div class="info-row"><span>当前状态</span>${U.statusTag(a.commission_status)}</div>
        <div class="info-row"><span>委托人</span><b>${U.esc(a.publisher_name||'-')}</b></div>
        <div class="info-row"><span>接单人</span><b>${U.esc(a.accepted_name||'-')}</b></div>
        <div class="info-row"><span>申请方</span><b>${U.esc(a.applicant_name||'-')}</b></div>
        <div class="info-row"><span>仲裁说明</span><b style="font-weight:400;white-space:pre-wrap">${U.esc(a.reason||'')}</b></div>
        <h4 class="mt8">交付凭证</h4>${subHtml}
        <h4 class="mt8">取消申请</h4>${cancels.length?cancels.map(r=>`<div class="muted">${U.esc(r.requester_name||'')}：${U.esc(r.reason||'')} · ${U.statusTag(r.status)}</div>`).join(''):'<div class="muted">无</div>'}
        <h4 class="mt8">双方聊天记录</h4><div style="max-height:220px;overflow:auto">${chatHtml}</div>
        ${pending?`<div class="mt8"><input id="arb_note" placeholder="判定说明（选填）" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>`:''}
      `, buttons: pending?[
        {text:'取消',cls:'btn-line'},
        {text:'取消订单',cls:'btn-danger',handler:()=>{ submitArb(id,'取消订单',close); return false; }},
        {text:'确认完成',handler:()=>{ submitArb(id,'确认完成',close); return false; }}
      ]:[{text:'关闭',cls:'btn-line'}] });
    }catch(e){ U.toastError(errMsg(e)); }
  }
  async function submitArb(id,result,close){
    const note=((document.getElementById('arb_note')||{}).value||'').trim();
    try{
      await API.adminArbitrationDecide(id, result, note);
      U.toastSuccess('已判定：'+result);
      if(close) close();
      show('arbitration');
    }catch(e){ U.toastError(errMsg(e)); }
  }

  return {
    render, _logout, _relogin, _reload, _page, _search, _filter,
    _contentTab, _trace, _delPost, _delComment, _offGoods, _offComm,
    _orderTab, _ban, _credit, _creditLow, _handleReport, _rnDetail,
    _arbDetail, _arbFilter,
    _addRule, _editRule, _toggleRule, _delRule, _saveCreditConfig
  };
})();
Admin.render();
