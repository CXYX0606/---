/* pages/forum.js —— 论坛（首页学院宫格/学院专区/通知轮播/发帖/详情/评论） */
window.ForumPage = (function(){
  const me = ()=>S.Auth.current();
  const TAGS=['#高数','#四六级','#求助','#考研','#学习','#活动','#食堂','#选课'];

  /* ============ 论坛首页 ============ */
  function list(ctx){
    const kw = ctx.params.kw?decodeURIComponent(ctx.params.kw):'';
    const tag = ctx.params.tag||'';
    const college = ctx.params.college||'';
    const sort = ctx.params.sort||'new';
    let arr = S.Post.list({kw,tag,college});
    /* 全部讨论不重复展示通知（通知在轮播区）；但标签筛选时要包含带该标签的通知帖，
       否则点 #活动 这类只有通知在用的标签会误显示「暂无帖子」 */
    arr = arr.filter(p=>!p.isNotice || !!tag);
    if(sort==='hot') arr=U.sortBy(arr,'hot','desc'); else arr=U.sortBy(arr,'created','desc');
    const notices = U.sortBy(S.Post.list({notice:true}),'created','desc');
    const colleges = Store.all('colleges');
    const listHtml = arr.length? Components.paged('forumlist', arr, Components.postItem, 6) : Components.empty('📭','暂无帖子，来发第一帖吧');
    return `${Components.navbar('论坛',{right:Components.topRight()})}
    <div class="page">
      ${Components.searchBar('在论坛中搜索帖子…','+ 发帖','ForumPage._new()')}
      ${collegeGrid(colleges)}
      ${noticeCarousel(notices)}

      <div class="between mb8"><b>${college?U.esc((Store.find('colleges',college)||{}).name||'学院专区'):(tag?('标签 · '+U.esc(tag)):'全部讨论')}</b><span><a class="${sort==='new'?'':'muted'}" onclick="Router.go('/forum/sort/new')">最新</a> · <a class="${sort==='hot'?'':'muted'}" onclick="Router.go('/forum/sort/hot')">最热</a></span></div>
      <div class="filter-bar">
        <span class="f ${!tag?'active':''}" onclick="Router.go('/forum')">全部</span>
        ${TAGS.map(t=>`<span class="f ${tag===t?'active':''}" onclick="Router.go('/forum/tag/${encodeURIComponent(t)}')">${U.esc(t)}</span>`).join('')}
      </div>
      ${listHtml}
    </div>${Components.tabbar('/forum')}`;
  }

  /* 学院宫格入口（八学院卡片） */
  function collegeGrid(colleges){
    return `<div class="college-grid">
      ${colleges.map(c=>`<div class="college-card" onclick="Router.go('/forum/college/${c.id}')">
        <div class="cc-icon">${c.icon||'📚'}</div>
        <div class="cc-name">${U.esc(c.name)}</div>
      </div>`).join('')}
    </div>`;
  }

  /* 活动通知轮播（多条+查看全部入口） */
  function noticeCarousel(notices){
    if(!notices.length) return '';
    return `<div class="notice-carousel">
      <div class="nc-head"><b>活动通知</b><a class="muted" onclick="Router.go('/forum/notices')">查看全部 ›</a></div>
      <div class="nc-list">
        ${notices.slice(0,5).map(n=>`<div class="nc-item" onclick="Router.go('/forum/${n.id}')">
          <span class="nc-badge">通知</span>
          <div class="grow"><div class="ellipsis">${U.esc(n.title)}</div><div class="muted">${U.esc((Store.find('colleges',n.college)||{}).name||'')} · ${U.fromNow(n.createdAt)}</div></div>
        </div>`).join('')}
      </div>
    </div>`;
  }

  /* 学院筛选胶囊（全部/八学院/全校通用） */
  function collegeFilter(colleges, active){
    return `<div class="college-bar">
      <span class="c ${!active?'active':''}" onclick="Router.go('/forum')">全部</span>
      ${colleges.map(c=>`<span class="c ${active===c.id?'active':''}" onclick="Router.go('/forum/college/${c.id}')">${U.esc(c.name)}</span>`).join('')}
      <span class="c ${active==='general'?'active':''}" onclick="Router.go('/forum/college/general')">全校通用</span>
    </div>`;
  }

  /* ============ 学院专区 ============ */
  function collegeHome(ctx){
    const cid = ctx.params.college;
    const col = Store.find('colleges', cid);
    if(!col) return `${Components.navbar('学院专区',{back:true})}<div class="page">${Components.empty('🚫','学院不存在')}</div>${Components.tabbar('/forum')}`;
    const u = me();
    const sort = ctx.params.sort||'new';
    let posts = S.Post.list({college: cid});
    posts = posts.filter(p=>!p.isNotice);  // 学院帖子列表只显示普通帖子
    if(sort==='hot') posts=U.sortBy(posts,'hot','desc'); else posts=U.sortBy(posts,'created','desc');
    const notices = U.sortBy(S.Post.list({notice:true, college: cid}),'created','desc');
    const followed = u && S.User.isFollowingCollege(u.id, cid);
    const postList = posts.length? Components.paged('colposts_'+cid, posts, Components.postItem, 6) : Components.empty('📭','本学院暂无帖子，来发第一帖吧');
    return `${Components.navbar(col.name,{back:true,right:Components.topRight()})}
    <div class="page">
      <div class="college-hero">
        <div class="ch-icon">${col.icon||'📚'}</div>
        <div class="ch-info"><b>${U.esc(col.name)}</b><div class="muted">${U.esc(col.desc||'')}</div></div>
        ${u?`<button class="btn btn-sm ${followed?'btn-line':''}" onclick="ForumPage._followCol(this,'${cid}')">${followed?'已关注':'关注学院'}</button>`:''}
      </div>
      ${notices.length?`<div class="card notice-card"><div class="notice-title">${U.esc(col.name)} · 活动通知</div>${notices.map(n=>`<div class="notice-item" onclick="Router.go('/forum/${n.id}')"><span class="nc-badge">通知</span><div class="grow"><div class="ellipsis">${U.esc(n.title)}</div><div class="muted">${U.fromNow(n.createdAt)}${n.noticeMeta?' · '+U.esc(n.noticeMeta.location||''):''}</div></div></div>`).join('')}</div>`:''}
      <div class="between mb8"><b>学院帖子</b><span><a class="${sort==='new'?'':'muted'}" onclick="Router.go('/forum/college/${cid}/sort/new')">最新</a> · <a class="${sort==='hot'?'':'muted'}" onclick="Router.go('/forum/college/${cid}/sort/hot')">最热</a></span></div>
      ${postList}
      ${u?`<button class="btn btn-block" onclick="ForumPage._newInCol('${cid}')">在 ${U.esc(col.name)} 发帖</button>`:''}
    </div>${Components.tabbar('/forum')}`;
  }
  async function _followCol(btn, cid){
    const u=me(); if(!u){ U.toast('请先登录'); Router.go('/login'); return; }
    const col=(Store.find('colleges',cid)||{}).name||'该学院';
    if(btn) btn.disabled=true;
    try{
      const r=await S.User.toggleFollow(u.id,'col_'+cid);
      if(!r || r.ok===false){ U.toastError((r&&r.msg)||'操作失败，请稍后重试'); return; }
      if(r.offline) U.toast((r.following?'已关注 ':'已取消关注 ')+col+'（离线模式，仅本机生效）');
      else U.toastSuccess(r.following?('已关注 '+col):('已取消关注 '+col));
      Router.go('/forum/college/'+cid);
    }catch(e){
      U.toastError('操作失败：'+((e&&e.message)||'请稍后重试'));
    }finally{
      if(btn) btn.disabled=false;
    }
  }
  function _newInCol(cid){ sessionStorage.setItem('prefill_college', cid); Router.go('/forum/new'); }

  /* ============ 通知列表页 ============ */
  function notices(ctx){
    const cid = ctx.params.college||'';
    let arr = U.sortBy(S.Post.list({notice:true, college: cid}),'created','desc');
    const colleges = Store.all('colleges');
    return `${Components.navbar('活动通知',{back:true,right:Components.topRight()})}
    <div class="page">
      <div class="college-bar">
        <span class="c ${!cid?'active':''}" onclick="Router.go('/forum/notices')">全部</span>
        ${colleges.map(c=>`<span class="c ${cid===c.id?'active':''}" onclick="Router.go('/forum/notices/college/${c.id}')">${U.esc(c.name)}</span>`).join('')}
      </div>
      ${arr.length? Components.paged('noticelist', arr, Components.postItem, 10) : Components.empty('🔔','暂无活动通知')}
    </div>${Components.tabbar('/forum')}`;
  }

  function _new(){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } Router.go('/forum/new'); }

  /* ============ 发帖 ============ */
  function newPost(){
    const u=me(); if(!u) return AuthPage.login();
    const prefill = sessionStorage.getItem('ai_prefill')||''; sessionStorage.removeItem('ai_prefill');
    const prefillCol = sessionStorage.getItem('prefill_college')||''; sessionStorage.removeItem('prefill_college');
    const colleges=Store.all('colleges');
    const verifyTip = !u.verified ? `<div class="notice-bar" style="margin-bottom:10px">发布前请先完成实名认证 <a onclick="Router.go('/mine/verify')">去认证</a></div>` : '';
    return `${Components.navbar('发帖',{back:true})}
    <div class="page" data-form="1">
      ${verifyTip}
      <div class="card card-pad">
        <div class="field"><label>标题</label><input id="p_title" placeholder="一句话说明主题"></div>
        <div class="field"><label>正文</label><textarea id="p_content" rows="6" placeholder="分享你的内容…">${U.esc(prefill)}</textarea></div>
        <div class="field"><label>话题标签（逗号分隔，如 #求助,#高数）</label><input id="p_tags" placeholder="#求助"></div>
        <div class="field"><label>所属学院</label><select id="p_college"><option value="">全校通用</option>${colleges.map(c=>`<option value="${c.id}" ${prefillCol===c.id?'selected':''}>${U.esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>图片（从相册选择）</label><div id="p_imgs" class="img-row">${_imgsHtml()}</div><button class="btn btn-line btn-sm" onclick="ForumPage._addImg()">＋ 添加图片</button></div>
        <div class="field"><label class="row between"><span>匿名发布（前台匿名，后台实名留痕）</span><span class="switch"><input type="checkbox" id="p_anon"><span class="sl"></span></span></label></div>
        <div class="field"><label class="row between"><span>标记为学院活动通知</span><span class="switch"><input type="checkbox" id="p_notice"><span class="sl"></span></span></label></div>
        <button class="btn btn-block" onclick="ForumPage._submit()">发布</button>
      </div>
    </div>`;
  }
  let _imgs=[];
  /* 图片预览按当前 _imgs 直接渲染进首屏 HTML：路由重绘/离开再回来时已选图片不会被清空 */
  function _imgsHtml(){ return _imgs.map((s,i)=>`<span class="img-cell"><img src="${U.safeImg(s)}" class="img-prev" alt=""><span class="img-del" onclick="ForumPage._rmImg(${i})">×</span></span>`).join(''); }
  function _addImg(){ if(_imgs.length>=3){ U.toastError('最多上传 3 张图片'); return; } U.pickImage((data)=>{ _imgs.push(data); _renderImgs(); }); }
  function _renderImgs(){ const w=document.getElementById('p_imgs'); if(!w) return; w.innerHTML=_imgsHtml(); }
  function _rmImg(i){ _imgs.splice(i,1); _renderImgs(); }
  function _submit(){
    const u=me(); const title=document.getElementById('p_title').value.trim();
    const content=document.getElementById('p_content').value.trim();
    const tags=document.getElementById('p_tags').value.split(/[,，\s]+/).map(t=>t.trim()).filter(Boolean);
    const college=document.getElementById('p_college').value||null;
    const anonymous=document.getElementById('p_anon').checked;
    const isNotice=document.getElementById('p_notice').checked;
    const err=U.validate([{label:'标题',value:title,rules:['required']},{label:'正文',value:content,rules:['required']}]);
    if(err){ U.toastError(err); return; }
    const r=S.Post.create({authorId:u.id,title,content,tags,college,anonymous:anonymous,isNotice,images:_imgs.slice()});
    if(r&&r.ok===false){ U.toastError(r.msg); return; }
    _imgs=[]; Router.markSubmitted(); U.toastSuccess('发布成功'); Router.go('/forum');
  }

  /* ============ 帖子详情 ============ */
  function detail(ctx){
    const u=me(); const p=S.Post.get(ctx.params.id);
    /* 后台列表跳转带云端 UUID：本地尚未同步时先拉一次再渲染 */
    if(!p && window.Store && Store.ensureCloudOnce && Store.ensureCloudOnce('posts', ctx.params.id))
      return `${Components.navbar('帖子详情',{back:true})}<div class="page">${Components.loadingState('帖子加载中…')}</div>`;
    if(!p) return `${Components.navbar('帖子详情',{back:true})}<div class="page">${Components.empty('🚫','帖子不存在或已删除')}</div>`;
    const liked = u? (p.likes||[]).includes(u.id):false;
    const collected = u? (p.collects||[]).includes(u.id):false;
    const comments = S.Comment.list(p.id);
    const isOwner = u && p.authorId===u.id;
    const canEdit = isOwner && _within24(p.createdAt);
    const author = p.anonymous?{name:'匿名用户',avatar:U.placeholder('匿',64,64)}:S.User.get(p.authorId);
    const convCommission = u ? _convertedCommission(p,u) : null;
    const navRight = u ? '' : "<a style='color:#fff' onclick=\"Router.go('/login')\">登录</a>";
    const authorClick = p.anonymous ? '' : ('onclick="Router.go(\'/user/'+p.authorId+'\')"');
    const noticeBlock = p.isNotice && p.noticeMeta ? `<div class="notice-meta-card"><b>活动详情</b><div class="mt8">时间：${U.fmtTime(p.noticeMeta.eventTime)}</div><div>地点：${U.esc(p.noticeMeta.location||'')}</div>${p.noticeMeta.cover?`<img src="${U.safeImg(p.noticeMeta.cover)}" style="width:100%;border-radius:10px;margin-top:8px" alt="">`:''}${u?`<button class="btn btn-sm mt8" onclick="ForumPage._join('${p.id}')">${(p.noticeMeta.signups||[]).includes(u.id)?'已报名 · 共 '+((p.noticeMeta.signups||[]).length)+' 人':'立即报名'}</button>`:''}</div>` : '';
    return `${Components.navbar('帖子详情',{back:true,right:navRight})}
    <div class="page">
      <div class="card card-pad ${p.isNotice?'post-notice-bg':''}">
        <div class="row" ${authorClick}>${Components.avatar(author,40)}<div class="grow"><b>${U.esc(author?author.name:'匿名用户')}</b><div class="muted">${U.fromNow(p.createdAt)} ${p.college?'· '+U.esc((Store.find('colleges',p.college)||{}).name||''):''}</div></div></div>
        <h3 style="margin:10px 0 6px">${U.esc(p.title)}</h3>
        <div>${(p.tags||[]).map(t=>`<span class="tag">${U.esc(t)}</span>`).join('')}${p.isNotice?'<span class="tag tag-orange">活动通知</span>':''}</div>
        <div style="margin:10px 0;white-space:pre-wrap">${U.esc(p.content)}</div>
        ${(p.images||[]).map(s=>`<img src="${U.safeImg(s)}" style="border-radius:10px;margin-bottom:6px" alt="">`).join('')}
        ${noticeBlock}
        <div class="divider"></div>
        <div class="row between">
          <span>
            <button class="btn btn-sm ${liked?'':'btn-line'}" onclick="ForumPage._like('${p.id}')">赞 ${(p.likes||[]).length}</button>
            <button class="btn btn-sm ${collected?'':'btn-line'}" onclick="ForumPage._collect('${p.id}')">收藏 ${(p.collects||[]).length}</button>
          </span>
          <span>${isOwner?`${canEdit?`<button class="btn btn-sm btn-line" onclick="ForumPage._edit('${p.id}')">编辑</button>`:''}<button class="btn btn-sm btn-line" onclick="ForumPage._del('${p.id}')">删除</button>`:''}${(u&&!isOwner&&!p.anonymous)?`<button class="btn btn-sm btn-line" onclick="Router.go('/dm/${p.authorId}')">私信</button>`:''}${u?`<button class="btn btn-sm btn-line" onclick="ForumPage._report('${p.id}')">举报</button>`:''}${(u&&_hasHelpTag(p))?`<button class="btn btn-sm btn-line" onclick="ForumPage._toCommission('${p.id}')">${convCommission?'已转委托':'转为委托'}</button>`:''}</span>
        </div>
      </div>
      <div class="card card-pad">
        <b>评论（${comments.length}）</b>
        ${u?`<div class="field mt8"><textarea id="c_content" rows="2" placeholder="友善发言，理性讨论…"></textarea></div><button class="btn btn-sm" onclick="ForumPage._cmt('${p.id}',null)">发表评论</button>`:`<div class="mt8"><button class="btn btn-sm btn-line" onclick="Router.go('/login')">登录后评论</button></div>`}
        <div class="mt8">
          ${comments.filter(c=>!c.parentId).map(c=>renderComment(c)).join('')||'<div class="muted" style="padding:10px 0">暂无评论，来抢沙发～</div>'}
        </div>
      </div>
    </div>`;
  }
  function renderComment(c){
    const cu=S.User.get(c.authorId)||{name:'用户'};
    const replies = Store.all('comments').filter(x=>x.parentId===c.id);
    return `<div class="comment-item">
      <div class="row">${Components.avatar(cu,28)}<div class="grow"><b>${U.esc(cu.name)}</b> <span class="muted">${U.fromNow(c.createdAt||c.ts)}</span></div>
        <span><button class="btn btn-sm btn-line" onclick="ForumPage._likeCmt('${c.id}')">赞 ${(c.likes||[]).length}</button>
        <button class="btn btn-sm btn-line" onclick="ForumPage._reply('${c.id}')">回复</button></span></div>
      <div style="margin:4px 0 0 38px">${U.esc(c.content)}</div>
      ${replies.map(r=>{ const ru=S.User.get(r.authorId)||{name:'用户'}; return `<div class="reply"><b>${U.esc(ru.name)}</b>：${U.esc(r.content)}</div>`; }).join('')}
    </div>`;
  }
  /* ============ 帖子转委托（复用后端 AI 解析，人工确认后发布） ============ */
  /* 标签归一化：线上帖子 tags 存「求助」，前端筛选可能传「#求助」，两边去空白/去开头 # 后再比较 */
  function _normTag(t){ return String(t==null?'':t).trim().replace(/^#+/,''); }
  function _hasHelpTag(p){ return ((p&&p.tags)||[]).some(t=>_normTag(t)==='求助'); }
  /* 已转判断：本地委托记录里 sourcePostId 命中帖子本地 id 或云端 id 即视为已转 */
  function _convertedCommission(p,u){
    if(!u) return null;
    const ids=[];
    if(p.id) ids.push(p.id);
    if(p.cloudId) ids.push(p.cloudId);
    return S.Comm.list({publisher:u.id}).find(function(c){
      return c.sourcePostId && ids.indexOf(c.sourcePostId)>=0;
    }) || null;
  }
  async function _toCommission(postId){
    if(needLogin()) return;
    const p=S.Post.get(postId);
    if(!p){ U.toastError('帖子不存在或已删除'); return; }
    const u=me();
    const exist=_convertedCommission(p,u);
    if(exist){ U.toast('该帖子已转成委托'); Router.go('/commission/'+exist.id); return; }
    if(!window.API || !API.isOnline() || !API.aiCommissionDraft){
      U.toastError('转委托需要联网调用 AI 解析，请检查网络后重试');
      return;
    }
    const close=U.loading('AI 正在整理帖子…');
    try{
      const r=await API.aiCommissionDraft({
        text:'',
        source:{
          postId:p.cloudId||'',
          postTitle:p.title||'',
          postContent:p.content||'',
          authorName:(S.User.get(p.authorId)||{}).name||'',
          collegeName:p.college?((Store.find('colleges',p.college)||{}).name||''):''
        }
      });
      try{
        sessionStorage.setItem('ai_comm_draft', JSON.stringify({
          draft:r.draft, missing:r.missing||[], warnings:r.warnings||[],
          source:{ localPostId:p.id, cloudPostId:p.cloudId||'', title:p.title||'' }
        }));
      }catch(e){ /* 隐私模式下无法写 sessionStorage 时仍可跳转，只是不带预填 */ }
      U.toastSuccess('草稿已生成，请核对后发布');
      Router.go('/commission/new');
    }catch(e){
      const msg=(window.AI&&AI.aiErrorText)?AI.aiErrorText(e):((e&&e.message)||'AI 解析失败，请稍后再试');
      U.toastError(msg);
      /* 后端识别到该帖子已转委托：直接去「我的委托」查看，不重复创建 */
      if(e && e.code==='DUPLICATE') Router.go('/mine/commission');
    }finally{
      close();
    }
  }
  function needLogin(){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return true; } return false; }
  function _like(id){ if(needLogin()) return; const r=S.Post.like(id,me().id); if(r&&r.ok===false) U.toastError(r.msg); Router.go('/forum/'+id); }
  function _collect(id){ if(needLogin()) return; const r=S.Post.collect(id,me().id); if(r&&r.ok===false) U.toastError(r.msg); Router.go('/forum/'+id); }
  /* 前端只做展示：24 小时窗口最终由后端按 created_at 校验 */
  function _within24(ts){ const t=Number(ts); return isFinite(t) && t>0 && Date.now()-t>=0 && Date.now()-t<=86400000; }
  async function _del(id, back){
    U.confirm('确认删除该帖子？删除后不可恢复', async ()=>{
      const r=await S.Post.remove(id);
      if(r&&r.ok===false){ U.toastError(r.msg||'删除失败'); return; }
      U.toastSuccess('已删除'); Router.go(back||'/forum');
    });
  }
  /* 编辑帖子：标题 / 正文 / 标签 / 图片 */
  let _eImgs=[];
  function _eImgsHtml(){ return _eImgs.map((s,i)=>`<span class="img-cell"><img src="${U.safeImg(s)}" class="img-prev" alt=""><span class="img-del" onclick="ForumPage._eRmImg(${i})">×</span></span>`).join(''); }
  function _eRenderImgs(){ const w=document.getElementById('pe_imgs'); if(w) w.innerHTML=_eImgsHtml(); }
  function _eAddImg(){ if(_eImgs.length>=3){ U.toastError('最多上传 3 张图片'); return; } U.pickImage((data)=>{ _eImgs.push(data); _eRenderImgs(); }); }
  function _eRmImg(i){ _eImgs.splice(i,1); _eRenderImgs(); }
  function _edit(id){
    const p=S.Post.get(id); if(!p) return;
    _eImgs=(p.images||[]).slice();
    U.modal({
      title:'编辑帖子',
      html:`<div class="field"><label>标题</label><input id="pe_title" value="${U.esc(p.title||'')}"></div>
        <div class="field"><label>正文</label><textarea id="pe_content" rows="6">${U.esc(p.content||'')}</textarea></div>
        <div class="field"><label>话题标签（逗号分隔）</label><input id="pe_tags" value="${U.esc((p.tags||[]).join(','))}"></div>
        <div class="field"><label>图片</label><div id="pe_imgs" class="img-row">${_eImgsHtml()}</div><button class="btn btn-line btn-sm" onclick="ForumPage._eAddImg()">＋ 添加图片</button></div>`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'保存',handler:()=>{
        const title=document.getElementById('pe_title').value.trim();
        const content=document.getElementById('pe_content').value.trim();
        const tags=document.getElementById('pe_tags').value.split(/[,，\s]+/).map(t=>t.trim()).filter(Boolean);
        S.Post.edit(id,{title,content,tags,images:_eImgs.slice()}).then(r=>{
          if(r&&r.ok===false){ U.toastError(r.msg||'保存失败'); return; }
          const mask=document.getElementById('modal-mask'); if(mask) mask.remove();
          U.toastSuccess('已保存'); Router.go('/forum/'+id);
        });
        return false;
      }}]
    });
  }
  function _report(id){ if(needLogin()) return; U.prompt('请填写举报原因',v=>{ if(!v){ U.toast('请输入原因'); return; } S.Post.report(id,me().id,v); U.toastSuccess('已举报，等待后台处理'); }); }
  /* 活动通知报名：写入报名名单 + 通知发布人 */
  function _join(id){
    if(needLogin()) return;
    const u=me(), p=Store.find('posts',id); if(!p||!p.noticeMeta) return;
    p.noticeMeta.signups=p.noticeMeta.signups||[];
    const i=p.noticeMeta.signups.indexOf(u.id);
    if(i>=0){ p.noticeMeta.signups.splice(i,1); Store.save(); U.toast('已取消报名'); Router.go('/forum/'+id); return; }
    p.noticeMeta.signups.push(u.id); Store.save();
    if(p.authorId && p.authorId!==u.id) Store.insert('notifications',{id:U.uid('n'),userId:p.authorId,type:'系统',content:(u.nickname||u.name)+' 报名了《'+p.title+'》',refType:'post',refId:id,read:false,ts:Date.now()});
    U.toastSuccess('报名成功，已加入活动名单'); Router.go('/forum/'+id);
  }
  function _cmt(postId,parent){ if(needLogin()) return; const box=document.getElementById('c_content'); const v=box?box.value.trim():''; if(!v){ U.toast('请输入评论'); return; }
    const r=S.Comment.create({postId,authorId:me().id,content:v,parentId:parent}); if(r&&r.ok===false){ U.toastError(r.msg); return; } U.toastSuccess('评论成功'); Router.markSubmitted(); Router.go('/forum/'+postId); }
  function _reply(cid){ if(needLogin()) return; U.prompt('回复内容',v=>{ if(!v) return; const postId=Router.current.split('/')[2]; const r=S.Comment.create({postId,authorId:me().id,content:v,parentId:cid}); if(r&&r.ok===false){ U.toastError(r.msg); return; } U.toastSuccess('已回复'); Router.go('/forum/'+postId); }); }
  function _likeCmt(id){ if(needLogin()) return; S.Comment.like(id,me().id); const postId=Router.current.split('/')[2]; Router.go('/forum/'+postId); }

  return { list, collegeHome, notices, newPost, detail, _new, _newInCol, _followCol, _addImg, _rmImg, _submit, _like, _collect, _del, _edit, _eAddImg, _eRmImg, _report, _cmt, _reply, _likeCmt, _join, _toCommission };
})();