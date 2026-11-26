/* pages/auth.js —— 登录 / 注册 */
window.AuthPage = (function(){
  function afterLoginTarget(){ const t=sessionStorage.getItem('after_login'); sessionStorage.removeItem('after_login'); return t||'/forum'; }

  function login(){
    if(S.Auth.current()){ Router.go('/forum'); return Components.loadingState(); }
    return `<div class="navbar"><div class="back"></div><div class="title">校园帮 · 登录</div><div class="right"></div></div>
    <div class="page">
      <div style="text-align:center;padding:20px 0">
        <div style="font-size:48px">🎓</div>
        <h2 style="margin:8px 0">校园帮 CampusHub</h2>
        <p class="muted">问答论坛 · 任务委托 · 闲置出物 · AI 助手</p>
      </div>
      <div class="card card-pad">
        <div class="field"><label>学号</label><input id="lg_sid" placeholder="8-12 位学号 / admin"></div>
        <div class="field"><label>密码</label><input id="lg_pwd" type="password" placeholder="密码" onkeydown="if(event.key==='Enter')AuthPage.doLogin()"></div>
        <button class="btn btn-block" onclick="AuthPage.doLogin()">登录</button>
        <div style="text-align:center;margin-top:10px"><a onclick="Router.go('/register')" class="muted">没有账号？去注册</a></div>
      </div>
      <div class="card card-pad">
        <b>演示账号一键登录</b>
        <div class="grid4 mt8">
          <button class="btn btn-ghost btn-sm" onclick="AuthPage.quick('20210001')">张明</button>
          <button class="btn btn-ghost btn-sm" onclick="AuthPage.quick('20210002')">李婷</button>
          <button class="btn btn-ghost btn-sm" onclick="AuthPage.quick('20210003')">王浩</button>
          <button class="btn btn-ghost btn-sm" onclick="AuthPage.quick('admin')">管理员</button>
        </div>
        <p class="muted mt8">演示账号密码均为 123456；管理员 admin / admin123（后台见 admin.html）</p>
      </div>
      <div style="text-align:center;margin-top:6px"><a class="muted" onclick="Router.go('/forum')">先随便逛逛（游客浏览）›</a></div>
      <p class="muted" style="text-align:center;font-size:11px;margin-top:10px">隐私说明：演示数据均为虚构，仅本地存储，不上传真实个人信息。</p>
    </div>`;
  }
  function doLogin(){
    const sid=document.getElementById('lg_sid').value.trim(), pwd=document.getElementById('lg_pwd').value;
    if(!sid||!pwd){ U.toast('请输入学号和密码'); return; }
    const r=S.Auth.login(sid,pwd); if(!r.ok){ U.toastError(r.msg); return; }
    U.toastSuccess('登录成功'); Router.go(afterLoginTarget());
  }
  function quick(sid){
    const pwd = sid==='admin'?'admin123':'123456'; const r=S.Auth.login(sid,pwd);
    if(r.ok){ U.toastSuccess('已切换为 '+r.user.name); Router.go(afterLoginTarget()); }
    else U.toastError(r.msg);
  }

  function register(){
    return `${Components.navbar('注册',{back:true})}
    <div class="page">
      <div class="card card-pad">
        <div class="field"><label>姓名</label><input id="rg_name" placeholder="真实姓名（仅演示）"></div>
        <div class="field"><label>学号</label><input id="rg_sid" placeholder="8-12 位数字"></div>
        <div class="field"><label>班级</label><input id="rg_class" placeholder="如 计科2101"></div>
        <div class="field"><label>手机号</label><input id="rg_phone" placeholder="11 位手机号"></div>
        <div class="field"><label>密码</label><input id="rg_pwd" type="password" placeholder="设置登录密码"></div>
        <button class="btn btn-block" onclick="AuthPage.doRegister()">注册并登录</button>
        <div style="text-align:center;margin-top:10px"><a onclick="Router.go('/login')" class="muted">已有账号？去登录</a></div>
      </div>
      <p class="muted" style="text-align:center;font-size:11px">注册即表示同意：演示数据均为虚构，仅本地存储。</p>
    </div>`;
  }
  function doRegister(){
    const info={ name:document.getElementById('rg_name').value.trim(), sid:document.getElementById('rg_sid').value.trim(),
      class:document.getElementById('rg_class').value.trim(), phone:document.getElementById('rg_phone').value.trim(),
      password:document.getElementById('rg_pwd').value };
    const err=U.validate([
      {label:'姓名',value:info.name,rules:['required']},
      {label:'学号',value:info.sid,rules:['required','sid']},
      {label:'班级',value:info.class,rules:['required']},
      {label:'手机号',value:info.phone,rules:['required','phone']},
      {label:'密码',value:info.password,rules:['required']}
    ]);
    if(err){ U.toastError(err); return; }
    const r=S.Auth.register(info); if(!r.ok){ U.toastError(r.msg); return; }
    U.toastSuccess('注册成功，已自动登录'); Router.go('/forum');
  }

  return { login, doLogin, quick, register, doRegister };
})();