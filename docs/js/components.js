/* components.js —— 公共组件：NavBar/TabBar/Avatar/通知铃铛/搜索/AI 对话面板/列表卡片/分页 */
window.Components = (function(){
  const me = ()=>S.Auth.current();

  function navbar(title, opt){ opt=opt||{};
    /* opt.back 传字符串时直接路由跳转（如 '/mine'），传 true 时沿用浏览器回退 */
    const backJs = typeof opt.back==='string' ? `Router.go('${opt.back}')` : 'Router.back()';
    const left = opt.back?`<div class="back" onclick="${backJs}">‹</div>`:`<div class="logo ai-logo" onclick="Components.toggleAI()" title="AI 助手">AI</div>`;
    const right = `<div class="right">${opt.right||''}</div>`;
    return `<div class="navbar">${left}<div class="title">${U.esc(title)}</div>${right}</div>`;
  }
  // 顶部右侧：仅通知
  function topRight(){ return bell(); }
  // 搜索框 + 右侧动作按钮（发帖/发布），同一行并排
  function searchBar(placeholder, actionText, actionJs, fn){
    return `<div class="search-row">
      <div class="search-box">🔍<input placeholder="${U.esc(placeholder||'搜索')}" onkeydown="if(event.key==='Enter')${fn||'Components._onSearch'}(this.value)"></div>
      ${actionText?`<button class="search-act" onclick="${actionJs||''}">${U.esc(actionText)}</button>`:''}
    </div>`;
  }

  const TABS = [
    {path:'/forum', icon:'ic-chat', name:'论坛'},
    {path:'/commission', icon:'ic-commission', name:'委托'},
    {path:'/goods', icon:'ic-goods', name:'闲置'},
    {path:'/mine', icon:'ic-user', name:'我的'}
  ];
  function tabbar(active){
    return `<div class="tabbar">${TABS.map(t=>`<div class="tab ${t.path===active?'active':''}" onclick="Router.go('${t.path}')"><svg class="ic-svg"><use href="#${t.icon}"/></svg><span>${t.name}</span></div>`).join('')}</div>`;
  }

  function avatar(u, size){ if(!u) return '<div class="avatar">?</div>';
    const st = size?`style="width:${size}px;height:${size}px;font-size:${Math.round(size/2.4)}px"`:'';
    return `<div class="avatar" ${st}>${u.avatar?`<img src="${U.safeImg(u.avatar)}" alt="">`:U.esc((u.name||'?').slice(0,1))}</div>`; }
  function userName(u){ if(!u) return '未知用户'; return U.esc(u.nickname||u.name); }

  /* 头像上传组件 */
  function avatarUpload(u, size){
    const sz=size||64;
    return `<div class="avatar-upload" onclick="Components._pickAvatar()">
      ${avatar(u,sz).replace('class="avatar"','class="avatar avatar-lg"')}
      <div class="avatar-upload-btn">更换头像</div>
    </div>
    <input type="file" id="avatar_file" accept="image/*" style="display:none" onchange="Components._onAvatarPick(this)">`;
  }
  function _pickAvatar(){ const f=document.getElementById('avatar_file'); if(f) f.click(); }
  function _onAvatarPick(input){
    const file=input.files[0]; if(!file) return;
    U.loading('处理图片中…');
    U.compressAvatar(file, 200, (data)=>{
      U.removeLoading();
      const u=S.Auth.current(); if(!u) return;
      S.User.update(u.id, {avatar:data}).then(function(r){
        if(!r.ok){ U.toastError(r.msg); return; }
        U.toastSuccess('头像已更新');
        Router.go(location.hash.slice(1)||'/mine/profile');
      });
    });
  }

  /* 信用等级徽章 */
  function creditBadge(score){
    const lv=U.creditLevel(score);
    return `<span class="credit-badge ${lv.cls}">${lv.level} ${score}</span>`;
  }

  /* 通知铃铛（右上角）+ 下拉列表 */
  function bell(){
    const u=me(); if(!u) return `<span onclick="Router.go('/login')" class="muted" style="color:#fff;font-size:13px">登录</span>`;
    const c=S.Notif.unreadCount(u.id);
    return `<span id="bell" onclick="Components.toggleNotif(event)">🔔${c?`<span class="dot">${c>99?'99+':c}</span>`:''}</span>`;
  }
  /* 消息分类：面板与「消息通知」页共用同一套口径。
   * 私信通知可能是「私信」类型，也可能是「系统」+ dm_conversation_id（枚举/迁移降级写入）。 */
  let _notifFilter='all';
  const NOTIF_CATS=[['all','全部'],['点赞','点赞'],['评论','评论'],['关注','关注'],['委托','委托'],['闲置','闲置'],['私信','私信']];
  function isDmNotif(n){ return !!n && (n.type==='私信' || !!n.dmConversationId); }
  function notifCat(n){
    if(isDmNotif(n)) return '私信';
    const t=n&&n.type;
    if(t==='点赞') return '点赞';
    if(t==='评论'||t==='回复') return '评论';
    if(t==='关注') return '关注';
    if(t==='接单申请'||t==='接单'||t==='订单状态') return '委托';
    if(t==='闲置预订'||t==='闲置售出') return '闲置';
    return '系统';
  }
  /* 系统类别只在真的存在系统通知时出现 */
  function notifCats(ns){
    const cats=NOTIF_CATS.slice();
    if((ns||[]).some(n=>notifCat(n)==='系统')) cats.push(['系统','系统']);
    return cats;
  }
  function filterNotif(ns,cat){ if(!cat||cat==='all') return ns||[]; return (ns||[]).filter(n=>notifCat(n)===cat); }
  function notifLabel(cat,ns){ const hit=notifCats(ns).find(c=>c[0]===cat); return hit?hit[1]:'全部'; }
  function _setNotifFilter(cat){ _notifFilter=cat; renderNotif(); }
  function toggleNotifMenu(e){ if(e) e.stopPropagation(); const m=document.getElementById('notif-menu'); if(m) m.classList.toggle('open'); }
  function toggleNotif(e){ if(e) e.stopPropagation(); const old=document.getElementById('notif-panel');
    if(old){ old.remove(); return; } _notifFilter='all'; renderNotif(); }
  function renderNotif(){ const u=me(); if(!u) return;
    const all=S.Notif.list(u.id);
    const cats=notifCats(all);
    if(!cats.some(c=>c[0]===_notifFilter)) _notifFilter='all';
    const label=notifLabel(_notifFilter,all);
    const list=filterNotif(all,_notifFilter).slice(0,10);
    const old=document.getElementById('notif-panel'); if(old) old.remove();
    const panel=document.createElement('div'); panel.id='notif-panel';
    panel.innerHTML=`<div class="notif-head"><b>消息通知<span class="notif-cur">${U.esc(label)}</span></b><span class="muted" onclick="Components._readAllNotif()" style="cursor:pointer">全部已读</span></div>
      <div class="notif-catsel">
        <button class="notif-catbtn" onclick="Components.toggleNotifMenu(event)"><span>${U.esc(label)}</span><span class="caret">▾</span></button>
        <div class="notif-menu" id="notif-menu">${cats.map(c=>`<div class="notif-mi${c[0]===_notifFilter?' active':''}" onclick="Components._setNotifFilter('${c[0]}')"><span>${c[1]}</span>${c[0]===_notifFilter?'<span class="ck">✓</span>':''}</div>`).join('')}</div>
      </div>
      <div class="notif-list">${list.length?list.map(n=>`<div class="notif-item ${n.read?'':'unread'}" onclick="Components.openNotif('${n.id}','${n.refType||''}','${n.refId||''}','${n.type}','${n.dmConversationId||''}')"><b>${U.esc(n.type)}</b><div class="muted ellipsis2">${U.esc(n.content)}</div><div class="muted">${U.fromNow(n.ts)}</div></div>`).join(''):'<div class="empty" style="padding:20px"><span class="ic">🔔</span>暂无通知</div>'}</div>
      <div class="notif-foot" onclick="Router.go('/notifications');Components.closeNotif()">查看全部</div>`;
    document.body.appendChild(panel);
    setTimeout(()=>{ document.addEventListener('click', closeNotif, {once:true}); },0);
    panel.addEventListener('click', e=>e.stopPropagation());
  }
  function closeNotif(){ const p=document.getElementById('notif-panel'); if(p) p.remove(); }
  function _readAllNotif(){ const u=me(); if(u) S.Notif.readAll(u.id); closeNotif(); Router.go('/notifications'); }
  function openNotif(id, refType, refId, type, dmConvId){ S.Notif.read(id); closeNotif();
    /* 私信通知：refId 是发送者（/dm/:id 的规范参数），仅有会话 id 时也能打开会话 */
    if(type==='私信'||dmConvId) Router.go('/dm/'+(refId||dmConvId));
    else if(refType==='post') Router.go('/forum/'+refId);
    else if(refType==='commission') Router.go('/commission/'+refId);
    else if(refType==='goods') Router.go('/goods/'+refId);
    else if(refType==='user') Router.go('/user/'+refId);
    else Router.go('/notifications'); }

  /* 搜索框（搜索页用） */
  function searchBox(placeholder, fn){ return `<div class="search-box">🔍<input id="g_search" placeholder="${U.esc(placeholder||'搜索')}" onkeydown="if(event.key==='Enter')${fn||'Components._onSearch'}(this.value)"></div>`; }
  function _onSearch(v){ if(v&&v.trim()) Router.go('/search/'+encodeURIComponent(v.trim())); }

  /* ============ AI 悬浮窗（会话按账号持久化） ============ */
  let aiOpen=false, aiMax=false, aiSession=[], aiTyping=false;
  const aiKey = (uid)=> 'campushub_ai_'+uid;
  function loadAiSession(uid){ return U.safeJson(localStorage.getItem(aiKey(uid)), []); }
  function saveAiSession(uid, arr){ try{ localStorage.setItem(aiKey(uid), JSON.stringify(arr.slice(-40))); }catch(e){} }

  const AI_ICON = '🦊';
  function aiFab(){ return `<div id="ai-fab" onclick="Components.toggleAI()">${AI_ICON}</div>`; }
  function toggleAI(){ aiOpen=!aiOpen; if(aiOpen) renderAI(); else closeAI(); }
  function closeAI(){ aiOpen=false; const p=document.getElementById('ai-panel'); if(p) p.remove(); }
  function renderAI(){
    closeAI(); aiOpen=true;
    const u=me();
    if(!u){ U.toast('请先登录后使用 AI 助手'); Router.go('/login'); return; }
    aiSession = loadAiSession(u.id);
    if(!aiSession.length){ aiSession.push({role:'bot',text:'你好！我是校园帮 AI 助手，可以问我校园问题，或用一句话描述需求帮你筛选委托。试试上方快捷问题～'}); saveAiSession(u.id,aiSession); }
    const panel=document.createElement('div'); panel.id='ai-panel'; if(aiMax) panel.classList.add('max');
    panel.innerHTML=`<div class="ai-head">
        <b>AI 助手 <span class="muted" id="ai-model-tag" style="font-size:11px">${AI.isConfigured()?'DeepSeek':'校园知识库'}</span></b>
        <span class="ai-head-btns">
          <span onclick="Components.clearAI()" title="清空会话" style="cursor:pointer">清空</span>
          <span onclick="Components.maxAI()" style="cursor:pointer">${aiMax?'缩小':'放大'}</span>
          <span onclick="Components.toggleAI()" style="cursor:pointer">✕</span>
        </span>
      </div>
      <div class="ai-chips">${['/找委托 取快递','/答疑 选课','我周五下午想找人取快递，预算10块以内','把我那条求助帖转成委托'].map(c=>`<span class="chip" onclick="Components.aiSend('${c.replace(/'/g,"\\'")}')">${c}</span>`).join('')}</div>
      <div class="ai-body" id="ai-body"></div>
      <div class="ai-foot"><input id="ai-input" placeholder="输入问题或 / 指令…" onkeydown="if(event.key==='Enter')Components.aiSend(this.value)"><button class="btn btn-sm" onclick="Components.aiSend(document.getElementById('ai-input').value)">发送</button></div>`;
    document.body.appendChild(panel);
    const body=panel.querySelector('#ai-body');
    renderAIBubbles(body); body.scrollTop=body.scrollHeight;
    // 异步查询后端模型状态，更新标题标签（未配置时显示「校园知识库」）
    AI.checkStatus().then(function(c){
      const tag=document.getElementById('ai-model-tag');
      if(tag) tag.textContent = c?'DeepSeek':'校园知识库';
    });
  }
  function renderAIBubbles(body){
    body.innerHTML = aiSession.map(m=>{
      if(m._typing) return `<div class="ai-bubble bot typing"><span></span><span></span><span></span></div>`;
      if(m.role==='bot') return `<div class="ai-bubble bot">${U.esc(m.text).replace(/\n/g,'<br>')}${m.cards?renderAICards(m.cards):''}${m.action?renderAIAction(m.action):''}</div>`;
      return `<div class="ai-bubble user">${U.esc(m.text)}</div>`;
    }).join('');
  }
  function renderAICards(cards){ return '<div style="margin-top:8px">'+cards.map(c=>{
    if(c.type==='commission'){ const cm=S.Comm.get(c.id); if(!cm) return '';
      return `<div class="card ai-card" onclick="Router.go('/commission/${c.id}')"><b>${U.esc(cm.title)}</b><div class="muted">${U.money(cm.price)} · ${cm.category} · ${cm.status}</div>${c.reason?`<div class="muted" style="font-size:11px;color:var(--success)">💡 ${U.esc(c.reason)}</div>`:''}</div>`; }
    if(c.type==='post'){ const p=Store.find('posts',c.id); if(!p) return '';
      return `<div class="card ai-card" onclick="Router.go('/forum/${c.id}')"><b>${U.esc(p.title)}</b></div>`; }
    /* 我的求助帖候选：点击后立即让 AI 把这条帖子整理成委托草稿 */
    if(c.type==='myPost'){ const p=Store.find('posts',c.id); if(!p) return '';
      return `<div class="card ai-card" onclick="Components._aiPickPost('${c.id}')"><b>${U.esc(p.title)}</b><div class="muted">${U.fromNow(p.createdAt)} · 点击转为委托</div></div>`; }
    if(c.type==='goods'){ const g=Store.find('goods',c.id); if(!g) return '';
      return `<div class="card ai-card" onclick="Router.go('/goods/${c.id}')"><b>${U.esc(g.title)}</b><div class="muted">${U.money(g.price)}</div></div>`; }
    return '';
  }).join('')+'</div>'; }
  function renderAIAction(a){
    if(a.type==='toPost') return `<button class="btn btn-sm mt8" onclick="Components._aiToPost()">去发帖（已预填文案）</button>`;
    if(a.type==='toCommission') return `<button class="btn btn-sm mt8" onclick="Components._aiToCommission()">去发布委托（已预填）</button>`;
    if(a.type==='toPostCommission') return `<button class="btn btn-sm mt8" onclick="Components._aiToPostCommission()">去发布委托（已预填草稿）</button>`;
    if(a.type==='toMyCommission') return `<button class="btn btn-sm mt8" onclick="Components._aiToMyCommission()">去「我的委托」查看</button>`;
    if(a.type==='toGoods') return `<button class="btn btn-sm mt8" onclick="Components._aiToGoods()">去发布闲置（已预填）</button>`;
    return ''; }
  function _aiToPost(){ const last=aiSession[aiSession.length-1]; if(last&&last.action) sessionStorage.setItem('ai_prefill', last.action.content||''); closeAI(); Router.go('/forum/new'); }
  function _aiToCommission(){ const last=aiSession[aiSession.length-1]; if(last&&last.action) sessionStorage.setItem('ai_prefill_comm', last.action.desc||''); closeAI(); Router.go('/commission/new'); }
  /* 帖子转委托：把 AI 草稿连同来源帖子写入 sessionStorage，复用发布页的预填链路（不自动发布） */
  function _aiToPostCommission(){
    const last=aiSession[aiSession.length-1];
    if(!last||!last.action||!last.action.draft){ U.toastError('草稿已失效，请重新让我整理一次'); return; }
    try{
      sessionStorage.setItem('ai_comm_draft', JSON.stringify({
        draft:last.action.draft, missing:last.action.missing||[], warnings:last.action.warnings||[], source:last.action.source||null
      }));
    }catch(e){ /* 隐私模式下无法写 sessionStorage 时仍可跳转，只是不带预填 */ }
    closeAI(); Router.go('/commission/new');
  }
  function _aiToMyCommission(){ closeAI(); Router.go('/mine/commission'); }
  /* 候选求助帖被点选：调用后端 AI 整理草稿，结果作为新气泡追加 */
  function _aiPickPost(id){
    const u=me(); if(!u){ U.toast('请先登录'); return; }
    if(aiTyping) return;
    const p=window.S&&S.Post?S.Post.get(id):null;
    if(!p){ U.toastError('帖子不存在或已删除'); return; }
    aiTyping=true;
    aiSession.push({role:'bot',_typing:true});
    const body=document.getElementById('ai-body'); renderAIBubbles(body); if(body) body.scrollTop=body.scrollHeight;
    Promise.resolve(AI.convertMyPost(p, u.id)).then(function(r){
      aiSession = aiSession.filter(m=>!m._typing);
      aiSession.push({role:'bot',text:(r&&r.text)||'已生成草稿', action:r&&r.action});
      saveAiSession(u.id, aiSession); aiTyping=false;
      renderAIBubbles(body); if(body) body.scrollTop=body.scrollHeight;
    }).catch(function(){
      aiSession = aiSession.filter(m=>!m._typing);
      aiSession.push({role:'bot',text:'抱歉，转委托草稿生成失败，请稍后再试～'});
      saveAiSession(u.id, aiSession); aiTyping=false;
      renderAIBubbles(body); if(body) body.scrollTop=body.scrollHeight;
    });
  }
  function _aiToGoods(){ const last=aiSession[aiSession.length-1]; if(last&&last.action) sessionStorage.setItem('ai_prefill_goods', last.action.desc||''); closeAI(); Router.go('/goods/new'); }
  function maxAI(){ aiMax=!aiMax; renderAI(); }
  function aiSend(text){ text=(text||'').trim(); if(!text||aiTyping) return;
    const u=me(); if(!u){ U.toast('请先登录'); return; }
    aiSession.push({role:'user',text}); aiTyping=true;
    const body=document.getElementById('ai-body'); renderAIBubbles(body); if(body) body.scrollTop=body.scrollHeight;
    const input=document.getElementById('ai-input'); if(input) input.value='';
    aiSession.push({role:'bot',_typing:true}); renderAIBubbles(body); if(body) body.scrollTop=body.scrollHeight;
    const history = aiSession.filter(m=>!m._typing);
    Promise.all([
      AI.chatAsync(text, u.id, history),
      new Promise(r=>setTimeout(r, 400))
    ]).then(([r])=>{
      aiSession = aiSession.filter(m=>!m._typing);
      aiSession.push({role:'bot',text:r.text,cards:r.cards,action:r.action});
      saveAiSession(u.id, aiSession); aiTyping=false;
      renderAIBubbles(body); if(body) body.scrollTop=body.scrollHeight;
    }).catch(e=>{
      aiSession = aiSession.filter(m=>!m._typing);
      aiSession.push({role:'bot',text:'抱歉，我这边出了点小问题，请换个说法再试～'});
      saveAiSession(u.id, aiSession); aiTyping=false;
      renderAIBubbles(body); if(body) body.scrollTop=body.scrollHeight;
    });
  }
  function clearAI(){ const u=me(); if(!u) return; U.confirm('确认清空当前账号的 AI 会话记录？',()=>{
    aiSession=[]; try{ localStorage.removeItem(aiKey(u.id)); }catch(e){}
    aiSession.push({role:'bot',text:'会话已清空。有什么可以帮你的吗？'}); saveAiSession(u.id,aiSession);
    renderAI(); U.toastSuccess('已清空会话'); }); }

  /* ============ 列表卡片渲染 ============ */
  function postItem(p, actions){ const u=S.User.get(p.authorId); const isAnon=!!p.anonymous;
    const name = isAnon?'匿名用户':(u?(u.nickname||u.name):'未知用户');
    const col = p.college?((Store.find('colleges',p.college)||{}).name||''):'';
    const av = isAnon?`<div class="avatar">匿</div>`:avatar(u);
    return `<div class="card post-item ${p.isNotice?'post-notice-bg':''}" onclick="Router.go('/forum/${p.id}')">
      <div class="row">${av}<div class="grow"><b class="ellipsis" style="display:block">${U.esc(p.title)}</b><div class="muted">${U.esc(name)}${isAnon?' · 匿名':''}${col?' · '+U.esc(col):''} · ${U.fromNow(p.createdAt)}</div></div>${p.isNotice?'<span class="nc-badge">通知</span>':''}</div>
      <div class="summary">${U.esc((p.content||'').slice(0,90))}</div>
      ${p.images&&p.images[0]?`<img class="cover" src="${U.safeImg(p.images[0])}" alt="">`:''}
      <div class="row between mt8"><span>${(p.tags||[]).map(t=>`<span class="tag">${U.esc(t)}</span>`).join('')}${p.isNotice?'<span class="tag tag-orange">活动通知</span>':''}</span><span class="muted">赞 ${(p.likes||[]).length} · 评论 ${p.commentCount||0} · 收藏 ${(p.collects||[]).length}</span></div>
      ${actions?`<div class="row gap8 mt8" onclick="event.stopPropagation()">${actions}</div>`:''}
    </div>`; }
  function commItem(c, actions){ const u=S.User.get(c.publisherId);
    const emoji={'代取快递':'📦','代买代购':'🍱','学习辅导':'📚','资料分享':'📄','跑腿办事':'🏃','其他':'📝'}[c.category]||'📌';
    const img=(c.images&&c.images[0])||'';
    const urgent=!!c.urgent && c.status==='待接单';
    const route = (c.pickupArea||c.dropoffArea)
      ? `取 ${U.esc(Campus.shortArea(c.pickupArea))} → 送 ${U.esc(Campus.shortArea(c.dropoffArea))}`
      : U.esc(c.location||'');
    return `<div class="card comm-card" onclick="Router.go('/commission/${c.id}')">
      <div class="comm-thumb">${img?`<img src="${U.safeImg(img)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:14px">`:emoji}</div>
      <div class="comm-body">
        <div class="between"><b class="ellipsis">${urgent?'<span class="tag tag-red">急单</span>':''}${U.esc(c.title)}</b>${U.statusTag(c.status)}</div>
        <div class="muted mt8">${U.esc(c.category)} · ${U.esc(u?(u.nickname||u.name):'未知')}</div>
        <div class="muted">${urgent?`<span class="js-cd" data-dl="${c.deadline||0}">${Campus.fmtCountdown(c.deadline)}</span> · `:''}${route}</div>
        <div class="comm-price">${U.money(c.price)}</div>
        ${actions?`<div class="row gap8 mt8" onclick="event.stopPropagation()">${actions}</div>`:''}
      </div>
    </div>`; }
  function goodsItem(g, actions){
    const img = (g.images && g.images[0]) || '';
    const loc = g.locationArea
      ? Campus.shortArea(g.locationArea)+(g.locationDetail?'（'+g.locationDetail+'）':'')
      : (g.location||'未设置');
    return `<div class="card goods-card" onclick="Router.go('/goods/${g.id}')">
      <div class="goods-ph">${img?`<img src="${U.safeImg(img)}" alt="${U.esc(g.title)}" loading="lazy">`:`<span>${U.esc(g.category)}</span>`}</div>
      <b class="ellipsis" style="display:block;margin-top:6px">${U.esc(g.title)}</b>
      <div class="between mt8"><span class="price">${U.money(g.price)}</span><span class="orig">${g.origin?U.money(g.origin):''}</span></div>
      <div class="muted">${U.esc(g.quality)} · ${U.esc(g.category)}</div>
      <div class="muted ellipsis">${U.esc(loc)}</div>
      <div class="between mt8"><span class="muted">收藏 ${g.collectCount||0}</span><span>${!g.cloudId?'<span class="tag tag-gray">演示</span> ':''}${U.statusTag(g.status)}</span></div>
      ${actions?`<div class="row gap8 mt8" onclick="event.stopPropagation()">${actions}</div>`:''}
    </div>`; }

  /* ============ 分页（加载更多） ============ */
  const _paged = {};
  function paged(key, items, renderFn, size){
    size = size||6; items = items||[];
    _paged[key] = {items, renderFn, size, shown:Math.min(size, items.length)};
    const first = items.slice(0,size).map((x,i)=>renderFn(x,i)).join('');
    return `<div id="pl_${key}">${first}</div><div id="plmore_${key}">${moreBtn(key, items.length-size)}</div>`;
  }
  function moreBtn(key, rest){ return rest>0?`<button class="btn btn-line btn-block mt8" onclick="Components.loadMore('${key}')">加载更多（剩余 ${rest}）</button>`:''; }
  function loadMore(key){ const p=_paged[key]; if(!p) return;
    const next=p.items.slice(p.shown, p.shown+p.size);
    const el=document.getElementById('pl_'+key); if(el) el.insertAdjacentHTML('beforeend', next.map((x,i)=>p.renderFn(x,p.shown+i)).join(''));
    p.shown+=p.size;
    const rest=p.items.length-p.shown; const more=document.getElementById('plmore_'+key); if(more) more.innerHTML=moreBtn(key, rest);
  }

  /* 空状态 / 加载态 */
  function empty(icon, text){ return `<div class="empty"><span class="ic">${icon||'📭'}</span>${U.esc(text||'暂无数据')}</div>`; }
  function loadingState(text){ return `<div class="loading"><div class="spinner"></div><div class="muted" style="margin-top:8px">${U.esc(text||'加载中…')}</div></div>`; }

  // 渲染后钩子：停用 AI 悬浮入口；启动急单倒计时；闲置详情加载协商/面交/评价状态；私信挂载与轮询
  function afterRender(ctx){
    try{ if(window.Campus) Campus.ensureCountdown(); }catch(e){}
    try{ if(window.GoodsPage && GoodsPage.afterRender) GoodsPage.afterRender(ctx); }catch(e){ console.warn('[goods] 协商面板加载失败', e); }
    try{ if(window.DMPage && DMPage.afterRender) DMPage.afterRender(ctx); }catch(e){ console.warn('[dm] 私信挂载失败', e); }
    try{ if(window.CommPage && CommPage.afterRender) CommPage.afterRender(ctx); }catch(e){ console.warn('[commission] 流程同步失败', e); }
  }

  return { navbar, topRight, searchBar, tabbar, avatar, userName, bell, toggleNotif, openNotif, _readAllNotif, closeNotif, _setNotifFilter,
    toggleNotifMenu, notifCat, notifCats, filterNotif, isDmNotif,
    searchBox, _onSearch,
    aiFab, toggleAI, maxAI, aiSend, clearAI, closeAI, afterRender,
    avatarUpload, creditBadge, _pickAvatar, _onAvatarPick,
    postItem, commItem, goodsItem, paged, loadMore, empty, loadingState,
    _aiToPost, _aiToCommission, _aiToPostCommission, _aiToMyCommission, _aiPickPost, _aiToGoods,
    get aiOpen(){ return aiOpen; } };
})();