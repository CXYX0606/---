/* admin.js —— 后台管理（独立单页，自带视图切换；仅依赖 utils/store/service）
 * 功能：鉴权、数据看板、内容审计(含匿名追溯)、用户管理、订单管理、举报处理、操作留痕。
 */
window.Admin = (function(){
  let cur='dashboard';
  let _contentKw='';   // 内容审计按真实身份检索关键词
  let _auditPage=1;
  const me = ()=>S.Auth.current();

  function render(){
    const app=document.getElementById('app'); const u=me();
    if(!u || !u.isAdmin){ app.innerHTML=loginView(); bindLogin(); return; }
    app.innerHTML=layout(u); bindNav(); show(cur);
  }

  function loginView(){
    const online = !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.supabaseUrl);
    return `<div class="admin-login">
      <h2 style="text-align:center;margin-bottom:6px">校园帮 · 后台管理</h2>
      <p class="muted" style="text-align:center;margin-bottom:16px">仅管理员可进入</p>
      <div class="card card-pad" style="max-width:360px;margin:0 auto">
        <div class="field"><label>管理员学号</label><input id="ad_sid" placeholder="管理员学号" autocomplete="username"></div>
        <div class="field"><label>密码</label><input id="ad_pwd" type="password" placeholder="密码" autocomplete="current-password" onkeydown="if(event.key==='Enter')document.getElementById('ad_login').click()"></div>
        <button class="btn btn-block" id="ad_login">登录</button>
        <p class="muted mt8" style="text-align:center">${online?'在线模式 · 管理员账号由初始化脚本创建':'离线模式 · 演示管理员 admin / admin123'}</p>
        <p class="muted" style="text-align:center;font-size:12px"><a href="index.html">← 返回前台</a></p>
      </div></div>`;
  }
  async function bindLogin(){ document.getElementById('ad_login').onclick=async ()=>{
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
        <a class="a ${cur==='audit'?'active':''}" data-p="audit">操作留痕</a>
        <div class="admin-foot">${U.esc(u.name)} · <a onclick="Admin._logout()">退出</a> · <a href="index.html">前台</a></div>
      </div>
      <div class="admin-main" id="ad_main"></div>
    </div>`;
  }
  function bindNav(){ document.querySelectorAll('.admin-side .a').forEach(a=>{
    a.onclick=()=>{ cur=a.dataset.p; _auditPage=1; document.querySelectorAll('.admin-side .a').forEach(x=>x.classList.remove('active')); a.classList.add('active'); show(cur); };
  }); }
  function show(p){ const m=document.getElementById('ad_main'); if(!m) return; m.scrollTop=0;
    if(p==='dashboard') m.innerHTML=viewDashboard();
    else if(p==='content') m.innerHTML=viewContent();
    else if(p==='user') m.innerHTML=viewUser();
    else if(p==='order') m.innerHTML=viewOrder();
    else if(p==='report') m.innerHTML=viewReport();
    else if(p==='audit') m.innerHTML=viewAudit();
  }

  /* ===== 数据看板 ===== */
  function viewDashboard(){ const s=S.Admin.stats();
    const stColor={'待接单':'#ffb454','已接单':'#3a7afe','进行中':'#ff9f43','待验收':'#f7c948','已完成':'#3cc68a','已取消':'#999','已过期':'#bbb'};
    const gColor={'在售':'#3cc68a','已预订':'#3a7afe','已售出':'#7c5cff','已下架':'#bbb'};
    return `<h2>数据看板</h2>
    <div class="kpi">
      <div class="k"><b>${s.users}</b><span>用户数</span></div>
      <div class="k"><b>${s.posts}</b><span>帖子数</span></div>
      <div class="k"><b>${s.commissions}</b><span>委托数</span></div>
      <div class="k"><b>${s.goods}</b><span>闲置数</span></div>
      <div class="k"><b>${U.money(s.txAmount)}</b><span>成交金额</span></div>
      <div class="k"><b>${s.reports}</b><span>待处理举报</span></div>
      <div class="k"><b>${Store.all('transactions').length}</b><span>交易笔数</span></div>
      <div class="k"><b>${Store.all('reviews').length}</b><span>评价数</span></div>
    </div>
    <div class="admin-panels">
      <div class="card card-pad"><b>委托状态分布</b><div class="bars mt8">${Object.entries(s.commByStatus).map(([k,v])=>`<div class="bar-row"><span class="bar-label">${U.esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round(v/s.commissions*100)}%;background:${stColor[k]||'#7c5cff'}"></div></div><span class="bar-val">${v}</span></div>`).join('')}</div></div>
      <div class="card card-pad"><b>闲置状态分布</b><div class="bars mt8">${Object.entries(s.goodsByStatus).map(([k,v])=>`<div class="bar-row"><span class="bar-label">${U.esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round(v/s.goods*100)}%;background:${gColor[k]||'#7c5cff'}"></div></div><span class="bar-val">${v}</span></div>`).join('')}</div></div>
    </div>
    <div class="card card-pad"><b>热门标签</b><div class="mt8">${s.hotTags.map(t=>`<span class="tag">${U.esc(t[0])} ×${t[1]}</span>`).join('')||'<span class="muted">暂无</span>'}</div></div>
    <div class="card card-pad"><b>最近交易</b><table class="admin-table mt8"><tr><th>类型</th><th>付款方</th><th>收款方</th><th>金额</th><th>时间</th><th>订单号</th></tr>${Store.all('transactions').sort((a,b)=>b.ts-a.ts).slice(0,10).map(t=>`<tr><td>${U.esc(t.type)}</td><td>${U.esc((S.User.get(t.from)||{}).name||t.from)}</td><td>${U.esc((S.User.get(t.to)||{}).name||t.to)}</td><td>${U.money(t.amount)}</td><td>${U.fmtTime(t.ts)}</td><td>${U.esc(t.orderNo||'-')}</td></tr>`).join('')}</table></div>`;
  }

  /* ===== 内容审计（匿名追溯） ===== */
  function viewContent(){
    const kw=_contentKw.trim();
    const matchUser=(u)=> !kw || (u && (u.name.includes(kw)||u.sid.includes(kw)||u.class.includes(kw)));
    const posts=Store.all('posts').filter(p=>matchUser(S.User.get(p.authorId)));
    const comments=Store.all('comments').filter(c=>matchUser(S.User.get(c.authorId)));
    const goods=Store.all('goods').filter(g=>matchUser(S.User.get(g.sellerId)));
    return `<h2>内容审计 <span class="muted" style="font-size:13px">（匿名帖也显示真实作者）</span></h2>
    <div class="card card-pad"><div class="row gap8"><input id="content_kw" style="flex:1;padding:8px 12px;border:1px solid var(--border);border-radius:10px" placeholder="按真实姓名 / 学号 / 班级检索" value="${U.esc(_contentKw)}" onkeydown="if(event.key==='Enter')Admin._searchContent(this.value)"><button class="btn btn-sm" onclick="Admin._searchContent(document.getElementById('content_kw').value)">检索</button>${kw?`<button class="btn btn-sm btn-line" onclick="Admin._clearContent()">清除</button>`:''}</div></div>
    <div class="card card-pad"><b>帖子（${posts.length}）</b><table class="admin-table mt8"><tr><th>标题</th><th>真实作者</th><th>学号</th><th>班级</th><th>手机</th><th>匿名</th><th>时间</th><th>操作</th></tr>
      ${posts.map(p=>{const u=S.User.get(p.authorId)||{};return `<tr><td><a onclick="Admin._trace('post','${p.id}')" style="cursor:pointer">${U.esc(p.title)}</a></td><td>${U.esc(u.name||'')}</td><td>${U.esc(u.sid||'')}</td><td>${U.esc(u.class||'')}</td><td>${U.esc(u.phone||'')}</td><td>${p.anonymous?'<span class="tag tag-orange">匿名</span>':''}</td><td>${U.fmtTime(p.createdAt)}</td><td><button class="btn btn-sm btn-danger" onclick="Admin._delPost('${p.id}')">删除</button></td></tr>`;}).join('')||'<tr><td colspan="8" class="muted">无</td></tr>'}
    </table></div>
    <div class="card card-pad"><b>评论（${comments.length}）</b><table class="admin-table mt8"><tr><th>内容</th><th>真实作者</th><th>学号</th><th>所属帖子</th><th>时间</th><th>操作</th></tr>
      ${comments.slice(0,60).map(c=>{const u=S.User.get(c.authorId)||{};const p=Store.find('posts',c.postId);return `<tr><td>${U.esc((c.content||'').slice(0,20))}</td><td>${U.esc(u.name||'')}</td><td>${U.esc(u.sid||'')}</td><td>${U.esc(p?p.title:'已删')}</td><td>${U.fmtTime(c.createdAt||c.ts)}</td><td><button class="btn btn-sm btn-danger" onclick="Admin._delComment('${c.id}')">删除</button></td></tr>`;}).join('')||'<tr><td colspan="6" class="muted">无</td></tr>'}
    </table></div>
    <div class="card card-pad"><b>闲置（${goods.length}）</b><table class="admin-table mt8"><tr><th>标题</th><th>真实卖家</th><th>学号</th><th>手机</th><th>价格</th><th>状态</th><th>操作</th></tr>
      ${goods.map(g=>{const u=S.User.get(g.sellerId)||{};return `<tr><td>${U.esc(g.title)}</td><td>${U.esc(u.name||'')}</td><td>${U.esc(u.sid||'')}</td><td>${U.esc(u.phone||'')}</td><td>${U.money(g.price)}</td><td>${U.statusTag(g.status)}</td><td>${g.status!=='已下架'?`<button class="btn btn-sm btn-danger" onclick="Admin._offGoods('${g.id}')">下架</button>`:'<span class="muted">已下架</span>'}</td></tr>`;}).join('')||'<tr><td colspan="7" class="muted">无</td></tr>'}
    </table></div>`;
  }
  function _searchContent(v){ _contentKw=v||''; show('content'); }
  function _clearContent(){ _contentKw=''; show('content'); }
  function _trace(type,id){
    if(type==='post'){ const p=Store.find('posts',id); const u=S.User.get(p.authorId);
      U.alert(`【匿名追溯】\n标题：${p.title}\n真实作者：${u.name}（${u.sid}，${u.class}）\n手机：${u.phone}\n匿名发布：${p.anonymous?'是':'否'}\n发布时间：${U.fmtTime(p.createdAt)}`); Store.audit('匿名追溯','帖子 '+id,me()?me().id:null); }
  }
  function _delPost(id){ U.confirm('确认删除该帖子？',()=>{ S.Post.remove(id); Store.audit('删除帖子',id,me()?me().id:null); U.toastSuccess('已删除'); show('content'); }); }
  function _delComment(id){ U.confirm('确认删除该评论？',()=>{ S.Comment.remove(id); Store.audit('删除评论',id,me()?me().id:null); U.toastSuccess('已删除'); show('content'); }); }
  function _offGoods(id){ U.confirm('确认下架该闲置？',()=>{ S.Goods.offshelf(id); Store.audit('下架闲置',id,me()?me().id:null); U.toastSuccess('已下架'); show('content'); }); }

  /* ===== 用户管理 ===== */
  function viewUser(){ const users=Store.all('users');
    return `<h2>用户管理</h2><table class="admin-table"><tr><th>姓名</th><th>学号</th><th>班级</th><th>手机</th><th>认证</th><th>信用</th><th>状态</th><th>操作</th></tr>
      ${users.filter(u=>!u.isAdmin).map(u=>`<tr><td>${U.esc(u.name)}</td><td>${U.esc(u.sid)}</td><td>${U.esc(u.class)}</td><td>${U.esc(u.phone)}</td><td>${u.verified?'✅':'❌'}</td><td>${u.credit}</td><td>${u.banned?'<span class="tag tag-red">禁言</span>':'正常'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._credit('${u.id}',${u.credit})">信用</button> <button class="btn btn-sm ${u.banned?'':'btn-danger'}" onclick="Admin._ban('${u.id}',${!u.banned})">${u.banned?'启用':'禁言'}</button></td></tr>`).join('')}
    </table>`;
  }
  function _ban(id,ban){ if(ban) S.Admin.ban(id); else S.Admin.unban(id); U.toastSuccess(ban?'已禁言':'已启用'); show('user'); }
  function _credit(id,v){ U.prompt('设置信用分（0-100）',nv=>{ if(nv==null||nv==='') return; S.Admin.setCredit(id,nv); U.toastSuccess('已更新信用分'); show('user'); }, String(v)); }

  /* ===== 订单管理 ===== */
  function viewOrder(){
    const comms=Store.all('commissions'), soldGoods=Store.all('goods').filter(g=>g.status==='已售出'), txs=Store.all('transactions').sort((a,b)=>b.ts-a.ts);
    return `<h2>订单管理</h2>
    <div class="card card-pad"><b>委托订单（${comms.length}）</b><table class="admin-table mt8"><tr><th>标题</th><th>发布人</th><th>接单人</th><th>金额</th><th>状态</th><th>订单号</th><th>时间</th></tr>
      ${comms.map(c=>{const p=S.User.get(c.publisherId)||{},a=c.acceptedBy?S.User.get(c.acceptedBy):null;return `<tr><td>${U.esc(c.title)}</td><td>${U.esc(p.name||'')}</td><td>${a?U.esc(a.name):'-'}</td><td>${U.money(c.price)}</td><td>${U.statusTag(c.status)}</td><td>${U.esc(c.orderNo||'-')}</td><td>${U.fmtTime(c.createdAt)}</td></tr>`;}).join('')}
    </table></div>
    <div class="card card-pad"><b>闲置成交（${soldGoods.length}）</b><table class="admin-table mt8"><tr><th>物品</th><th>卖家</th><th>买家</th><th>金额</th><th>售出时间</th><th>订单号</th></tr>
      ${soldGoods.map(g=>{const s=S.User.get(g.sellerId)||{},b=g.buyerId?S.User.get(g.buyerId):null;return `<tr><td>${U.esc(g.title)}</td><td>${U.esc(s.name||'')}</td><td>${b?U.esc(b.name):'-'}</td><td>${U.money(g.price)}</td><td>${g.soldAt?U.fmtTime(g.soldAt):'-'}</td><td>${U.esc(g.orderNo||'-')}</td></tr>`;}).join('')}
    </table></div>
    <div class="card card-pad"><b>交易流水（${txs.length}）</b><table class="admin-table mt8"><tr><th>类型</th><th>付款方</th><th>收款方</th><th>金额</th><th>订单号</th><th>时间</th><th>说明</th></tr>
      ${txs.slice(0,80).map(t=>{const f=S.User.get(t.from)||{},to=S.User.get(t.to)||{};return `<tr><td>${U.esc(t.type)}</td><td>${U.esc(f.name||t.from)}</td><td>${U.esc(to.name||t.to)}</td><td>${U.money(t.amount)}</td><td>${U.esc(t.orderNo||'-')}</td><td>${U.fmtTime(t.ts)}</td><td>${U.esc(t.desc||'')}</td></tr>`;}).join('')}
    </table></div>`;
  }

  /* ===== 举报处理 ===== */
  function viewReport(){ const rs=S.Report.list();
    return `<h2>举报处理</h2><table class="admin-table"><tr><th>类型</th><th>目标</th><th>举报人</th><th>原因</th><th>状态</th><th>时间</th><th>操作</th></tr>
      ${rs.map(r=>{const u=S.User.get(r.reporterId)||{};let target='';
        if(r.targetType==='post'){const p=Store.find('posts',r.targetId);target=p?U.esc(p.title):'已删';}
        else if(r.targetType==='goods'){const g=Store.find('goods',r.targetId);target=g?U.esc(g.title):'已删';}
        else if(r.targetType==='commission'){const c=Store.find('commissions',r.targetId);target=c?U.esc(c.title):'已删';}
        return `<tr><td>${U.esc(r.targetType)}</td><td>${target}</td><td>${U.esc(u.name||'')}</td><td>${U.esc(r.reason)}</td><td>${U.statusTag(r.status)}</td><td>${U.fmtTime(r.ts)}</td><td>${r.status==='待处理'?`<button class="btn btn-sm" onclick="Admin._handleReport('${r.id}','${r.targetType}','${r.targetId}')">处理</button>`:'<span class="muted">已处理</span>'}</td></tr>`;}).join('')||'<tr><td colspan="7" class="muted">暂无举报</td></tr>'}
    </table>`;
  }
  function _handleReport(id,type,targetId){ U.modal({ title:'处理举报', html:`<p class="muted">选择处理方式：</p>`,
    buttons:[{text:'取消',cls:'btn-line'},
      {text:'标记已处理',handler:()=>{ S.Report.handle(id,'已核实'); U.toastSuccess('已处理'); show('report'); }},
      {text:'删除/下架内容',handler:()=>{ if(type==='post') S.Post.remove(targetId); else if(type==='goods') S.Goods.offshelf(targetId); S.Report.handle(id,'已删除内容'); Store.audit('举报处理并删除',targetId,me()?me().id:null); U.toastSuccess('已删除并处理'); show('report'); }}] }); }

  /* ===== 操作留痕（分页） ===== */
  function viewAudit(){ const all=Store.all('auditLogs').sort((a,b)=>b.ts-a.ts); const size=20; const pages=U.pageCount(all.length,size); _auditPage=Math.min(_auditPage,pages);
    const rows=U.paginate(all,_auditPage,size);
    return `<h2>操作留痕 <span class="muted" style="font-size:13px">共 ${all.length} 条</span></h2>
    <table class="admin-table"><tr><th>操作</th><th>详情</th><th>操作人</th><th>时间</th></tr>
      ${rows.map(l=>{const u=l.operator?S.User.get(l.operator):null;return `<tr><td>${U.esc(l.action)}</td><td>${U.esc(l.detail||'')}</td><td>${u?U.esc(u.name):(U.esc(l.operator||'-'))}</td><td>${U.fmtTime(l.ts)}</td></tr>`;}).join('')||'<tr><td colspan="4" class="muted">暂无记录</td></tr>'}
    </table>
    <div class="row between mt8"><button class="btn btn-sm btn-line" onclick="Admin._auditNav(-1)">上一页</button><span class="muted">${_auditPage} / ${pages}</span><button class="btn btn-sm btn-line" onclick="Admin._auditNav(1)">下一页</button></div>`;
  }
  function _auditNav(d){ const all=Store.all('auditLogs'); const pages=U.pageCount(all.length,20); _auditPage=Math.max(1,Math.min(pages,_auditPage+d)); show('audit'); }

  async function _logout(){ await S.Auth.logout(); render(); }

  return { render, _logout, _searchContent, _clearContent, _trace, _delPost, _delComment, _offGoods, _ban, _credit, _handleReport, _auditNav };
})();
Admin.render();