/* pages/auth.js —— 登录 / 注册（API 优先 + localStorage 降级） */
window.AuthPage = (function(){
  function afterLoginTarget(){ const t=sessionStorage.getItem('after_login'); sessionStorage.removeItem('after_login'); return t||'/forum'; }

  function login(){
    if(S.Auth.current()){ Router.go('/forum'); return Components.loadingState(); }
    const online = !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.backend);
    return `<div class="navbar"><div class="back"></div><div class="title">校园帮 · 登录</div><div class="right"></div></div>
    <div class="page">
      <div style="text-align:center;padding:20px 0">
        <div style="font-size:48px">🎓</div>
        <h2 style="margin:8px 0">校园帮 CampusHub</h2>
        <p class="muted">问答论坛 · 任务委托 · 闲置出物 · AI 助手</p>
        ${online?'<p class="muted" style="font-size:11px">在线模式 · 多用户共享</p>':'<p class="muted" style="font-size:11px">校园互助平台 · 八学院专区</p>'}
      </div>
      <div class="card card-pad">
        <div class="field"><label>学号</label><input id="lg_sid" placeholder="8-12 位学号" autocomplete="username"></div>
        <div class="field"><label>密码</label><input id="lg_pwd" type="password" placeholder="密码" autocomplete="current-password" onkeydown="if(event.key==='Enter')AuthPage.doLogin()"></div>
        <button class="btn btn-block" id="lg_btn" onclick="AuthPage.doLogin()">登录</button>
        <div class="row gap8" style="margin-top:10px">
          <button class="btn btn-sm btn-line" style="flex:1" onclick="AuthPage.quickLogin('20210001')">学生演示账号</button>
          <button class="btn btn-sm btn-line" style="flex:1" onclick="AuthPage.quickLogin('admin','admin123')">管理员</button>
        </div>
        <div style="text-align:center;margin-top:10px"><a onclick="Router.go('/register')" class="muted">没有账号？去注册</a></div>
      </div>
      <div style="text-align:center;margin-top:6px"><a class="muted" onclick="Router.go('/forum')">先随便逛逛（游客浏览）›</a></div>
      <p class="muted" style="text-align:center;font-size:11px;margin-top:10px">演示账号：张明 20210001 / 123456 · 管理员 admin / admin123</p>
    </div>`;
  }
  /* 演示用一键登录：不走输入框，避免现场手打学号 */
  async function quickLogin(sid, pwd){
    const btn=document.getElementById('lg_btn'); if(btn){ btn.classList.add('btn-disable'); btn.textContent='登录中…'; }
    try{
      const r=await S.Auth.login(sid, pwd||'123456');
      if(!r.ok){ U.toastError(r.msg||'登录失败'); if(btn){ btn.classList.remove('btn-disable'); btn.textContent='登录'; } return; }
      U.toastSuccess('登录成功'); Router.go(afterLoginTarget());
    }catch(e){
      U.toastError((e&&e.message)||'登录失败');
      if(btn){ btn.classList.remove('btn-disable'); btn.textContent='登录'; }
    }
  }
  async function doLogin(){
    const sid=document.getElementById('lg_sid').value.trim(), pwd=document.getElementById('lg_pwd').value;
    if(!sid||!pwd){ U.toast('请输入学号和密码'); return; }
    const btn=document.getElementById('lg_btn'); if(btn){ btn.classList.add('btn-disable'); btn.textContent='登录中…'; }
    try{
      const r=await S.Auth.login(sid,pwd);
      if(!r.ok){ U.toastError(r.msg||'登录失败'); if(btn){ btn.classList.remove('btn-disable'); btn.textContent='登录'; } return; }
      U.toastSuccess('登录成功'); Router.go(afterLoginTarget());
    }catch(e){
      U.toastError((e&&e.message)||'登录失败');
      if(btn){ btn.classList.remove('btn-disable'); btn.textContent='登录'; }
    }
  }

  function register(){
    const online = !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.backend);
    return `${Components.navbar('注册',{back:true})}
    <div class="page">
      <div class="card card-pad">
        <div class="field"><label>姓名</label><input id="rg_name" placeholder="真实姓名"></div>
        <div class="field"><label>学号</label><input id="rg_sid" placeholder="8-12 位数字"></div>
        <div class="field"><label>学院</label><select id="rg_college"><option value="">请选择学院</option>${(Store.all('colleges')||[]).map(c=>`<option value="${c.id}">${c.name}</option>`).join('')}</select></div>
        <div class="field"><label>班级</label><input id="rg_class" placeholder="如 计科2101"></div>
        <div class="field"><label>手机号</label><input id="rg_phone" placeholder="11 位手机号"></div>
        <div class="field"><label>密码</label><input id="rg_pwd" type="password" placeholder="设置登录密码（至少 6 位）"></div>
        <button class="btn btn-block" id="rg_btn" onclick="AuthPage.doRegister()">注册并登录</button>
        <div style="text-align:center;margin-top:10px"><a onclick="Router.go('/login')" class="muted">已有账号？去登录</a></div>
      </div>
      <p class="muted" style="text-align:center;font-size:11px">${online?'注册后可在多设备共享数据；':'演示数据均为虚构，仅本地存储。'}</p>
    </div>`;
  }
  async function doRegister(){
    const info={ name:document.getElementById('rg_name').value.trim(), sid:document.getElementById('rg_sid').value.trim(),
      college:document.getElementById('rg_college').value,
      class:document.getElementById('rg_class').value.trim(), phone:document.getElementById('rg_phone').value.trim(),
      password:document.getElementById('rg_pwd').value };
    const err=U.validate([
      {label:'姓名',value:info.name,rules:['required']},
      {label:'学号',value:info.sid,rules:['required','sid']},
      {label:'学院',value:info.college,rules:['required']},
      {label:'班级',value:info.class,rules:['required']},
      {label:'手机号',value:info.phone,rules:['required','phone']},
      {label:'密码',value:info.password,rules:['required']}
    ]);
    if(err){ U.toastError(err); return; }
    if(info.password.length<6){ U.toastError('密码至少 6 位'); return; }
    const btn=document.getElementById('rg_btn'); if(btn){ btn.classList.add('btn-disable'); btn.textContent='注册中…'; }
    try{
      const r=await S.Auth.register(info);
      if(!r.ok){ U.toastError(r.msg||'注册失败'); if(btn){ btn.classList.remove('btn-disable'); btn.textContent='注册并登录'; } return; }
      U.toastSuccess('注册成功，已自动登录'); Router.go('/forum');
    }catch(e){
      U.toastError((e&&e.message)||'注册失败');
      if(btn){ btn.classList.remove('btn-disable'); btn.textContent='注册并登录'; }
    }
  }

  return { login, doLogin, quickLogin, register, doRegister };
})();