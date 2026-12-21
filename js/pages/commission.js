/* pages/commission.js —— 委托（列表/发布/详情/接单/状态机/互评/聊天） */
window.CommPage = (function(){
  const me = ()=>S.Auth.current();

  function list(ctx){
    const u=me();
    _ensureCampus();
    const cat=ctx.params.cat||'', status=ctx.params.status||'', kw=ctx.params.kw?decodeURIComponent(ctx.params.kw):'';
    let arr=S.Comm.list({cat,status,kw});
    const pr=_priceRange();
    if(pr){ if(pr.min!=null) arr=arr.filter(c=>Number(c.price)>=pr.min); if(pr.max!=null) arr=arr.filter(c=>Number(c.price)<=pr.max); }
    const sort=ctx.params.sort||'smart';
    const ref=u?(Campus.homeArea()||''):'';
    if(sort==='price') arr=_urgentFirst(U.sortBy(arr,'price','asc'));
    else if(sort==='hot') arr=_urgentFirst(U.sortBy(arr,'hot','desc'));
    else if(sort==='new') arr=_urgentFirst(U.sortBy(arr,'created','desc'));
    else arr=_smartSort(arr,ref);
    const urgentArr=arr.filter(c=>c.urgent&&c.status==='待接单')
      .sort((a,b)=>(Number(a.deadline)||Number.MAX_SAFE_INTEGER)-(Number(b.deadline)||Number.MAX_SAFE_INTEGER));
    const listHtml = arr.length? Components.paged('commlist', arr, Components.commItem, 6) : Components.empty('📋','暂无委托，发布一个试试');
    const areaOpts = u ? `<option value="" ${!ref?'selected':''}>我的区域：未设置</option>`+Campus.groups().map(g=>
      `<optgroup label="${U.esc(g.name)}">`+g.areas.map(a=>`<option value="${a.code}" ${a.code===ref?'selected':''}>${U.esc(a.name)}</option>`).join('')+'</optgroup>').join('') : '';
    return `${Components.navbar('委托',{right:Components.topRight()})}
    <div class="page">
      ${u?'<div id="cm_reco"></div>':''}
      ${urgentArr.length?_urgentZone(urgentArr):''}
      ${Components.searchBar('搜索委托…','+ 发布','CommPage._new()')}
      <div class="filter-bar">
        <span class="f ${!cat?'active':''}" onclick="Router.go('/commission')">全部</span>
        ${S.Comm.CATS.map(c=>`<span class="f ${cat===c?'active':''}" onclick="Router.go('/commission/cat/${encodeURIComponent(c)}')">${U.esc(c)}</span>`).join('')}
      </div>
      <div class="filter-bar">
        <span class="f ${!status?'active':''}" onclick="Router.go('/commission')">全部状态</span>
        ${S.Comm.STATUS.map(s=>`<span class="f ${status===s?'active':''}" onclick="Router.go('/commission/status/${encodeURIComponent(s)}')">${U.esc(S.Comm.statusLabel(s))}</span>`).join('')}
      </div>
      <div class="filter-row">
        <input class="price-in" id="cm_min" type="number" placeholder="最低价" value="${pr&&pr.min!=null?pr.min:''}">
        <span class="muted">-</span>
        <input class="price-in" id="cm_max" type="number" placeholder="最高价" value="${pr&&pr.max!=null?pr.max:''}">
        <select class="sort-sel" id="cm_sort" onchange="Router.go('/commission/sort/'+this.value)">
          <option value="smart" ${sort==='smart'?'selected':''}>智能排序</option>
          <option value="new" ${sort==='new'?'selected':''}>最新</option>
          <option value="price" ${sort==='price'?'selected':''}>价格</option>
        </select>
        <button class="btn btn-sm" onclick="CommPage._applyPrice()">筛选</button>
      </div>
      ${u?`<div class="filter-row"><select class="sort-sel" id="cm_area" onchange="CommPage._setArea(this.value)" style="flex:1">${areaOpts}</select></div>`:''}
      ${pr?`<div class="muted" style="margin:2px 0 8px">已按价格 ¥${pr.min!=null?pr.min:'不限'} – ¥${pr.max!=null?pr.max:'不限'} 筛选 · <a onclick="CommPage._clearPrice()">清除</a></div>`:''}
      <div class="muted" style="margin:2px 0 10px">共 ${arr.length} 个委托${ref?' · 已按「'+U.esc(Campus.shortArea(ref))+'」优先':''} · <a onclick="Router.go('/mine/commission')">我的委托</a></div>
      ${listHtml}
    </div>${Components.tabbar('/commission')}`;
  }
  /* 急单优先 → 同区域 → 相邻区域 → 跨区域 */
  function _urgentRank(c){ return (c.urgent && c.status==='待接单')?0:1; }
  function _urgentFirst(arr){ return arr.slice().sort((a,b)=>_urgentRank(a)-_urgentRank(b)); }
  function _smartSort(arr,ref){
    return arr.slice().sort((a,b)=>{
      const ua=_urgentRank(a), ub=_urgentRank(b);
      if(ua!==ub) return ua-ub;
      const da=ref?Campus.distance(a.pickupArea,ref):0;
      const db=ref?Campus.distance(b.pickupArea,ref):0;
      if(da!==db) return da-db;
      if(ua===0){
        return (Number(a.deadline)||Number.MAX_SAFE_INTEGER)-(Number(b.deadline)||Number.MAX_SAFE_INTEGER);
      }
      return (Number(b.createdAt)||0)-(Number(a.createdAt)||0);
    });
  }
  function _urgentZone(arr){
    return `<div class="card urgent-zone">
      <div class="between"><b>急单专区</b><span class="muted">截止即止 · 一键直接接单</span></div>
      <div class="urgent-strip">${arr.map(c=>`<div class="urgent-card" onclick="Router.go('/commission/${c.id}')">
        <b class="ellipsis">${U.esc(c.title)}</b>
        <div class="muted">取 ${U.esc(Campus.shortArea(c.pickupArea))} → 送 ${U.esc(Campus.shortArea(c.dropoffArea))}</div>
        <div class="cd-line">剩余 <span class="js-cd" data-dl="${c.deadline||0}">${Campus.fmtCountdown(c.deadline)}</span> · ${U.money(c.price)}</div>
        <button class="btn btn-sm btn-danger" onclick="event.stopPropagation();CommPage._grab('${c.id}')">一键接单</button>
      </div>`).join('')}</div>
    </div>`;
  }
  /* 课表推荐区：服务端计算，多设备一致 */
  function _recoHtml(){
    const recs=Campus.recommendations(), dec=Campus.decision();
    if(!recs.length) return '';
    const target=dec&&dec.course?dec.course.locationArea:Campus.homeArea();
    return `<div class="card reco-zone">
      <div class="between"><b>课表推荐</b><span class="muted">${U.esc(dec&&dec.message?dec.message:'顺路委托')}</span></div>
      ${recs.map(c=>`<div class="reco-item" onclick="Router.go('/commission/${U.esc(c.id)}')">
        <div class="grow"><b class="ellipsis">${c.urgent?'<span class="tag tag-red">急单</span>':''}${U.esc(c.title)}</b>
          <div class="muted">${U.esc(c.reason||'')}${target?' · '+U.esc(Campus.distanceLabel(c.dropoffArea,target)):''}</div></div>
        <span class="comm-price" style="margin:0">${U.money(c.price)}</span>
      </div>`).join('')}
    </div>`;
  }
  function _refreshReco(){
    const el=document.getElementById('cm_reco'); if(!el) return;
    if(!me()||!window.API||!API.isOnline()||!API.campusRecommendations) return;
    Campus.refreshRecommendations().then(function(){
      const now=document.getElementById('cm_reco'); if(now) now.innerHTML=_recoHtml();
    }).catch(function(){});
  }
  let _campusSyncing=false, _campusSynced=false;
  function _ensureCampus(){
    if(_campusSyncing||_campusSynced||!window.Campus||!me()) return;
    if(!window.API||!API.isOnline()){ _campusSynced=true; return; }
    _campusSyncing=true;
    Campus.ensureSchedule().catch(function(){}).then(function(){
      _campusSyncing=false; _campusSynced=true;
      if(String(Router.current||'').indexOf('/commission')===0) Router.render();
    });
  }
  async function _setArea(code){
    if(!me()){ U.toast('请先登录'); return; }
    try{ await Campus.saveSettings({homeArea:code}); U.toastSuccess(code?'已设为我的常用区域':'已取消常用区域'); }
    catch(e){ U.toastError('保存常用区域失败，请检查网络'); }
    Router.render();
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
  function _new(){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } _aiDraft=null; _incomingDraft=null; _incomingSource=null; Router.go('/commission/new'); }

  function newComm(){
    const u=me(); if(!u) return AuthPage.login();
    const prefill=sessionStorage.getItem('ai_prefill_comm')||''; sessionStorage.removeItem('ai_prefill_comm');
    /* 论坛帖子转委托：上一步把 AI 草稿写进 sessionStorage，这里取一次并预填 */
    const incoming=_takeIncomingDraft();
    if(incoming){ _incomingDraft=incoming; _incomingSource=incoming.source||null; _aiDraft=null; }
    /* 帖子转委托的草稿直接写进首屏 HTML，避免路由重渲染把 setTimeout 预填结果覆盖掉 */
    const d=(_incomingDraft&&_incomingDraft.draft)?_incomingDraft.draft:null;
    const titleVal=d&&d.title?U.esc(d.title):'';
    const descBase=(d&&(d.desc||d.description))||prefill||'';
    const descVal=U.esc(descBase+(descBase&&_incomingSource&&_incomingSource.title?'\n':'')+(_incomingSource&&_incomingSource.title?'来源：论坛帖子《'+_incomingSource.title+'》':''));
    const priceVal=d&&d.price!=null?U.esc(d.price):'';
    const catVal=d&&d.category?d.category:'';
    const deadlineVal=(d&&_draftTs(d.deadline))?_localInput(new Date(_draftTs(d.deadline))):'';
    const urgentChecked=d&&d.urgent?'checked':'';
    const sourceTip=(_incomingDraft&&_incomingSource&&_incomingSource.title)
      ? `<div class="notice-bar">本委托来自论坛帖子《${U.esc(_incomingSource.title)}》，AI 已预填草稿，请核对后发布</div>` : '';
    const verifyTip = !u.verified ? `<div class="notice-bar" style="margin-bottom:10px">发布前请先完成实名认证 <a onclick="Router.go('/mine/verify')">去认证</a></div>` : '';
    const catOptions=S.Comm.CATS.map(c=>`<option${c===catVal?' selected':''}>${c}</option>`).join('');
    const html = `${Components.navbar('发布委托',{back:true})}
    <div class="page">
      ${verifyTip}
      ${sourceTip}
      ${_aiDraftCard()}
      <div class="card card-pad" id="comm_form">
        <div class="field"><label>标题</label><input id="m_title" placeholder="如：帮取菜鸟驿站快递" value="${titleVal}"></div>
        <div class="field"><label>详细描述</label><textarea id="m_desc" rows="4" placeholder="说清楚要点、时间、要求">${descVal}</textarea></div>
        <div class="field"><label>分类</label><select id="m_cat">${catOptions}</select></div>
        <div class="field"><label>期望价格（¥）</label><input id="m_price" type="number" placeholder="大于0，如 10" value="${priceVal}"></div>
        ${_locFields('m_pickup','取件地点','dorm',d&&d.pickupArea,d&&d.pickupDetail)}
        ${_locFields('m_dropoff','送达地点','teach',d&&d.dropoffArea,d&&d.dropoffDetail)}
        <div class="field"><label>截止时间</label>
          <div class="row gap8" style="flex-wrap:wrap;margin-bottom:8px">
            <button type="button" class="btn btn-sm btn-line" onclick="CommPage._setDeadline(30)">30 分钟内</button>
            <button type="button" class="btn btn-sm btn-line" onclick="CommPage._setDeadline('today')">今天</button>
            <button type="button" class="btn btn-sm btn-line" onclick="CommPage._setDeadline('week')">这周</button>
          </div>
          <input id="m_deadline" type="datetime-local" value="${deadlineVal}">
        </div>
        <div class="field"><label class="row between"><span>急单（可被一键直接接单）</span><span class="switch"><input type="checkbox" id="m_urgent" ${urgentChecked}><span class="sl"></span></span></label></div>
        <div class="field"><label>联系电话 / 备注</label><input id="m_loc" placeholder="如 电话微信 / 取件码"></div>
        <div class="field"><label>图片（选填，最多 3 张）</label><div id="m_imgs" class="img-row">${_imgsHtml()}</div><button class="btn btn-line btn-sm" onclick="CommPage._addImg()">＋ 添加图片</button></div>
        <div class="field"><label class="row between"><span>允许议价</span><span class="switch"><input type="checkbox" id="m_barg"><span class="sl"></span></span></label></div>
        <button class="btn btn-block" onclick="CommPage._submit()">发布</button>
        <p class="muted mt8">急单不走申请流程，其他同学可一键接单，服务端保证同一时刻只有一人成功。AI 只生成草稿，发布前请核对内容。</p>
      </div>
    </div>`;
    return html;
  }

  /* ============ AI 一句话发单（先出草稿预览，人工确认后才填入表单） ============ */
  let _aiDraft=null;        // 当前 AI 草稿状态，跨重渲染保留
  let _incomingDraft=null;  // 帖子转委托带过来的草稿
  let _incomingSource=null; // { localPostId, cloudPostId, title }

  function _takeIncomingDraft(){
    let raw=''; try{ raw=sessionStorage.getItem('ai_comm_draft')||''; }catch(e){ return null; }
    if(!raw) return null;
    try{ sessionStorage.removeItem('ai_comm_draft'); }catch(e){}
    const data=U.safeJson(raw,null);
    return data&&data.draft?data:null;
  }
  function _aiErrorText(e){
    return (window.AI&&AI.aiErrorText)?AI.aiErrorText(e):((e&&e.message)||'AI 解析失败，请稍后再试');
  }
  /* api.js 的 DTO 映射会把 ISO 时间串转成时间戳，这里统一兼容数字/字符串两种形态 */
  function _draftTs(v){
    if(v==null||v==='') return 0;
    if(typeof v==='number') return isFinite(v)?v:0;
    const ts=Date.parse(v);
    return isFinite(ts)?ts:0;
  }
  function _aiDraftCard(){
    const st=_aiDraft;
    let body='';
    if(st&&st.used) body='<div class="muted" style="margin-top:8px;color:var(--success)">草稿已填入下方表单，请核对后点「发布」。</div>';
    else if(st&&st.error) body=`<div class="notice-bar" style="margin-top:8px">${U.esc(st.error)}</div>`;
    else if(st&&st.draft) body=_draftPreviewHtml(st);
    return `<div class="card card-pad" id="ai_draft_card">
      <div class="between"><b>AI 一句话发单</b><span class="muted">DeepSeek 生成草稿</span></div>
      <div class="muted mt8">说清做什么、从哪到哪、几点前、多少钱，AI 帮你写好草稿；发布仍由你自己点。</div>
      <div class="field mt8"><label>一句话描述</label><textarea id="ai_draft_text" rows="2" placeholder="帮我写一句，比如：明天下午 3 点前把快递从 C3 送到 A5，给 8 块钱">${U.esc(st&&st.input?st.input:'')}</textarea></div>
      <button class="btn btn-line btn-sm" id="ai_draft_btn" onclick="CommPage._aiDraftRun()">AI 生成草稿</button>
      <div id="ai_draft_body">${body}</div>
    </div>`;
  }
  function _draftPreviewHtml(st){
    const d=st.draft||{};
    const missing=(st.missing||[]).map(m=>m&&m.label?m.label:m).filter(Boolean);
    const warnings=(st.warnings||[]).filter(Boolean);
    const deadline=_draftTs(d.deadline)?U.fmtTime(_draftTs(d.deadline)):'待填';
    const route='取 '+(d.pickupArea?U.esc(d.pickupAreaName||Campus.shortArea(d.pickupArea)):'待填')
      +' → 送 '+(d.dropoffArea?U.esc(d.dropoffAreaName||Campus.shortArea(d.dropoffArea)):'待填');
    return `<div style="margin-top:10px;padding:10px;border:1px dashed var(--border);border-radius:10px;background:#faf8ff">
      <div class="between"><b class="ellipsis">${U.esc(d.title||'（未识别标题）')}</b><span class="comm-price" style="margin:0">${d.price!=null?U.money(d.price):'金额待填'}</span></div>
      <div class="muted mt8">${U.esc(d.category||'其他')} · ${U.esc(deadline)}${d.urgent?' · <span class="tag tag-red">急单</span>':''}</div>
      <div class="muted">${route}</div>
      ${(d.desc||d.description)?`<div class="muted" style="margin-top:6px;white-space:pre-wrap">${U.esc(d.desc||d.description)}</div>`:''}
      ${missing.length?`<div class="muted" style="margin-top:6px;color:var(--danger)">未识别：${U.esc(missing.join('、'))}，请手动补充</div>`:''}
      ${warnings.length?`<div class="muted" style="margin-top:4px">${U.esc(warnings.join('；'))}</div>`:''}
      <div class="row gap8 mt8"><button class="btn btn-sm" onclick="CommPage._useAiDraft()">使用草稿</button><button class="btn btn-sm btn-line" onclick="CommPage._discardAiDraft()">重新输入</button></div>
    </div>`;
  }
  async function _aiDraftRun(){
    if(!me()){ U.toast('请先登录'); Router.go('/login'); return; }
    const box=document.getElementById('ai_draft_text');
    const text=box?box.value.trim():'';
    if(!text){ U.toastError('先写一句话，例如：明天下午 3 点前把快递从 C3 送到 A5，给 8 块钱'); if(box) box.focus(); return; }
    if(!window.API||!API.isOnline()||!API.aiCommissionDraft){ U.toastError('AI 发单需要联网，当前请手动填写表单'); return; }
    const btn=document.getElementById('ai_draft_btn');
    if(btn){ btn.disabled=true; btn.textContent='AI 正在整理…'; }
    _aiDraft={ input:text };
    _renderAiDraftBody();
    try{
      const r=await API.aiCommissionDraft({ text:text });
      _aiDraft={ input:text, draft:r&&r.draft?r.draft:null, missing:(r&&r.missing)||[], warnings:(r&&r.warnings)||[] };
      U.toastSuccess('草稿已生成，请核对后使用');
    }catch(e){
      /* 解析失败保留用户输入，方便改写后重试 */
      _aiDraft={ input:text, error:_aiErrorText(e) };
      U.toastError(_aiDraft.error);
    }
    if(btn){ btn.disabled=false; btn.textContent='AI 生成草稿'; }
    _renderAiDraftBody();
    const ta=document.getElementById('ai_draft_text'); if(ta&&ta.value!==text) ta.value=text;
  }
  function _renderAiDraftBody(){
    const wrap=document.getElementById('ai_draft_body');
    if(!wrap) return;
    const st=_aiDraft;
    if(!st){ wrap.innerHTML=''; return; }
    if(st.used) wrap.innerHTML='<div class="muted" style="margin-top:8px;color:var(--success)">草稿已填入下方表单，请核对后点「发布」。</div>';
    else if(st.error) wrap.innerHTML=`<div class="notice-bar" style="margin-top:8px">${U.esc(st.error)}</div>`;
    else if(st.draft) wrap.innerHTML=_draftPreviewHtml(st);
    else wrap.innerHTML='';
  }
  function _useAiDraft(){
    const st=_aiDraft;
    if(!st||!st.draft){ U.toastError('还没有可用的草稿'); return; }
    st.used=true;
    _applyDraftToForm(st.draft, _incomingSource);
    _renderAiDraftBody();
    U.toastSuccess('草稿已填入表单，请核对后发布');
    /* 焦点落到表单，避免用户误以为已经发布 */
    const title=document.getElementById('m_title');
    if(title){ try{ title.scrollIntoView({behavior:'smooth',block:'center'}); }catch(e){} title.focus(); }
  }
  function _discardAiDraft(){
    _aiDraft=null;
    const wrap=document.getElementById('ai_draft_body'); if(wrap) wrap.innerHTML='';
    const ta=document.getElementById('ai_draft_text'); if(ta){ ta.value=''; ta.focus(); }
  }
  function _applyDraftToForm(d, source){
    if(!d) return;
    const set=function(id,val){ if(val==null||val==='') return; const el=document.getElementById(id); if(el) el.value=val; };
    set('m_title', d.title);
    let desc=d.desc||d.description||'';
    if(source&&source.title) desc=(desc?desc+'\n':'')+'来源：论坛帖子《'+source.title+'》';
    set('m_desc', desc);
    if(d.category){
      const sel=document.getElementById('m_cat');
      if(sel){
        const has=Array.prototype.some.call(sel.options,function(o){ return o.value===d.category; });
        if(!has){ const o=document.createElement('option'); o.value=d.category; o.textContent=d.category; sel.appendChild(o); }
        sel.value=d.category;
      }
    }
    if(d.price!=null) set('m_price', d.price);
    if(d.deadline){ const ts=_draftTs(d.deadline); if(ts) set('m_deadline', _localInput(new Date(ts))); }
    if(d.urgent){ const urg=document.getElementById('m_urgent'); if(urg) urg.checked=true; }
    _applyAreaField('m_pickup', d.pickupArea, d.pickupDetail);
    _applyAreaField('m_dropoff', d.dropoffArea, d.dropoffDetail);
  }
  /* 两级区域下拉：先切大区再选具体区域 */
  function _applyAreaField(prefix, code, detail){
    if(code){
      const group=Campus.groupOf(code);
      const gs=document.getElementById(prefix+'_g');
      if(gs&&group) gs.value=group;
      const sel=document.getElementById(prefix);
      if(sel){ sel.innerHTML=Campus.areaOptionsHtml(group||(gs?gs.value:''),'','请选择'); sel.value=code; }
    }
    if(detail){ const de=document.getElementById(prefix+'_detail'); if(de) de.value=detail; }
  }
  /* 两级区域选择：大区 + 具体地点 */
  function _locFields(prefix,label,groupId,selectedCode,selectedDetail){
    const group=(selectedCode&&Campus.groupOf(selectedCode))||groupId;
    return `<div class="field"><label>${label}</label>
      <div class="area-selects">
        <select id="${prefix}_g" onchange="CommPage._locGroup('${prefix}')">${Campus.groupOptionsHtml(group)}</select>
        <select id="${prefix}">${Campus.areaOptionsHtml(group,selectedCode||'','请选择')}</select>
      </div>
      <input id="${prefix}_detail" placeholder="楼栋/门牌/具体位置（选填）" style="margin-top:6px" value="${selectedDetail?U.esc(selectedDetail):''}">
    </div>`;
  }
  function _locGroup(prefix){
    const g=document.getElementById(prefix+'_g');
    const sel=document.getElementById(prefix);
    if(!g||!sel) return;
    sel.innerHTML=Campus.areaOptionsHtml(g.value,'','请选择');
  }
  function _setDeadline(kind){
    const now=new Date(); const d=new Date(now);
    if(kind===30){ d.setTime(now.getTime()+30*60000); const urg=document.getElementById('m_urgent'); if(urg) urg.checked=true; }
    else if(kind==='today'){ d.setHours(23,59,0,0); }
    else if(kind==='week'){ const day=d.getDay()||7; d.setDate(d.getDate()+(7-day)); d.setHours(23,59,0,0); }
    const el=document.getElementById('m_deadline'); if(el) el.value=_localInput(d);
    U.toastSuccess(kind===30?'已设为 30 分钟后，并标记为急单':(kind==='today'?'已设为今天 23:59':'已设为本周末 23:59'));
  }
  function _localInput(d){ const p=n=>String(n).padStart(2,'0');
    return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes()); }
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
    const pickupArea=document.getElementById('m_pickup').value;
    const pickupDetail=document.getElementById('m_pickup_detail').value.trim();
    const dropoffArea=document.getElementById('m_dropoff').value;
    const dropoffDetail=document.getElementById('m_dropoff_detail').value.trim();
    const urgent=document.getElementById('m_urgent').checked;
    const contact=document.getElementById('m_loc').value.trim();
    const bargainable=document.getElementById('m_barg').checked;
    const err=U.validate([{label:'标题',value:title,rules:['required']},{label:'描述',value:desc,rules:['required']},{label:'价格',value:price,rules:['price']},{label:'截止时间',value:dl,rules:['required']},{label:'取件地点',value:pickupArea,rules:['required']},{label:'送达地点',value:dropoffArea,rules:['required']}]);
    if(err){ U.toastError(err); return; }
    const deadline=new Date(dl).getTime();
    if(deadline<Date.now()){ U.toastError('截止时间需晚于当前时间'); return; }
    const location='取件：'+Campus.shortArea(pickupArea)+(pickupDetail?'（'+pickupDetail+'）':'')
      +' → 送达：'+Campus.shortArea(dropoffArea)+(dropoffDetail?'（'+dropoffDetail+'）':'')
      +(contact?' · '+contact:'');
    const r=S.Comm.create({publisherId:u.id,title,desc,category,price,deadline,location,bargainable,images:_imgs.slice(),
      pickupArea,pickupDetail,dropoffArea,dropoffDetail,urgent,
      sourcePostId:_incomingSource?_incomingSource.localPostId:'',
      sourcePostCloudId:_incomingSource?_incomingSource.cloudPostId:''});
    if(r&&r.ok===false){ U.toastError(r.msg); return; }
    _imgs=[]; _aiDraft=null; _incomingDraft=null; _incomingSource=null;
    U.toastSuccess(urgent?'急单发布成功，等待同学一键接单':'发布成功'); Router.go('/commission');
  }

  function detail(ctx){
    const u=me(); const c=S.Comm.get(ctx.params.id);
    /* 后台列表跳转带云端 UUID：本地尚未同步时先拉一次再渲染 */
    if(!c && window.Store && Store.ensureCloudOnce && Store.ensureCloudOnce('commissions', ctx.params.id))
      return `${Components.navbar('订单详情',{back:true})}<div class="page">${Components.loadingState('委托加载中…')}</div>`;
    if(!c) return `${Components.navbar('订单详情',{back:true})}<div class="page">${Components.empty('🚫','订单不存在或已删除')}</div>`;
    const uid=u?u.id:'';
    const isPub=uid===c.publisherId, isAcc=uid===c.acceptedBy;
    const bids=S.Comm.bids(c.id).filter(b=>isPub||b.userId===uid);
    const myBid=u?S.Comm.bids(c.id).find(b=>b.userId===uid):null;
    const msgs=S.Comm.messages(c.id);
    const timeline=c.timeline||[];
    const reviews=Store.all('reviews').filter(r=>r.commissionId===c.id);
    const canReapply = !!(myBid && myBid.status==='未选中');
    const urgentOpen = !!c.urgent && c.status==='待接单';
    const canBid = !c.urgent && c.status==='待接单' && u && !isPub && (!myBid || canReapply) && u.verified;
    const canGrab = urgentOpen && u && !isPub && u.verified;
    const needVerify = (urgentOpen || (!c.urgent && c.status==='待接单')) && u && !isPub && !u.verified
      && (urgentOpen || !myBid || canReapply);
    const needLogin = urgentOpen && !u;
    const routeText = (c.pickupArea||c.dropoffArea)
      ? `取 ${Campus.shortArea(c.pickupArea)}${c.pickupDetail?'（'+U.esc(c.pickupDetail)+'）':''} → 送 ${Campus.shortArea(c.dropoffArea)}${c.dropoffDetail?'（'+U.esc(c.dropoffDetail)+'）':''}`
      : U.esc(c.location);

    return `${Components.navbar('订单详情',{back:true})}
    <div class="page">
      <div class="card card-pad">
        <div class="between"><h3 style="margin:0">${c.urgent?'<span class="tag tag-red">急单</span>':''}${U.esc(c.title)}</h3>${U.statusTag(c.status)}</div>
        <div class="muted mt8">${U.esc(c.category)} · <span style="color:var(--danger);font-weight:600">${U.money(c.price)}</span> · ${urgentOpen?`<span class="js-cd" data-dl="${c.deadline||0}">${Campus.fmtCountdown(c.deadline)}</span>`:U.fmtDeadline(c.deadline)}${c.bargainable?' · 可议价':''}</div>
        <div class="muted mt8">${routeText}</div>
        ${c.location&&(c.pickupArea||c.dropoffArea)?`<div class="muted" style="font-size:11px">${U.esc(c.location)}</div>`:''}
        <div class="muted" style="font-size:11px">订单号：${U.esc(c.orderNo||c.id)}</div>
        <div style="margin:10px 0;white-space:pre-wrap">${U.esc(c.desc)}</div>
        ${(c.images||[]).map(s=>`<img src="${U.safeImg(s)}" style="border-radius:10px;margin-bottom:6px" alt="">`).join('')}
      </div>
      <div class="card card-pad">
        <b>状态时间线</b>
        <div class="timeline mt8">${timeline.map(t=>`<div class="item"><b>${U.esc(S.Comm.statusLabel(t.status))}</b> <span class="muted">${U.fmtTime(t.ts)}</span></div>`).join('')}</div>
      </div>
      <div class="card card-pad">
        <b>发布人</b>${userLine(c.publisher)}
        ${c.accepter?`<b style="display:block;margin-top:10px">接单人</b>${userLine(c.accepter)}`:''}
      </div>

      ${canGrab?`<div class="card card-pad"><b>急单 · 一键接单</b><p class="muted mt8">急单不走申请流程，点击后由服务端原子抢占，只有第一位同学能接到。</p><button class="btn btn-block btn-danger" onclick="CommPage._grab('${c.id}')">立即接单</button></div>`:''}
      ${needLogin?`<div class="card card-pad"><p>急单支持一键直接接单，请先登录。</p><button class="btn" onclick="Router.go('/login')">去登录</button></div>`:''}
      ${urgentOpen&&isPub?`<div class="card card-pad"><b>急单进行中</b><p class="muted mt8">已标记急单，其他同学可直接一键接单，无需等待选人。</p></div>`:''}
      ${canBid?`<div class="card card-pad"><b>${canReapply?'重新申请接单':'我要接单'}</b><div class="field mt8"><label>报价（¥）</label><input id="b_quote" type="number" value="${canReapply?myBid.quote:c.price}"></div><div class="field"><label>接单说明</label><textarea id="b_note" rows="2" placeholder="说明你能怎么完成">${canReapply?U.esc(myBid.note||''):''}</textarea></div><button class="btn btn-block" onclick="CommPage._bid('${c.id}')">${canReapply?'重新提交接单申请':'提交接单申请'}</button></div>`:''}
      ${needVerify?`<div class="card card-pad"><p>接单前请先完成实名认证。</p><button class="btn" onclick="Router.go('/mine/verify')">去实名认证</button></div>`:''}
      ${myBid&&!isPub?`<div class="card card-pad">
        <div class="row between"><span>你的接单申请：<b>${U.money(myBid.quote)}</b></span>${U.statusTag(myBid.status)}</div>
        ${myBid.status==='未选中'?`<div class="muted mt8">该申请已撤回或未被选中${c.status==='待接单'?'，可重新申请。':'。'}</div>`:''}
        ${myBid.status==='待选'&&c.status==='待接单'?`<button class="btn btn-block btn-line mt8" onclick="CommPage._withdrawBid('${myBid.id}')">取消接单申请</button>`:''}
        ${canReapply&&c.status==='待接单'?`<button class="btn btn-block mt8" onclick="CommPage._focusBid()">重新申请</button>`:''}
      </div>`:''}
      ${isPub&&bids.length?`<div class="card card-pad"><b>收到的接单申请（${bids.length}）</b>${bids.map(b=>{const bu=S.User.get(b.userId)||{name:'用户'};return `<div class="row mt8"><div class="grow">${Components.avatar(bu,32)}<b style="margin-left:6px">${U.esc(bu.name)}</b> <span class="muted">报 ${U.money(b.quote)}</span><div class="muted">${U.esc(b.note)}</div></div>${c.status==='待接单'?`<button class="btn btn-sm" onclick="CommPage._accept('${c.id}','${b.id}')">选定</button>`:`<span class="muted">${b.status}</span>`}</div>`;}).join('')}</div>`:''}

      ${(isPub||isAcc)?`<div id="cm_flow">${flowSection(c,u)}</div>`:''}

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
  /* ============ 新流程：我的操作 / 凭证 / 取消申请 / 仲裁 ============ */
  function _roleHint(c,isPub,label,pendingSub){
    if(isPub){
      if(c.status==='待接单') return '等待同学提交接单意向；可在下方申请列表里挑一位选定。不想继续可撤销委托。';
      if(c.status==='已接单'||c.status==='进行中') return '委托进行中：可点下方进入聊天沟通细节、补充要求，留意截止时间。';
      if(c.status==='待验收') return pendingSub?'接单人已提交交付凭证，请核对：没问题点「确认完成」，不符合要求可驳回并写明原因。':'接单人已提交，等待凭证同步。';
      if(c.status==='已完成') return '委托已完成。平台不代管资金，请线下自行转账给接单人；可给对方评价。';
      if(c.status==='已取消') return '委托已取消，流程结束。';
    }
    if(c.status==='进行中'||c.status==='已接单') return '请按约定完成：可发消息、上传照片同步进度，做完点「提交完成」并附交付凭证。';
    if(c.status==='待验收') return '已提交完成，等待委托人核验；若被驳回，按备注重做后再次提交。';
    if(c.status==='已完成') return '委托人已确认完成，请线下收取报酬；可给对方评价。';
    if(c.status==='已取消') return '委托已取消，流程结束。';
    return '当前状态：'+label;
  }
  function _actions(c,isPub,isAcc,pendingSub,pc,pa){
    const b=[];
    if(isPub&&c.status==='待接单'){
      if(_within24(c.createdAt)) b.push(`<button class="btn btn-line" onclick="CommPage._edit('${c.id}')">编辑</button>`);
      b.push(`<button class="btn btn-line btn-danger" onclick="CommPage._del('${c.id}')">删除</button>`);
    }
    if(isPub&&c.status==='待接单') b.push(`<button class="btn btn-danger" onclick="CommPage._cancelDirect('${c.id}')">撤销委托</button>`);
    if(isAcc&&(c.status==='进行中'||c.status==='已接单')) b.push(`<button class="btn" onclick="CommPage._submitComplete('${c.id}')">提交完成</button>`);
    if(isPub&&c.status==='待验收'&&pendingSub){
      b.push(`<button class="btn" onclick="CommPage._confirmComplete('${c.id}')">确认完成</button>`);
      b.push(`<button class="btn btn-line btn-danger" onclick="CommPage._rejectComplete('${c.id}')">驳回重做</button>`);
    }
    if((isPub||isAcc)&&['待接单','已接单','进行中','待验收'].indexOf(c.status)>=0&&!pc){
      b.push(`<button class="btn btn-line" onclick="CommPage._requestCancel('${c.id}')">申请取消</button>`);
    }
    if((isPub||isAcc)&&['待接单','已接单','进行中','待验收'].indexOf(c.status)>=0&&!pa){
      b.push(`<button class="btn btn-line" onclick="CommPage._arbitrate('${c.id}')">申请仲裁</button>`);
    }
    return b.length?b.join(''):'<span class="muted">当前状态暂无待办操作</span>';
  }
  function flowSection(c,u){
    const uid=u?u.id:'';
    const isPub=!!uid&&uid===c.publisherId, isAcc=!!uid&&!!c.acceptedBy&&uid===c.acceptedBy;
    if(!isPub&&!isAcc) return '';
    const subs=S.Comm.submissions(c.id);
    const pendingSub=subs.find(s=>s.status==='待核验');
    const pc=S.Comm.pendingCancel(c.id);
    const pa=S.Comm.pendingArbitration(c.id);
    const parts=[];
    parts.push(`<div class="card card-pad"><div class="between"><b>我的操作</b>${U.statusTag(c.status)}</div>
      <div class="muted mt8">${U.esc(_roleHint(c,isPub,S.Comm.statusLabel(c.status),pendingSub))}</div>
      <div class="row gap8 mt8" style="flex-wrap:wrap">${_actions(c,isPub,isAcc,pendingSub,pc,pa)}</div>
      ${c.acceptedBy?`<button class="btn btn-block btn-line mt8" onclick="CommPage._chat('${c.id}')">进入与${isPub?'接单人':'委托人'}的聊天</button>`:''}
    </div>`);
    if(pc) parts.push(_cancelCard(c,pc,uid));
    if(pa) parts.push(`<div class="card card-pad"><b>后台仲裁中</b>
      <div class="muted mt8">申请人：${U.esc((S.User.get(pa.applicantId)||{}).name||'对方')} · ${U.fmtTime(pa.ts)}</div>
      <div class="mt8" style="white-space:pre-wrap">${U.esc(pa.reason)}</div>
      <div class="muted mt8">管理员会查看聊天与凭证记录后给出「确认完成 / 取消订单」结论，结果会通知双方。</div></div>`);
    if(subs.length) parts.push(_submissionCard(pendingSub||subs[0],subs));
    const history=S.Comm.cancelRequests(c.id).filter(x=>x.status!=='待处理');
    if(history.length) parts.push(`<div class="card card-pad"><b>取消申请记录</b>${history.map(r=>`<div class="row between mt8"><span class="grow">${U.esc((S.User.get(r.requesterId)||{}).name||'用户')}：${U.esc(r.reason||'未填写原因')}</span>${U.statusTag(r.status)}</div>`).join('')}</div>`);
    const arbs=S.Comm.arbitrations(c.id).filter(x=>x.status!=='待处理');
    if(arbs.length) parts.push(`<div class="card card-pad"><b>仲裁记录</b>${arbs.map(a=>`<div class="mt8"><div class="row between"><span class="muted">${U.fmtTime(a.ts)}</span>${U.statusTag(a.status)}</div><div>申请人：${U.esc((S.User.get(a.applicantId)||{}).name||'用户')}</div><div class="muted">${U.esc(a.reason||'')}</div>${a.result?`<div class="mt8"><b>判定结果：${U.esc(a.result)}</b>${a.decisionNote?`<div class="muted">${U.esc(a.decisionNote)}</div>`:''}</div>`:''}</div>`).join('')}</div>`);
    return parts.join('');
  }
  function _cancelCard(c,pc,uid){
    const isRequester=pc.requesterId===uid;
    return `<div class="card card-pad"><div class="between"><b>取消申请</b>${U.statusTag(pc.status)}</div>
      <div class="muted mt8">${isRequester?'你':U.esc((S.User.get(pc.requesterId)||{}).name||'对方')} 申请取消 · ${U.fmtTime(pc.ts)}</div>
      <div class="mt8" style="white-space:pre-wrap">${U.esc(pc.reason||'未填写原因')}</div>
      ${isRequester?'<div class="muted mt8">等待对方处理；对方同意后订单变为「已取消」。</div>':`<div class="row gap8 mt8"><button class="btn btn-sm" onclick="CommPage._respondCancel('${c.id}','${pc.id}',true)">同意取消</button><button class="btn btn-sm btn-line" onclick="CommPage._respondCancel('${c.id}','${pc.id}',false)">不同意</button></div>`}
    </div>`;
  }
  function _submissionCard(sub,all){
    if(!sub) return '';
    const imgs=(sub.proofImages||[]).map(s=>`<img src="${U.safeImg(s)}" alt="凭证" style="width:88px;height:88px;object-fit:cover;border-radius:10px;margin:4px 4px 0 0;cursor:pointer" onclick="CommPage._previewProof('${U.esc(s)}')">`).join('');
    return `<div class="card card-pad"><div class="between"><b>交付凭证</b>${U.statusTag(sub.status)}</div>
      <div class="muted mt8">提交时间：${U.fmtTime(sub.ts)}</div>
      <div class="mt8" style="white-space:pre-wrap">${U.esc(sub.proofText||'')}</div>
      <div class="row" style="flex-wrap:wrap">${imgs}</div>
      ${sub.status==='已驳回'?`<div class="notice-bar mt8">驳回原因：${U.esc(sub.rejectReason||'未填写')}</div>`:''}
      ${all.length>1?`<div class="muted mt8">历史提交 ${all.length-1} 次${all.filter(x=>x.status==='已驳回').length?`（被驳回 ${all.filter(x=>x.status==='已驳回').length} 次）`:''}</div>`:''}
    </div>`;
  }
  function _previewProof(src){ U.modal({ title:'凭证图片', html:`<img src="${U.safeImg(src)}" alt="凭证" style="width:100%;border-radius:10px">`, buttons:[{text:'关闭'}] }); }

  /* 流程快照：详情页渲染后异步拉取云端（离线时只用本地数据） */
  const _flowLoading={};
  function afterRender(ctx){
    const path=(ctx&&ctx.path)||'';
    if(path.indexOf('/commission/')!==0||path==='/commission/new') return;
    const id=(ctx.params&&ctx.params.id)||'';
    if(!id) return;
    const c=Store.find('commissions',id);
    if(!c||!window.API||!API.isOnline()||!c.cloudId||!API.commissionFlow) return;
    if(_flowLoading[c.id]) return;
    _flowLoading[c.id]=true;
    const prevStatus=c.status, prevAccepted=c.acceptedBy;
    API.commissionFlow(c.cloudId).then(function(data){
      if(!data){ return; }
      S.Comm.applyFlow(c.id,data);
      const fresh=Store.find('commissions',c.id);
      if(!fresh) return;
      /* 状态被对方推进时整页重渲染（顶部状态/时间线一并更新），否则只刷新流程区 */
      if(fresh.status!==prevStatus||fresh.acceptedBy!==prevAccepted){ Router.render(); return; }
      const box=document.getElementById('cm_flow');
      if(box) box.innerHTML=flowSection(fresh,me());
    }).catch(function(e){ console.warn('[commission] 流程同步失败', e&&e.message); })
      .then(function(){ _flowLoading[c.id]=false; });
  }
  function _chat(cid){
    const uid=me()?me().id:null;
    const r=S.Comm.openChat(cid, uid);
    if(r&&r.ok===false) U.toastError(r.msg||'聊天暂不可用');
  }
  function _st(cid,st){ U.confirm('确认将订单状态更新为「'+S.Comm.statusLabel(st)+'」？',()=>{ const r=S.Comm.changeStatus(cid,st,null,me().id); if(r.ok){ U.toastSuccess('状态已更新'); } else U.toastError(r.msg||'操作失败'); Router.go('/commission/'+cid); }); }
  function _cancelDirect(cid){
    U.prompt('撤销委托后不可恢复，可填写撤销原因（选填）',(v)=>{
      const r=S.Comm.changeStatus(cid,'已取消',{reason:(v||'').trim()||'委托人撤销',by:me()?me().id:null},me()?me().id:null);
      if(r.ok===false){ U.toastError(r.msg||'操作失败'); return; }
      U.toastSuccess('委托已撤销，状态变为已取消'); Router.go('/commission/'+cid);
    });
  }
  function _within24(ts){ const t=Number(ts); return isFinite(t) && t>0 && Date.now()-t>=0 && Date.now()-t<=86400000; }
  /* 编辑委托：仅「待接单」且 24 小时内；后端会再次校验作者、状态与时间窗口 */
  function _edit(cid){
    const c=S.Comm.get(cid); if(!c) return;
    const catOptions=S.Comm.CATS.map(x=>`<option${x===c.category?' selected':''}>${x}</option>`).join('');
    U.modal({
      title:'编辑委托',
      html:`<div class="field"><label>标题</label><input id="ep_title" value="${U.esc(c.title||'')}"></div>
        <div class="field"><label>详细描述</label><textarea id="ep_desc" rows="4">${U.esc(c.desc||'')}</textarea></div>
        <div class="field"><label>分类</label><select id="ep_cat">${catOptions}</select></div>
        <div class="field"><label>期望价格（¥）</label><input id="ep_price" type="number" value="${U.esc(c.price)}"></div>
        ${_locFields('ep_pickup','取件地点','dorm',c.pickupArea,c.pickupDetail)}
        ${_locFields('ep_drop','送达地点','teach',c.dropoffArea,c.dropoffDetail)}
        <div class="field"><label>截止时间</label><input id="ep_deadline" type="datetime-local" value="${c.deadline?_localInput(new Date(Number(c.deadline))):''}"></div>
        <div class="field"><label class="row between"><span>急单（可被一键直接接单）</span><span class="switch"><input type="checkbox" id="ep_urgent" ${c.urgent?'checked':''}><span class="sl"></span></span></label></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'保存',handler:function(){
        const title=document.getElementById('ep_title').value.trim();
        const desc=document.getElementById('ep_desc').value.trim();
        const category=document.getElementById('ep_cat').value;
        const price=Number(document.getElementById('ep_price').value);
        const dl=document.getElementById('ep_deadline').value;
        const pickupArea=document.getElementById('ep_pickup').value;
        const dropoffArea=document.getElementById('ep_drop').value;
        const err=U.validate([{label:'标题',value:title,rules:['required']},{label:'描述',value:desc,rules:['required']},{label:'价格',value:price,rules:['price']},{label:'截止时间',value:dl,rules:['required']},{label:'取件地点',value:pickupArea,rules:['required']},{label:'送达地点',value:dropoffArea,rules:['required']}]);
        if(err){ U.toastError(err); return false; }
        const deadline=new Date(dl).getTime();
        if(deadline<Date.now()){ U.toastError('截止时间需晚于当前时间'); return false; }
        S.Comm.edit(cid,{ title:title, desc:desc, category:category, price:price, deadline:deadline,
          urgent:document.getElementById('ep_urgent').checked,
          pickupArea:pickupArea, pickupDetail:document.getElementById('ep_pickup_detail').value.trim(),
          dropoffArea:dropoffArea, dropoffDetail:document.getElementById('ep_drop_detail').value.trim() }).then(function(r){
          if(r&&r.ok===false){ U.toastError(r.msg||'保存失败'); return; }
          const mask=document.getElementById('modal-mask'); if(mask) mask.remove();
          U.toastSuccess('已保存'); Router.go('/commission/'+cid);
        });
        return false;
      }}]
    });
  }
  async function _del(cid, back){
    U.confirm('确认删除该委托？删除后不可恢复，相关接单申请会一并关闭', async function(){
      const r=await S.Comm.remove(cid);
      if(r&&r.ok===false){ U.toastError(r.msg||'删除失败'); return; }
      U.toastSuccess('已删除'); Router.go(back||'/commission');
    });
  }
  let _proofImgs=[];
  function _renderProofImgs(){
    const w=document.getElementById('pf_imgs'); if(!w) return;
    w.innerHTML=_proofImgs.map((s,i)=>`<span class="img-cell"><img src="${U.safeImg(s)}" class="img-prev"><span class="img-del" onclick="CommPage._rmProof(${i})">×</span></span>`).join('');
  }
  function _rmProof(i){ _proofImgs.splice(i,1); _renderProofImgs(); }
  function _addProof(){
    if(_proofImgs.length>=3){ U.toastError('最多 3 张凭证图片'); return; }
    const input=document.createElement('input');
    input.type='file'; input.accept='image/*'; input.style.display='none';
    input.onchange=function(){
      const f=input.files&&input.files[0]; if(!f) return;
      if(!/^image\//.test(f.type)){ U.toastError('请选择图片文件'); return; }
      if(f.size>8*1024*1024){ U.toastError('图片不能超过 8MB'); return; }
      _compressProof(f,function(url){ _proofImgs.push(url); _renderProofImgs(); });
    };
    input.click();
  }
  /* 凭证图片压缩：长边 900px、逐级降质到 300KB 以内，base64 存库跨设备可见 */
  function _compressProof(file,cb){
    const reader=new FileReader();
    reader.onload=function(){
      const img=new Image();
      img.onload=function(){
        const max=900; let w=img.width,h=img.height;
        if(w>max||h>max){ const s=max/Math.max(w,h); w=Math.max(1,Math.round(w*s)); h=Math.max(1,Math.round(h*s)); }
        const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=h;
        canvas.getContext('2d').drawImage(img,0,0,w,h);
        let q=0.82, data=canvas.toDataURL('image/jpeg',q);
        while(data.length>300*1024&&q>0.3){ q-=0.1; data=canvas.toDataURL('image/jpeg',q); }
        cb(data);
      };
      img.onerror=function(){ U.toastError('图片加载失败'); };
      img.src=reader.result;
    };
    reader.onerror=function(){ U.toastError('读取图片失败'); };
    reader.readAsDataURL(file);
  }
  function _submitComplete(cid){
    _proofImgs=[];
    U.modal({
      title:'提交完成',
      html:`<div class="muted">请附交付凭证（说明 + 照片）。委托人核对后会确认完成或驳回重做。</div>
        <div class="field mt8"><label>交付说明</label><textarea id="pf_text" rows="3" placeholder="例如：快递已放到 A5 教学楼一楼保安处，取件码 8-2-1234"></textarea></div>
        <div class="field"><label>凭证图片（选填，最多 3 张）</label><div id="pf_imgs" class="img-row"></div><button class="btn btn-sm btn-line" onclick="CommPage._addProof()">＋ 添加图片</button></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'提交',handler:function(){
        const v=document.getElementById('pf_text').value.trim();
        if(!v){ U.toastError('请填写交付说明'); return false; }
        const r=S.Comm.submitComplete(cid, me()?me().id:null, v, _proofImgs.slice());
        if(r&&r.ok===false){ U.toastError(r.msg||'提交失败'); return false; }
        U.toastSuccess('已提交，等待委托人核验'); Router.go('/commission/'+cid);
      }}]
    });
  }
  function _confirmComplete(cid){
    U.confirm('确认交付符合要求？确认后订单变为「已完成」，平台不代管资金，请线下自行转账。',()=>{
      const r=S.Comm.reviewComplete(cid, me()?me().id:null, 'confirm', '');
      if(r&&r.ok===false){ U.toastError(r.msg||'操作失败'); return; }
      U.toastSuccess('已确认完成'); Router.go('/commission/'+cid);
    });
  }
  function _rejectComplete(cid){
    U.modal({
      title:'驳回交付',
      html:`<div class="muted">请写下不合格原因，订单会退回「进行中」，接单人重做后可再次提交。</div>
        <div class="field mt8"><textarea id="rj_reason" rows="3" placeholder="例如：照片看不清楼栋号，请重拍"></textarea></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'确认驳回',handler:function(){
        const v=document.getElementById('rj_reason').value.trim();
        if(!v){ U.toastError('请填写不合格原因'); return false; }
        const r=S.Comm.reviewComplete(cid, me()?me().id:null, 'reject', v);
        if(r&&r.ok===false){ U.toastError(r.msg||'操作失败'); return false; }
        U.toastSuccess('已驳回，订单退回进行中'); Router.go('/commission/'+cid);
      }}]
    });
  }
  function _requestCancel(cid){
    U.prompt('请填写取消原因，对方同意后订单才会取消（选填）',(v)=>{
      const r=S.Comm.requestCancel(cid, me()?me().id:null, (v||'').trim());
      if(r&&r.ok===false){ U.toastError(r.msg||'操作失败'); return; }
      U.toastSuccess('已发起取消申请，等待对方回应'); Router.go('/commission/'+cid);
    });
  }
  function _respondCancel(cid, reqId, agree){
    U.confirm(agree?'同意后订单将变为「已取消」并结束流程，确认同意？':'确认拒绝对方的取消申请？',()=>{
      const r=S.Comm.respondCancel(cid, reqId, me()?me().id:null, agree, '');
      if(r&&r.ok===false){ U.toastError(r.msg||'操作失败'); return; }
      U.toastSuccess(agree?'已同意取消，订单已关闭':'已拒绝取消申请'); Router.go('/commission/'+cid);
    });
  }
  function _arbitrate(cid){
    U.modal({
      title:'申请后台仲裁',
      html:`<div class="muted">管理员会查看你们的聊天与凭证记录后判定「确认完成 / 取消订单」，结果会通知双方。</div>
        <div class="field mt8"><textarea id="arb_reason" rows="3" placeholder="请说明争议点与你的诉求"></textarea></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'提交仲裁',handler:function(){
        const v=document.getElementById('arb_reason').value.trim();
        if(!v){ U.toastError('请填写仲裁说明'); return false; }
        const r=S.Comm.requestArbitration(cid, me()?me().id:null, v);
        if(r&&r.ok===false){ U.toastError(r.msg||'提交失败'); return false; }
        U.toastSuccess('已提交仲裁，等待管理员判定'); Router.go('/commission/'+cid);
      }}]
    });
  }
  async function _grab(cid){
    if(!me()){ U.toast('请先登录'); Router.go('/login'); return; }
    U.confirm('确认一键接单？急单将直接指派给你，无需发布人选人。', async function(){
      U.loading('抢单中…');
      const r=await S.Comm.grab(cid, me().id);
      U.removeLoading();
      if(r.ok){ U.toastSuccess('接单成功'); }
      else {
        U.toastError(r.msg||'抢单失败');
        if(r.msg&&r.msg.indexOf('接走')>=0){
          const c=Store.find('commissions',cid);
          if(c){ Store.update('commissions',c.id,{status:'已接单',updatedAt:Date.now()}); Store.save(); }
        }
      }
      Router.go('/commission/'+cid);
    });
  }
  function _bid(id){ const q=Number(document.getElementById('b_quote').value),n=document.getElementById('b_note').value.trim();
    const reapply=!!Store.all('bids').find(b=>b.commissionId===id&&b.userId===me().id&&b.status==='未选中');
    const r=S.Comm.bid(id,me().id,q,n); if(r.ok){ U.toastSuccess(reapply?'已重新提交接单申请':'已提交接单申请'); Router.go('/commission/'+id); } else U.toastError(r.msg||'提交失败'); }
  /* 「重新申请」入口：定位到上方的接单申请表单 */
  function _focusBid(){ const el=document.getElementById('b_quote'); if(el){ if(el.scrollIntoView) el.scrollIntoView({behavior:'smooth',block:'center'}); el.focus(); } }
  function _accept(cid,bid){ U.confirm('确认选定该接单人？选定后委托进入「进行中」，双方会收到通知并自动建好聊天会话',()=>{ const r=S.Comm.acceptBid(cid,bid,me()?me().id:null); if(r.ok){ U.toastSuccess('已选定接单人，委托进入进行中'); } else U.toastError(r.msg||'操作失败'); Router.go('/commission/'+cid); }); }
  function _urge(cid){ const c=S.Comm.get(cid); if(!c||!c.acceptedBy){ U.toastError('暂无接单人'); return; }
    Store.insert('notifications',{id:U.uid('n'),userId:c.acceptedBy,type:'订单状态',content:'发布人催单：《'+c.title+'》，请尽快完成',refType:'commission',refId:cid,read:false,ts:Date.now()});
    U.toastSuccess('已催单，接单人会收到提醒'); Router.go('/commission/'+cid); }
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

  return { list, newComm, detail, afterRender, flowSection,
    _new, _submit, _addImg, _rmImg, _bid, _focusBid, _withdrawBid, _accept, _st, _cancelDirect, _sendMsg, _collect, _report, _setStar, _review, _applyPrice, _clearPrice, _urge, _edit, _del,
    _grab, _refreshReco, _setArea, _locGroup, _setDeadline, _aiDraftRun, _useAiDraft, _discardAiDraft,
    _chat, _submitComplete, _confirmComplete, _rejectComplete, _requestCancel, _respondCancel, _arbitrate,
    _addProof, _rmProof, _previewProof };
})();