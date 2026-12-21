/* pages/dm.js —— 私信会话页（对话气泡 / 图片 / 轮询拉新 / 已读同步）
 * 所有限制以服务端返回为准：服务端拒绝时（DM_LIMIT_REACHED）在气泡下方提示「由于对方未关注你，发送失败」。
 */
window.DMPage = (function(){
  const me = ()=> (window.Sess && Sess.user) || (window.S && S.Auth.current()) || null;
  const POLL_MS = 6000;
  const MAX_IMAGE_CHARS = 680*1024;

  let _peerId = null;      /* 当前会话对方 id */
  let _conv = null;        /* 当前会话（含未读数与限制状态） */
  let _msgs = [];          /* 当前会话消息（含发送中/失败的临时消息） */
  let _lastTs = 0;         /* 增量拉新的游标 */
  let _draft = '';         /* 输入框草稿：Router 重渲染后恢复 */
  let _timer = null;
  let _marking = false;

  function tsOf(v){ if(!v) return 0; if(typeof v==='number') return v; const t=Date.parse(v); return isNaN(t)?0:t; }
  function online(){ return !!(window.API && API.isOnline() && API.dmMessages); }

  /* ============ 页面骨架 ============ */
  function chat(ctx){
    const u=me();
    if(!u) return AuthPage.login();
    const peerId=String((ctx.params&&ctx.params.id)||'');
    const known=S.User.get(peerId);
    const title=(known&&(known.nickname||known.name))||'私信';
    const safePeer=peerId.replace(/[^0-9a-zA-Z-]/g,'');
    return `${Components.navbar(title,{back:true})}
    <div class="dm-page" data-form="1">
      <div class="dm-hint" id="dm_hint" onclick="Router.go('/user/${safePeer}')">正在加载会话…</div>
      <div class="dm-list" id="dm_list"><div class="loading"><div class="spinner"></div><div class="muted" style="margin-top:8px">加载中…</div></div></div>
      <div class="dm-input">
        <button class="dm-img-btn" title="发送图片" onclick="DMPage.pickImage()">🖼️</button>
        <input id="dm_text" value="${U.esc(_draft)}" placeholder="输入消息…" autocomplete="off"
          oninput="DMPage._setDraft(this.value)"
          onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();DMPage.send();}">
        <button class="btn btn-sm" id="dm_send" onclick="DMPage.send()">发送</button>
      </div>
      <input type="file" id="dm_file" accept="image/*" style="display:none" onchange="DMPage._onPick(this)">
    </div>`;
  }

  /* ============ 渲染后挂载（Router 每次渲染后回调） ============ */
  function afterRender(ctx){
    const path=(ctx&&ctx.path)||'';
    if(path.indexOf('/dm/')===0){ mount((ctx.params&&ctx.params.id)||''); return; }
    stopPolling();
    if(_peerId){ _peerId=null; _conv=null; _msgs=[]; _lastTs=0; _draft=''; }
    if(path==='/notifications') mountConversationList();
  }

  /* 兼容 /dm/<conversationId>：通知里只带会话 id 时，先换成对方用户 id（/dm/:id 的规范参数） */
  async function resolvePeer(id){
    if(!id || S.User.get(id) || !online()) return id;
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return id;
    try{
      const r=await API.dmConversations();
      const hit=((r&&r.conversations)||[]).find(c=>c.id===id);
      if(hit&&hit.peerId) return hit.peerId;
    }catch(e){ /* 解析失败按原参数处理，由后端返回错误提示 */ }
    return id;
  }

  async function mount(peerId){
    const u=me();
    if(!u) return;
    const listEl=document.getElementById('dm_list');
    if(!listEl) return;
    if(!online()){ setUnavailable(); return; }

    peerId = await resolvePeer(peerId);
    if(!document.getElementById('dm_list')) return;

    if(_peerId!==peerId){ _peerId=peerId; _conv=null; _msgs=[]; _lastTs=0; _draft=''; }
    restoreDraft();
    renderHint();

    /* Router 因云端同步重渲染时：沿用内存数据，不重新拉取、不丢草稿 */
    if(_conv){
      renderList(false);
      startPolling();
      if(_conv.unread>0) markRead();
      return;
    }

    try{
      const opened=await API.dmOpenConversation(peerId);
      if(_peerId!==peerId) return;
      applyConversation(opened&&opened.conversation);
      if(!_conv) throw new Error('会话不可用');
      const page=await API.dmMessages(_conv.id,{ limit:30 });
      if(_peerId!==peerId) return;
      if(page&&page.conversation) applyConversation(page.conversation);
      _msgs=((page&&page.messages)||[]).map(m=>Object.assign({},m,{status:''}));
      _lastTs=_msgs.reduce((mx,m)=>Math.max(mx,tsOf(m.createdAt)),0);
      renderList(true); renderHint();
      if(_conv.unread>0) markRead();
      startPolling();
    }catch(e){
      renderError(e);
    }
  }

  function applyConversation(c){
    if(!c) return;
    _conv=Object.assign({},_conv||{},c);
  }

  function setUnavailable(){
    const listEl=document.getElementById('dm_list');
    if(listEl) listEl.innerHTML='<div class="empty"><span class="ic">📴</span>私信需要联网使用（当前为离线/演示模式）</div>';
    const hint=document.getElementById('dm_hint');
    if(hint) hint.textContent='离线模式';
    const input=document.getElementById('dm_text'); if(input) input.disabled=true;
  }

  function renderError(e){
    const listEl=document.getElementById('dm_list'); if(!listEl) return;
    let msg=(e&&e.message)||'私信加载失败，请稍后重试';
    if(e&&e.code==='NOT_FOUND') msg='用户不存在或会话不可用';
    if(e&&e.code==='UNAUTHORIZED') msg='登录已失效，请重新登录';
    listEl.innerHTML='<div class="empty"><span class="ic">😵</span>'+U.esc(msg)+'</div>';
    const hint=document.getElementById('dm_hint');
    if(hint) hint.textContent='会话不可用';
  }

  /* ============ 气泡列表 ============ */
  function renderHint(){
    const el=document.getElementById('dm_hint'); if(!el) return;
    if(!_conv){ el.textContent='正在加载会话…'; el.className='dm-hint'; return; }
    const name=_conv.peerNickname||_conv.peerName||'对方';
    const lim=_conv.limit||{};
    let tail='';
    if(lim.enforced){
      tail = (Number(lim.remaining)>0)
        ? ('对方未关注你：还可发送 '+lim.remaining+' 条文字，暂不可发图片')
        : '对方未关注你：文字额度已用完，关注你后自动解除限制';
    }
    el.className='dm-hint'+(lim.enforced?' warn':'');
    el.innerHTML='<b>'+U.esc(name)+'</b>'+(tail?' · '+U.esc(tail):'');
  }

  function msgHtml(m,u,i){
    const mine=m.senderId===u.id;
    const cls='dm-msg '+(mine?'me':'other')+(m.status==='sending'?' sending':'')+(m.status==='failed'?' failed':'');
    const body=(m.type==='image')
      ? '<img src="'+U.safeImg(m.content)+'" alt="图片" onclick="DMPage.preview('+i+')">'
      : U.esc(m.content);
    const time=U.fmtTime(tsOf(m.createdAt)||Date.now());
    const meta=time+(m.status==='sending'?' · 发送中…':((mine&&m.read)?' · 已读':''));
    return '<div class="'+cls+'"><div class="dm-bubble">'+body+'</div><div class="dm-meta">'+meta+'</div>'
      +(m.status==='failed'?'<div class="dm-fail">'+U.esc(m.failReason||'发送失败')+'</div>':'')
      +'</div>';
  }

  function renderList(toBottom){
    const el=document.getElementById('dm_list'); if(!el) return;
    const u=me(); if(!u) return;
    /* Router 因云端同步重渲染时保留阅读位置：原本就在底部才重新贴底 */
    const nearBottom=el.scrollHeight-el.scrollTop-el.clientHeight<60;
    const prevTop=el.scrollTop;
    if(!_msgs.length){
      el.innerHTML='<div class="empty" style="padding:36px 12px"><span class="ic">💬</span>还没有消息，打个招呼吧～</div>';
      return;
    }
    el.innerHTML=_msgs.map((m,i)=>msgHtml(m,u,i)).join('');
    if(toBottom||nearBottom) el.scrollTop=el.scrollHeight;
    else el.scrollTop=prevTop;
  }

  /* ============ 发送 ============ */
  function _setDraft(v){ _draft=v||''; }

  async function send(){
    const u=me();
    const input=document.getElementById('dm_text');
    const text=(input?input.value:_draft||'').trim();
    if(!u){ Router.go('/login'); return; }
    if(!text) return;
    if(!_conv){ U.toast('会话还未加载好，请稍候'); return; }
    _draft=''; if(input) input.value='';
    await pushMessage('text', text);
  }

  function _onPick(input){
    const file=input.files&&input.files[0];
    input.value='';
    if(!file) return;
    if(!/^image\//.test(file.type)){ U.toastError('请选择图片文件'); return; }
    if(file.size>8*1024*1024){ U.toastError('图片不能超过 8MB'); return; }
    if(!_conv){ U.toast('会话还未加载好，请稍候'); return; }
    U.loading('图片处理中…');
    compressImage(file, function(dataUrl){
      U.removeLoading();
      pushMessage('image', dataUrl);
    });
  }

  function pickImage(){
    if(!_conv){ U.toast('会话还未加载好，请稍候'); return; }
    const input=document.getElementById('dm_file');
    if(input) input.click();
  }

  /* 图片压缩：等比缩放至长边 900px，逐级降质到 300KB 以内，最终以 base64 存库跨设备可见 */
  function compressImage(file, cb){
    const reader=new FileReader();
    reader.onload=function(){
      const img=new Image();
      img.onload=function(){
        const max=900;
        let w=img.width, h=img.height;
        if(w>max||h>max){ const s=max/Math.max(w,h); w=Math.max(1,Math.round(w*s)); h=Math.max(1,Math.round(h*s)); }
        const canvas=document.createElement('canvas');
        canvas.width=w; canvas.height=h;
        canvas.getContext('2d').drawImage(img,0,0,w,h);
        let q=0.82;
        let data=canvas.toDataURL('image/jpeg',q);
        while(data.length>300*1024 && q>0.3){ q-=0.1; data=canvas.toDataURL('image/jpeg',q); }
        if(data.length>MAX_IMAGE_CHARS){ U.toastError('图片压缩后仍过大，请换一张'); return; }
        cb(data);
      };
      img.onerror=function(){ U.toastError('图片加载失败'); };
      img.src=reader.result;
    };
    reader.onerror=function(){ U.toastError('读取图片失败'); };
    reader.readAsDataURL(file);
  }

  async function pushMessage(type, content){
    const u=me(); if(!u||!_conv) return;
    const local={
      id:'local_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),
      conversationId:_conv.id, senderId:u.id, receiverId:_conv.peerId,
      type:type, content:content, createdAt:Date.now(), read:false, status:'sending'
    };
    _msgs.push(local);
    renderList(true);
    try{
      const r=await API.dmSend(_conv.id, { type:type, content:content });
      const idx=_msgs.findIndex(x=>x.id===local.id);
      if(idx>=0) _msgs[idx]=Object.assign({}, local, r.message||{}, { status:'' });
      if(r&&r.conversation) applyConversation(r.conversation);
      _lastTs=Math.max(_lastTs, tsOf(r&&r.message&&r.message.createdAt));
      renderList(true); renderHint();
    }catch(e){
      const reason=(e&&e.code==='DM_LIMIT_REACHED')
        ? '由于对方未关注你，发送失败'
        : ((e&&e.message)||'发送失败，请重试');
      const idx=_msgs.findIndex(x=>x.id===local.id);
      if(idx>=0) _msgs[idx]=Object.assign({}, local, { status:'failed', failReason:reason });
      renderList(true);
      U.toastError(reason);
      if(e&&e.code==='DM_LIMIT_REACHED') refreshConversation();
    }
  }

  /* ============ 已读 / 轮询 ============ */
  async function markRead(){
    if(!_conv||_marking) return;
    _marking=true;
    try{
      const r=await API.dmRead(_conv.id);
      if(r&&r.conversation) applyConversation(r.conversation);
    }catch(e){ /* 已读失败下一轮再试 */ }
    finally{ _marking=false; }
  }

  async function refreshConversation(){
    if(!_conv) return;
    try{
      const r=await API.dmMessages(_conv.id,{ after:_lastTs, limit:1 });
      if(r&&r.conversation){ applyConversation(r.conversation); renderHint(); }
    }catch(e){ /* 忽略 */ }
  }

  function startPolling(){
    if(_timer) return;
    _timer=setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
  }
  function stopPolling(){
    if(_timer){ clearInterval(_timer); _timer=null; }
    document.removeEventListener('visibilitychange', onVisible);
  }
  function onVisible(){ if(!document.hidden) tick(); }

  async function tick(){
    if(document.hidden || !_conv || !online()) return;
    const convId=_conv.id;
    try{
      const r=await API.dmMessages(convId,{ after:_lastTs, limit:50 });
      if(!_conv || _conv.id!==convId) return;
      let changed=false;
      ((r&&r.messages)||[]).forEach(function(m){
        const t=tsOf(m.createdAt);
        if(!_msgs.some(x=>x.id===m.id)){ _msgs.push(Object.assign({},m,{status:''})); changed=true; }
        if(t>_lastTs) _lastTs=t;
      });
      if(r&&r.conversation) applyConversation(r.conversation);
      if(changed){ _msgs.sort((a,b)=>tsOf(a.createdAt)-tsOf(b.createdAt)); renderList(true); }
      renderHint();
      if(_conv.unread>0) markRead();
    }catch(e){ /* 轮询失败静默重试 */ }
  }

  /* ============ 通知页「私信」分类：会话列表 ============ */
  async function mountConversationList(){
    const box=document.getElementById('dm_conv_list'); if(!box) return;
    if(!online()){ box.innerHTML='<div class="empty">私信需要联网使用</div>'; return; }
    try{
      const r=await API.dmConversations();
      const list=(r&&r.conversations)||[];
      box.innerHTML=list.length
        ? list.map(convItem).join('')
        : '<div class="empty" style="padding:24px 12px"><span class="ic">✉️</span>还没有私信，去用户主页点「私信」开始聊天</div>';
    }catch(e){
      box.innerHTML='<div class="empty">私信加载失败：'+U.esc((e&&e.message)||'请稍后重试')+'</div>';
    }
  }

  function convItem(c){
    const name=c.peerNickname||c.peerName||'用户';
    const preview=c.lastMessageType==='image'?'[图片]':(c.lastMessage||'');
    const av=c.peerAvatar?('<img src="'+U.safeImg(c.peerAvatar)+'" alt="">'):U.esc(name.slice(0,1));
    return '<div class="dm-conv-item" onclick="Router.go(\'/dm/'+U.esc(c.peerId)+'\')">'
      +'<div class="avatar">'+av+'</div>'
      +'<div class="grow"><div class="between"><b class="ellipsis">'+U.esc(name)+'</b>'
      +(c.unread?('<span class="tag tag-red">'+Number(c.unread)+' 条未读</span>'):'')+'</div>'
      +'<div class="muted ellipsis">'+U.esc(preview||'暂无消息')+'</div></div>'
      +'<div class="muted" style="font-size:11px;white-space:nowrap">'+(c.lastMessageAt?U.fromNow(tsOf(c.lastMessageAt)):'')+'</div>'
      +'</div>';
  }

  /* ============ 图片预览 ============ */
  function preview(i){
    const m=_msgs[i];
    if(!m||m.type!=='image') return;
    U.modal({ title:'图片预览', html:'<img src="'+U.safeImg(m.content)+'" alt="图片" style="width:100%;border-radius:10px">', buttons:[{text:'关闭'}] });
  }

  function restoreDraft(){
    const input=document.getElementById('dm_text');
    if(input && _draft && !input.value) input.value=_draft;
  }

  return { chat, afterRender, send, pickImage, _onPick, _setDraft, preview, refreshConversation };
})();
