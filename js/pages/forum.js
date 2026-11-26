/* pages/forum.js —— 论坛（列表/学院专区/发帖/详情/评论/点赞/收藏/举报） */
window.ForumPage = (function(){
  const me = ()=>S.Auth.current();
  const TAGS=['#高数','#四六级','#二手','#求助','#考研','#社团','#食堂','#选课'];

  function list(ctx){
    const kw = ctx.params.kw?decodeURIComponent(ctx.params.kw):'';
    const tag = ctx.params.tag||'';
    const college = ctx.params.college||'';
    const sort = ctx.params.sort||'new';
    let arr = S.Post.list({kw,tag,college});
    if(sort==='hot') arr=U.sortBy(arr,'hot','desc'); else arr=U.sortBy(arr,'created','desc');
    const notices = U.sortBy(S.Post.list({notice:true}),'created','desc');
    const colleges = Store.all('colleges');
    const listTitle = college?('学院专区 · '+U.esc((Store.find('colleges',college)||{}).name||'')):(tag?('标签 · '+U.esc(tag)):'最新帖子');
    const listHtml = arr.length? Components.paged('forumlist', arr, Components.postItem, 6) : Components.empty('📭','暂无帖子，来发第一帖吧');
    return `${Components.navbar('论坛',{right:Components.topRight()})}
    <div class="page">
      ${Components.searchBar('在论坛中搜索帖子…','+ 发帖','ForumPage._new()')}
      ${notices.length?`<div class="card notice-card"><div class="notice-title">📢 学院活动通知</div>${notices.slice(0,2).map(n=>`<div class="notice-item" onclick="Router.go('/forum/${n.id}')"><span class="ni-ic">🔔</span><div class="grow"><div class="ellipsis">${U.esc(n.title)}</div><div class="muted">${U.esc((Store.find('colleges',n.college)||{}).name||'')} · ${U.fromNow(n.createdAt)}</div></div></div>`).join('')}</div>`:''}
      <div class="college-bar">
        <span class="c ${!college?'active':''}" onclick="Router.go('/forum')">全部学院</span>
        ${colleges.map(c=>`<span class="c ${college===c.id?'active':''}" onclick="Router.go('/forum/college/${c.id}')">${c.icon} ${U.esc(c.name)}</span>`).join('')}
      </div>
      <div class="between mb8"><b>${college?U.esc((Store.find('colleges',college)||{}).name||'学院专区'):(tag?('标签 '+U.esc(tag)):'全部讨论')}</b><span><a class="${sort==='new'?'':'muted'}" onclick="Router.go('/forum/sort/new')">最新</a> · <a class="${sort==='hot'?'':'muted'}" onclick="Router.go('/forum/sort/hot')">最热</a></span></div>
      <div class="filter-bar">
        <span class="f ${!tag?'active':''}" onclick="Router.go('/forum')">全部</span>
        ${TAGS.map(t=>`<span class="f ${tag===t?'active':''}" onclick="Router.go('/forum/tag/${encodeURIComponent(t)}')">${U.esc(t)}</span>`).join('')}
      </div>
      ${listHtml}
    </div>${Components.tabbar('/forum')}`;
  }
  function _new(){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } Router.go('/forum/new'); }

  function newPost(){
    const u=me(); if(!u) return AuthPage.login();
    const prefill = sessionStorage.getItem('ai_prefill')||''; sessionStorage.removeItem('ai_prefill');
    const colleges=Store.all('colleges');
    const verifyTip = !u.verified ? `<div class="notice-bar" style="margin-bottom:10px">发布前请先完成实名认证 <a onclick="Router.go('/mine/verify')">去认证</a></div>` : '';
    return `${Components.navbar('发帖',{back:true})}
    <div class="page">
      ${verifyTip}
      <div class="card card-pad">
        <div class="field"><label>标题</label><input id="p_title" placeholder="一句话说明主题"></div>
        <div class="field"><label>正文</label><textarea id="p_content" rows="6" placeholder="分享你的内容…">${U.esc(prefill)}</textarea></div>
        <div class="field"><label>话题标签（逗号分隔，如 #求助,#高数）</label><input id="p_tags" placeholder="#求助"></div>
        <div class="field"><label>学院（可选，用于学院专区）</label><select id="p_college"><option value="">不选</option>${colleges.map(c=>`<option value="${c.id}">${U.esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>图片（点击添加占位图）</label><div id="p_imgs" class="img-row"></div><button class="btn btn-line btn-sm" onclick="ForumPage._addImg()">＋ 添加图片</button></div>
        <div class="field"><label class="row between"><span>匿名发布（前台匿名，后台实名留痕）</span><span class="switch"><input type="checkbox" id="p_anon"><span class="sl"></span></span></label></div>
        <div class="field"><label class="row between"><span>标记为学院活动通知</span><span class="switch"><input type="checkbox" id="p_notice"><span class="sl"></span></span></label></div>
        <button class="btn btn-block" onclick="ForumPage._submit()">发布</button>
      </div>
    </div>`;
  }
  let _imgs=[];
  function _addImg(){ _imgs.push(U.placeholder('图'+(_imgs.length+1),300,200)); _renderImgs(); }
  function _renderImgs(){ const w=document.getElementById('p_imgs'); if(!w) return;
    w.innerHTML=_imgs.map((s,i)=>`<span class="img-cell"><img src="${s}" class="img-prev" alt=""><span class="img-del" onclick="ForumPage._rmImg(${i})">×</span></span>`).join(''); }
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
    _imgs=[]; U.toastSuccess('发布成功'); Router.go('/forum');
  }

  function detail(ctx){
    const u=me(); const p=S.Post.get(ctx.params.id);
    if(!p) return `${Components.navbar('帖子详情',{back:true})}<div class="page">${Components.empty('🚫','帖子不存在或已删除')}</div>`;
    const liked = u? p.likes.includes(u.id):false;
    const collected = u? p.collects.includes(u.id):false;
    const comments = S.Comment.list(p.id);
    const isOwner = u && p.authorId===u.id;
    const author = p.anonymous?{name:'匿名用户',avatar:U.placeholder('匿',64,64)}:S.User.get(p.authorId);
    const navRight = u ? '' : "<a style='color:#fff' onclick=\"Router.go('/login')\">登录</a>";
    const authorClick = p.anonymous ? '' : ('onclick="Router.go(\'/user/'+p.authorId+'\')"');
    return `${Components.navbar('帖子详情',{back:true,right:navRight})}
    <div class="page">
      <div class="card card-pad">
        <div class="row" ${authorClick}>${Components.avatar(author,40)}<div class="grow"><b>${U.esc(author?author.name:'匿名用户')}</b><div class="muted">${U.fromNow(p.createdAt)} ${p.college?'· '+U.esc((Store.find('colleges',p.college)||{}).name||''):''}</div></div></div>
        <h3 style="margin:10px 0 6px">${U.esc(p.title)}</h3>
        <div>${(p.tags||[]).map(t=>`<span class="tag">${U.esc(t)}</span>`).join('')}${p.isNotice?'<span class="tag tag-orange">活动通知</span>':''}</div>
        <div style="margin:10px 0;white-space:pre-wrap">${U.esc(p.content)}</div>
        ${(p.images||[]).map(s=>`<img src="${s}" style="border-radius:10px;margin-bottom:6px" alt="">`).join('')}
        <div class="divider"></div>
        <div class="row between">
          <span>
            <button class="btn btn-sm ${liked?'':'btn-line'}" onclick="ForumPage._like('${p.id}')">❤️ ${p.likes.length}</button>
            <button class="btn btn-sm ${collected?'':'btn-line'}" onclick="ForumPage._collect('${p.id}')">⭐ ${p.collects.length}</button>
          </span>
          <span>${isOwner?`<button class="btn btn-sm btn-line" onclick="ForumPage._del('${p.id}')">删除</button>`:''}${u?`<button class="btn btn-sm btn-line" onclick="ForumPage._report('${p.id}')">举报</button>`:''}</span>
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
        <span><button class="btn btn-sm btn-line" onclick="ForumPage._likeCmt('${c.id}')">❤️${(c.likes||[]).length}</button>
        <button class="btn btn-sm btn-line" onclick="ForumPage._reply('${c.id}')">回复</button></span></div>
      <div style="margin:4px 0 0 38px">${U.esc(c.content)}</div>
      ${replies.map(r=>{ const ru=S.User.get(r.authorId)||{name:'用户'}; return `<div class="reply"><b>${U.esc(ru.name)}</b>：${U.esc(r.content)}</div>`; }).join('')}
    </div>`;
  }
  function needLogin(){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return true; } return false; }
  function _like(id){ if(needLogin()) return; const r=S.Post.like(id,me().id); if(r&&r.ok===false) U.toastError(r.msg); Router.go('/forum/'+id); }
  function _collect(id){ if(needLogin()) return; const r=S.Post.collect(id,me().id); if(r&&r.ok===false) U.toastError(r.msg); Router.go('/forum/'+id); }
  function _del(id){ U.confirm('确认删除该帖子？删除后不可恢复',()=>{ S.Post.remove(id); U.toastSuccess('已删除'); Router.go('/forum'); }); }
  function _report(id){ if(needLogin()) return; U.prompt('请填写举报原因',v=>{ if(!v){ U.toast('请填写原因'); return; } S.Post.report(id,me().id,v); U.toastSuccess('已举报，等待后台处理'); }); }
  function _cmt(postId,parent){ if(needLogin()) return; const box=document.getElementById('c_content'); const v=box?box.value.trim():''; if(!v){ U.toast('请输入评论'); return; }
    const r=S.Comment.create({postId,authorId:me().id,content:v,parentId:parent}); if(r&&r.ok===false){ U.toastError(r.msg); return; } U.toastSuccess('评论成功'); Router.go('/forum/'+postId); }
  function _reply(cid){ if(needLogin()) return; U.prompt('回复内容',v=>{ if(!v) return; const postId=Router.current.split('/')[2]; const r=S.Comment.create({postId,authorId:me().id,content:v,parentId:cid}); if(r&&r.ok===false){ U.toastError(r.msg); return; } U.toastSuccess('已回复'); Router.go('/forum/'+postId); }); }
  function _likeCmt(id){ if(needLogin()) return; S.Comment.like(id,me().id); const postId=Router.current.split('/')[2]; Router.go('/forum/'+postId); }

  return { list, newPost, detail, _new, _addImg, _rmImg, _submit, _like, _collect, _del, _report, _cmt, _reply, _likeCmt };
})();