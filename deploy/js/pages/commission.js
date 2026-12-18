/* pages/commission.js —— 委托（列表/发布/详情/接单/状态机/互评/聊天） */
window.CommPage = (function(){
  const me = ()=>S.Auth.current();

  function list(ctx){
    const u=me();
    const cat=ctx.params.cat||'', status=ctx.params.status||'', kw=ctx.params.kw?decodeURIComponent(ctx.params.kw):'';
    let arr=S.Comm.list({cat,status,kw});
    const pr=_priceRange();
    if(pr){ if(pr.min!=null) arr=arr.filter(c=>Number(c.price)>=pr.min); if(pr.max!=null) arr=arr.filter(c=>Number(c.price)<=pr.max); }
    const sort=ctx.params.sort||'new';
    if(sort==='price') arr=U.sortBy(arr,'price','asc'); else if(sort==='hot') arr=U.sortBy(arr,'hot','desc'); else arr=U.sortBy(arr,'created','desc');
    const listHtml = arr.length? Components.paged('commlist', arr, Components.commItem, 6) : Components.empty('📋','暂无委托，发布一个试试');
    return `${Components.navbar('委托',{right:Components.topRight()})}
    <div class="page">
      ${Components.searchBar('搜索委托…','+ 发布','CommPage._new()')}
      <div class="filter-bar">
        <span class="f ${!cat?'active':''}" onclick="Router.go('/commission')">全部</span>
        ${S.Comm.CATS.map(c=>`<span class="f ${cat===c?'active':''}" onclick="Router.go('/commission/cat/${encodeURIComponent(c)}')">${U.esc(c)}</span>`).join('')}
      </div>
      <div class="filter-bar">
        <span class="f ${!status?'active':''}" onclick="Router.go('/commission')">全部状态</span>
        ${S.Comm.STATUS.map(s=>`<span class="f ${status===s?'active':''}" onclick="Router.go('/commission/status/${encodeURIComponent(s)}')">${U.esc(s)}</span>`).join('')}
      </div>
      <div class="filter-row">
        <input class="price-in" id="cm_min" type="number" placeholder="最低价" value="${pr&&pr.min!=null?pr.min:''}">
        <span class="muted">-</span>
        <input class="price-in" id="cm_max" type="number" placeholder="最高价" value="${pr&&pr.max!=null?pr.max:''}">
        <select class="sort-sel" id="cm_sort" onchange="Router.go('/commission/sort/'+this.value)">
          <option value="new" ${sort==='new'?'selected':''}>最新</option>
          <option value="price" ${sort==='price'?'selected':''}>价格</option>
        </select>
        <button class="btn btn-sm" onclick="CommPage._applyPrice()">筛选</button>
      </div>
      ${pr?`<div class="muted" style="margin:2px 0 8px">已按价格 ¥${pr.min!=null?pr.min:'不限'} – ¥${pr.max!=null?pr.max:'不限'} 筛选 · <a onclick="CommPage._clearPrice()">清除</a></div>`:''}
      <div class="muted" style="margin:2px 0 10px">共 ${arr.length} 个委托 · <a onclick="Router.go('/mine/commission')">我的委托</a></div>
      ${listHtml}
    </div>${Components.tabbar('/commission')}`;
  }
  /* 价格区间筛选（写入 sessionStorage，重新渲染列表时生效） */
  function _priceRange(){ try{ return U.safeJson(sessionStorage.getItem('cm_price'), null); }catch(e){ return null; } }
  function _applyPrice(){
    const mn=document.getElementById('cm_min').value, mx=document.getElementById('cm_max').value, p={};
    if(mn!=='') p.min=Number(mn); if(mx!=='') p.max=Number(mx);
    if(p.min!=null&&p.max!=null&&p.min>p.max){ U.toastError('最低价不能大于最高价'); return; }
    if(p.min==null&&p.max==null) sessionStorage.removeItem('cm_price');
    else sessionStorage.setItem('cm_price', JSON.stringify(p));
    U.toastSuccess(p.min==null&&p.max==null?'已取消价格筛选':'筛选完成');
    Router.go(Router.current||'/commission');
  }
  function _clearPrice(){ sessionStorage.removeItem('cm_price'); Router.go(Router.current||'/commission'); }
  function _new(){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } Router.go('/commission/new'); }

  function newComm(){
    const u=me(); if(!u) return AuthPage.login();
    const prefill=sessionStorage.getItem('ai_prefill_comm')||''; sessionStorage.removeItem('ai_prefill_comm');
    const verifyTip = !u.verified ? `<div class="notice-bar" style="margin-bottom:10px">发布前请先完成实名认证 <a onclick="Router.go('/mine/verify')">去认证</a></div>` : '';
    return `${Components.navbar('发布委托',{back:true})}
    <div class="page">
      ${verifyTip}
      <div class="card card-pad">
        <div class="field"><label>标题</label><input id="m_title" placeholder="如：帮取菜鸟驿站快递"></div>
        <div class="field"><label>详细描述</label><textarea id="m_desc" rows="4" placeholder="说清楚要点、时间、要求">${U.esc(prefill)}</textarea></div>
        <div class="field"><label>分类</label><select id="m_cat">${S.Comm.CATS.map(c=>`<option>${c}</option>`).join('')}</select></div>
        <div class="field"><label>期望价格（¥）</label><input id="m_price" type="number" placeholder="大于0，如 10"></div>
        <div class="field"><label>截止时间</label><input id="m_deadline" type="datetime-local"></div>
        <div class="field"><label>地点 / 联系方式</label><input id="m_loc" placeholder="如 菜鸟驿站A区 / 电话微信"></div>
        <div class="field"><label>图片（选填，最多 3 张）</label><div id="m_imgs" class="img-row">${_imgsHtml()}</div><button class="btn btn-line btn-sm" onclick="CommPage._addImg()">＋ 添加图片</button></div>
        <div class="field"><label class="row between"><span>允许议价</span><span class="switch"><input type="checkbox" id="m_barg"><span class="sl"></span></span></label></div>
        <button class="btn btn-block" onclick="CommPage._submit()">发布</button>
        <p class="muted mt8">说明：演示模拟交易，不涉及真实支付。</p>
      </div>
    </div>`;
  }
  let _imgs=[];
  function _imgsHtml(){ return _imgs.map((s,i)=>`<span class="img-cell"><img src="${U.safeImg(s)}" class="img-prev"><span class="img-del" onclick="CommPage._rmImg(${i})">×</span></span>`).join(''); }
  function _addImg(){ if(_imgs.length>=3){ U.toastError('最多上传 3 张图片'); return; } U.pickImage((data)=>{ _imgs.push(data); _renderImgs(); }); }
  function _renderImgs(){ const w=document.getElementById('m_imgs'); if(!w) return; w.innerHTML=_imgsHtml(); }
  function _rmImg(i){ _imgs.splice(i,1); _renderImgs(); }
  function _submit(){
    const u=me(); const title=document.getElementById('m_title').value.trim();
    const desc=document.getElementById('m_desc').value.trim();
    const category=document.getElementById('m_cat').value;
    const price=Number(document.getElementById('m_price').value);
    const dl=document.getElementById('m_deadline').value;
    const location=document.getElementById('m_loc').value.trim();
    const bargainable=document.getElementById('m_barg').checked;
    const err=U.validate([{label:'标题',value:title,rules:['required']},{label:'描述',value:desc,rules:['required']},{label:'价格',value:price,rules:['price']},{label:'截止时间',value:dl,rules:['required']},{label:'地点',value:location,rules:['required']}]);
    if(err){ U.toastError(err); return; }
    const deadline=new Date(dl).getTime();
    if(deadline<Date.now()){ U.toastError('截止时间需晚于当前时间'); return; }
    const r=S.Comm.create({publisherId:u.id,title,desc,category,price,deadline,location,bargainable,images:_imgs.slice()});
    if(r&&r.ok===false){ U.toastError(r.msg); return; }
    _imgs=[]; U.toastSuccess('发布成功'); Router.go('/commission');
  }

  function detail(ctx){
    const u=me(); const c=S.Comm.get(ctx.params.id);
    if(!c) return `${Components.navbar('订单详情',{back:true})}<div class="page">${Components.empty('🚫','订单不存在或已删除')}</div>`;
    const uid=u?u.id:'';
    const isPub=uid===c.publisherId, isAcc=uid===c.acceptedBy;
    const bids=S.Comm.bids(c.id).filter(b=>isPub||b.userId===uid);
    const myBid=u?S.Comm.bids(c.id).find(b=>b.userId===uid):null;
    const msgs=S.Comm.messages(c.id);
    const timeline=c.timeline||[];
    const reviews=Store.all('reviews').filter(r=>r.commissionId===c.id);
    const canReapply = !!(myBid && myBid.status==='未选中');
    const canBid = c.status==='待接单' && u && !isPub && (!myBid || canReapply) && u.verified;
    const needVerify = c.status==='待接单' && u && !isPub && (!myBid || canReapply) && !u.verified;

    return `${Components.navbar('订单详情',{back:true})}
    <div class="page">
      <div class="card card-pad">
        <div class="between"><h3 style="margin:0">${U.esc(c.title)}</h3>${U.statusTag(c.status)}</div>
        <div class="muted mt8">${U.esc(c.category)} · <span style="color:var(--danger);font-weight:600">${U.money(c.price)}</span> · 截止 ${U.fmtDeadline(c.deadline)} · ${U.esc(c.location)}${c.bargainable?' · 可议价':''}</div>
        <div class="muted" style="font-size:11px">订单号：${U.esc(c.orderNo||c.id)}</div>
        <div style="margin:10px 0;white-space:pre-wrap">${U.esc(c.desc)}</div>
        ${(c.images||[]).map(s=>`<img src="${U.safeImg(s)}" style="border-radius:10px;margin-bottom:6px" alt="">`).join('')}
      </div>
      <div class="card card-pad">
        <b>状态时间线</b>
        <div class="timeline mt8">${timeline.map(t=>`<div class="item"><b>${U.esc(t.status)}</b> <span class="muted">${U.fmtTime(t.ts)}</span></div>`).join('')}</div>
      </div>
      <div class="card card-pad">
        <b>发布人</b>${userLine(c.publisher)}
        ${c.accepter?`<b style="display:block;margin-top:10px">接单人</b>${userLine(c.accepter)}`:''}
      </div>

      ${canBid?`<div class="card card-pad"><b>${canReapply?'重新申请接单':'我要接单'}</b><div class="field mt8"><label>报价（¥）</label><input id="b_quote" type="number" value="${canReapply?myBid.quote:c.price}"></div><div class="field"><label>接单说明</label><textarea id="b_note" rows="2" placeholder="说明你能怎么完成">${canReapply?U.esc(myBid.note||''):''}</textarea></div><button class="btn btn-block" onclick="CommPage._bid('${c.id}')">${canReapply?'重新提交接单申请':'提交接单申请'}</button></div>`:''}
      ${needVerify?`<div class="card card-pad"><p>接单前请先完成实名认证。</p><button class="btn" onclick="Router.go('/mine/verify')">去实名认证</button></div>`:''}
      ${myBid&&!isPub?`<div class="card card-pad">
        <div class="row between"><span>你的接单申请：<b>${U.money(myBid.quote)}</b></span>${U.statusTag(myBid.status)}</div>
        ${myBid.status==='未选中'?`<div class="muted mt8">该申请已撤回或未被选中${c.status==='待接单'?'，可重新申请。':'。'}</div>`:''}
        ${myBid.status==='待选'&&c.status==='待接单'?`<button class="btn btn-block btn-line mt8" onclick="CommPage._withdrawBid('${myBid.id}')">取消接单申请</button>`:''}
        ${canReapply&&c.status==='待接单'?`<button class="btn btn-block mt8" onclick="CommPage._focusBid()">重新申请</button>`:''}
      </div>`:''}
      ${isPub&&bids.length?`<div class="card card-pad"><b>收到的接单申请（${bids.length}）</b>${bids.map(b=>{const bu=S.User.get(b.userId)||{name:'用户'};return `<div class="row mt8"><div class="grow">${Components.avatar(bu,32)}<b style="margin-left:6px">${U.esc(bu.name)}</b> <span class="muted">报 ${U.money(b.quote)}</span><div class="muted">${U.esc(b.note)}</div></div>${c.status==='待接单'?`<button class="btn btn-sm" onclick="CommPage._accept('${c.id}','${b.id}')">选定</button>`:`<span class="muted">${b.status}</span>`}</div>`;}).join('')}</div>`:''}

      ${(isPub||isAcc)?statusBtns(c,isPub?'pub':'acc'):''}

      ${c.status==='已完成'&&u&&!reviews.find(r=>r.from===u.id)&&(isPub||isAcc)?`<div class="card card-pad"><b>评价对方</b><div class="field mt8"><label>评分</label><div id="rv_star" class="star-input">${[1,2,3,4,5].map(n=>`<span onclick="CommPage._setStar(${n})">☆</span>`).join('')}</div></div><div class="field"><label>评价</label><textarea id="rv_content" rows="2" placeholder="说说这次体验"></textarea></div><button class="btn btn-block" onclick="CommPage._review('${c.id}')">提交评价</button></div>`:''}
      ${reviews.length?`<div class="card card-pad"><b>交易评价</b>${reviews.map(r=>{const ru=S.User.get(r.from)||{name:'用户'};return `<div class="mt8"><b>${U.esc(ru.name)}</b> ${U.stars(r.score)}<div class="muted">${U.esc(r.content)}</div></div>`;}).join('')}</div>`:''}

      <div class="card card-pad">
        <b>留言 / 聊天（本地模拟）</b>
        <div class="chat-box">${msgs.length?msgs.map(m=>{const mu=S.User.get(m.from)||{name:'用户'};return `<div class="chat-item ${m.from===uid?'me':'other'}">${U.esc(m.content)}<div class="muted" style="font-size:10px">${U.esc(mu.name)} ${U.fmtTime(m.ts)}</div></div>`;}).join(''):'<div class="muted">暂无留言</div>'}</div>
        ${u?`<div class="row gap8"><input id="msg_input" style="flex:1" placeholder="输入留言…" onkeydown="if(event.key==='Enter')CommPage._sendMsg('${c.id}')"><button class="btn btn-sm" onclick="CommPage._sendMsg('${c.id}')">发送</button></div>`:`<button class="btn btn-sm btn-line" onclick="Router.go('/login')">登录后可留言</button>`}
      </div>
      <div class="row between">
        <button class="btn btn-sm btn-line" onclick="CommPage._collect('${c.id}')">${u&&c.collectors.includes(u.id)?'已收藏':'收藏'} ${c.collectCount||0}</button>
        ${u&&!isPub?`<button class="btn btn-sm btn-line" onclick="CommPage._report('${c.id}')">举报</button>`:''}
      </div>
    </div>`;
  }
  function userLine(x){ if(!x) return ''; return `<div class="row mt8" onclick="Router.go('/user/${x.id}')">${Components.avatar(x,36)}<div class="grow"><b>${U.esc(x.name)}</b><div class="muted">${U.esc(x.class||'')} · 信用 ${x.credit}</div></div></div>`; }
  function statusBtns(c,role){
    if(role==='pub'){
      if(c.status==='已接单') return `<button class="btn btn-block mb8" onclick="CommPage._st('${c.id}','进行中')">开始进行</button><button class="btn btn-block btn-danger mb8" onclick="CommPage._cancel('${c.id}')">取消订单</button>`;
      if(c.status==='进行中') return `<button class="btn btn-block mb8" onclick="CommPage._st('${c.id}','待验收')">提交验收</button>`;
      if(c.status==='待验收') return `<button class="btn btn-block mb8" onclick="CommPage._st('${c.id}','已完成')">确认完成并结算</button>`;
      if(c.status==='待接单') return `<button class="btn btn-block btn-danger mb8" onclick="CommPage._cancel('${c.id}')">取消订单</button>`;
    }
    if(role==='acc'){
      if(c.status==='进行中') return `<button class="btn btn-block btn-line mb8" onclick="CommPage._urge('${c.id}')">催单</button>`;
      if(c.status==='待验收') return `<button class="btn btn-block mb8" onclick="CommPage._st('${c.id}','已完成')">确认完成</button>`;
    }
    return '';
  }
  function _bid(id){ const q=Number(document.getElementById('b_quote').value),n=document.getElementById('b_note').value.trim();
    const reapply=!!Store.all('bids').find(b=>b.commissionId===id&&b.userId===me().id&&b.status==='未选中');
    const r=S.Comm.bid(id,me().id,q,n); if(r.ok){ U.toastSuccess(reapply?'已重新提交接单申请':'已提交接单申请'); Router.go('/commission/'+id); } else U.toastError(r.msg||'提交失败'); }
  /* 「重新申请」入口：定位到上方的接单申请表单 */
  function _focusBid(){ const el=document.getElementById('b_quote'); if(el){ if(el.scrollIntoView) el.scrollIntoView({behavior:'smooth',block:'center'}); el.focus(); } }
  function _accept(cid,bid){ U.confirm('确认选定该接单人？选定后将冻结对应金额',()=>{ const r=S.Comm.acceptBid(cid,bid,me()?me().id:null); if(r.ok){ U.toastSuccess('已选定接单人'); } else U.toastError(r.msg||'操作失败'); Router.go('/commission/'+cid); }); }
  function _st(cid,st){ U.confirm('确认将订单状态更新为「'+st+'」？',()=>{ const r=S.Comm.changeStatus(cid,st,null,me().id); if(r.ok){ U.toastSuccess('状态已更新'); } else U.toastError(r.msg||'操作失败'); Router.go('/commission/'+cid); }); }
  function _urge(cid){ const c=S.Comm.get(cid); if(!c||!c.acceptedBy){ U.toastError('暂无接单人'); return; }
    Store.insert('notifications',{id:U.uid('n'),userId:c.acceptedBy,type:'订单状态',content:'发布人催单：《'+c.title+'》，请尽快完成',refType:'commission',refId:cid,read:false,ts:Date.now()});
    U.toastSuccess('已催单，接单人会收到提醒'); Router.go('/commission/'+cid); }
  function _cancel(cid){ U.confirm('确认取消该订单？已冻结的演示金额将退回',()=>{ const r=S.Comm.changeStatus(cid,'已取消',null,me().id); if(r.ok){ U.toastSuccess('订单已取消'); } else U.toastError(r.msg||'操作失败'); Router.go('/commission/'+cid); }); }
  function _sendMsg(cid){ const el=document.getElementById('msg_input'); const v=el?el.value.trim():''; if(!v) return; const r=S.Comm.sendMsg(cid,me().id,v); if(r&&r.ok===false){ U.toastError(r.msg); return; } Router.go('/commission/'+cid); }
  /* 接单者撤回自己尚未被选中的接单申请 */
  function _withdrawBid(bidId){ U.confirm('确认取消这条接单申请？',()=>{
    const b=Store.find('bids',bidId);
    const r=S.Comm.withdrawBid(bidId, me()?me().id:null);
    if(r&&r.ok===false){ U.toastError(r.msg||'操作失败'); return; }
    U.toastSuccess('已取消接单申请'); if(b) Router.go('/commission/'+b.commissionId);
  }); }
  function _collect(cid){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } const r=S.Comm.collect(cid,me().id); if(r&&r.ok===false){ U.toastError(r.msg); return; } Router.go('/commission/'+cid); }
  function _report(cid){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } U.prompt('请填写举报原因',v=>{ if(!v){ U.toast('请填写原因'); return; } Store.insert('reports',{id:U.uid('rp'),reporterId:me().id,targetType:'commission',targetId:cid,reason:v,status:'待处理',verifyStatus:'待审核',ts:Date.now()}); U.toastSuccess('已举报'); }); }
  let _star=0;
  function _setStar(n){ _star=n; const el=document.getElementById('rv_star'); if(el) el.innerHTML=[1,2,3,4,5].map(i=>`<span class="${i<=n?'on':''}" onclick="CommPage._setStar(${i})">${i<=n?'★':'☆'}</span>`).join(''); }
  function _review(cid){ const v=document.getElementById('rv_content').value.trim(); if(!_star){ U.toast('请选择评分'); return; }
    const c=S.Comm.get(cid); const u=me(); const to=u.id===c.publisherId?c.acceptedBy:c.publisherId;
    const r=S.Comm.review(cid,u.id,to,_star,v); if(r&&r.ok===false){ U.toastError(r.msg); return; } U.toastSuccess('评价成功'); Router.go('/commission/'+cid); }

  return { list, newComm, detail, _new, _submit, _addImg, _rmImg, _bid, _focusBid, _withdrawBid, _accept, _st, _cancel, _sendMsg, _collect, _report, _setStar, _review, _applyPrice, _clearPrice, _urge };
})();