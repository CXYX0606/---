/* pages/mine.js —— 我的 / 个人主页 / 资料 / 实名 / 关注粉丝 / 点赞讨论收藏 / 委托闲置 / 交易流水 / 通知 / 搜索 */
window.MinePage = (function(){
  const me = ()=>S.Auth.current();
  /* 实名口径统一：verified 优先作为「已认证」唯一判定，real_name_status 仅展示细分状态 */
  const isVerified = (u)=> !!(u && (u.verified || u.realNameStatus==='已通过'));
  const rnStatus = (u)=> isVerified(u) ? '已通过' : ((u && u.realNameStatus) || '未提交');
  /* 「我的」列表里的作者操作入口；是否可编辑/删除最终由后端校验 */
  const within24 = (ts)=>{ const t=Number(ts); return isFinite(t) && t>0 && Date.now()-t>=0 && Date.now()-t<=86400000; };
  function postActions(p, back){
    const u=me(); if(!u || p.authorId!==u.id) return '';
    const b=[];
    if(within24(p.createdAt)) b.push(`<button class="btn btn-sm btn-line" onclick="ForumPage._edit('${p.id}')">编辑</button>`);
    b.push(`<button class="btn btn-sm btn-line" onclick="ForumPage._del('${p.id}','${back||'/mine/discuss'}')">删除</button>`);
    return b.join('');
  }
  function commActions(c){
    const u=me(); if(!u || c.publisherId!==u.id || c.status!=='待接单') return '';
    const b=[];
    if(within24(c.createdAt)) b.push(`<button class="btn btn-sm btn-line" onclick="CommPage._edit('${c.id}')">编辑</button>`);
    b.push(`<button class="btn btn-sm btn-line" onclick="CommPage._del('${c.id}','/mine/commission/pub')">删除</button>`);
    return b.join('');
  }
  function goodsActions(g){
    const u=me(); if(!u || g.sellerId!==u.id) return '';
    if(g.status!=='在售' || g.buyerId) return '';
    if(Store.all('goodsWants').some(w=>w.goodsId===g.id && w.status==='已接受')) return '';
    const b=[];
    if(within24(g.createdAt)) b.push(`<button class="btn btn-sm btn-line" onclick="GoodsPage._edit('${g.id}')">编辑</button>`);
    b.push(`<button class="btn btn-sm btn-line" onclick="GoodsPage._del('${g.id}','/mine/goods/pub')">删除</button>`);
    return b.join('');
  }

  function mine(){
    const u=me(); if(!u) return AuthPage.login();
    const w=S.Wallet.get(u.id);
    const postCount=Store.all('posts').filter(p=>p.authorId===u.id).length;
    const college=(Store.find('colleges',u.college)||{}).name||'';
    return `${Components.navbar('我的',{right:Components.topRight()})}
    <div class="page page-flush">
      <div class="profile-head">
        ${Components.avatar(u,64)}
        <div class="ph-name">${U.esc(u.nickname||u.name)}<span class="ph-badge">${isVerified(u)?'✓ 已认证':rnStatus(u)}</span></div>
        <div class="ph-sub">学号 ${U.esc(u.sid)} · ${U.esc(u.class)}${college?' · '+U.esc(college):''}</div>
        <div class="ph-sub">${Components.creditBadge(u.credit)}${u.isAdmin?' · 管理员':''}</div>
        <div class="ph-stats">
          <div><b>${likeCount(u.id)}</b><span>获赞</span></div>
          <div onclick="Router.go('/mine/follows')"><b>${u.follows.length}</b><span>关注</span></div>
          <div onclick="Router.go('/mine/fans')"><b>${u.fans.length}</b><span>粉丝</span></div>
          <div onclick="Router.go('/mine/discuss')"><b>${postCount}</b><span>发布</span></div>
        </div>
      </div>
      <div class="page-pad">

        <div class="card wallet-mini mt8" onclick="Router.go('/mine/credit')">
          <div class="between"><span class="muted">我的信用分</span><span class="muted">查看明细 ›</span></div>
          <div class="wm-bal">${Components.creditBadge(u.credit)}</div>
        </div>
        <div class="card">
          <div class="between"><b>实名信息</b>${U.statusTag(rnStatus(u))}</div>
          <div class="mt8">
            <div class="info-row"><span>姓名</span><b>${U.esc(u.name)}</b></div>
            <div class="info-row"><span>学号</span><b>${U.esc(u.sid)}</b></div>
            <div class="info-row"><span>班级</span><b>${U.esc(u.class)}</b></div>
            <div class="info-row"><span>手机号</span><b>${U.maskPhone(u.phone||'')}</b></div>
            ${u.idCardType?`<div class="info-row"><span>证件类型</span><b>${U.esc(u.idCardType)}</b></div>`:''}
            ${(u.idCardNoMasked||u.idCardNo)?`<div class="info-row"><span>证件号</span><b>${U.esc(u.idCardNoMasked || U.maskIdCard(u.idCardNo))}</b></div>`:''}
            ${u.realNameRejectReason?`<div class="info-row"><span>驳回原因</span><b style="color:var(--danger)">${U.esc(u.realNameRejectReason)}</b></div>`:''}
          </div>
          <button class="btn btn-line btn-sm btn-block mt8" onclick="Router.go('/mine/verify')">${isVerified(u)?'查看实名信息':'提交/修改实名信息'}</button>
          <p class="muted" style="font-size:11px;margin:6px 0 0">证件号前台脱敏，仅本人与管理员可见完整信息。</p>
        </div>
        <div class="card">
          <b>我的数据</b>
          <div class="grid4 mt8">
            <div class="grid-icon" onclick="Router.go('/mine/likes')"><svg class="ic-svg"><use href="#ic-heart"/></svg>我的点赞</div>
            <div class="grid-icon" onclick="Router.go('/mine/follows')"><svg class="ic-svg"><use href="#ic-follow"/></svg>我的关注</div>
            <div class="grid-icon" onclick="Router.go('/mine/fans')"><svg class="ic-svg"><use href="#ic-fans"/></svg>我的粉丝</div>
            <div class="grid-icon" onclick="Router.go('/mine/discuss')"><svg class="ic-svg"><use href="#ic-chat"/></svg>我的讨论</div>
            <div class="grid-icon" onclick="Router.go('/mine/commission')"><svg class="ic-svg"><use href="#ic-commission"/></svg>我的委托</div>
            <div class="grid-icon" onclick="Router.go('/mine/collect')"><svg class="ic-svg"><use href="#ic-star"/></svg>我的收藏</div>
            <div class="grid-icon" onclick="Router.go('/mine/goods')"><svg class="ic-svg"><use href="#ic-goods"/></svg>我的闲置</div>
            <div class="grid-icon" onclick="Router.go('/mine/wallet')"><svg class="ic-svg"><use href="#ic-tx"/></svg>交易记录</div>
          </div>
        </div>
        <div class="card">
          <b>设置</b>
          <div class="mt8">
            <div class="row between setting-line" onclick="Router.go('/mine/schedule')"><span>课表</span><span class="muted">›</span></div>
            <div class="row between setting-line" onclick="Router.go('/mine/profile')"><span>修改资料</span><span class="muted">›</span></div>
            <div class="row between setting-line" onclick="Router.go('/mine/password')"><span>修改密码</span><span class="muted">›</span></div>
            <div class="row between setting-line" onclick="Router.go('/mine/verify')"><span>实名认证</span><span class="muted">${isVerified(u)?'已认证':'未认证'} ›</span></div>
            <div class="row between setting-line" onclick="MinePage._switch()"><span>切换账号</span><span class="muted">›</span></div>
            ${(window.CAMPUSHUB_CONFIG&&CAMPUSHUB_CONFIG.demo)?'<div class="row between setting-line" onclick="MinePage._reset()"><span>清空演示数据并恢复种子</span><span class="muted">›</span></div>':''}
            <div class="row between setting-line" onclick="Router.go('/mine/about')"><span>关于与帮助</span><span class="muted">›</span></div>
            ${u.isAdmin?'<div class="row between setting-line" onclick="MinePage._admin()"><span>后台管理入口</span><span class="muted">›</span></div>':''}
            <div class="row between setting-line" onclick="MinePage._logout()"><span style="color:var(--danger)">退出登录</span><span class="muted">›</span></div>
          </div>
        </div>
        <p class="muted" style="text-align:center;font-size:11px;padding:6px 0">隐私：匿名仅对其他用户隐藏，发布行为后台实名留痕可追溯。</p>
      </div>
    </div>${Components.tabbar('/mine')}`;
  }
  function likeCount(uid){ return Store.all('likes').filter(l=>{ const p=Store.find('posts',l.targetId); return p&&p.authorId===uid; }).length; }

  function _switch(){ S.Auth.logout(); U.toast('已退出，请选择要切换的账号'); Router.go('/login'); }
  function _logout(){ U.confirm('确认退出登录？',()=>{ S.Auth.logout(); Router.go('/login'); }); }
  function _reset(){ if(!(window.CAMPUSHUB_CONFIG&&CAMPUSHUB_CONFIG.demo)){ U.toast('当前为云端模式，本地种子数据已停用'); return; } U.confirm('确认清空所有演示数据并恢复种子？（会清除你的所有操作）',()=>{ Store.reset(); try{ S.Comm.checkExpire(); }catch(e){} U.toastSuccess('已恢复种子数据'); Router.go('/login'); }); }
  function _admin(){ location.href='admin.html'; }

  /* 修改资料 */
  function profile(){ const u=me();
    return `${Components.navbar('修改资料',{back:true})}
    <div class="page"><div class="card card-pad">
      <div style="text-align:center;margin-bottom:12px">${Components.avatarUpload(u,80)}</div>
      <div class="field"><label>昵称（公开展示名）</label><input id="pf_nickname" value="${U.esc(u.nickname||u.name)}" placeholder="2-20字符，7天可改一次"></div>
      <div class="field"><label>真实姓名</label><input id="pf_name" value="${U.esc(u.name)}"></div>
      <div class="field"><label>学号</label><input value="${U.esc(u.sid)}" disabled></div>
      <div class="field"><label>班级</label><input id="pf_class" value="${U.esc(u.class)}"></div>
      <div class="field"><label>手机号</label><input id="pf_phone" value="${U.esc(u.phone||'')}"></div>
      <div class="field"><label>个人简介</label><input id="pf_bio" value="${U.esc(u.bio||'')}"></div>
      <button class="btn btn-block" onclick="MinePage._saveProfile()">保存</button>
    </div></div>`;
  }
  async function _saveProfile(){ const u=me(); const name=document.getElementById('pf_name').value.trim();
    const nickname=document.getElementById('pf_nickname').value.trim();
    const cls=document.getElementById('pf_class').value.trim(), phone=document.getElementById('pf_phone').value.trim(), bio=document.getElementById('pf_bio').value.trim();
    const err=U.validate([{label:'姓名',value:name,rules:['required']},{label:'班级',value:cls,rules:['required']},{label:'手机号',value:phone,rules:['required','phone']}]);
    if(err){ U.toastError(err); return; }
    const r=await S.User.update(u.id,{name,class:cls,phone,bio});
    if(!r.ok){ U.toastError(r.msg); return; }
    if(nickname && nickname!==(u.nickname||u.name)){ const r2=await S.User.updateNickname(u.id,nickname); if(!r2.ok){ U.toastError(r2.msg); return; } }
    U.toastSuccess('已保存'); Router.back(); }

  /* 修改密码 */
  function password(){ const u=me(); if(!u) return AuthPage.login();
    return `${Components.navbar('修改密码',{back:true})}
    <div class="page"><div class="card card-pad">
      <div class="field"><label>旧密码</label><input id="pw_old" type="password" placeholder="当前密码" autocomplete="current-password"></div>
      <div class="field"><label>新密码</label><input id="pw_new" type="password" placeholder="至少 6 位" autocomplete="new-password"></div>
      <div class="field"><label>确认新密码</label><input id="pw_new2" type="password" placeholder="再次输入新密码" autocomplete="new-password" onkeydown="if(event.key==='Enter')MinePage._savePassword()"></div>
      <button class="btn btn-block" id="pw_btn" onclick="MinePage._savePassword()">保存</button>
      <p class="muted" style="font-size:11px;margin-top:8px">修改后需用新密码登录。在线模式下会同步到云端。</p>
    </div></div>`;
  }
  async function _savePassword(){
    const oldPwd=document.getElementById('pw_old').value;
    const newPwd=document.getElementById('pw_new').value;
    const newPwd2=document.getElementById('pw_new2').value;
    if(!oldPwd||!newPwd||!newPwd2){ U.toastError('请填写完整'); return; }
    if(newPwd.length<6){ U.toastError('新密码至少 6 位'); return; }
    if(newPwd!==newPwd2){ U.toastError('两次新密码不一致'); return; }
    if(oldPwd===newPwd){ U.toastError('新密码不能与旧密码相同'); return; }
    const btn=document.getElementById('pw_btn'); if(btn){ btn.classList.add('btn-disable'); btn.textContent='保存中…'; }
    try{
      const r=await S.Auth.changePassword(oldPwd, newPwd);
      if(!r.ok){ U.toastError(r.msg||'修改失败'); if(btn){ btn.classList.remove('btn-disable'); btn.textContent='保存'; } return; }
      U.toastSuccess('密码已修改，请用新密码登录');
      /* 修改密码后强制重新登录，清除当前会话 */
      setTimeout(()=>{ S.Auth.logout(); Router.go('/login'); }, 1200);
    }catch(e){
      U.toastError((e&&e.message)||'修改失败');
      if(btn){ btn.classList.remove('btn-disable'); btn.textContent='保存'; }
    }
  }

  /* 实名认证 */
  function verify(){ const u=me();
    const verified=isVerified(u), status=rnStatus(u);
    const masked=u.idCardNoMasked || (u.idCardNo?U.maskIdCard(u.idCardNo):'');
    const canSubmit=!verified && (status==='未提交'||status==='已驳回');
    const auditorName = u.realNameAuditor ? (((Store.find('users',u.realNameAuditor)||{}).name)||'管理员') : '';
    return `${Components.navbar('实名认证',{back:true})}
    <div class="page"><div class="card card-pad">
      <div class="between"><b>认证状态</b>${U.statusTag(status)}</div>
      <div class="field mt8"><label>姓名</label><input value="${U.esc(u.name)}" disabled></div>
      <div class="field"><label>学号</label><input value="${U.esc(u.sid)}" disabled></div>
      <div class="field"><label>班级</label><input value="${U.esc(u.class)}" disabled></div>
      <div class="field"><label>手机号</label><input value="${U.maskPhone(u.phone||'')}" disabled></div>
      ${verified?`
        <div class="field"><label>证件类型</label><input value="${U.esc(u.idCardType||'—')}" disabled></div>
        <div class="field"><label>证件号</label><input value="${U.esc(masked||'备份导入，未留存证件号')}" disabled></div>
        ${(u.realNameAuditAt||u.realNameAuditor)?`<div class="info-row"><span>审核信息</span><b>${U.esc((u.realNameAuditAt?U.fmtTime(u.realNameAuditAt):'—')+(auditorName?' · '+auditorName:''))}</b></div>`:''}
        <p class="muted">已完成实名认证，证件号脱敏显示。</p>
        <button class="btn btn-block btn-disable">已完成认证</button>
      `: canSubmit ? `
        <div class="field"><label>证件类型</label><select id="vf_type"><option value="身份证"${u.idCardType==='身份证'?' selected':''}>身份证</option><option value="护照"${u.idCardType==='护照'?' selected':''}>护照</option><option value="学生证"${u.idCardType==='学生证'?' selected':''}>学生证</option></select></div>
        <div class="field"><label>证件号</label><input id="vf_no" value="" placeholder="请输入证件号"></div>
        ${u.realNameRejectReason?`<p style="color:var(--danger)">驳回原因：${U.esc(u.realNameRejectReason)}</p>`:''}
        <button class="btn btn-block" onclick="MinePage._submitRealName()">提交实名认证</button>
      `:`
        <div class="field"><label>证件类型</label><input value="${U.esc(u.idCardType||'')}" disabled></div>
        <div class="field"><label>证件号</label><input value="${U.esc(masked)}" disabled></div>
        <p class="muted">已提交，等待管理员审核${u.realNameSubmitAt?'（'+U.fmtTime(u.realNameSubmitAt)+'）':''}。</p>
        <button class="btn btn-block btn-disable">审核中，请等待管理员审核</button>
      `}
      <p class="muted mt8">说明：仅用于校园身份校验，证件号仅本人与管理员可见，前台脱敏显示。</p>
    </div></div>`;
  }
  async function _submitRealName(){ const u=me();
    if(isVerified(u)){ U.toastError('已通过实名认证，无需重复提交'); return; }
    const idCardType=document.getElementById('vf_type').value, idCardNo=document.getElementById('vf_no').value.trim();
    if(!idCardNo){ U.toastError('请输入证件号'); return; }
    const r=await S.User.submitRealName(u.id,{idCardType,idCardNo});
    if(!r.ok){ U.toastError(r.msg); return; }
    U.toastSuccess('已提交，等待管理员审核'); Router.go('/mine');
  }

  /* 他人主页 */
  function user(ctx){ const u=me(); const tu=S.User.get(ctx.params.id);
    /* 后台用户列表跳转带云端 UUID：本地没有该用户时先拉一次公开资料再渲染 */
    if(!tu && window.Store && Store.ensureCloudOnce && Store.ensureCloudOnce('users', ctx.params.id))
      return `${Components.navbar('个人主页',{back:true})}<div class="page">${Components.loadingState('用户加载中…')}</div>`;
    if(!tu) return `${Components.navbar('个人主页',{back:true})}<div class="page">${Components.empty('🚫','用户不存在')}</div>`;
    const isMe=u&&tu.id===u.id;
    /* 关注状态统一由 S.User.relation 判定（none/following/followedBy/mutual/self），文案与按钮样式都由此派生 */
    const rel=S.User.relation(tu.id);
    /* btn-line（描边）用于「已建立关系」：已关注/互相关注；回关仍是待执行动作，用主按钮 */
    const followed=rel==='following'||rel==='mutual';
    /* 本机关系可能是其他设备的旧快照：打开主页时按需校正一次（同一会话同一用户只拉一次，失败不改本地） */
    if(!isMe && u && window.Store && Store.ensureFollowPair) Store.ensureFollowPair(u.id, tu.id);
    const posts=U.sortBy(Store.all('posts').filter(p=>p.authorId===tu.id&&!p.anonymous),'created','desc');
    const goods=Store.all('goods').filter(g=>g.sellerId===tu.id);
    const comms=Store.all('commissions').filter(c=>c.publisherId===tu.id);
    const reviews=S.User.reviews(tu.id);
    return `${Components.navbar('个人主页',{back:true})}
    <div class="page page-flush">
      <div class="profile-head">${Components.avatar(tu,64)}<b style="font-size:18px;display:block;margin-top:4px">${U.esc(tu.nickname||tu.name)}</b>
      <div style="font-size:12px;opacity:.92">${U.esc(tu.class)}</div>
      <div style="font-size:12px;opacity:.92">${Components.creditBadge(tu.credit)} · 关注 ${tu.follows.length} · 粉丝 ${tu.fans.length} · ${isVerified(tu)?'已认证':'未认证'}</div></div>
      <div class="page-pad">
        ${isMe?`<div class="card card-pad"><button class="btn btn-sm btn-line" onclick="Router.go('/mine/profile')">编辑我的资料</button></div>`:`<div class="card card-pad"><button class="btn btn-sm ${followed?'btn-line':''}" onclick="MinePage._follow('${tu.id}')">${S.User.relationText(rel)}</button> <button class="btn btn-sm btn-line" onclick="Router.go('/dm/${tu.id}')">私信</button></div>`}
        <div class="card card-pad"><b>发布的帖子（${posts.length}）</b>${posts.length?Components.paged('user_posts_'+tu.id,posts,(p)=>Components.postItem(p,isMe?postActions(p,'/user/'+tu.id):''),4):'<div class="muted">暂无</div>'}</div>
        <div class="card card-pad"><b>发布的委托（${comms.length}）</b>${comms.length?comms.slice(0,4).map(c=>Components.commItem(c,isMe?commActions(c):'')).join(''):'<div class="muted">暂无</div>'}</div>
        <div class="card card-pad"><b>发布的闲置（${goods.length}）</b>${goods.length?`<div class="goods-grid-wrap"><div class="goods-grid">${goods.slice(0,4).map(g=>Components.goodsItem(g,isMe?goodsActions(g):'')).join('')}</div></div>`:'<div class="muted">暂无</div>'}</div>
        <div class="card card-pad"><b>交易评价</b>${reviews.map(r=>{const ru=S.User.get(r.from)||{name:'用户'};return `<div class="mt8"><b>${U.esc(ru.name)}</b> ${U.stars(r.score)}<div class="muted">${U.esc(r.content)}</div></div>`;}).join('')||'<div class="muted">暂无评价</div>'}</div>
      </div>
    </div>`;
  }
  function _follow(id){ if(!me()){ U.toast('请先登录'); Router.go('/login'); return; } const u=me();
    const rel=S.User.relation(id);
    if(rel==='following'||rel==='mutual'){ S.User.unfollow(u.id,id); U.toast('已取消关注'); } else { const r=S.User.follow(u.id,id); if(r&&r.ok===false){ U.toastError(r.msg); return; } U.toastSuccess('已关注'); }
    Router.go('/user/'+id); }

  /* 关注 / 粉丝 */
  function follows(){ const u=me(); return userList('我的关注',u.follows); }
  function fans(){ const u=me(); return userList('我的粉丝',u.fans); }
  function userList(title,ids){
    return `${Components.navbar(title,{back:'/mine'})}<div class="page">
      ${ids.length?ids.map(id=>{const tu=S.User.get(id); if(!tu) return ''; const rel=S.User.relation(id); const followed=rel==='following'||rel==='mutual';
        return `<div class="card row"><div class="grow row" onclick="Router.go('/user/${id}')">${Components.avatar(tu,40)}<div class="grow"><b>${U.esc(tu.name)}</b><div class="muted">${U.esc(tu.class)}</div></div></div><button class="btn btn-sm ${followed?'btn-line':''}" onclick="MinePage._follow('${id}')">${S.User.relationText(rel)}</button></div>`;}).join(''):Components.empty('👥','暂无数据')}
    </div>`; }

  function likes(){ const u=me(); const ids=Store.all('likes').filter(l=>l.userId===u.id&&l.targetType==='post').map(l=>l.targetId);
    const posts=ids.map(id=>Store.find('posts',id)).filter(Boolean);
    return `${Components.navbar('我的点赞',{back:'/mine'})}<div class="page">${posts.length?posts.map(Components.postItem).join(''):Components.empty('❤️','还没有点赞内容')}</div>`; }
  function discuss(){ const u=me(); const myc=Store.all('comments').filter(c=>c.authorId===u.id).map(c=>c.postId);
    const ids=new Set([...Store.all('posts').filter(p=>p.authorId===u.id).map(p=>p.id), ...myc]);
    const posts=[...ids].map(id=>Store.find('posts',id)).filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt);
    return `${Components.navbar('我的讨论',{back:'/mine'})}<div class="page">${posts.length?posts.map(p=>Components.postItem(p,postActions(p,'/mine/discuss'))).join(''):Components.empty('💬','还没有讨论')}</div>`; }
  function collect(){ const u=me(); const cs=S.Collect.list(u.id);
    const posts=cs.filter(c=>c.targetType==='post').map(c=>Store.find('posts',c.targetId)).filter(Boolean);
    const comms=cs.filter(c=>c.targetType==='commission').map(c=>Store.find('commissions',c.targetId)).filter(Boolean);
    const goods=cs.filter(c=>c.targetType==='goods').map(c=>Store.find('goods',c.targetId)).filter(Boolean);
    return `${Components.navbar('我的收藏',{back:'/mine'})}<div class="page">
      ${(posts.length+comms.length+goods.length)?'':Components.empty('⭐','还没有收藏')}
      ${posts.length?`<b>帖子</b>${posts.map(Components.postItem).join('')}`:''}
      ${comms.length?`<b class="mt8" style="display:block">委托</b>${comms.map(Components.commItem).join('')}`:''}
      ${goods.length?`<b class="mt8" style="display:block">闲置</b><div class="goods-grid">${goods.map(Components.goodsItem).join('')}</div>`:''}
    </div>`; }

  function myCommission(ctx){ const u=me(); const tab=ctx.params.tab||'pub';
    const pub=S.Comm.list({publisher:u.id}), acc=S.Comm.list({acceptedBy:u.id});
    const col=S.Collect.list(u.id,'commission').map(c=>Store.find('commissions',c.targetId)).filter(Boolean);
    const cur = tab==='pub'?pub: tab==='acc'?acc: col;
    return `${Components.navbar('我的委托',{back:'/mine'})}<div class="page">
      <div class="filter-bar">
        <span class="f ${tab==='pub'?'active':''}" onclick="Router.go('/mine/commission/pub')">我发布的</span>
        <span class="f ${tab==='acc'?'active':''}" onclick="Router.go('/mine/commission/acc')">我接的单</span>
        <span class="f ${tab==='col'?'active':''}" onclick="Router.go('/mine/commission/col')">我收藏的</span>
      </div>
      ${cur.length?cur.map(c=>Components.commItem(c,tab==='pub'?commActions(c):'')).join(''):Components.empty('📋',tab==='pub'?'还没发布过委托':'暂无记录')}
    </div>`; }

  function myGoods(ctx){ const u=me(); const tab=ctx.params.tab||'pub';
    const pub=Store.all('goods').filter(g=>g.sellerId===u.id);
    const want=Store.all('goodsWants').filter(w=>w.userId===u.id).map(w=>Store.find('goods',w.goodsId)).filter(Boolean);
    const bought=Store.all('goods').filter(g=>g.buyerId===u.id&&g.status==='已售出');
    const col=Store.all('collections').filter(c=>c.userId===u.id&&c.targetType==='goods').map(c=>Store.find('goods',c.targetId)).filter(Boolean);
    const cur = tab==='pub'?pub: tab==='want'?want: tab==='bought'?bought: col;
    return `${Components.navbar('我的闲置',{back:'/mine'})}<div class="page">
      <div class="filter-bar">
        <span class="f ${tab==='pub'?'active':''}" onclick="Router.go('/mine/goods/pub')">我发布的</span>
        <span class="f ${tab==='want'?'active':''}" onclick="Router.go('/mine/goods/want')">我想要的</span>
        <span class="f ${tab==='bought'?'active':''}" onclick="Router.go('/mine/goods/bought')">我买到的</span>
        <span class="f ${tab==='col'?'active':''}" onclick="Router.go('/mine/goods/col')">我收藏的</span>
      </div>
      ${cur.length?`<div class="goods-grid">${cur.map(g=>Components.goodsItem(g,tab==='pub'?goodsActions(g):'')).join('')}</div>`:Components.empty('🛍️','暂无记录')}
    </div>`; }

  function wallet(){ const u=me(); const txs=S.Wallet.txs(u.id);
    return `${Components.navbar('交易流水',{back:'/mine'})}<div class="page">
      <div class="card card-pad" style="background:linear-gradient(135deg,#7b61ff,#9d8bff);color:#fff">
        <div class="between"><span style="opacity:.85">累计交易</span><span style="opacity:.85;font-size:11px">微信/支付宝线上支付</span></div>
        <div style="font-size:30px;font-weight:700;margin:6px 0">${txs.length} 笔</div>
        <div style="opacity:.85;font-size:12px">本平台不代收资金，仅记录交易流水</div>
      </div>
      <div class="card card-pad"><b>收支明细（${txs.length}）</b>${txs.length?txs.map(t=>`<div class="tx-item"><div><b>${U.esc(t.type)}</b><div class="muted">${U.fmtTime(t.ts)} · ${U.esc(t.desc)}</div></div><span style="color:${t.from===u.id?'var(--danger)':'var(--success)'};font-weight:600">${t.from===u.id?'-':'+'}${U.money(t.amount)}</span></div>`).join(''):'<div class="muted">暂无交易</div>'}</div>
      <p class="muted" style="font-size:11px;text-align:center">本平台不代收资金，请使用微信/支付宝等线上方式完成支付；此处仅记录交易流水备查。</p>
    </div>`; }

  let _notifType='all';
  /* 分类口径与铃铛面板一致（Components.notifCats / filterNotif）：私信 = 「私信」类型或带 dm_conversation_id */
  function _notifItem(n){ return `<div class="card row ${n.read?'':'notif-unread'}" onclick="MinePage._openNotif('${n.id}','${n.refType||''}','${n.refId||''}','${n.type}','${n.dmConversationId||''}')"><div class="grow"><b>${U.esc(n.type)}</b> ${n.read?'':'<span class="tag tag-red">未读</span>'}<div class="muted">${U.esc(n.content)}</div><div class="muted">${U.fromNow(n.ts)}</div></div></div>`; }
  function notifications(){ const u=me(); const all=S.Notif.list(u.id); const cats=Components.notifCats(all);
    if(!cats.some(c=>c[0]===_notifType)) _notifType='all';
    const ns=Components.filterNotif(all,_notifType);
    return `${Components.navbar('消息通知',{back:true,right:'<button class="btn btn-sm btn-line" onclick="MinePage._readAll()">全部已读</button>'})}<div class="page">
      <div class="filter-bar">${cats.map(c=>`<span class="f ${_notifType===c[0]?'active':''}" onclick="MinePage._setNotifType('${c[0]}')">${c[1]}</span>`).join('')}</div>
      ${ns.length?ns.map(_notifItem).join(''):Components.empty('🔔','暂无通知')}
    </div>`; }
  function _setNotifType(t){ _notifType=t; Router.go('/notifications'); }
  function _readAll(){ S.Notif.readAll(me().id); U.toastSuccess('已全部已读'); Router.go('/notifications'); }
  async function _openNotif(id,refType,refId,type,dmConvId){ S.Notif.read(id);
    /* 私信通知：refId 是发送者（/dm/:id 的规范参数），仅有会话 id 时也能打开会话 */
    if(type==='私信'||dmConvId) { Router.go('/dm/'+(refId||dmConvId)); return; }
    if(refType==='post'){
      /* refId 可能是云端 UUID：先按本地/cloudId 找，仍没有则拉一次云端，再用本地 id 打开 */
      let p=S.Post.get(refId);
      if(!p && window.Store && Store.ensureCloudPost) p=await Store.ensureCloudPost(refId);
      Router.go('/forum/'+(p?p.id:refId));
    }
    else if(refType==='commission') Router.go('/commission/'+refId);
    else if(refType==='goods') Router.go('/goods/'+refId); else if(refType==='user') Router.go('/user/'+refId); else Router.go('/notifications'); }

  /* 全局搜索：类型筛选 + 关键词高亮 */
  let _searchType='all';
  function search(ctx){ const u=me(); const kw=decodeURIComponent(ctx.params.kw||'') || (document.getElementById('g_search')?document.getElementById('g_search').value:'');
    const type=_searchType; const r=S.Search.all(kw, type);
    const types=[['all','全部'],['post','帖子'],['commission','委托'],['goods','闲置'],['user','用户']];
    return `${Components.navbar('搜索：'+U.esc(kw||'（全部）'),{back:true})}<div class="page">
      ${Components.searchBox('输入关键词后回车','Components._onSearch')}
      <div class="filter-bar">${types.map(t=>`<span class="f ${type===t[0]?'active':''}" onclick="MinePage._setSearchType('${t[0]}','${encodeURIComponent(kw)}')">${t[1]}</span>`).join('')}</div>
      ${r.posts.length?`<b>帖子（${r.posts.length}）</b>${r.posts.map(p=>{const a=S.User.get(p.authorId); return `<div class="card post-item" onclick="Router.go('/forum/${p.id}')"><b>${U.hl(p.title,kw)}</b><div class="muted">${p.anonymous?'匿名用户':U.esc(a?a.name:'')} · ${U.fromNow(p.createdAt)} · 💬${p.commentCount}</div><div class="summary">${U.hl((p.content||'').slice(0,60),kw)}</div></div>`;}).join('')}`:''}
      ${r.commissions.length?`<b class="mt8" style="display:block">委托（${r.commissions.length}）</b>${r.commissions.map(c=>`<div class="card comm-card" onclick="Router.go('/commission/${c.id}')"><div class="between"><b>${U.hl(c.title,kw)}</b>${U.statusTag(c.status)}</div><div class="meta"><span class="price">${U.money(c.price)}</span><span class="tag tag-gray">${U.esc(c.category)}</span></div></div>`).join('')}`:''}
      ${r.goods.length?`<b class="mt8" style="display:block">闲置（${r.goods.length}）</b><div class="goods-grid">${r.goods.map(g=>`<div class="card goods-card" onclick="Router.go('/goods/${g.id}')"><img class="cover" src="${U.safeImg((g.images&&g.images[0])||U.placeholder('物品',300,300))}"><b class="ellipsis" style="display:block;margin-top:6px">${U.hl(g.title,kw)}</b><div class="mt8"><span class="price">${U.money(g.price)}</span></div><div class="mt8">${U.statusTag(g.status)}</div></div>`).join('')}</div>`:''}
      ${r.users.length?`<b class="mt8" style="display:block">用户（${r.users.length}）</b>${r.users.map(x=>`<div class="card row" onclick="Router.go('/user/${x.id}')">${Components.avatar(x,40)}<div class="grow"><b>${U.hl(x.name,kw)}</b><div class="muted">${U.esc(x.class)}</div></div></div>`).join('')}`:''}
      ${(!r.posts.length&&!r.commissions.length&&!r.goods.length&&!r.users.length)?Components.empty('🔍','没有找到与「'+U.esc(kw)+'」相关的内容'):''}
    </div>`; }
  function _setSearchType(t,kw){ _searchType=t; Router.go('/search/'+(kw||'')); }

  function about(){ return `${Components.navbar('关于与帮助',{back:true})}<div class="page">
    <div class="card card-pad"><b>校园帮 CampusHub</b><p class="muted">校园内「问答论坛 + 任务委托 + 闲置出物 + AI 助手」一体化平台。</p>
    <p>· 演示数据均为虚构，仅存于本地浏览器</p><p>· 交易 / AI 均为本地模拟，不涉及真实支付</p><p>· 匿名仅前台隐藏，后台实名留痕可追溯</p>
    <p>· 管理员账号 admin / admin123，后台入口 admin.html</p><p>· 本地存储占用约 ${Math.round(U.estimateSize()/1024)} KB</p></div>
    ${(window.CAMPUSHUB_CONFIG&&CAMPUSHUB_CONFIG.demo)?'<button class="btn btn-block btn-line" onclick="MinePage._reset()">清空演示数据并恢复种子</button>':''}
  </div>`; }

  /* 信用分明细 */
  function credit(){ const u=me(); const logs=S.Credit.logs(u.id,true); const cfg=S.Credit.config();
    return `${Components.navbar('我的信用分',{back:true})}<div class="page">
      <div class="card card-pad" style="text-align:center">
        <div style="font-size:36px;font-weight:700;color:${U.creditLevel(u.credit).color}">${u.credit}</div>
        <div class="mt8">${Components.creditBadge(u.credit)}</div>
        <p class="muted mt8">初始分 ${(cfg.config&&cfg.config.initial)||100} · 区间 ${(cfg.config&&cfg.config.min)||0}-${(cfg.config&&cfg.config.max)||100}</p>
      </div>
      <div class="card card-pad"><b>信用规则</b><div class="mt8">${cfg.rules.map(r=>`<div class="info-row"><span>${U.esc(r.name)}</span><b style="color:${r.enabled?((r.delta||0)<0?'var(--danger)':'#3cc68a'):'var(--border)'}">${r.enabled?((r.delta||0)<0?'扣 '+Math.abs(r.delta)+' 分':'加 '+r.delta+' 分'):'未启用'}</b></div>`).join('')}</div></div>
      <div class="card card-pad"><b>信用明细（${logs.length}）</b>${logs.length?logs.map(l=>`<div class="mt8"><div class="between"><b>${U.esc(l.ruleCode)}</b><span style="color:${l.delta<0?'var(--danger)':'#3cc68a'}">${l.delta>0?'+':''}${l.delta}</span></div><div class="muted">${U.esc(l.reason)} · ${U.fmtTime(l.ts)}</div><div class="muted">变动：${l.before} → ${l.after}</div></div>`).join(''):'<div class="muted">暂无记录</div>'}</div>
    </div>`;
  }

  return { mine, profile, password, verify, user, follows, fans, likes, discuss, collect, myCommission, myGoods, wallet, notifications, search, about, credit,
    _switch, _logout, _reset, _admin, _saveProfile, _savePassword, _submitRealName, _follow, _readAll, _openNotif, _setNotifType, _setSearchType };
})();
