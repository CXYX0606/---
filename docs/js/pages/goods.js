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
    <div class="page" data-form="1">
      ${verifyTip}
      <div class="card card-pad">
        <div class="field"><label>标题</label><input id="g_title" placeholder="如：iPad mini6 9成新"></div>
        <div class="field"><label>详细描述</label><textarea id="g_desc" rows="4" placeholder="成色、配件、使用情况">${U.esc(prefill)}</textarea></div>
        <div class="field"><label>分类</label><select id="g_cat">${S.Goods.CATS.map(c=>`<option>${c}</option>`).join('')}</select></div>
        <div class="field"><label>成色</label><select id="g_quality">${S.Goods.QUALITY.map(q=>`<option>${q}</option>`).join('')}</select></div>
        <div class="field"><label>售价（¥）</label><input id="g_price" type="number"></div>
        <div class="field"><label>原价（¥，可选）</label><input id="g_origin" type="number"></div>
        ${_locFields()}
        <div class="field"><label>联系方式</label><input id="g_contact" placeholder="手机号/微信（选填）"></div>
        <div class="field"><label class="row between"><span>支持小刀</span><span class="switch"><input type="checkbox" id="g_barg"><span class="sl"></span></span></label></div>
        <div class="field"><label>图片（从相册选择）</label><div id="g_imgs" class="img-row">${_imgsHtml()}</div><button class="btn btn-line btn-sm" onclick="GoodsPage._addImg()">＋ 添加图片</button></div>
        <button class="btn btn-block" onclick="GoodsPage._submit()">发布</button>
        <p class="muted mt8">说明：演示模拟交易，不涉及真实支付。</p>
      </div>
    </div>`;
  }
  /* 两级区域选择：大区 + 具体地点，复用 Campus 的委托区域配置 */
  function _locFields(){
    return `<div class="field"><label>交易地点</label>
      <div class="area-selects">
        <select id="g_loc_group" onchange="GoodsPage._locGroup()">${Campus.groupOptionsHtml('dorm')}</select>
        <select id="g_loc_area">${Campus.areaOptionsHtml('dorm','','请选择')}</select>
      </div>
      <input id="g_loc_detail" placeholder="楼栋/门牌/具体位置（选填）" style="margin-top:6px">
    </div>`;
  }
  function _locGroup(){
    const group=document.getElementById('g_loc_group');
    const area=document.getElementById('g_loc_area');
    if(group&&area) area.innerHTML=Campus.areaOptionsHtml(group.value,'','请选择');
  }
  function _locText(g){
    if(!g) return '未设置';
    if(g.locationArea) return Campus.shortArea(g.locationArea)+(g.locationDetail?'（'+g.locationDetail+'）':'');
    return g.location||'未设置';
  }
  let _imgs=[];
  function _addImg(){ if(_imgs.length>=3){ U.toastError('最多上传 3 张图片'); return; } U.pickImage((data)=>{ _imgs.push(data); _renderImgs(); }); }
  function _renderImgs(){ const w=document.getElementById('g_imgs'); if(!w) return; w.innerHTML=_imgsHtml(); }
  /* 图片预览按当前 _imgs 直接渲染进首屏 HTML：路由重绘/离开再回来时已选图片不会被清空 */
  function _imgsHtml(){ return _imgs.map((s,i)=>`<span class="img-cell"><img src="${U.safeImg(s)}" class="img-prev" alt=""><span class="img-del" onclick="GoodsPage._rmImg(${i})">×</span></span>`).join(''); }
  function _rmImg(i){ _imgs.splice(i,1); _renderImgs(); }
  function _submit(){
    const u=me(); const title=document.getElementById('g_title').value.trim();
    const desc=document.getElementById('g_desc').value.trim();
    const category=document.getElementById('g_cat').value, quality=document.getElementById('g_quality').value;
    const price=Number(document.getElementById('g_price').value), origin=Number(document.getElementById('g_origin').value)||0;
    const locationArea=document.getElementById('g_loc_area').value;
    const locationDetail=document.getElementById('g_loc_detail').value.trim();
    const location=locationArea?(Campus.shortArea(locationArea)+(locationDetail?'（'+locationDetail+'）':'')):'';
    const contact=document.getElementById('g_contact').value.trim();
    const bargainable=document.getElementById('g_barg').checked;
    const err=U.validate([{label:'标题',value:title,rules:['required']},{label:'描述',value:desc,rules:['required']},{label:'售价',value:price,rules:['price']},{label:'交易地点',value:locationArea,rules:['required']}]);
    if(err){ U.toastError(err); return; }
    const r=S.Goods.create({sellerId:u.id,title,desc,category,quality,price,origin,location,locationArea,locationDetail,contact,bargainable,images:_imgs.slice()});
    if(r&&r.ok===false){ U.toastError(r.msg); return; }
    _imgs=[]; Router.markSubmitted(); U.toastSuccess('发布成功'); Router.go('/goods');
  }

  function detail(ctx){
    const u=me(); const g=S.Goods.get(ctx.params.id);
    /* 后台列表跳转带云端 UUID：本地尚未同步时先拉一次再渲染 */
    if(!g && window.Store && Store.ensureCloudOnce && Store.ensureCloudOnce('goods', ctx.params.id))
      return `${Components.navbar('闲置详情',{back:true})}<div class="page">${Components.loadingState('物品加载中…')}</div>`;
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
        <div class="muted mt8">交易地点：${U.esc(_locText(g))} · 订单号 ${U.esc(g.orderNo||g.id)}</div>
        <div style="margin:10px 0;white-space:pre-wrap">${U.esc(g.desc)}</div>
      </div>
      <div class="card card-pad">
        <b>卖家信息</b>
        <div class="row mt8" onclick="Router.go('/user/${g.sellerId}')">${Components.avatar(g.seller,40)}<div class="grow"><b>${U.esc(g.seller?g.seller.name:'未知')}</b><div class="muted">${U.esc(g.seller?g.seller.class:'')} · 信用 ${g.seller?g.seller.credit:'-'} · ${g.seller&&g.seller.verified?'已认证':'未认证'}</div></div></div>
      </div>
      ${isSeller?sellerBtns(g):''}
      ${u&&!isSeller?buyerPanel(g,myWant):''}
      ${u?'<div id="gd_negot"></div>':''}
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
  function _within24(ts){ const t=Number(ts); return isFinite(t) && t>0 && Date.now()-t>=0 && Date.now()-t<=86400000; }
  function _reserved(g){
    if(!g) return true;
    if(g.status!=='在售'||g.buyerId) return true;
    if(Store.all('goodsWants').some(w=>w.goodsId===g.id&&w.status==='已接受')) return true;
    return false;
  }
  function sellerBtns(g){
    let s=`<div class="card card-pad"><b>卖家操作</b><div class="row gap8 mt8">`;
    if(!_reserved(g)&&_within24(g.createdAt)) s+=`<button class="btn btn-sm" onclick="GoodsPage._edit('${g.id}')">编辑</button>`;
    if(!_reserved(g)) s+=`<button class="btn btn-sm btn-line btn-danger" onclick="GoodsPage._del('${g.id}')">删除</button>`;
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
        /* 本地演示商品没有云端记录，无法生成面交确认单 */
        const g0=Store.find('goods',id);
        if(!g0||!g0.cloudId){
          U.toastSuccess('支付成功（本地演示商品，不支持面交确认与互评）');
          Router.go('/goods/'+id);
          return;
        }
        /* 支付成功后由服务端生成面交确认单：买卖双方都确认后才算交易结束 */
        const finish=function(){ U.toastSuccess('支付成功，等待双方确认面交'); Router.go('/goods/'+id); };
        if(S.Goods.openTrade){
          Promise.resolve(r.cloudSync||null)
            .then(function(){ return S.Goods.openTrade(id); })
            .then(finish)
            .catch(finish);
        } else {
          finish();
        }
      }, 1500);
    }, 800);
  }
  function _collect(id){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } const r=S.Goods.collect(id,me().id); if(r&&r.ok===false){ U.toastError(r.msg); return; } Router.go('/goods/'+id); }
  function _report(id){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } U.prompt('请填写举报原因',v=>{ if(!v){ U.toast('请填写原因'); return; } S.Goods.report(id,me().id,v); U.toastSuccess('已举报'); }); }
  function _off(id){ U.confirm('确认下架？',()=>{ S.Goods.offshelf(id); U.toastSuccess('已下架'); Router.go('/goods/'+id); }); }
  function _on(id){ S.Goods.onshelf(id); U.toastSuccess('已重新上架'); Router.go('/goods/'+id); }
  /* 编辑闲置：标题 / 描述 / 价格 / 图片 / 位置；后端再次校验卖家、在售状态、预订与 24 小时窗口 */
  let _eImgs=[];
  function _eImgsHtml(){ return _eImgs.map((s,i)=>`<span class="img-cell"><img src="${U.safeImg(s)}" class="img-prev" alt=""><span class="img-del" onclick="GoodsPage._editRmImg(${i})">×</span></span>`).join(''); }
  function _editRenderImgs(){ const w=document.getElementById('ge_imgs'); if(w) w.innerHTML=_eImgsHtml(); }
  function _editAddImg(){ if(_eImgs.length>=3){ U.toastError('最多上传 3 张图片'); return; } U.pickImage((data)=>{ _eImgs.push(data); _editRenderImgs(); }); }
  function _editRmImg(i){ _eImgs.splice(i,1); _editRenderImgs(); }
  function _editLocField(g){
    const group=(g.locationArea&&Campus.groupOf(g.locationArea))||'dorm';
    return `<div class="field"><label>交易地点</label>
      <div class="area-selects">
        <select id="ge_group" onchange="GoodsPage._editLocGroup()">${Campus.groupOptionsHtml(group)}</select>
        <select id="ge_area">${Campus.areaOptionsHtml(group,g.locationArea||'','请选择')}</select>
      </div>
      <input id="ge_detail" placeholder="楼栋/门牌/具体位置（选填）" style="margin-top:6px" value="${U.esc(g.locationDetail||'')}">
    </div>`;
  }
  function _editLocGroup(){
    const group=document.getElementById('ge_group');
    const area=document.getElementById('ge_area');
    if(group&&area) area.innerHTML=Campus.areaOptionsHtml(group.value,'','请选择');
  }
  function _edit(id){
    const g=Store.find('goods',id); if(!g) return;
    _eImgs=(g.images||[]).slice();
    const catOptions=S.Goods.CATS.map(x=>`<option${x===g.category?' selected':''}>${x}</option>`).join('');
    const qOptions=S.Goods.QUALITY.map(x=>`<option${x===g.quality?' selected':''}>${x}</option>`).join('');
    U.modal({
      title:'编辑闲置',
      html:`<div class="field"><label>标题</label><input id="ge_title" value="${U.esc(g.title||'')}"></div>
        <div class="field"><label>详细描述</label><textarea id="ge_desc" rows="4">${U.esc(g.desc||'')}</textarea></div>
        <div class="field"><label>分类</label><select id="ge_cat">${catOptions}</select></div>
        <div class="field"><label>成色</label><select id="ge_quality">${qOptions}</select></div>
        <div class="field"><label>售价（¥）</label><input id="ge_price" type="number" value="${U.esc(g.price)}"></div>
        <div class="field"><label>原价（¥，可选）</label><input id="ge_origin" type="number" value="${U.esc(g.origin||0)}"></div>
        ${_editLocField(g)}
        <div class="field"><label>联系方式</label><input id="ge_contact" value="${U.esc(g.contact||'')}"></div>
        <div class="field"><label>图片</label><div id="ge_imgs" class="img-row">${_eImgsHtml()}</div><button class="btn btn-line btn-sm" onclick="GoodsPage._editAddImg()">＋ 添加图片</button></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'保存',handler:function(){
        const title=document.getElementById('ge_title').value.trim();
        const desc=document.getElementById('ge_desc').value.trim();
        const price=Number(document.getElementById('ge_price').value);
        const locationArea=document.getElementById('ge_area').value;
        const err=U.validate([{label:'标题',value:title,rules:['required']},{label:'描述',value:desc,rules:['required']},{label:'售价',value:price,rules:['price']},{label:'交易地点',value:locationArea,rules:['required']}]);
        if(err){ U.toastError(err); return false; }
        S.Goods.edit(id,{ title:title, desc:desc, category:document.getElementById('ge_cat').value,
          quality:document.getElementById('ge_quality').value, price:price,
          origin:Number(document.getElementById('ge_origin').value)||0,
          locationArea:locationArea, locationDetail:document.getElementById('ge_detail').value.trim(),
          contact:document.getElementById('ge_contact').value.trim(), images:_eImgs.slice() }).then(function(r){
          if(r&&r.ok===false){ U.toastError(r.msg||'保存失败'); return; }
          const mask=document.getElementById('modal-mask'); if(mask) mask.remove();
          U.toastSuccess('已保存'); Router.go('/goods/'+id);
        });
        return false;
      }}]
    });
  }
  async function _del(id, back){
    U.confirm('确认删除该闲置？删除后不可恢复', async function(){
      const r=await S.Goods.remove(id);
      if(r&&r.ok===false){ U.toastError(r.msg||'删除失败'); return; }
      U.toastSuccess('已删除'); Router.go(back||'/goods');
    });
  }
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

  /* ============ 交易闭环：还价记录 / 面交确认 / 互评（服务端为准，多设备一致） ============ */
  let _negTimer=null;
  function afterRender(ctx){
    const path=(ctx&&ctx.path)||Router.current||'';
    const m=/^\/goods\/([^/]+)$/.exec(path);
    if(_negTimer){ clearInterval(_negTimer); _negTimer=null; }
    if(!m) return;
    const gid=m[1];
    _loadNegotiation(gid, false);
    /* 多设备一致：停留在详情页时每 8 秒静默刷新协商/面交状态 */
    if(me() && window.API && API.isOnline()){
      _negTimer=setInterval(function(){
        if(document.hidden) return;
        if(Router.current!=='/goods/'+gid){ clearInterval(_negTimer); _negTimer=null; return; }
        _loadNegotiation(gid, true);
      }, 8000);
    }
  }
  function _loadNegotiation(gid, silent){
    const box=document.getElementById('gd_negot'); if(!box) return;
    if(!me()){ box.innerHTML=''; return; }
    const g=Store.find('goods',gid);
    if(!g){ box.innerHTML=''; return; }
    if(!g.cloudId){
      box.innerHTML='<div class="card card-pad muted">该闲置是本地演示数据，未同步到云端，暂不支持出价还价、面交确认与互评。请打开列表中云端商品，或发布一件新闲置后再试。</div>';
      return;
    }
    if(!(window.API&&API.isOnline())){ box.innerHTML='<div class="card card-pad muted">还价 / 面交确认 / 互评需联网后使用。</div>'; return; }
    if(!silent) box.innerHTML='<div class="card card-pad muted">协商状态加载中…</div>';
    S.Goods.negotiation(gid).then(function(r){
      const el=document.getElementById('gd_negot'); if(!el) return;
      if(!r||r.ok===false){ el.innerHTML='<div class="card card-pad muted">'+U.esc((r&&r.msg)||'协商状态加载失败')+'</div>'; return; }
      el.innerHTML=negotiationHtml(gid, r.data||{});
    }).catch(function(){
      const el=document.getElementById('gd_negot'); if(el) el.innerHTML='<div class="card card-pad muted">加载失败，请稍后重试</div>';
    });
  }
  function offerRow(o, role){
    const canAct = o.status==='待回应' && ((role==='seller'&&o.fromRole==='buyer')||(role==='buyer'&&o.fromRole==='seller'));
    const label = o.fromRole==='buyer' ? '买家出价' : '卖家还价';
    const msg = o.message ? '<div class="muted">'+U.esc(o.message)+'</div>' : '';
    const act = canAct
      ? '<div style="display:flex;flex-direction:column;gap:6px">'
        +'<button class="btn btn-sm" onclick="GoodsPage._offerAccept(\''+o.id+'\')">接受</button>'
        +'<button class="btn btn-sm btn-line" onclick="GoodsPage._offerReject(\''+o.id+'\')">拒绝</button>'
        +'<button class="btn btn-sm btn-line" onclick="GoodsPage._offerCounter(\''+o.id+'\','+(Number(o.amount)||0)+')">反报价</button>'
        +'</div>'
      : '';
    return '<div class="row between" style="align-items:flex-start;margin-top:8px">'
      +'<div class="grow"><div><b>'+label+'</b> '+U.money(o.amount)+' '+U.statusTag(o.status)+'</div>'
      +msg
      +'<div class="muted" style="font-size:11px">第 '+(o.round||1)+' 轮 · '+U.fmtTime(o.createdAt)+'</div></div>'
      +act
      +'</div>';
  }
  function reviewHtml(t, reviews, role){
    const myId=me()?me().id:'';
    const mine=reviews.filter(function(r){ return r.fromUser===myId; })[0];
    let rows='';
    if(!reviews.length) rows='<div class="muted mt8">暂无评价</div>';
    else rows=reviews.map(function(r){
      return '<div style="border-top:1px solid var(--border);margin-top:8px;padding-top:8px">'
        +'<div><b>'+U.esc(r.fromName||'用户')+'</b> 评价 <b>'+U.esc(r.toName||'用户')+'</b> '+U.statusTag(r.rating)+'</div>'
        +(r.content?'<div class="muted">'+U.esc(r.content)+'</div>':'')
        +'<div class="muted" style="font-size:11px">'+U.fmtTime(r.createdAt)+'</div></div>';
    }).join('');
    let actions='';
    if(role==='buyer'||role==='seller'){
      actions = mine
        ? '<div class="muted mt8">你已评价，不能重复评价。</div>'
        : '<div class="row gap8 mt8"><button class="btn btn-sm" onclick="GoodsPage._review(\''+t.id+'\',\'好评\')">好评</button>'
          +'<button class="btn btn-sm btn-line" onclick="GoodsPage._review(\''+t.id+'\',\'中评\')">中评</button>'
          +'<button class="btn btn-sm btn-line" onclick="GoodsPage._review(\''+t.id+'\',\'差评\')">差评</button></div>';
    }
    return '<div class="card card-pad"><b>交易互评</b>'+rows+actions
      +'<div class="muted mt8" style="font-size:11px">好评 +信用分，差评 -信用分（按 credit_rules 配置），中评不加减分。</div></div>';
  }
  function negotiationHtml(gid, d){
    let role=d.myRole||'visitor';
    const myId=me()?me().id:'';
    /* 兼容旧后端：在售商品上未识别出角色时，按潜在买家展示出价入口 */
    const isSeller=role==='seller'||(!!myId&&d.sellerId===myId);
    if(role!=='admin') role=isSeller?'seller':(d.goodsStatus==='在售'?'buyer':role);
    if(role==='visitor') return '';
    const offers=d.offers||[];
    let html='';
    if(role==='seller'||role==='admin'){
      html+='<div class="card card-pad"><div class="row between"><b>买家还价记录</b><span class="muted">'+offers.length+' 条</span></div>';
      if(!offers.length){
        html+='<div class="muted mt8">暂无买家出价；买家可在详情页出价还价。</div>';
      }else{
        const map={};
        offers.forEach(function(o){ (map[o.buyerId]=map[o.buyerId]||[]).push(o); });
        Object.keys(map).forEach(function(uid){
          const list=map[uid];
          const name=(list[0]&&list[0].buyerName)||'买家';
          html+='<div style="border-top:1px solid var(--border);margin-top:8px;padding-top:8px"><b>'+U.esc(name)+'</b>'
            +list.map(function(o){ return offerRow(o, role); }).join('')+'</div>';
        });
      }
      html+='</div>';
    }else{
      const pending=offers.some(function(o){ return o.status==='待回应'; });
      html+='<div class="card card-pad"><div class="row between"><b>我的出价</b>'
        +(d.goodsStatus==='在售'&&!pending?'<button class="btn btn-sm" onclick="GoodsPage._offer(\''+gid+'\')">出价还价</button>':'')
        +'</div>';
      if(!offers.length) html+='<div class="muted mt8">还没有出价，可向卖家还价。</div>';
      else html+=offers.map(function(o){ return offerRow(o, role); }).join('');
      html+='</div>';
    }
    const t=d.trade;
    if(t && t.status==='已取消'){
      html+='<div class="card card-pad"><div class="row between"><b>面交确认</b>'+U.statusTag('已取消')+'</div>'
        +'<div class="muted mt8">该笔面交交易已关闭（预订被取消或超时释放），无法继续确认与评价。</div></div>';
    }else if(t){
      const isBuyer=role==='buyer';
      const mine=isBuyer?t.buyerConfirmed:t.sellerConfirmed;
      const both=t.status==='已完成';
      html+='<div class="card card-pad"><div class="row between"><b>面交确认</b>'+U.statusTag(t.status)+'</div>'
        +'<div class="muted mt8">成交金额 '+U.money(t.amount)+' · 买家 '+U.esc(t.buyerName||'')+' · 卖家 '+U.esc(t.sellerName||'')+'</div>'
        +'<div class="mt8"><span class="tag '+(t.buyerConfirmed?'tag-green':'tag-gray')+'">买家'+(t.buyerConfirmed?'已确认':'待确认')+'</span>'
        +'<span class="tag '+(t.sellerConfirmed?'tag-green':'tag-gray')+'">卖家'+(t.sellerConfirmed?'已确认':'待确认')+'</span></div>'
        +'<div class="muted mt8" style="font-size:12px">'+(both?'双方均已确认，交易完成。':(mine?'你已确认，等待对方确认后交易完成。':'双方都确认后交易才算结束，单方确认不会完成交易。'))+'</div>'
        +((role==='buyer'||role==='seller')&&!both&&!mine?'<button class="btn btn-block mt8" onclick="GoodsPage._confirmTrade(\''+t.id+'\')">确认已面交</button>':'')
        +'</div>';
      if(both) html+=reviewHtml(t, d.reviews||[], role);
    }else if((role==='buyer'||role==='seller')&&(d.goodsStatus==='已预订'||d.goodsStatus==='已售出')){
      html+='<div class="card card-pad"><b>面交确认</b><div class="muted mt8">该笔交易尚未建立面交确认单，买卖任一方均可发起。</div>'
        +'<button class="btn btn-block mt8" onclick="GoodsPage._openTrade(\''+gid+'\')">发起面交确认</button></div>';
    }
    return html;
  }
  function _curGoodsId(){ const m=/^\/goods\/([^/]+)$/.exec(Router.current||''); return m?m[1]:''; }
  function _run(p, okMsg){
    U.loading('处理中…');
    return Promise.resolve(p).then(function(r){
      U.removeLoading();
      if(!r||r.ok===false){ U.toastError((r&&r.msg)||'操作失败'); return false; }
      U.toastSuccess(okMsg||'操作成功');
      const gid=_curGoodsId();
      if(gid && Router.current==='/goods/'+gid) Router.render(); else if(gid) Router.go('/goods/'+gid);
      return true;
    }).catch(function(e){ U.removeLoading(); U.toastError((e&&e.message)||'操作失败'); return false; });
  }
  function _offer(gid){
    const g=Store.find('goods',gid);
    U.modal({ title:'出价还价', html:
      '<div class="field"><label>你的出价（¥）</label><input id="of_amt" type="number" placeholder="'+(g?'参考标价 '+U.money(g.price):'')+'"></div>'
      +'<div class="field"><label>留言（选填）</label><textarea id="of_msg" rows="2" placeholder="如：可以小刀吗，今晚可面交"></textarea></div>'
      +'<p class="muted">同一时间你只能有一条待回应出价；卖家可接受、拒绝或反报价。</p>',
      buttons:[{text:'取消',cls:'btn-line'},{text:'提交出价',handler:function(){
        const amt=Number(document.getElementById('of_amt').value);
        const msg=document.getElementById('of_msg').value.trim();
        if(!(amt>0)){ U.toast('出价需大于 0'); return false; }
        _run(S.Goods.offer(gid, amt, msg), '出价已提交，等待卖家回应');
      }}] });
  }
  function _offerCounter(offerId, amount){
    U.modal({ title:'反报价', html:
      '<div class="field"><label>你的还价（¥）</label><input id="ct_amt" type="number" value="'+(Number(amount)||'')+'"></div>'
      +'<div class="field"><label>留言（选填）</label><textarea id="ct_msg" rows="2" placeholder="说明你的价格"></textarea></div>'
      +'<p class="muted">反报价后，对方可接受、拒绝或继续还价。</p>',
      buttons:[{text:'取消',cls:'btn-line'},{text:'提交还价',handler:function(){
        const amt=Number(document.getElementById('ct_amt').value);
        const msg=document.getElementById('ct_msg').value.trim();
        if(!(amt>0)){ U.toast('还价需大于 0'); return false; }
        _run(S.Goods.offerAction(offerId,'counter',{amount:amt,message:msg}), '还价已提交');
      }}] });
  }
  function _offerAccept(offerId){
    U.confirm('接受该出价？商品将锁定给该买家并生成面交确认单。', function(){
      _run(S.Goods.offerAction(offerId,'accept'), '已接受出价');
    });
  }
  function _offerReject(offerId){
    U.confirm('确认拒绝该出价？', function(){ _run(S.Goods.offerAction(offerId,'reject'), '已拒绝出价'); });
  }
  function _confirmTrade(tradeId){
    U.confirm('确认已与对方当面完成交易？双方都确认后交易才结束。', function(){
      _run(S.Goods.confirmTrade(tradeId), '已确认面交');
    });
  }
  function _openTrade(gid){ _run(S.Goods.openTrade(gid), '已发起面交确认'); }
  function _review(tradeId, rating){
    U.modal({ title:'交易评价 · '+rating, html:
      '<div class="field"><label>评价内容（选填）</label><textarea id="rv_content" rows="3" placeholder="说说这次面交体验"></textarea></div>'
      +'<p class="muted">每人每笔交易只能评价一次，提交后不可修改。好评加分、差评扣分，均写入信用流水。</p>',
      buttons:[{text:'取消',cls:'btn-line'},{text:'提交评价',handler:function(){
        const c=document.getElementById('rv_content').value.trim();
        _run(S.Goods.reviewTrade(tradeId, rating, c), '评价已提交');
      }}] });
  }

  return { list, newGoods, detail, afterRender, _new, _addImg, _rmImg, _submit, _want, _pay, _doPay, _collect, _report, _off, _on, _edit, _del, _editAddImg, _editRmImg, _acceptWant, _rejectWant, _cancelReserve, _withdrawWant, _locGroup, _applyPrice, _clearPrice,
    _offer, _offerCounter, _offerAccept, _offerReject, _confirmTrade, _openTrade, _review };
})();