/* pages/goods.js —— 闲置出物（列表/发布/详情/预订/支付/卖家管理） */
window.GoodsPage = (function(){
  const me = ()=>S.Auth.current();

  function list(ctx){
    const u=me();
    const cat=ctx.params.cat||'', quality=ctx.params.quality||'', kw=ctx.params.kw?decodeURIComponent(ctx.params.kw):'';
    let arr=S.Goods.list({cat,quality,kw});
    const pr=_priceRange();
    if(pr){ if(pr.min!=null) arr=arr.filter(g=>Number(g.price)>=pr.min); if(pr.max!=null) arr=arr.filter(g=>Number(g.price)<=pr.max); }
    const sort=ctx.params.sort||'new';
    if(sort==='price') arr=U.sortBy(arr,'price','asc');
    else if(sort==='hot') arr=U.sortBy(arr,'hot','desc');
    else arr=U.sortBy(arr,'created','desc');
    const listHtml = arr.length? `<div class="goods-grid-wrap">${Components.paged('goodslist', arr, (g)=>`<div class="goods-grid-item">${Components.goodsItem(g)}</div>`, 6)}</div>` : Components.empty('🛍️','暂无闲置，来发布一件');
    return `${Components.navbar('闲置',{right:Components.topRight()})}
    <div class="page">
      ${Components.searchBar('搜索闲置…','+ 发布','GoodsPage._new()')}
      <div class="filter-bar">
        <span class="f ${!cat?'active':''}" onclick="Router.go('/goods')">全部</span>
        ${S.Goods.CATS.map(c=>`<span class="f ${cat===c?'active':''}" onclick="Router.go('/goods/cat/${encodeURIComponent(c)}')">${U.esc(c)}</span>`).join('')}
      </div>
      <div class="filter-bar">
        <span class="f ${!quality?'active':''}" onclick="Router.go('/goods')">全部成色</span>
        ${S.Goods.QUALITY.map(q=>`<span class="f ${quality===q?'active':''}" onclick="Router.go('/goods/quality/${encodeURIComponent(q)}')">${U.esc(q)}</span>`).join('')}
      </div>
      <div class="filter-row">
        <input class="price-in" id="gd_min" type="number" placeholder="最低价" value="${pr&&pr.min!=null?pr.min:''}">
        <span class="muted">-</span>
        <input class="price-in" id="gd_max" type="number" placeholder="最高价" value="${pr&&pr.max!=null?pr.max:''}">
        <select class="sort-sel" id="gd_sort" onchange="Router.go('/goods/sort/'+this.value)">
          <option value="new" ${sort==='new'?'selected':''}>最新</option>
          <option value="hot" ${sort==='hot'?'selected':''}>最热</option>
          <option value="price" ${sort==='price'?'selected':''}>价格</option>
        </select>
        <button class="btn btn-sm" onclick="GoodsPage._applyPrice()">筛选</button>
      </div>
      ${pr?`<div class="muted" style="margin:-2px 0 8px">已按价格 ¥${pr.min!=null?pr.min:'不限'} – ¥${pr.max!=null?pr.max:'不限'} 筛选 · <a onclick="GoodsPage._clearPrice()">清除</a></div>`:''}
      <div class="between mb8"><span class="muted">共 ${arr.length} 件 · <a onclick="Router.go('/mine/goods')">我的闲置</a></span></div>
      ${listHtml}
    </div>${Components.tabbar('/goods')}`;
  }
  function _priceRange(){ try{ return U.safeJson(sessionStorage.getItem('gd_price'), null); }catch(e){ return null; } }
  function _applyPrice(){
    const mn=document.getElementById('gd_min').value, mx=document.getElementById('gd_max').value, p={};
    if(mn!=='') p.min=Number(mn); if(mx!=='') p.max=Number(mx);
    if(p.min!=null&&p.max!=null&&p.min>p.max){ U.toastError('最低价不能大于最高价'); return; }
    if(p.min==null&&p.max==null) sessionStorage.removeItem('gd_price');
    else sessionStorage.setItem('gd_price', JSON.stringify(p));
    U.toastSuccess(p.min==null&&p.max==null?'已取消价格筛选':'筛选完成');
    Router.go(Router.current||'/goods');
  }
  function _clearPrice(){ sessionStorage.removeItem('gd_price'); Router.go(Router.current||'/goods'); }
  function _new(){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } Router.go('/goods/new'); }

  function newGoods(){
    const u=me(); if(!u) return AuthPage.login();
    const prefill=sessionStorage.getItem('ai_prefill_goods')||''; sessionStorage.removeItem('ai_prefill_goods');
    const verifyTip = !u.verified ? `<div class="notice-bar" style="margin-bottom:10px">发布前请先完成实名认证 <a onclick="Router.go('/mine/verify')">去认证</a></div>` : '';
    return `${Components.navbar('发布闲置',{back:true})}
    <div class="page">
      ${verifyTip}
      <div class="card card-pad">
        <div class="field"><label>标题</label><input id="g_title" placeholder="如：iPad mini6 9成新"></div>
        <div class="field"><label>详细描述</label><textarea id="g_desc" rows="4" placeholder="成色、配件、使用情况">${U.esc(prefill)}</textarea></div>
        <div class="field"><label>分类</label><select id="g_cat">${S.Goods.CATS.map(c=>`<option>${c}</option>`).join('')}</select></div>
        <div class="field"><label>成色</label><select id="g_quality">${S.Goods.QUALITY.map(q=>`<option>${q}</option>`).join('')}</select></div>
        <div class="field"><label>售价（¥）</label><input id="g_price" type="number"></div>
        <div class="field"><label>原价（¥，可选）</label><input id="g_origin" type="number"></div>
        <div class="field"><label>交易地点</label><div class="row gap8"><input id="g_loc" placeholder="如 校内面交" style="flex:1"><button type="button" class="btn btn-sm btn-line" onclick="GoodsPage._pickLoc()">定位</button></div></div>
        <div class="field"><label>联系方式</label><input id="g_contact" placeholder="手机号/微信（选填）"></div>
        <div class="field"><label class="row between"><span>支持小刀</span><span class="switch"><input type="checkbox" id="g_barg"><span class="sl"></span></span></label></div>
        <div class="field"><label>图片（从相册选择）</label><div id="g_imgs" class="img-row"></div><button class="btn btn-line btn-sm" onclick="GoodsPage._addImg()">＋ 添加图片</button></div>
        <button class="btn btn-block" onclick="GoodsPage._submit()">发布</button>
        <p class="muted mt8">说明：演示模拟交易，不涉及真实支付。</p>
      </div>
    </div>`;
  }
  let _imgs=[];
  function _addImg(){ if(_imgs.length>=3){ U.toastError('最多上传 3 张图片'); return; } U.pickImage((data)=>{ _imgs.push(data); _renderImgs(); }); }
  function _renderImgs(){ const w=document.getElementById('g_imgs'); if(!w) return;
    w.innerHTML=_imgs.map((s,i)=>`<span class="img-cell"><img src="${U.safeImg(s)}" class="img-prev"><span class="img-del" onclick="GoodsPage._rmImg(${i})">×</span></span>`).join(''); }
  function _rmImg(i){ _imgs.splice(i,1); _renderImgs(); }
  function _submit(){
    const u=me(); const title=document.getElementById('g_title').value.trim();
    const desc=document.getElementById('g_desc').value.trim();
    const category=document.getElementById('g_cat').value, quality=document.getElementById('g_quality').value;
    const price=Number(document.getElementById('g_price').value), origin=Number(document.getElementById('g_origin').value)||0;
    const location=document.getElementById('g_loc').value.trim(), contact=document.getElementById('g_contact').value.trim();
    const bargainable=document.getElementById('g_barg').checked;
    const err=U.validate([{label:'标题',value:title,rules:['required']},{label:'描述',value:desc,rules:['required']},{label:'售价',value:price,rules:['price']},{label:'地点',value:location,rules:['required']}]);
    if(err){ U.toastError(err); return; }
    const r=S.Goods.create({sellerId:u.id,title,desc,category,quality,price,origin,location,contact,bargainable,images:_imgs.slice()});
    if(r&&r.ok===false){ U.toastError(r.msg); return; }
    _imgs=[]; U.toastSuccess('发布成功'); Router.go('/goods');
  }

  function detail(ctx){
    const u=me(); const g=S.Goods.get(ctx.params.id);
    if(!g) return `${Components.navbar('闲置详情',{back:true})}<div class="page">${Components.empty('🚫','物品不存在或已删除')}</div>`;
    const uid=u?u.id:'';
    const isSeller=g.sellerId===uid; const collected=u?g.collectors.includes(uid):false;
    const wants=S.Goods.wants(g.sellerId).filter(w=>w.goodsId===g.id);
    /* 买家自己最近一次申请：决定详情页展示「撤回申请 / 取消预订 / 重新申请」中的哪一个 */
    const myWant=u?Store.all('goodsWants').filter(w=>w.goodsId===g.id&&w.userId===uid).sort((a,b)=>(b.ts||0)-(a.ts||0))[0]:null;
    const canPay = u && !isSeller && (g.status==='在售' || (g.status==='已预订'&&g.buyerId===uid));
    return `${Components.navbar('闲置详情',{back:true})}
    <div class="page">
      <div class="card card-pad">
        ${(g.images||[]).map(s=>`<img src="${U.safeImg(s)}" style="border-radius:10px;margin-bottom:6px" alt="">`).join('')}
        <h3 style="margin:6px 0">${U.esc(g.title)}</h3>
        <div class="row between"><span style="color:var(--danger);font-size:20px;font-weight:600">${U.money(g.price)}</span>${g.origin?`<span class="muted" style="text-decoration:line-through">原价 ${U.money(g.origin)}</span>`:''}</div>
        <div class="mt8"><span class="tag tag-gray">${U.esc(g.quality)}</span><span class="tag tag-gray">${U.esc(g.category)}</span>${g.bargainable?'<span class="tag">可小刀</span>':''}${U.statusTag(g.status)}</div>
        ${g.status==='已预订'?'<div class="muted mt8">预订保留 24 小时，超时未支付将自动释放并重新上架。</div>':''}
        <div class="muted mt8">交易地点：${U.esc(g.location)} · 订单号 ${U.esc(g.orderNo||g.id)}</div>
        <div style="margin:10px 0;white-space:pre-wrap">${U.esc(g.desc)}</div>
      </div>
      <div class="card card-pad">
        <b>卖家信息</b>
        <div class="row mt8" onclick="Router.go('/user/${g.sellerId}')">${Components.avatar(g.seller,40)}<div class="grow"><b>${U.esc(g.seller?g.seller.name:'未知')}</b><div class="muted">${U.esc(g.seller?g.seller.class:'')} · 信用 ${g.seller?g.seller.credit:'-'} · ${g.seller&&g.seller.verified?'已认证':'未认证'}</div></div></div>
      </div>
      ${isSeller?sellerBtns(g):''}
      ${u&&!isSeller?buyerPanel(g,myWant):''}
      ${canPay?`<button class="btn btn-block btn-line mb8" onclick="GoodsPage._pay('${g.id}')">模拟支付 ${U.money(g.price)}</button>`:''}
      ${!u&&g.status!=='已售出'&&g.status!=='已下架'?`<button class="btn btn-block btn-line mb8" onclick="Router.go('/login')">登录后预订 / 购买</button>`:''}
      <div class="row between">
        <button class="btn btn-sm ${collected?'':'btn-line'}" onclick="GoodsPage._collect('${g.id}')">${collected?'已收藏':'收藏'} ${g.collectCount||0}</button>
        ${u&&!isSeller?`<button class="btn btn-sm btn-line" onclick="GoodsPage._report('${g.id}')">举报</button>`:''}
      </div>
      ${isSeller&&wants.length?`<div class="card card-pad"><b>收到的想要（${wants.length}）</b>${wants.map(w=>{const wu=S.User.get(w.userId)||{name:'用户'};return `<div class="row mt8"><div class="grow">${Components.avatar(wu,32)}<b style="margin-left:6px">${U.esc(wu.name)}</b><div class="muted">${U.esc(w.note||'')}</div></div>${w.status==='待处理'?`<button class="btn btn-sm" onclick="GoodsPage._acceptWant('${w.id}')">接受</button><button class="btn btn-sm btn-line" onclick="GoodsPage._rejectWant('${w.id}')">拒绝</button>`:`<span class="muted">${U.statusTag(w.status)}</span>`}</div>`;}).join('')}</div>`:''}
      <p class="muted" style="text-align:center;font-size:11px">演示模拟交易，不涉及真实支付。</p>
    </div>`;
  }
  /* 买家视角：申请中→撤回申请；已接受→取消预订；被关闭→可重新申请 */
  function buyerPanel(g,myWant){
    const uid=me()?me().id:''; let s='';
    if(myWant&&myWant.status==='待处理'){
      s+=`<div class="card card-pad mb8"><div class="row between"><b>你的预订申请</b>${U.statusTag('待处理')}</div>
        <div class="muted mt8">已发送给卖家，等待确认；确认前可随时撤回。</div>
        <button class="btn btn-block btn-line mt8" onclick="GoodsPage._withdrawWant('${myWant.id}')">撤回申请</button></div>`;
    }
    if(g.status==='在售'&&(!myWant||myWant.status!=='待处理')){
      s+=`<button class="btn btn-block mb8" onclick="GoodsPage._want('${g.id}')">${myWant?'重新申请预订':'我想要（预订）'}</button>`;
    }
    if(g.status==='已预订'&&g.buyerId===uid){
      s+=`<button class="btn btn-block btn-line mb8" onclick="GoodsPage._cancelReserve('${g.id}')">取消预订</button>`;
    }
    if(g.status==='已预订'&&g.buyerId!==uid){
      s+=`<div class="card card-pad muted">该物品已被其他同学预订，若超时未支付会自动释放回在售。</div>`;
    }
    return s;
  }
  function sellerBtns(g){
    let s=`<div class="card card-pad"><b>卖家操作</b><div class="row gap8 mt8">`;
    if(g.status==='在售'||g.status==='已下架') s+=`<button class="btn btn-sm" onclick="GoodsPage._edit('${g.id}')">编辑价格</button>`;
    if(g.status==='在售') s+=`<button class="btn btn-sm btn-line" onclick="GoodsPage._off('${g.id}')">下架</button>`;
    if(g.status==='已下架') s+=`<button class="btn btn-sm" onclick="GoodsPage._on('${g.id}')">重新上架</button>`;
    if(g.status==='已预订') s+=`<button class="btn btn-sm btn-line" onclick="GoodsPage._cancelReserve('${g.id}')">取消预订</button>`;
    s+=`</div></div>`; return s;
  }
  function _want(id){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } U.prompt('给卖家留言',v=>{ const r=S.Goods.want(id,me().id,v||''); if(r.ok){ U.toastSuccess('已发送预订申请，等待卖家确认'); Router.go('/goods/'+id); } else U.toastError(r.msg); }); }
  function _pay(id){
    U.modal({ title:'选择支付方式', html:`
      <div style="padding:12px 0">
        <button class="btn btn-block" style="margin-bottom:8px;background:#07c160;color:#fff;border:none" onclick="GoodsPage._doPay('${id}','wechat')">微信支付</button>
        <button class="btn btn-block" style="background:#1677ff;color:#fff;border:none" onclick="GoodsPage._doPay('${id}','alipay')">支付宝</button>
        <p class="muted mt8" style="font-size:12px;text-align:center">演示模式：选择后模拟支付流程</p>
      </div>`,
      buttons:[{text:'取消',cls:'btn-line'}]
    });
  }
  function _doPay(id,channel){
    U.loading('正在创建订单…');
    setTimeout(()=>{
      U.removeLoading();
      U.loading(channel==='wechat'?'请完成微信支付…':'请完成支付宝支付…');
      setTimeout(()=>{
        U.removeLoading();
        const r=S.Goods.pay(id,me().id);
        if(r&&r.ok===false){ U.toastError(r.msg||'支付失败，请重试'); return; }
        U.toastSuccess('支付成功，物品已售出');
        Router.go('/goods/'+id);
      }, 1500);
    }, 800);
  }
  function _collect(id){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } const r=S.Goods.collect(id,me().id); if(r&&r.ok===false){ U.toastError(r.msg); return; } Router.go('/goods/'+id); }
  function _report(id){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } U.prompt('请填写举报原因',v=>{ if(!v){ U.toast('请填写原因'); return; } S.Goods.report(id,me().id,v); U.toastSuccess('已举报'); }); }
  function _off(id){ U.confirm('确认下架？',()=>{ S.Goods.offshelf(id); U.toastSuccess('已下架'); Router.go('/goods/'+id); }); }
  function _on(id){ S.Goods.onshelf(id); U.toastSuccess('已重新上架'); Router.go('/goods/'+id); }
  function _edit(id){ const g=Store.find('goods',id); if(!g) return;
    U.modal({ title:'编辑价格', html:`<div class="field"><label>售价（¥）</label><input id="ed_price" type="number" value="${g.price}"></div><div class="field"><label>原价（¥）</label><input id="ed_origin" type="number" value="${g.origin||0}"></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'保存',handler:()=>{ const p=Number(document.getElementById('ed_price').value); if(!(p>0)){ U.toast('价格需大于0'); return false; } S.Goods.update(id,{price:p, origin:Number(document.getElementById('ed_origin').value)||0}); U.toastSuccess('已保存'); Router.go('/goods/'+id); }}] }); }
  function _acceptWant(wid){ U.confirm('确认接受该预订？其他想要将自动拒绝',()=>{ const r=S.Goods.acceptWant(wid,me()?me().id:null); if(r.ok){ U.toastSuccess('已接受预订'); } else U.toastError(r.msg||'操作失败'); Router.go('/goods/'+Store.find('goodsWants',wid).goodsId); }); }
  function _rejectWant(wid){ const w=Store.find('goodsWants',wid); const r=S.Goods.rejectWant(wid,me()?me().id:null); if(r&&r.ok===false){ U.toastError(r.msg||'操作失败'); return; } U.toastSuccess('已拒绝'); if(w) Router.go('/goods/'+w.goodsId); }
  function _cancelReserve(gid){ U.confirm('确认取消该预订？物品将重新上架',()=>{
    const r=S.Goods.cancelReservation(gid, me()?me().id:null);
    if(r&&r.ok===false){ U.toastError(r.msg||'操作失败'); return; }
    U.toastSuccess('已取消预订'); Router.go('/goods/'+gid);
  }); }
  /* 买家撤回尚未被卖家确认的预订申请 */
  function _withdrawWant(wid){ U.confirm('确认撤回这条预订申请？',()=>{
    const w=Store.find('goodsWants',wid);
    const r=S.Goods.withdrawWant(wid, me()?me().id:null);
    if(r&&r.ok===false){ U.toastError(r.msg||'操作失败'); return; }
    U.toastSuccess('已撤回申请'); if(w) Router.go('/goods/'+w.goodsId);
  }); }

  /* 地图定位占位：地图 SDK 需后端配置 key，当前手动输入楼栋级地址兜底 */
  function _pickLoc(){
    U.modal({ title:'选择位置', html:`
      <div style="text-align:center;padding:16px 0">
        <div style="background:#f0eaff;border-radius:12px;padding:32px 16px;margin-bottom:12px">
          <svg class="ic-svg" style="width:40px;height:40px"><use href="#ic-pin"/></svg>
          <p class="muted mt8" style="font-size:13px">地图定位需接入地图 SDK</p>
          <p class="muted" style="font-size:13px">当前为手动输入模式，请输入楼栋级地址</p>
        </div>
        <input id="loc_input" placeholder="如：教学楼A栋3楼" style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:10px;font-size:16px">
      </div>`,
      buttons:[
        {text:'取消',cls:'btn-line'},
        {text:'确认',handler:()=>{ const v=document.getElementById('loc_input').value.trim(); if(!v){ U.toast('请输入地址'); return false; } const el=document.getElementById('g_loc'); if(el) el.value=v; U.toastSuccess('已设置位置'); }}
      ]
    });
  }

  return { list, newGoods, detail, _new, _addImg, _rmImg, _submit, _want, _pay, _doPay, _collect, _report, _off, _on, _edit, _acceptWant, _rejectWant, _cancelReserve, _withdrawWant, _pickLoc, _applyPrice, _clearPrice };
})();