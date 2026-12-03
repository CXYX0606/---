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
        <a class="a ${cur==='realname'?'active':''}" data-p="realname">实名认证</a>
        <a class="a ${cur==='credit'?'active':''}" data-p="credit">信用管理</a>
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
    else if(p==='realname') m.innerHTML=viewRealName();
    else if(p==='credit') m.innerHTML=viewCredit();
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
    const comms=Store.all('commissions').filter(c=>matchUser(S.User.get(c.publisherId)));
    return `<h2>内容审计 <span class="muted" style="font-size:13px">（匿名帖也显示真实作者）</span></h2>
    <div class="card card-pad"><div class="row gap8"><input id="content_kw" style="flex:1;padding:8px 12px;border:1px solid var(--border);border-radius:10px" placeholder="按真实姓名 / 学号 / 班级检索" value="${U.esc(_contentKw)}" onkeydown="if(event.key==='Enter')Admin._searchContent(this.value)"><button class="btn btn-sm" onclick="Admin._searchContent(document.getElementById('content_kw').value)">检索</button>${kw?`<button class="btn btn-sm btn-line" onclick="Admin._clearContent()">清除</button>`:''}</div></div>
    <div class="card card-pad"><b>帖子（${posts.length}）</b><table class="admin-table mt8"><tr><th>标题</th><th>真实作者</th><th>学号</th><th>班级</th><th>手机</th><th>匿名</th><th>时间</th><th>操作</th></tr>
      ${posts.map(p=>{const u=S.User.get(p.authorId)||{};return `<tr><td><a onclick="Admin._trace('post','${p.id}')" style="cursor:pointer">${U.esc(p.title)}</a></td><td>${U.esc(u.name||'')}</td><td>${U.esc(u.sid||'')}</td><td>${U.esc(u.class||'')}</td><td>${U.esc(u.phone||'')}</td><td>${p.anonymous?'<span class="tag tag-orange">匿名</span>':''}</td><td>${U.fmtTime(p.createdAt)}</td><td><button class="btn btn-sm btn-danger" onclick="Admin._delPost('${p.id}')">删除</button></td></tr>`;}).join('')||'<tr><td colspan="8" class="muted">无</td></tr>'}
    </table></div>
    <div class="card card-pad"><b>评论（${comments.length}）</b><table class="admin-table mt8"><tr><th>内容</th><th>真实作者</th><th>学号</th><th>所属帖子</th><th>时间</th><th>操作</th></tr>
      ${comments.slice(0,60).map(c=>{const u=S.User.get(c.authorId)||{};const p=Store.find('posts',c.postId);return `<tr><td><a onclick="Admin._trace('comment','${c.id}')" style="cursor:pointer">${U.esc((c.content||'').slice(0,20))}${(c.content||'').length>20?'…':''}</a></td><td>${U.esc(u.name||'')}</td><td>${U.esc(u.sid||'')}</td><td>${U.esc(p?p.title:'已删')}</td><td>${U.fmtTime(c.createdAt||c.ts)}</td><td><button class="btn btn-sm btn-danger" onclick="Admin._delComment('${c.id}')">删除</button></td></tr>`;}).join('')||'<tr><td colspan="6" class="muted">无</td></tr>'}
    </table></div>
    <div class="card card-pad"><b>委托（${comms.length}）</b><table class="admin-table mt8"><tr><th>标题</th><th>发布人</th><th>学号</th><th>手机</th><th>金额</th><th>状态</th><th>发布时间</th><th>操作</th></tr>
      ${comms.map(c=>{const u=S.User.get(c.publisherId)||{};const off=c.status==='已取消'||c.status==='已过期';return `<tr><td><a onclick="Admin._trace('commission','${c.id}')" style="cursor:pointer">${U.esc(c.title)}</a></td><td>${U.esc(u.name||'')}</td><td>${U.esc(u.sid||'')}</td><td>${U.esc(u.phone||'')}</td><td>${U.money(c.price)}</td><td>${U.statusTag(c.status)}</td><td>${U.fmtTime(c.createdAt)}</td><td>${off?'<span class="muted">已关闭</span>':`<button class="btn btn-sm btn-danger" onclick="Admin._offComm('${c.id}')">下架</button>`}</td></tr>`;}).join('')||'<tr><td colspan="8" class="muted">无</td></tr>'}
    </table></div>
    <div class="card card-pad"><b>闲置（${goods.length}）</b><table class="admin-table mt8"><tr><th>标题</th><th>真实卖家</th><th>学号</th><th>手机</th><th>价格</th><th>状态</th><th>操作</th></tr>
      ${goods.map(g=>{const u=S.User.get(g.sellerId)||{};return `<tr><td><a onclick="Admin._trace('goods','${g.id}')" style="cursor:pointer">${U.esc(g.title)}</a></td><td>${U.esc(u.name||'')}</td><td>${U.esc(u.sid||'')}</td><td>${U.esc(u.phone||'')}</td><td>${U.money(g.price)}</td><td>${U.statusTag(g.status)}</td><td>${g.status!=='已下架'?`<button class="btn btn-sm btn-danger" onclick="Admin._offGoods('${g.id}')">下架</button>`:'<span class="muted">已下架</span>'}</td></tr>`;}).join('')||'<tr><td colspan="7" class="muted">无</td></tr>'}
    </table></div>`;
  }
  function _searchContent(v){ _contentKw=v||''; show('content'); }
  function _clearContent(){ _contentKw=''; show('content'); }
  /* 详情弹窗辅助：键值对 + 长文本块 */
  function _detail(title, rows, content){
    const kv=rows.map(r=>`<div class="info-row"><span>${U.esc(r[0])}</span><b>${U.esc(r[1])}</b></div>`).join('');
    const body=content?`<div style="margin-top:10px;padding:10px;background:#f6f3ee;border-radius:8px;white-space:pre-wrap;word-break:break-all;font-size:13px;line-height:1.6">${U.esc(content)}</div>`:'';
    U.modal({ title, html:`<div>${kv}${body}</div>`, buttons:[{text:'关闭',cls:'btn-line'}] });
  }
  function _trace(type,id){
    if(type==='post'){ const p=Store.find('posts',id); if(!p) return; const u=S.User.get(p.authorId)||{}; const col=Store.all('colleges').find(x=>x.id===p.college)||{};
      _detail('帖子详情', [
        ['标题', p.title],
        ['真实作者', u.name+'（'+u.sid+'，'+u.class+'）'],
        ['手机', u.phone||''],
        ['学院', col.name||'未指定'],
        ['匿名发布', p.anonymous?'是':'否'],
        ['标签', (p.tags||[]).join('、')||'无'],
        ['图片', (p.images||[]).length+' 张'],
        ['活动通知', p.isNotice?'是':'否'],
        ['发布时间', U.fmtTime(p.createdAt)]
      ], p.content||'');
      Store.audit('查看帖子详情','帖子 '+id,me()?me().id:null);
    }
    if(type==='commission'){ const c=Store.find('commissions',id); if(!c) return; const u=S.User.get(c.publisherId)||{}; const acc=c.acceptedBy?S.User.get(c.acceptedBy):null;
      _detail('委托详情', [
        ['标题', c.title],
        ['发布人', u.name+'（'+u.sid+'，'+u.class+'）'],
        ['手机', u.phone||''],
        ['分类', c.category||''],
        ['金额', U.money(c.price)],
        ['截止时间', U.fmtTime(c.deadline)],
        ['状态', c.status],
        ['接单人', acc?acc.name+'（'+acc.sid+'）':'未接单'],
        ['图片', (c.images||[]).length+' 张'],
        ['取消原因', c.cancelReason||'无'],
        ['发布时间', U.fmtTime(c.createdAt)]
      ], c.desc||'');
      Store.audit('查看委托详情','委托 '+id,me()?me().id:null);
    }
    if(type==='goods'){ const g=Store.find('goods',id); if(!g) return; const u=S.User.get(g.sellerId)||{};
      _detail('闲置详情', [
        ['标题', g.title],
        ['卖家', u.name+'（'+u.sid+'，'+u.class+'）'],
        ['手机', u.phone||''],
        ['分类', g.category||''],
        ['成色', g.quality||''],
        ['价格', U.money(g.price)],
        ['原价', g.origin?U.money(g.origin):'无'],
        ['位置', g.location||''],
        ['联系方式', g.contact||''],
        ['状态', g.status],
        ['图片', (g.images||[]).length+' 张'],
        ['发布时间', U.fmtTime(g.createdAt)]
      ], g.desc||'');
      Store.audit('查看闲置详情','闲置 '+id,me()?me().id:null);
    }
    if(type==='comment'){ const c=Store.find('comments',id); if(!c) return; const u=S.User.get(c.authorId)||{}; const p=Store.find('posts',c.postId);
      _detail('评论详情', [
        ['所属帖子', p?p.title:'已删除'],
        ['真实作者', u.name+'（'+u.sid+'，'+u.class+'）'],
        ['手机', u.phone||''],
        ['时间', U.fmtTime(c.createdAt||c.ts)]
      ], c.content||'');
      Store.audit('查看评论详情','评论 '+id,me()?me().id:null);
    }
  }
  function _delPost(id){ U.confirm('确认删除该帖子？',()=>{ S.Post.remove(id); Store.audit('删除帖子',id,me()?me().id:null); U.toastSuccess('已删除'); show('content'); }); }
  function _delComment(id){ U.confirm('确认删除该评论？',()=>{ S.Comment.remove(id); Store.audit('删除评论',id,me()?me().id:null); U.toastSuccess('已删除'); show('content'); }); }
  function _offGoods(id){ U.confirm('确认下架该闲置？',()=>{ S.Goods.offshelf(id); Store.audit('下架闲置',id,me()?me().id:null); U.toastSuccess('已下架'); show('content'); }); }
  /* 管理员强制下架委托：走 changeStatus 取消，reason='管理员下架' 不扣发布人分，已冻结则退款 */
  function _offComm(id){
    const c=Store.find('commissions',id); if(!c) return;
    if(c.status==='已取消'||c.status==='已过期'){ U.toastError('该委托已关闭'); return; }
    U.confirm(`确认下架委托《${c.title}》？${c.acceptedBy?'该委托已被接单，下架将退款给接单方。':''}`,()=>{
      const r=S.Comm.changeStatus(id,'已取消',{reason:'管理员下架',by:null});
      if(r&&r.ok===false){ U.toastError(r.msg||'下架失败'); return; }
      Store.audit('下架委托',id,me()?me().id:null); U.toastSuccess('已下架'); show('content');
    });
  }

  /* ===== 用户管理 ===== */
  function viewUser(){ const users=Store.all('users');
    return `<h2>用户管理</h2><table class="admin-table"><tr><th>姓名</th><th>学号</th><th>班级</th><th>手机</th><th>认证</th><th>信用</th><th>状态</th><th>操作</th></tr>
      ${users.filter(u=>!u.isAdmin).map(u=>`<tr><td>${U.esc(u.name)}</td><td>${U.esc(u.sid)}</td><td>${U.esc(u.class)}</td><td>${U.esc(u.phone)}</td><td>${u.verified?'✅':'❌'}</td><td>${u.credit}</td><td>${u.banned?'<span class="tag tag-red">禁言</span>':'正常'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._credit('${u.id}',${u.credit})">信用</button> <button class="btn btn-sm ${u.banned?'':'btn-danger'}" onclick="Admin._ban('${u.id}',${!u.banned})">${u.banned?'启用':'禁言'}</button></td></tr>`).join('')}
    </table>`;
  }
  function _ban(id,ban){ if(ban) S.Admin.ban(id); else S.Admin.unban(id); U.toastSuccess(ban?'已禁言':'已启用'); show('user'); }
  /* 用户信用调整：弹窗输入变动值与原因，走流水 */
  function _credit(id,v){
    const u=Store.find('users',id)||{};
    U.modal({ title:'调整信用分', html:`
      <div class="field"><label>当前信用分</label><div style="padding:8px 0;font-weight:600;color:${U.creditLevel(u.credit).color}">${u.credit}（${U.creditLevel(u.credit).level}）</div></div>
      <div class="field"><label>变动值（正数加分 / 负数扣分）</label><input id="_cr_delta" type="number" placeholder="如 +5 或 -10" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;"></div>
      <div class="field"><label>原因（必填）</label><input id="_cr_reason" placeholder="调整原因" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;"></div>`,
      buttons:[
        {text:'取消',cls:'btn-line'},
        {text:'确定',handler:()=>{ const d=document.getElementById('_cr_delta').value.trim(); const r=document.getElementById('_cr_reason').value.trim(); if(d===''||isNaN(d)){ U.toastError('请输入变动值'); return false; } if(!r){ U.toastError('请填写原因'); return false; } const res=S.Admin.creditAdjust(id, Number(d), r, me()?me().id:null); if(!res.ok){ U.toastError(res.msg); return false; } U.toastSuccess('已调整 '+(res.delta>0?'+':'')+res.delta+' 分'); show('user'); }}
      ] });
  }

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

  /* ===== 实名认证管理 ===== */
  let _rnKw='', _rnStatus='';
  function viewRealName(){
    const list=S.Admin.realNameList({kw:_rnKw, status:_rnStatus});
    const statuses=['','未提交','待审核','已通过','已驳回'];
    return `<h2>实名认证管理</h2>
    <div class="card card-pad"><div class="row gap8">
      <input id="rn_kw" style="flex:1;padding:8px 12px;border:1px solid var(--border);border-radius:10px" placeholder="按姓名/学号搜索" value="${U.esc(_rnKw)}" onkeydown="if(event.key==='Enter')Admin._searchRN(this.value)">
      <select id="rn_status" style="padding:8px 12px;border:1px solid var(--border);border-radius:10px" onchange="Admin._filterRN(this.value)">
        ${statuses.map(s=>`<option value="${s}" ${_rnStatus===s?'selected':''}>${s||'全部状态'}</option>`).join('')}
      </select>
      <button class="btn btn-sm" onclick="Admin._searchRN(document.getElementById('rn_kw').value)">搜索</button>
    </div></div>
    <table class="admin-table mt8"><tr><th>姓名</th><th>学号</th><th>证件类型</th><th>证件号</th><th>状态</th><th>提交时间</th><th>审核时间</th><th>操作</th></tr>
      ${list.map(u=>`<tr><td>${U.esc(u.name)}</td><td>${U.esc(u.sid)}</td><td>${U.esc(u.idCardType||'-')}</td><td>${U.esc(u.idCardNoMasked||'-')}</td><td>${U.statusTag(u.realNameStatus)}</td><td>${u.realNameSubmitAt?U.fmtTime(u.realNameSubmitAt):'-'}</td><td>${u.realNameAuditAt?U.fmtTime(u.realNameAuditAt):'-'}</td><td>${u.realNameStatus==='待审核'?`<button class="btn btn-sm" onclick="Admin._rnDetail('${u.id}')">审核</button>`:`<button class="btn btn-sm btn-line" onclick="Admin._rnDetail('${u.id}')">详情</button>`}</td></tr>`).join('')||'<tr><td colspan="8" class="muted">无</td></tr>'}
    </table>`;
  }
  function _searchRN(v){ _rnKw=v||''; show('realname'); }
  function _filterRN(s){ _rnStatus=s||''; show('realname'); }
  function _rnDetail(userId){
    const u=S.Admin.realNameDetail(userId, me()?me().id:null);
    if(!u){ U.toastError('用户不存在'); return; }
    U.modal({ title:'实名详情 - '+u.name, html:`
      <div class="info-row"><span>姓名</span><b>${U.esc(u.name)}</b></div>
      <div class="info-row"><span>学号</span><b>${U.esc(u.sid)}</b></div>
      <div class="info-row"><span>班级</span><b>${U.esc(u.class)}</b></div>
      <div class="info-row"><span>手机号</span><b>${U.esc(u.phone||'')}</b></div>
      <div class="info-row"><span>证件类型</span><b>${U.esc(u.idCardType||'-')}</b></div>
      <div class="info-row"><span>证件号</span><b>${U.esc(u.idCardNo||'-')}</b></div>
      <div class="info-row"><span>状态</span>${U.statusTag(u.realNameStatus)}</div>
      ${u.realNameRejectReason?`<div class="info-row"><span>驳回原因</span><b style="color:var(--danger)">${U.esc(u.realNameRejectReason)}</b></div>`:''}
      ${u.realNameStatus==='待审核'?`<div class="mt8"><input id="rn_reject_reason" placeholder="驳回原因（驳回时必填）" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;margin-bottom:8px"></div>`:''}
    `, buttons: u.realNameStatus==='待审核'?[
      {text:'取消',cls:'btn-line'},
<<<<<<< HEAD
      {text:'驳回',cls:'btn-danger',handler:()=>{ const reason=document.getElementById('rn_reject_reason').value.trim(); if(!reason){ U.toastError('驳回必须填写原因'); return false; } const r=S.Admin.realNameAudit(userId,false,reason,me()?me().id:null); if(!r.ok){ U.toastError(r.msg); return false; } U.toastSuccess('已驳回'); show('realname'); }},
      {text:'通过',handler:()=>{ const r=S.Admin.realNameAudit(userId,true,'',me()?me().id:null); if(!r.ok){ U.toastError(r.msg); return false; } U.toastSuccess('已通过'); show('realname'); }}
=======
      {text:'驳回',cls:'btn-danger',handler:async()=>{ const reason=document.getElementById('rn_reject_reason').value.trim(); if(!reason){ U.toastError('驳回必须填写原因'); return false; } const r=await S.Admin.realNameAudit(userId,false,reason,me()?me().id:null); if(!r.ok){ U.toastError(r.msg); return false; } U.toastSuccess('已驳回'); show('realname'); }},
      {text:'通过',handler:async()=>{ const r=await S.Admin.realNameAudit(userId,true,'',me()?me().id:null); if(!r.ok){ U.toastError(r.msg); return false; } U.toastSuccess('已通过'); show('realname'); }}
>>>>>>> a81ec7a (feat: 前端切 txc 模式适配 + 纳入 txc-backend 后端工程 + deploy 部署目录)
    ]:[{text:'关闭',cls:'btn-line'}] });
  }

  /* ===== 信用管理 ===== */
  let _crKw='', _crRule='';
  function viewCredit(){
    const list=S.Admin.creditList({kw:_crKw, ruleCode:_crRule});
    const cfg=S.Credit.config();
    const st=S.Credit.stats();
    const low=S.Credit.lowList();
    const c=cfg.config||{};
    const ruleName=code=>{ if(code==='MANUAL'||code==='MANUAL_SET') return code==='MANUAL_SET'?'手动设置':'手动调整'; const r=cfg.rules.find(x=>x.code===code); return r?r.name:code; };
    return `<h2>信用管理</h2>

    <!-- 统计卡片 -->
    <div class="card card-pad"><b>信用概览</b>
      <div class="row gap8 mt8" style="flex-wrap:wrap">
        <div class="k" style="min-width:90px"><b>${st.total}</b><span>总用户</span></div>
        <div class="k" style="min-width:90px"><b style="color:#3cc68a">${st.dist.excellent}</b><span>优秀</span></div>
        <div class="k" style="min-width:90px"><b style="color:#3a7afe">${st.dist.good}</b><span>良好</span></div>
        <div class="k" style="min-width:90px"><b style="color:#ff6b6b">${st.dist.poor}</b><span>待改进</span></div>
        <div class="k" style="min-width:90px"><b style="color:#ff6b6b">${st.dist.warn}</b><span>预警(&lt;${c.warnThreshold??60})</span></div>
        <div class="k" style="min-width:90px"><b style="color:#ff6b6b">${st.dist.blocked}</b><span>受限(&lt;${c.lowThreshold??40})</span></div>
        <div class="k" style="min-width:90px"><b>${st.recent7}</b><span>近7日变动</span></div>
        <div class="k" style="min-width:90px"><b>${st.totalLogs}</b><span>流水总数</span></div>
      </div>
      ${st.ruleTop.length?`<div class="mt8 muted">扣分原因 Top：${st.ruleTop.map(([code,n])=>U.esc(ruleName(code))+' ×'+n).join('，')}</div>`:''}
    </div>

    <!-- 信用规则管理 -->
    <div class="card card-pad"><div class="between"><b>信用规则（${cfg.rules.length}）</b><button class="btn btn-sm" onclick="Admin._addRule()">+ 新增规则</button></div>
      <table class="admin-table mt8"><tr><th>编码</th><th>名称</th><th>场景</th><th>变动值</th><th>状态</th><th>操作</th></tr>
      ${cfg.rules.map(r=>`<tr><td>${U.esc(r.code)}</td><td>${U.esc(r.name)}${r.desc?`<div class="muted" style="font-size:12px">${U.esc(r.desc)}</div>`:''}</td><td>${U.esc(r.scene||'')}</td><td style="color:${(r.delta||0)<0?'var(--danger)':'#3cc68a'};font-weight:600">${(r.delta||0)>0?'+':''}${r.delta||0}</td><td>${r.enabled?'<span class="tag">启用</span>':'<span class="tag" style="background:#eee;color:#999">停用</span>'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._editRule('${r.code}')">编辑</button> <button class="btn btn-sm btn-line" onclick="Admin._toggleRule('${r.code}')">${r.enabled?'停用':'启用'}</button> <button class="btn btn-sm ${['TRADE_CANCEL','REPORT_VERIFIED'].includes(r.code)?'btn-line':'btn-danger'}" ${['TRADE_CANCEL','REPORT_VERIFIED'].includes(r.code)?'disabled style="opacity:.5"':''} onclick="Admin._delRule('${r.code}')">删除</button></td></tr>`).join('')}
      </table>
    </div>

    <!-- 阈值配置 -->
    <div class="card card-pad"><b>阈值与门槛配置</b>
      <div class="row gap8 mt8" style="flex-wrap:wrap;align-items:center">
        <label class="muted" style="font-size:13px">初始分</label><input id="cc_initial" type="number" value="${c.initial??100}" style="width:70px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">下限</label><input id="cc_min" type="number" value="${c.min??0}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">上限</label><input id="cc_max" type="number" value="${c.max??100}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">优秀≥</label><input id="cc_excellent" type="number" value="${c.excellent??85}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">良好≥</label><input id="cc_good" type="number" value="${c.good??60}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">预警&lt;</label><input id="cc_warn" type="number" value="${c.warnThreshold??60}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <label class="muted" style="font-size:13px">受限&lt;</label><input id="cc_low" type="number" value="${c.lowThreshold??40}" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:8px">
        <button class="btn btn-sm" onclick="Admin._saveCreditConfig()">保存配置</button>
      </div>
      <div class="muted mt8" style="font-size:12px">说明：低于"预警"门槛进入预警名单；低于"受限"门槛禁止发布帖子/委托/闲置与接单。</div>
    </div>

    <!-- 低信用预警 -->
    <div class="card card-pad"><b>低信用预警用户（${low.length}）</b>
      ${low.length?`<table class="admin-table mt8"><tr><th>姓名</th><th>学号</th><th>学院</th><th>信用分</th><th>等级</th><th>状态</th><th>操作</th></tr>
        ${low.map(u=>`<tr><td>${U.esc(u.name)}</td><td>${U.esc(u.sid)}</td><td>${U.esc((Store.all('colleges').find(x=>x.id===u.college)||{}).name||'')}</td><td style="color:${U.creditLevel(u.credit).color};font-weight:600">${u.credit}</td><td>${U.creditLevel(u.credit).level}</td><td>${(u.credit||0)<(c.lowThreshold??40)?'<span class="tag tag-red">受限</span>':'<span class="tag">预警</span>'}</td><td><button class="btn btn-sm btn-line" onclick="Admin._credit('${u.id}',${u.credit})">调整</button></td></tr>`).join('')}
      </table>`:'<div class="muted mt8">暂无预警用户</div>'}
    </div>

    <!-- 信用流水 -->
    <div class="card card-pad"><div class="between"><b>信用流水（${list.length}）</b></div>
      <div class="row gap8 mt8">
        <input id="cr_kw" style="flex:1;padding:8px 12px;border:1px solid var(--border);border-radius:10px" placeholder="按姓名/学号搜索" value="${U.esc(_crKw)}" onkeydown="if(event.key==='Enter')Admin._searchCR(this.value)">
        <select id="cr_rule" style="padding:8px 12px;border:1px solid var(--border);border-radius:10px" onchange="Admin._filterCR(this.value)">
          <option value="">全部规则</option>
          ${cfg.rules.map(r=>`<option value="${r.code}" ${_crRule===r.code?'selected':''}>${U.esc(r.name)}</option>`).join('')}
          <option value="MANUAL" ${_crRule==='MANUAL'?'selected':''}>手动调整</option>
          <option value="MANUAL_SET" ${_crRule==='MANUAL_SET'?'selected':''}>手动设置</option>
        </select>
        <button class="btn btn-sm" onclick="Admin._searchCR(document.getElementById('cr_kw').value)">搜索</button>
      </div>
      <table class="admin-table mt8"><tr><th>用户</th><th>规则</th><th>变动</th><th>变动前</th><th>变动后</th><th>原因</th><th>操作人</th><th>时间</th></tr>
        ${list.map(l=>{const u=Store.find('users',l.userId)||{};const op=l.operator&&l.operator!=='system'?(Store.find('users',l.operator)||{}).name:'系统';return `<tr><td>${U.esc(u.name||l.userId)}</td><td>${U.esc(ruleName(l.ruleCode))}</td><td style="color:${l.delta<0?'var(--danger)':'#3cc68a'};font-weight:600">${l.delta>0?'+':''}${l.delta}</td><td>${l.before}</td><td>${l.after}</td><td>${U.esc(l.reason)}</td><td>${U.esc(op)}</td><td>${U.fmtTime(l.ts)}</td></tr>`;}).join('')||'<tr><td colspan="8" class="muted">暂无记录</td></tr>'}
      </table>
    </div>`;
  }
  function _searchCR(v){ _crKw=v||''; show('credit'); }
  function _filterCR(r){ _crRule=r||''; show('credit'); }
  /* 新增规则 */
  function _addRule(){
    U.modal({ title:'新增信用规则', html:`
      <div class="field"><label>规则编码（大写下划线，唯一）</label><input id="_r_code" placeholder="如 ORDER_TIMEOUT" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>名称</label><input id="_r_name" placeholder="规则名称" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>场景</label><input id="_r_scene" placeholder="如 委托/论坛/闲置" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>变动值（负数扣分 / 正数加分）</label><input id="_r_delta" type="number" placeholder="如 -5 或 +2" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>说明</label><input id="_r_desc" placeholder="规则说明（选填）" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'新增',handler:()=>{ const o={code:document.getElementById('_r_code').value.trim(),name:document.getElementById('_r_name').value.trim(),scene:document.getElementById('_r_scene').value.trim(),delta:document.getElementById('_r_delta').value,desc:document.getElementById('_r_desc').value.trim()}; if(!o.code||!o.name){ U.toastError('编码与名称必填'); return false; } const r=S.Credit.addRule(o, me()?me().id:null); if(!r.ok){ U.toastError(r.msg); return false; } U.toastSuccess('已新增规则'); show('credit'); }}] });
  }
  /* 编辑规则 */
  function _editRule(code){
    const r=Store.all('creditRules').find(x=>x.code===code); if(!r) return;
    U.modal({ title:'编辑规则：'+code, html:`
      <div class="field"><label>名称</label><input id="_r_name" value="${U.esc(r.name)}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>场景</label><input id="_r_scene" value="${U.esc(r.scene||'')}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>变动值</label><input id="_r_delta" type="number" value="${r.delta||0}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>
      <div class="field"><label>说明</label><input id="_r_desc" value="${U.esc(r.desc||'')}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px"></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'保存',handler:()=>{ const patch={name:document.getElementById('_r_name').value.trim(),scene:document.getElementById('_r_scene').value.trim(),delta:document.getElementById('_r_delta').value,desc:document.getElementById('_r_desc').value.trim()}; const res=S.Credit.updateRule(code, patch, me()?me().id:null); if(!res.ok){ U.toastError(res.msg); return false; } U.toastSuccess('已保存'); show('credit'); }}] });
  }
  function _toggleRule(code){ const r=S.Credit.toggleRule(code, me()?me().id:null); if(!r.ok){ U.toastError(r.msg); return; } U.toastSuccess(r.enabled?'已启用':'已停用'); show('credit'); }
  function _delRule(code){ U.confirm('确定删除该规则？',()=>{ const r=S.Credit.removeRule(code, me()?me().id:null); if(!r.ok){ U.toastError(r.msg); return; } U.toastSuccess('已删除'); show('credit'); }); }
  function _saveCreditConfig(){
    const patch={ initial:Number(document.getElementById('cc_initial').value)||0, min:Number(document.getElementById('cc_min').value)||0, max:Number(document.getElementById('cc_max').value)||100, excellent:Number(document.getElementById('cc_excellent').value)||85, good:Number(document.getElementById('cc_good').value)||60, warnThreshold:Number(document.getElementById('cc_warn').value)||60, lowThreshold:Number(document.getElementById('cc_low').value)||40 };
    if(patch.good>=patch.excellent){ U.toastError('良好阈值须小于优秀阈值'); return; }
    if(patch.lowThreshold>=patch.warnThreshold){ U.toastError('受限门槛须小于预警门槛'); return; }
    const r=S.Credit.saveConfig(patch, me()?me().id:null); if(!r.ok){ U.toastError(r.msg); return; } U.toastSuccess('配置已保存'); show('credit');
  }

  async function _logout(){ await S.Auth.logout(); render(); }

  return { render, _logout, _searchContent, _clearContent, _trace, _delPost, _delComment, _offGoods, _offComm, _ban, _credit, _handleReport, _auditNav,
    _searchRN, _filterRN, _rnDetail, _searchCR, _filterCR, _addRule, _editRule, _toggleRule, _delRule, _saveCreditConfig };
})();
Admin.render();