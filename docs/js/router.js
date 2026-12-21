/* router.js —— hash 路由（零依赖，file:// 双击可用）
 * 支持静态路由与 /a/:param 动态路由；页面切换不刷新浏览器。
 *
 * 输入保护（修复「填写表单时被云同步清空」）：
 *  render() 是整页重绘（app.innerHTML = 页面 HTML）。云端定时同步（app.js 的 4s 全量同步、
 *  30s 轮询里的全量用户同步、切回前台、健康重试）在回包后都会刷新页面，表单页被重绘就会
 *  丢掉未提交的输入。因此规定：
 *   1) 后台刷新一律走 refresh()：页面里还有用户没提交的输入（[data-form="1"] 内有内容、
 *      有图片或焦点在非空输入框）时直接跳过，不重绘；没有输入时照常重绘，列表仍然自动刷新。
 *   2) 同一路径的整页重绘（页面自己保存/导入后刷新数据）会在重绘前快照、重绘后回填输入值、
 *      图片预览和滚动位置，避免「保存一次就把表单清空」。
 *   3) 离开表单页时内容暂存 10 分钟，重新进入同一路径时回填；提交成功后调用
 *      Router.markSubmitted() 丢弃暂存，避免把已发布的内容回填进空表单。
 */
window.Router = (function(){
  const routes = {};
  const handlersOrder = [];
  let current = '';

  const DRAFT_TTL = 10*60*1000;   /* 跨页面草稿保留时长 */
  const DRAFT_MAX = 12;           /* 最多保留多少个页面的草稿 */
  const REFRESH_DELAY = 120;      /* 后台刷新合并窗口，避免连续多次重绘 */
  const drafts = {};              /* path -> {at, snap} */
  let _skipOnce = false;          /* 提交后跳过下一次的快照回填/暂存 */
  let _submittedPath = '';        /* 刚提交过的页面：离开时不再暂存草稿 */
  let _refreshTimer = null;

  function on(path, handler){ if(!routes[path]) handlersOrder.push(path); routes[path]=handler; }
  function go(path){
    if(path.charAt(0)!=='/') path='/'+path;
    if(('#'+path)===location.hash){ render(); }
    else location.hash = path;
  }
  function back(){ if(history.length>1) history.back(); else go('/'); }
  function match(hash){
    if(routes[hash]) return {handler:routes[hash], params:{}};
    const hr = hash.split('/');
    for(const path in routes){
      if(path.indexOf(':')<0) continue;
      const pr = path.split('/');
      if(pr.length!==hr.length) continue;
      let ok=true; const p={};
      for(let i=0;i<pr.length;i++){
        if(pr[i].charAt(0)===':') p[pr[i].slice(1)]=decodeURIComponent(hr[i]);
        else if(pr[i]!==hr[i]){ ok=false; break; }
      }
      if(ok) return {handler:routes[path], params:p};
    }
    return null;
  }

  /* ============ 输入快照 / 回填 ============ */
  function hasText(v){ return v!=null && String(v).trim()!==''; }

  /* 记录 #app 内所有有值的输入（含勾选态）、图片预览和滚动位置。
   * 只记录“有内容”的字段：空值交由页面模板自己的默认值处理，避免覆盖预填。 */
  function snapshot(){
    const app = document.getElementById('app'); if(!app) return null;
    const fields = []; const imgs = {};
    const nodes = app.querySelectorAll('input,textarea,select');
    for(let i=0;i<nodes.length;i++){
      const el = nodes[i]; if(!el.id) continue;
      const type = (el.type||'').toLowerCase();
      if(type==='file') continue;
      if(type==='checkbox'||type==='radio'){ if(el.checked) fields.push({id:el.id, checked:true}); continue; }
      if(!hasText(el.value)) continue;
      const item = { id:el.id, value:String(el.value) };
      if(el.tagName==='SELECT'){
        const opt = el.options ? el.options[el.selectedIndex] : null;
        if(opt) item.text = opt.textContent;
      }
      fields.push(item);
    }
    const rows = app.querySelectorAll('.img-row[id]');
    for(let i=0;i<rows.length;i++){
      const h = rows[i].innerHTML;
      if(h && h.trim()) imgs[rows[i].id] = h;
    }
    if(!fields.length && !Object.keys(imgs).length) return null;
    return { fields:fields, imgs:imgs, top:(window.pageYOffset||0), appTop:(app.scrollTop||0) };
  }

  function applySnapshot(snap){
    if(!snap) return;
    const app = document.getElementById('app'); if(!app) return;
    (snap.fields||[]).forEach(function(f){
      const el = document.getElementById(f.id);
      if(!el || !app.contains(el)) return;
      if(f.checked){ el.checked = true; return; }
      if(el.tagName==='SELECT'){
        let has = false;
        for(let i=0;i<el.options.length;i++){ if(el.options[i].value===f.value){ has=true; break; } }
        /* 两级区域下拉：大区切走后二级选项里没有原值，补一个同名选项保证显示与提交一致 */
        if(!has && f.text){ const o=document.createElement('option'); o.value=f.value; o.textContent=f.text; el.appendChild(o); }
      }
      if(el.value!==f.value) el.value = f.value;
      if(el.tagName==='TEXTAREA'){
        try{ el.style.height='auto'; el.style.height=Math.min(el.scrollHeight,200)+'px'; }catch(e){ /* 忽略 */ }
      }
    });
    Object.keys(snap.imgs||{}).forEach(function(id){
      const box = document.getElementById(id);
      if(box && app.contains(box) && !box.innerHTML.trim()) box.innerHTML = snap.imgs[id];
    });
  }

  function stashDraft(path, snap){
    if(!path || !snap) return;
    if(path===_submittedPath){ _submittedPath=''; return; }
    const app = document.getElementById('app');
    /* 只暂存真正的表单页（发布/编辑/设置/认证/私信等），列表页的搜索框不跨页面回填 */
    if(!app || !app.querySelector('[data-form="1"]')) return;
    drafts[path] = { at:Date.now(), snap:snap };
    const keys = Object.keys(drafts);
    if(keys.length>DRAFT_MAX){
      keys.sort(function(a,b){ return drafts[a].at - drafts[b].at; });
      for(let i=0;i<keys.length-DRAFT_MAX;i++) delete drafts[keys[i]];
    }
  }
  function takeDraft(path){
    const d = drafts[path]; if(!d) return null;
    delete drafts[path];
    if(Date.now()-d.at > DRAFT_TTL) return null;
    return d.snap;
  }

  /* 当前页面是否有用户还没提交的输入 */
  function isEditing(){
    const app = document.getElementById('app'); if(!app) return false;
    const ae = document.activeElement;
    if(ae && app.contains(ae) && (ae.tagName==='INPUT'||ae.tagName==='TEXTAREA')){
      const t=(ae.type||'').toLowerCase();
      if(t!=='checkbox'&&t!=='radio'&&t!=='file'&&hasText(ae.value)) return true;
    }
    const form = app.querySelector('[data-form="1"]');
    if(!form) return false;
    const nodes = form.querySelectorAll('input,textarea,select');
    for(let i=0;i<nodes.length;i++){
      const el = nodes[i]; const t=(el.type||'').toLowerCase();
      if(t==='file') continue;
      if(t==='checkbox'||t==='radio'){ if(el.checked) return true; continue; }
      if(hasText(el.value)) return true;
    }
    const rows = form.querySelectorAll('.img-row');
    for(let i=0;i<rows.length;i++){ if(rows[i].children.length) return true; }
    return false;
  }

  /* 后台刷新（云同步回包、轮询、网络恢复）：有未提交输入就不动页面。
   * 返回 true 表示「已安排刷新」，false 表示「因用户正在填写而跳过」。 */
  function refresh(){
    if(isEditing()) return false;
    if(_refreshTimer) return true;
    _refreshTimer = setTimeout(function(){
      _refreshTimer = null;
      if(isEditing()) return;
      render({ keepScroll:true });
    }, REFRESH_DELAY);
    return true;
  }

  /* 提交成功后调用：丢弃本页草稿，并让下一次重绘不回填/不暂存已提交的内容 */
  function markSubmitted(){ _skipOnce = true; _submittedPath = current; delete drafts[current]; }

  function render(opts){
    opts = opts || {};
    const hash = location.hash.slice(1) || '/';
    const m = match(hash);
    const leaving = current;
    const samePath = !!leaving && leaving===hash;
    const skip = _skipOnce; _skipOnce = false;
    const app = document.getElementById('app');
    const scroll = { top:(window.pageYOffset||0), appTop:(app?app.scrollTop:0) };
    const snap = (samePath && !opts.fresh) ? snapshot() : null;
    if(!samePath && !skip) stashDraft(leaving, snapshot());
    /* 提交页的标记只对那一次离开有效，其它路径切换时清掉，避免影响后续暂存 */
    if(_submittedPath && hash!==_submittedPath) _submittedPath = '';
    current = hash;
    if(!app) return;
    const ctx = { params:(m?m.params:{}), path:hash, go };
    let html = '';
    if(m){ try{ html = m.handler(ctx); }catch(e){ console.error('路由渲染异常 ['+hash+']:', e); html = '<div class="empty"><span class="ic">💥</span>页面出错了，请刷新重试<div class="muted" style="margin-top:6px;font-size:11px">'+(e&&e.message?('('+U.esc(e.message)+')'):'')+'</div></div>'; } }
    else html = '<div class="empty"><span class="ic">🚫</span>页面不存在</div>';
    if(typeof html === 'string') app.innerHTML = html;
    if(opts.keepScroll){
      app.scrollTop = scroll.appTop; window.scrollTo(0, scroll.top);
    }else{
      app.scrollTop = 0; window.scrollTo(0,0);
    }
    if(!skip){
      if(samePath){ applySnapshot(snap); }
      else{ applySnapshot(takeDraft(hash)); }
    }
    try{ if(window.Components) Components.afterRender(ctx); }catch(e){ console.error(e); }
  }
  function start(){ window.addEventListener('hashchange', render); render(); }
  return { on, go, back, start, render, refresh, isEditing, markSubmitted, get current(){ return current; } };
})();
