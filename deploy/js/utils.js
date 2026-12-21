/* utils.js —— 工具函数、Toast/Modal/Loading、表单校验、格式化、排序分页
 * 全局命名空间 U，所有页面/组件共用。
 */
window.U = (function(){
  let _seq = 0;
  function uid(prefix){ return (prefix||'id') + '_' + Date.now().toString(36) + (_seq++).toString(36) + Math.random().toString(36).slice(2,5); }
  // HTML 转义（覆盖 & < > " '）
  function esc(s){ if(s==null) return ''; return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  // 关键词高亮：先转义再包裹
  function hl(text, kw){ let t = esc(text); if(!kw) return t;
    String(kw).split(/\s+/).filter(Boolean).forEach(k=>{
      const safe = k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      try{ const re = new RegExp('('+safe+')','gi'); t = t.replace(re,'<span class="hl">$1</span>'); }catch(e){}
    }); return t; }
  function p2(n){ return String(n).padStart(2,'0'); }
  function fmtTime(ts){ if(!ts) return ''; const d=new Date(ts);
    return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; }
  function fmtDate(ts){ if(!ts) return ''; const d=new Date(ts); return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`; }
  function fromNow(ts){ if(!ts) return ''; const diff=Date.now()-ts; if(diff<60000) return '刚刚'; if(diff<3600000) return Math.floor(diff/60000)+'分钟前';
    if(diff<86400000) return Math.floor(diff/3600000)+'小时前'; if(diff<2592000000) return Math.floor(diff/86400000)+'天前'; return fmtDate(ts); }
  // 截止时间友好展示
  function fmtDeadline(ts){ if(!ts) return '无'; const diff=ts-Date.now();
    if(diff<0) return '已截止'; if(diff<3600000) return Math.ceil(diff/60000)+'分钟后截止';
    if(diff<86400000) return Math.floor(diff/3600000)+'小时后截止'; return fmtDate(ts)+' 截止'; }
  // 脱敏
  function maskPhone(p){ if(!p||p.length<7) return p||''; return p.slice(0,3)+'****'+p.slice(7); }
  function maskSid(s){ if(!s||s.length<4) return s||''; return s.slice(0,2)+'****'+s.slice(-2); }
  function debounce(fn,wait){ let t; return function(){ clearTimeout(t); const a=arguments,c=this; t=setTimeout(()=>fn.apply(c,a),wait); }; }
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function money(n){ return '¥'+(Number(n)||0).toFixed(2); }
  function hash(s){ let h=0; for(let i=0;i<s.length;i++){ h=(h<<5)-h+s.charCodeAt(i); h|=0; } return Math.abs(h); }
  function safeJson(str, def){ try{ return JSON.parse(str)||def; }catch(e){ return def; } }
  // 估算 localStorage 占用（字节）
  function estimateSize(){ try{ let total=0; for(const k in localStorage){ if(Object.prototype.hasOwnProperty.call(localStorage,k)) total += (localStorage[k].length + k.length)*2; } return total; }catch(e){ return 0; } }
  // 文件转 Base64（压缩到 maxKB 以内不保证，超限返回原数据并提示）
  function fileToBase64(file, maxKB, cb){ maxKB=maxKB||100; const reader=new FileReader();
    reader.onload=()=>{ const res=reader.result; const kb=Math.round(res.length*0.75/1024); if(kb>maxKB){ toastError('图片过大（约'+kb+'KB），超过 '+maxKB+'KB 上限，请更换较小图片'); return; } cb(res); };
    reader.onerror=()=>toast('读取图片失败'); reader.readAsDataURL(file); }

  /* Toast：支持成功/失败/普通，1.8s 自动消失，多条堆叠 */
  function toast(msg, ms, type){ let wrap=document.getElementById('toast-wrap');
    if(!wrap){ wrap=document.createElement('div'); wrap.id='toast-wrap'; document.body.appendChild(wrap); }
    const t=document.createElement('div'); t.className='toast'+(type?(' toast-'+type):''); t.textContent=msg; wrap.appendChild(t);
    setTimeout(()=>{ t.style.opacity='0'; setTimeout(()=>t.remove(),220); }, ms||1800); }
  function toastSuccess(msg){ toast(msg,1800,'success'); }
  function toastError(msg){ toast(msg,2200,'error'); }
  /* Loading：单一实例，返回关闭函数 */
  let _loadingEl=null;
  function loading(msg){ removeLoading();
    const mask=document.createElement('div'); mask.id='loading-mask';
    mask.innerHTML=`<div class="loading-box"><div class="spinner"></div><div class="muted" style="margin-top:8px">${esc(msg||'加载中…')}</div></div>`;
    document.body.appendChild(mask); _loadingEl=mask; return removeLoading; }
  function removeLoading(){ if(_loadingEl){ _loadingEl.remove(); _loadingEl=null; } const old=document.getElementById('loading-mask'); if(old) old.remove(); }

  /* Modal / confirm / alert / prompt */
  function modal(opts){ const old=document.getElementById('modal-mask'); if(old) old.remove();
    const mask=document.createElement('div'); mask.id='modal-mask';
    const box=document.createElement('div'); box.className='modal';
    box.innerHTML=`<h3>${esc(opts.title||'提示')}</h3><div class="body">${opts.html?opts.html:esc(opts.body||'')}</div><div class="foot"></div>`;
    const foot=box.querySelector('.foot'); const close=()=>mask.remove();
    const btns=opts.buttons||[{text:'确定'}];
    btns.forEach(b=>{ const el=document.createElement('button'); el.className='btn '+(b.cls||''); el.textContent=b.text;
      el.onclick=()=>{ if(b.handler){ const r=b.handler(box); if(r===false) return; } close(); }; foot.appendChild(el); });
    mask.appendChild(box); mask.addEventListener('click',e=>{ if(e.target===mask && opts.maskClose!==false) close(); });
    document.body.appendChild(mask); return close; }
  function confirm(msg, onOk, opts){ return modal({ title:(opts&&opts.title)||'确认', body:msg, buttons:[
      {text:'取消',cls:'btn-line',handler:()=>{ if(opts&&opts.onCancel) opts.onCancel(); }},
      {text:'确定',cls:'',handler:()=>onOk&&onOk()} ] }); }
  function alert(msg, onOk){ return modal({ body:msg, buttons:[{text:'确定',handler:()=>onOk&&onOk()}] }); }
  function prompt(msg, onOk, def){ return modal({ title:'输入', html:`<input id="_pmin" value="${esc(def||'')}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;">`,
      buttons:[{text:'取消',cls:'btn-line'},{text:'确定',handler:()=>{ const v=document.getElementById('_pmin').value; onOk&&onOk(v); }}] }); }

  /* 校验 */
  const V = {
    sid(s){ return /^\d{8,12}$/.test(String(s||'')); },
    phone(s){ return /^1\d{10}$/.test(String(s||'')); },
    required(s){ return s!=null && String(s).trim()!==''; },
    price(n){ return Number(n)>0 && isFinite(Number(n)); },
    class(s){ return V.required(s); }
  };
  function validate(fields){
    for(const f of fields){ for(const r of f.rules||[]){
      if(r==='required' && !V.required(f.value)) return f.label+'不能为空';
      if(r==='sid' && f.value && !V.sid(f.value)) return f.label+'需为8-12位数字';
      if(r==='phone' && f.value && !V.phone(f.value)) return f.label+'需为11位手机号（1开头）';
      if(r==='price' && !V.price(f.value)) return f.label+'必须大于0';
    } } return null; }

  /* DOM 辅助 */
  function el(tag, cls, html){ const e=document.createElement(tag); if(cls) e.className=cls; if(html!=null) e.innerHTML=html; return e; }
  function on(dom, evt, fn){ dom&&dom.addEventListener(evt, fn); }

  /* 下拉刷新：仅在 scrollTop===0 触发，阈值 60px，每次触摸一次 */
  function pullRefresh(container, onRefresh){ let startY=0, pulling=false, fired=false;
    container.addEventListener('touchstart',e=>{ if(container.scrollTop<=0){ startY=e.touches[0].clientY; pulling=true; fired=false; } },{passive:true});
    container.addEventListener('touchmove',e=>{ if(pulling&&!fired&&e.touches[0].clientY-startY>60){ fired=true; pulling=false; onRefresh&&onRefresh(); } },{passive:true}); }

  /* 分页 */
  function paginate(arr, page, size){ const start=(page-1)*size; if(start<0) return []; return arr.slice(start, start+size); }
  function pageCount(total, size){ return Math.max(1, Math.ceil(total/size)); }

  /* 排序：支持 created/hot/price 升降 */
  function sortBy(arr, key, order){ const a=arr.slice(); order=order||'desc';
    const get=(x)=> key==='price'?Number(x.price): key==='hot'?(x.likes?x.likes.length:(x.collectCount||0)):(x.createdAt||0);
    a.sort((x,y)=>{ const d=get(x)-get(y); return order==='asc'?d:-d; }); return a; }

  /* 占位图（SVG data URL，离线可用） */
  function placeholder(text, w, h){ w=w||300; h=h||200;
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#efeaff"/><text x="50%" y="50%" fill="#7c5cff" font-size="16" font-family="sans-serif" text-anchor="middle" dominant-baseline="middle">${esc(text||'图片')}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg); }

  /* 图片地址白名单：仅放行 data:image、http(s)、本地 images/ 相对路径，其余回占位图，挡住注入 src 的脚本 */
  function safeImg(url){
    if(url==null||url==='') return placeholder('图片',64,64);
    const s=String(url).trim();
    if(/^data:image\//i.test(s)) return s;
    if(/^https?:\/\//i.test(s)) return s;
    if(/^(?:\.\/)?images\//i.test(s) || s.startsWith('/images/')) return s;
    return placeholder('图片',64,64);
  }

  /* 状态颜色标签：7 种状态各不同色 */
  /* 状态徽章：委托「待验收」对外统一显示为「待核验」（数据仍沿用枚举值，不改线上枚举） */
  function statusLabel(s){ return s==='待验收' ? '待核验' : s; }
  function statusTag(s){
    const map={ '待接单':'s-wait','待选':'s-wait','已接单':'s-take','进行中':'s-doing','待验收':'s-check','待核验':'s-check',
      '已完成':'s-done','已取消':'s-cancel','已过期':'s-expire',
      '在售':'s-onsale','已预订':'s-booked','已售出':'s-sold','已下架':'s-off',
      '待处理':'s-wait','已接受':'s-done','已拒绝':'s-cancel','已处理':'s-done',
      '待回应':'s-wait','已反报价':'s-check','待面交':'s-doing','好评':'s-done','中评':'s-check','差评':'s-cancel',
      '已认证':'s-done','未认证':'s-cancel','待验收中':'s-check',
      '待核验中':'s-check','已通过':'s-done','已驳回':'s-cancel','已同意':'s-done','已判定':'s-done','选中':'s-done','未选中':'s-cancel' };
    return `<span class="status ${map[s]||'s-cancel'}">${esc(statusLabel(s))}</span>`; }
  function stars(n){ n=Math.round(n||0); return '<span class="stars">'+'★★★★★'.slice(0,n)+'☆☆☆☆☆'.slice(0,5-n)+'</span>'; }

  /* 证件号脱敏：保留首位与末位，中间全部星号（如 3***********2） */
  function maskIdCard(no){ const s=String(no||''); if(!s) return ''; if(s.length<=2) return '*'.repeat(s.length); return s.charAt(0)+'*'.repeat(s.length-2)+s.charAt(s.length-1); }

  /* 信用等级映射：优秀/良好/待改进，阈值从 Store.creditConfig 读取（向后兼容） */
  function creditLevel(score){
    const s=Number(score)||0;
    const cfg=(window.Store && Store.creditConfig) || {excellent:85, good:60};
    const ex=cfg.excellent??85, gd=cfg.good??60;
    if(s>=ex) return {level:'优秀',cls:'credit-excellent',color:'#3cc68a'};
    if(s>=gd) return {level:'良好',cls:'credit-good',color:'#3a7afe'};
    return {level:'待改进',cls:'credit-poor',color:'#ff6b6b'};
  }

  /* 头像压缩：读取 File → Canvas 裁剪正方形 → 压缩到 maxKB 以内 → 回调 dataURI */
  function compressAvatar(file, maxKB, cb){
    maxKB=maxKB||100;
    if(!file || !/^image\//.test(file.type)){ U.toastError('请选择图片文件'); return; }
    if(file.size > 5*1024*1024){ U.toastError('图片不能超过 5MB'); return; }
    const reader=new FileReader();
    reader.onload=()=>{
      const img=new Image();
      img.onload=()=>{
        // 正方形裁剪（取中心）
        const sz=Math.min(img.width,img.height);
        const sx=(img.width-sz)/2, sy=(img.height-sz)/2;
        const out=256; // 输出 256x256
        const canvas=document.createElement('canvas');
        canvas.width=out; canvas.height=out;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(img,sx,sy,sz,sz,0,0,out,out);
        // 逐步降低质量直到 ≤ maxKB
        let q=0.9; let data=canvas.toDataURL('image/jpeg',q);
        while(data.length*0.75/1024 > maxKB && q>0.3){ q-=0.1; data=canvas.toDataURL('image/jpeg',q); }
        const kb=Math.round(data.length*0.75/1024);
        if(kb>maxKB){ U.toastError('图片压缩后仍约 '+kb+'KB，超过 '+maxKB+'KB 上限，请更换较小图片'); return; }
        cb(data);
      };
      img.onerror=()=>U.toastError('图片加载失败');
      img.src=reader.result;
    };
    reader.onerror=()=>U.toastError('读取图片失败');
    reader.readAsDataURL(file);
  }

  /* 输入兼容性：composition 事件处理中文输入 + textarea 自适应高度 */
  let _composing = false;
  function initInputCompat(){
    document.addEventListener('compositionstart', ()=>{ _composing = true; });
    document.addEventListener('compositionend', (e)=>{
      _composing = false;
      const t = e.target;
      if(t && t.dispatchEvent){
        try { t.dispatchEvent(new Event('input', {bubbles:true})); } catch(_){}
      }
    });
    document.addEventListener('input', (e)=>{
      const t = e.target;
      if(t && t.tagName === 'TEXTAREA' && !t.dataset.autoGrowDone){
        t.style.height = 'auto';
        t.style.height = Math.min(t.scrollHeight, 200) + 'px';
      }
    });
  }
  function isComposing(){ return _composing; }

  /* 横向滚动行：桌面端鼠标拖拽滑动（触摸端由浏览器原生惯性滚动处理，不干预）
   * 仅在内容真的超出（scrollWidth>clientWidth）时生效，不拦截页面纵向滚动 */
  function initDragScroll(){
    const SEL = '.nc-list,.filter-bar,.college-bar,.urgent-strip';
    let drag = null, suppressClickUntil = 0;
    document.addEventListener('click', function(e){
      if(Date.now() < suppressClickUntil){ e.preventDefault(); e.stopPropagation(); }
    }, true);
    document.addEventListener('pointerdown', function(e){
      if(e.pointerType !== 'mouse' || e.button !== 0) return;
      const row = e.target && e.target.closest ? e.target.closest(SEL) : null;
      if(!row || row.scrollWidth - row.clientWidth < 2) return;
      drag = { row:row, startX:e.clientX, startLeft:row.scrollLeft, moved:false };
    });
    document.addEventListener('pointermove', function(e){
      if(!drag) return;
      const dx = e.clientX - drag.startX;
      if(!drag.moved && Math.abs(dx) < 5) return;
      drag.moved = true;
      drag.row.classList.add('dragging');
      drag.row.scrollLeft = drag.startLeft - dx;
      if(e.cancelable) e.preventDefault();
    });
    function endDrag(){
      if(!drag) return;
      const d = drag; drag = null;
      d.row.classList.remove('dragging');
      if(d.moved) suppressClickUntil = Date.now() + 350; /* 拖拽后吞掉一次误触点击 */
    }
    document.addEventListener('pointerup', endDrag);
    document.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', endDrag);
  }

  /* 原生选图：album+camera 双来源，权限失败给提示 */
  function pickImage(cb){
    const input=document.createElement('input');
    input.type='file'; input.accept='image/*';
    input.style.display='none';
    let triggered=false;
    input.onchange=(e)=>{
      triggered=true;
      const file=e.target.files[0];
      if(!file) return;
      if(!/^image\//.test(file.type)){ U.toastError('请选择图片文件'); return; }
      U.loading('处理图片中…');
      U.compressAvatar(file, 100, (data)=>{
        U.removeLoading();
        cb(data);
      });
    };
    /* 超时检测：如果 60 秒后仍未触发 onchange，提示权限问题 */
    const timer=setTimeout(()=>{ if(!triggered){ /* 用户可能仍在选择中，不提示 */ } }, 60000);
    try {
      document.body.appendChild(input);
      input.click();
      setTimeout(()=>{ if(input.parentNode) document.body.removeChild(input); clearTimeout(timer); }, 1000);
    } catch(err){
      clearTimeout(timer);
      U.toastError('无法访问相册，请在浏览器设置中允许访问相机/相册');
    }
  }

  return { uid, esc, hl, fmtTime, fmtDate, fromNow, fmtDeadline, maskPhone, maskSid, debounce, clone, money, hash,
    safeJson, estimateSize, fileToBase64,
    toast, toastSuccess, toastError, loading, removeLoading, modal, confirm, alert, prompt,
    V, validate, el, on, pullRefresh, paginate, pageCount, sortBy, placeholder, safeImg, statusTag, statusLabel, stars,
    maskIdCard, creditLevel, compressAvatar, initInputCompat, initDragScroll, isComposing, pickImage };
})();