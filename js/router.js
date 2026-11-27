/* router.js —— hash 路由（零依赖，file:// 双击可用）
 * 支持静态路由与 /a/:param 动态路由；页面切换不刷新浏览器。
 */
window.Router = (function(){
  const routes = {};
  const handlersOrder = [];
  let current = '';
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
  function render(){
    const hash = location.hash.slice(1) || '/';
    const m = match(hash);
    current = hash;
    const app = document.getElementById('app'); if(!app) return;
    const ctx = { params:(m?m.params:{}), path:hash, go };
    let html = '';
    if(m){ try{ html = m.handler(ctx); }catch(e){ console.error('路由渲染异常 ['+hash+']:', e); html = '<div class="empty"><span class="ic">💥</span>页面出错了，请刷新重试<div class="muted" style="margin-top:6px;font-size:11px">'+(e&&e.message?('('+U.esc(e.message)+')'):'')+'</div></div>'; } }
    else html = '<div class="empty"><span class="ic">🚫</span>页面不存在</div>';
    if(typeof html === 'string') app.innerHTML = html;
    app.scrollTop = 0; window.scrollTo(0,0);
    try{ if(window.Components) Components.afterRender(ctx); }catch(e){ console.error(e); }
  }
  function start(){ window.addEventListener('hashchange', render); render(); }
  return { on, go, back, start, render, get current(){ return current; } };
})();