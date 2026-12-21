/* service.js —— 全部业务 service（写操作统一校验并同步更新关联统计/通知/钱包）
 * 约定：页面不得直接操作 Store，一切读写经此层；每个方法预留 // @api 注释便于接入 REST。
 */
window.S = (function(){
  const T = (type)=>Store.all(type);
  const notify = (userId, type, content, refType, refId)=>{
    if(!userId) return; Store.insert('notifications',{ id:U.uid('n'), userId, type, content, refType, refId, read:false, ts:Date.now() });
  };
  const now = ()=>Date.now();
  const genOrderNo = (pfx)=> pfx + Date.now();
  const DAY_MS = 86400000;
  /* 仅用于前端展示：是否仍在发布后 24 小时内。真正的窗口校验由后端按 created_at 完成。 */
  function within24h(ts){
    const t = Number(ts);
    if(!isFinite(t) || t<=0) return false;
    const age = Date.now() - t;
    return age >= 0 && age <= DAY_MS;
  }
  /* 闲置「有效预订」本地判定：已接受预订 / 已有买家 / 待面交单 */
  function goodsReserved(g){
    if(!g) return true;
    if(g.status!=='在售' || g.buyerId) return true;
    if(T('goodsWants').some(w=>w.goodsId===g.id && w.status==='已接受')) return true;
    if(T('goodsTrades').some(t=>t.goodsId===g.id && t.status==='待面交')) return true;
    return false;
  }

  /* 写操作统一校验：登录 / 禁言 / 实名 */
  function canWrite(userId, needVerify){
    const u = userId?Store.find('users',userId):null;
    if(!u) return { ok:false, msg:'请先登录' };
    if(u.banned) return { ok:false, msg:'账号已被禁言，无法操作' };
    if(needVerify && !u.verified && u.realNameStatus!=='已通过' && !u.isAdmin){
      const msg = u.realNameStatus==='待审核' ? '实名正在管理员审核中，请耐心等待'
        : u.realNameStatus==='已驳回' ? '实名审核不通过'+(u.realNameRejectReason?('：'+u.realNameRejectReason):'，请重新提交')
        : '请提交实名认证';
      return { ok:false, msg };
    }
    return { ok:true, user:u };
  }
  /* 发布/接单信用门槛：低于 lowThreshold 禁止发布与接单 */
  function checkPublish(userId){
    const u = userId?Store.find('users',userId):null;
    if(!u) return { ok:false, msg:'请先登录' };
    const cfg=Store.creditConfig||{lowThreshold:40};
    if((u.credit||0) < (cfg.lowThreshold??40)) return { ok:false, msg:'信用分过低（'+u.credit+'），暂不能发布或接单，请提升信用后再试' };
    return { ok:true, user:u };
  }

  /* 云端写入失败：按错误码给出可执行提示，console 保留原始错误对象便于排查 */
  function toastSyncError(scope, err, action, localDone){
    console.error('['+scope+'] 云端同步失败', err);
    const status = err && err.status;
    const code = err && err.code;
    let msg;
    if(status===401 || code==='UNAUTHORIZED') msg='登录已失效，请重新登录后再'+action;
    else if(status===403 || code==='NOT_VERIFIED') msg='请先完成实名认证';
    else if(status===429 || code==='RATE_LIMITED') msg='操作太频繁，请稍后重试';
    else if(status>=500 || code==='DB_UNAVAILABLE') msg='服务异常，请稍后重试';
    else if(status===0 || code==='NETWORK_ERROR') msg='网络异常，请检查网络后重试';
    else msg='云端同步失败：'+((err&&err.message)||'未知错误')+'，请稍后重试';
    if(window.U && U.toast) U.toast((localDone?localDone+'：':'')+msg);
  }

  /* ============ Auth（双模式：API 优先 + localStorage 降级） ============ */
  const AUTH_ONLINE = ()=> !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.backend);
  /* 在线登录成功后，把用户 upsert 进 Store 作为缓存，业务方法无需改动 */
  function upsertUser(u){
    if(!u||!u.id) return;
    const ex = Store.find('users', u.id);
    /* 云端空值不得覆盖本地已有资料：云端有明确值才采用，否则保留本地，最后才用默认 */
    const pick = (cloud, local, dft)=> (cloud!=null && cloud!=='') ? cloud : (local!=null && local!=='' ? local : dft);
    const verified = !!(u.verified || (ex&&ex.verified) || u.realNameStatus==='已通过');
    const rnStatus = verified ? '已通过' : pick(u.realNameStatus, ex&&ex.realNameStatus, '未提交');
    const norm = {
      id:u.id, name:pick(u.name||u.sid, ex&&ex.name, '用户'), sid:pick(u.sid, ex&&ex.sid, ''),
      password:(u.password ?? (ex&&ex.password) ?? ''),
      nickname:pick(u.nickname, ex&&ex.nickname, undefined),
      class:pick(u.class||u.className, ex&&ex.class, ''), phone:pick(u.phone, ex&&ex.phone, ''),
      avatar:pick(u.avatar||u.avatarUrl, ex&&ex.avatar, U.placeholder((u.name||'?').slice(0,1),64,64)),
      college:pick(u.college||u.collegeId, ex&&ex.college, 'col1'), verified:verified,
      credit:(typeof u.credit==='number'?u.credit:(ex?ex.credit:80)), bio:pick(u.bio, ex&&ex.bio, ''),
      banned:!!u.banned, isAdmin:u.role==='admin'||!!u.isAdmin,
      /* 实名状态：verified 优先作为「已通过」唯一判定；real_name_status 仅用于展示细分状态 */
      realNameStatus:rnStatus,
      idCardType:pick(u.idCardType, ex&&ex.idCardType, ''),
      idCardNoMasked:pick(u.idCardNoMasked, ex&&ex.idCardNoMasked, (u.idCardNo ? U.maskIdCard(u.idCardNo) : '')),
      idCardNo:'',
      realNameSubmitAt:pick(u.realNameSubmitAt, ex&&ex.realNameSubmitAt, null),
      realNameAuditAt:pick(u.realNameAuditAt, ex&&ex.realNameAuditAt, null),
      realNameAuditor:pick(u.realNameAuditor, ex&&ex.realNameAuditor, null),
      realNameRejectReason:verified ? '' : pick(u.realNameRejectReason, ex&&ex.realNameRejectReason, ''),
      nicknameUpdatedAt:(u.nicknameUpdatedAt!=null?u.nicknameUpdatedAt:(ex&&ex.nicknameUpdatedAt))||null,
      follows:(Array.isArray(u.follows)&&u.follows.length)?u.follows:(ex?ex.follows:[]),
      fans:(Array.isArray(u.fans)&&u.fans.length)?u.fans:(ex?ex.fans:[]),
      balance:u.balance!=null?u.balance:(ex?ex.balance:undefined), frozen:u.frozen!=null?u.frozen:(ex?ex.frozen:0),
      createdAt:u.createdAt||(ex&&ex.createdAt)||Date.now()
    };
    if(ex) Store.update('users', u.id, norm);
    else Store.insert('users', norm);
    if(!Store.all('wallets').find(w=>w.userId===u.id)){
      Store.insert('wallets',{id:U.uid('w'),userId:u.id,balance:u.balance||0,frozen:u.frozen||0,createdAt:Date.now()});
    }
  }
  const Auth = {
    async login(sid, password){
      if(!sid||!password) return {ok:false,msg:'请输入学号和密码'};
      /* 在线模式：走后端接口 */
      if(AUTH_ONLINE()){
        try{
          const data = await API.login(sid, password);
          if(!data||!data.user) return {ok:false,msg:'登录失败'};
          upsertUser(data.user);
          if(window.Sess) Sess.set({ user:data.user, accessToken:data.accessToken, refreshToken:data.refreshToken, expiresIn:data.expiresIn });
          Store.setSession(data.user.id);
          /* 多设备互通：登录后全量同步该用户个人数据（通知/收藏/关注/我的帖子委托闲置等），fire-and-forget 不阻塞跳转 */
          if(window.Store && Store.syncUserData){ Store.syncUserData(data.user.id).catch(e=>console.warn('[login]用户数据同步失败',e&&e.message)); }
          /* 多设备会话：查最新 session 记录存 sessionId，用于被踢出检测 */
          if(window.API && API.isOnline && API.isOnline()){
            API.rest('sessions', { select:'id,revoked', order:'created_at.desc', limit:1, noCache:true })
              .then(function(rows){ var s=Array.isArray(rows)?rows[0]:rows; if(s&&s.id&&!s.revoked && window.Sess){ Sess.patch({sessionId:s.id}); } })
              .catch(function(e){ console.warn('[login]session记录获取失败',e&&e.message); });
          }
          return {ok:true, user:Store.find('users', data.user.id)};
        }catch(e){
          /* 401/网络异常：若本地有该账号缓存，降级用本地校验；否则返回错误 */
          if(e && e.status===401) return {ok:false,msg:e.message||'学号或密码错误'};
          /* 网络异常：尝试本地降级 */
          const u = T('users').find(x=>x.sid===sid);
          if(u && !u.password) return {ok:false,msg:'网络异常，且本地无该账号离线凭证'};
          /* 走本地分支 */
        }
      }
      /* 降级模式 / 本地分支 */
      const u = T('users').find(x=>x.sid===sid);
      if(!u) return {ok:false, msg:'学号或密码错误'};
      if(!u.password) return {ok:false, msg:'该账号需联网登录后使用，请检查网络或联系管理员'};
      if(u.password!==password) return {ok:false, msg:'学号或密码错误'};
      if(u.banned) return {ok:false, msg:'该账号已被禁言，无法登录'};
      Store.setSession(u.id);
      if(window.Sess) Sess.set({ user:u, accessToken:null, refreshToken:null, expiresIn:0 });
      return {ok:true, user:u};
    },
    demoLogin(){ const u=T('users').find(x=>x.sid==='20210001'); if(window.Sess) Sess.clear(); Store.setSession(u.id); if(window.Sess) Sess.set({user:u, accessToken:null, refreshToken:null, expiresIn:0}); return u; },
    async register(info){
      if(T('users').some(x=>x.sid===info.sid)) return {ok:false,msg:'该学号已注册'};
      if(AUTH_ONLINE()){
        try{
          const data = await API.register(info);
          if(!data||!data.user) return {ok:false,msg:'注册失败'};
          upsertUser(data.user);
          if(window.Sess) Sess.set({ user:data.user, accessToken:data.accessToken, refreshToken:data.refreshToken, expiresIn:data.expiresIn });
          Store.setSession(data.user.id);
          Store.audit('注册','新用户 '+info.sid, data.user.id);
          /* 多设备互通：注册后同步用户数据 */
          if(window.Store && Store.syncUserData){ Store.syncUserData(data.user.id).catch(e=>console.warn('[register]用户数据同步失败',e&&e.message)); }
          /* 多设备会话：查最新 session 记录存 sessionId */
          if(window.API && API.isOnline && API.isOnline()){
            API.rest('sessions', { select:'id,revoked', order:'created_at.desc', limit:1, noCache:true })
              .then(function(rows){ var s=Array.isArray(rows)?rows[0]:rows; if(s&&s.id&&!s.revoked && window.Sess){ Sess.patch({sessionId:s.id}); } })
              .catch(function(e){ console.warn('[register]session记录获取失败',e&&e.message); });
          }
          return {ok:true, user:Store.find('users', data.user.id)};
        }catch(e){
          if(e && e.status) return {ok:false,msg:e.message||('注册失败（'+e.code+'）')};
          /* 网络异常：走本地分支 */
        }
      }
      /* 降级模式 */
      const u = { id:U.uid('u'), name:info.name, nickname:info.name, sid:info.sid, password:info.password, class:info.class,
        phone:info.phone, avatar:U.placeholder(info.name.slice(0,1),64,64), college:(info.college||'col1'), verified:false,
        credit:80, bio:'', banned:false, follows:[], fans:[], createdAt:Date.now(),
        idCardType:'',idCardNo:'',realNameStatus:'未提交',realNameSubmitAt:null,realNameAuditAt:null,realNameAuditor:null,realNameRejectReason:'',nicknameUpdatedAt:null };
      Store.insert('users',u); Store.insert('wallets',{id:U.uid('w'),userId:u.id,balance:200,frozen:0,createdAt:Date.now()});
      Store.audit('注册','新用户 '+info.sid, u.id);
      Store.setSession(u.id);
      if(window.Sess) Sess.set({ user:u, accessToken:null, refreshToken:null, expiresIn:0 });
      return {ok:true,user:u};
    },
    async logout(){
      /* fire-and-forget 通知后端吊销 token（不阻塞 UI），用当前 token */
      if(AUTH_ONLINE() && window.Sess && Sess.refreshToken){
        try{ API.logout().catch(function(){}); }catch(e){ /* 忽略登出失败 */ }
      }
      /* 立即清本地，UI 即时响应（不等网络请求） */
      if(window.Sess) Sess.clear();
      Store.clearSession();
    },
    async changePassword(oldPassword, newPassword){
      if(!oldPassword || !newPassword) return {ok:false,msg:'请输入旧密码和新密码'};
      if(newPassword.length<6) return {ok:false,msg:'新密码至少 6 位'};
      if(oldPassword===newPassword) return {ok:false,msg:'新密码不能与旧密码相同'};
      const u = this.current();
      if(!u) return {ok:false,msg:'未登录'};
      /* 在线模式：走后端 */
      if(AUTH_ONLINE()){
        try{
          await API.changePassword(oldPassword, newPassword);
          /* 同步更新本地缓存密码 */
          const local = Store.find('users', u.id);
          if(local) Store.update('users', u.id, { password: newPassword });
          Store.audit('修改密码','sid='+u.sid, u.id);
          return {ok:true};
        }catch(e){
          if(e && e.status) return {ok:false,msg:e.message||'修改密码失败'};
          /* 网络异常：走本地降级 */
        }
      }
      /* 降级模式：本地校验旧密码 + 更新 */
      const local = Store.find('users', u.id);
      if(!local) return {ok:false,msg:'用户不存在'};
      if(!local.password) return {ok:false,msg:'该账号无本地凭证，请联网后修改密码'};
      if(local.password!==oldPassword) return {ok:false,msg:'旧密码错误'};
      Store.update('users', u.id, { password: newPassword });
      Store.audit('修改密码','sid='+u.sid, u.id);
      return {ok:true};
    },
    /* 找回密码（未登录）：学号 + 手机号核验身份 → 重置 */
    async resetPassword(sid, phone, newPassword){
      if(!sid || !phone || !newPassword) return {ok:false,msg:'请输入学号、手机号和新密码'};
      if(newPassword.length<6) return {ok:false,msg:'新密码至少 6 位'};
      /* 在线模式：走后端 */
      if(AUTH_ONLINE()){
        try{
          await API.resetPassword(sid, phone, newPassword);
          /* 同步更新本地缓存密码（若本地存在该用户） */
          const local = T('users').find(x=>x.sid===sid);
          if(local) Store.update('users', local.id, { password: newPassword });
          Store.audit('找回密码','sid='+sid, local&&local.id);
          return {ok:true};
        }catch(e){
          if(e && e.status) return {ok:false,msg:e.message||'找回密码失败'};
          /* 网络异常：走本地降级 */
        }
      }
      /* 降级模式：本地校验学号+手机号匹配后重置 */
      const local = T('users').find(x=>x.sid===sid);
      if(!local) return {ok:false,msg:'该学号未注册'};
      if(!local.password) return {ok:false,msg:'该账号无本地凭证，请联网后找回密码'};
      if(local.phone!==phone) return {ok:false,msg:'学号与手机号不匹配'};
      Store.update('users', local.id, { password: newPassword });
      Store.audit('找回密码','sid='+sid, local.id);
      return {ok:true};
    },
    current(){
      /* 一律以本地库记录为准：先按会话快照 id、再按本地 session 定位用户；快照仅作兜底，避免旧资料覆盖本地最新数据 */
      let local=null;
      if(window.Sess && Sess.user && Sess.user.id) local=Store.find('users', Sess.user.id);
      if(!local){ const id=Store.getSession(); local=id?Store.find('users',id):null; }
      const u = local || (window.Sess && Sess.user) || null;
      if(u){ if(!Array.isArray(u.follows)) u.follows=[]; if(!Array.isArray(u.fans)) u.fans=[]; if(typeof u.credit!=='number') u.credit=80;
        if(u.verified) u.realNameStatus='已通过'; else if(!u.realNameStatus) u.realNameStatus='未提交';
        if(u.realNameStatus==='已通过') u.verified=true; }
      return u;
    },
    _upsert: upsertUser
  };

  /* ============ User ============ */
  const User = {
    get(id){ return Store.find('users',id); },
    /* 修改资料：在线走专用接口；离线保持本地写入 */
    async update(id, patch){
      const u=Store.find('users',id); if(!u) return {ok:false,msg:'用户不存在'};
      if(AUTH_ONLINE() && window.Sess && Sess.user && Sess.user.id===id){
        try{
          const data=await API.updateMyProfile(patch);
          const local={};
          ['name','sid','class','phone','college','bio','avatar','nickname'].forEach(k=>{ if(patch[k]!==undefined) local[k]=patch[k]; });
          Store.update('users',id,local);
          Store.audit('修改资料','',id);
          return {ok:true, ignored:(data&&data.ignored)||[], profile:data&&data.profile};
        }catch(e){
          return {ok:false,msg:(e&&e.message)||'保存失败，请稍后重试'};
        }
      }
      const updated=Store.update('users',id,patch);
      Store.audit('修改资料','',id);
      return {ok:true,user:updated};
    },
    verify(id){ const u=Store.update('users',id,{verified:true}); Store.audit('实名认证','用户 '+id,id); return u; },
    wallet(userId){ let w=T('wallets').find(x=>x.userId===userId); if(!w){ w={id:U.uid('w'),userId,balance:0,frozen:0,createdAt:Date.now()}; Store.insert('wallets',w); } if(w.frozen==null) w.frozen=0; return w; },
    follow(from, to){
      if(from===to) return {ok:false,msg:'不能关注自己'};
      const gu=canWrite(from,false); if(!gu.ok) return gu;
      const fu=Store.find('users',from), tu=Store.find('users',to);
      if(!fu||!tu) return {ok:false,msg:'用户不存在'};
      if(fu.follows.includes(to)) return {ok:false,msg:'已关注'};
      fu.follows.push(to); tu.fans.push(from);
      const rec=Store.insert('follows',{id:U.uid('f'),from,to,ts:Date.now()});
      Store.save(); notify(to,'关注',fu.name+' 关注了你','user',from);
      if(window.API&&API.isOnline()) API.restCreate('follows',{followerId:from,followeeId:to})
        .then(function(row){ /* 回写云端 id：否则下次同步认不出这条本地记录，会再插一条重复关系 */
          if(row&&row.id&&rec) Store.update('follows', rec.id, {cloudId:row.id});
        })
        .catch(e=>console.warn('[follow]云端失败',e&&e.message));
      return {ok:true};
    },
    unfollow(from,to){
      const fu=Store.find('users',from), tu=Store.find('users',to);
      if(!fu||!tu) return {ok:false};
      fu.follows = fu.follows.filter(x=>x!==to); tu.fans = tu.fans.filter(x=>x!==from);
      const rec = Store.all('follows').find(f=>f.from===from&&f.to===to); if(rec) Store.remove('follows', rec.id);
      if(window.API&&API.isOnline()){
        /* 后端 DELETE 只按 id 删除（follower_id/followee_id 过滤会被判为「缺少 id」400），
         * 因此先定位云端这条关系的 id 再删，否则换设备后仍显示「已关注/互相关注」 */
        const cloudId = rec && rec.cloudId;
        const delById = function(id){
          if(!id) return;
          API.restDelete('follows',{id:'eq.'+id}).catch(e=>console.warn('[unfollow]云端失败',e&&e.message));
        };
        if(cloudId) delById(cloudId);
        else API.rest('follows',{select:'id',filters:{follower_id:'eq.'+from,followee_id:'eq.'+to},limit:1,noCache:true})
          .then(function(rows){ const r=Array.isArray(rows)?rows[0]:rows; delById(r&&r.id); })
          .catch(e=>console.warn('[unfollow]云端定位失败',e&&e.message));
      }
      Store.save(); return {ok:true};
    },
    /* 我（当前登录用户）与目标用户的关系：none / following / followedBy / mutual / self
     * 唯一判定入口：用户名卡片、个人主页、关注/粉丝列表的文案与样式都由此派生，避免各处各自判断再次分叉。
     * 判定依据是本地已同步的关注关系（users.follows = 他关注的人，users.fans = 关注他的人），
     * 由 syncUserData 按 follows 表重建；数据缺失时保守返回 following，绝不默认互关。 */
    relation(uid){
      const me = Auth.current();
      if(!me||!uid) return 'none';
      if(me.id===uid) return 'self';
      const tu = Store.find('users',''+uid);
      const mine = Array.isArray(me.follows) && me.follows.indexOf(uid)>=0;
      const back = !!(tu && Array.isArray(tu.follows) && tu.follows.indexOf(me.id)>=0);
      if(mine) return back ? 'mutual' : 'following';
      /* 他关注我、我还没关注他 → 回关 */
      return back ? 'followedBy' : 'none';
    },
    /* 关系 → 按钮文案（互相关注/已关注/回关/关注） */
    relationText(rel){
      if(rel==='mutual') return '互相关注';
      if(rel==='following') return '已关注';
      if(rel==='followedBy') return '回关';
      return '关注';
    },
    /* 是否已关注某个学院（学院关注单独存 collegeFollows，不混进用户关注列表） */
    isFollowingCollege(userId, collegeId){
      if(!userId||!collegeId) return false;
      return Store.all('collegeFollows').some(r=>r && r.userId===userId && r.collegeId===collegeId);
    },
    /* 关注/取消关注学院：本地即时生效；在线时写 college_follows 表，刷新与换设备都能保持 */
    async toggleCollegeFollow(userId, collegeId){
      const gu=canWrite(userId,false); if(!gu.ok) return gu;
      if(!Store.find('colleges',collegeId)) return {ok:false,msg:'学院不存在'};
      const online = !!(window.API && API.isOnline());
      const rec = Store.all('collegeFollows').find(r=>r && r.userId===userId && r.collegeId===collegeId);
      if(rec){
        Store.remove('collegeFollows', rec.id);
        if(online && rec.cloudId){
          try{ await API.restDelete('college_follows',{id:rec.cloudId}); }
          catch(e){
            Store.insert('collegeFollows', rec);
            return {ok:false,msg:'取消关注失败：'+((e&&e.message)||'网络异常，请稍后重试')};
          }
        }
        Store.audit('取消关注学院','college='+collegeId,userId);
        return {ok:true, following:false, offline:!online};
      }
      const local={id:U.uid('cf'),userId,collegeId,ts:Date.now()};
      Store.insert('collegeFollows', local);
      if(online){
        try{
          const row=await API.restCreate('college_follows',{userId,collegeId});
          if(row&&row.id) Store.update('collegeFollows',local.id,{cloudId:row.id});
        }catch(e){
          if(e && e.status===409){
            /* 云端已有该关注关系（其他设备已关注）：补齐 cloudId，按已关注处理 */
            try{
              const rows=await API.rest('college_follows',{select:'id,college_id',filters:{user_id:'eq.'+userId,college_id:'eq.'+collegeId},noCache:true});
              const r0=Array.isArray(rows)?rows[0]:null;
              if(r0&&r0.id) Store.update('collegeFollows',local.id,{cloudId:r0.id});
            }catch(e2){ /* 查询失败不影响本地状态 */ }
          }else{
            Store.remove('collegeFollows',local.id);
            return {ok:false,msg:'关注失败：'+((e&&e.message)||'网络异常，请稍后重试')};
          }
        }
      }
      Store.audit('关注学院','college='+collegeId,userId);
      return {ok:true, following:true, offline:!online};
    },
    /* 统一切换关注：to 为 'col_<学院id>' 时切换学院关注，否则切换用户关注 */
    toggleFollow(from, to){
      if(typeof to!=='string' || !to) return {ok:false,msg:'缺少关注对象'};
      if(to.indexOf('col_')===0) return User.toggleCollegeFollow(from, to.slice(4));
      const gu=canWrite(from,false); if(!gu.ok) return gu;
      const fu=Store.find('users',from);
      if(!Store.find('users',to)) return {ok:false,msg:'用户不存在'};
      if((fu.follows||[]).includes(to)){ User.unfollow(from,to); return {ok:true,following:false}; }
      const r=User.follow(from,to);
      if(r&&r.ok===false) return r;
      return {ok:true,following:true};
    },
    reviews(userId){ return T('reviews').filter(r=>r.to===userId); },
    credit(userId){ return Store.find('users',userId)?.credit||0; },
    /* 字段白名单：对外展示只返回公开字段，不含实名字段 */
    getPublic(id){
      const u=Store.find('users',id); if(!u) return null;
      return { id:u.id, nickname:u.nickname||u.name, name:u.nickname||u.name, avatar:u.avatar,
        sid:u.sid, class:u.class, college:u.college, bio:u.bio||'',
        credit:u.credit, verified:!!(u.verified||u.realNameStatus==='已通过'),
        realNameStatus:u.realNameStatus, follows:u.follows||[], fans:u.fans||[],
        isAdmin:!!u.isAdmin, banned:!!u.banned, createdAt:u.createdAt };
    },
    /* 修改昵称：2-20字符，7天频率限制 */
    async updateNickname(userId, nickname){
      const u=Store.find('users',userId); if(!u) return {ok:false,msg:'用户不存在'};
      nickname=(nickname||'').trim();
      if(nickname.length<2||nickname.length>20) return {ok:false,msg:'昵称需2-20个字符'};
      if(!nickname.replace(/\s/g,'')) return {ok:false,msg:'昵称不能为空白'};
      const limitDays=7;
      if(u.nicknameUpdatedAt && Date.now()-u.nicknameUpdatedAt < limitDays*86400000){
        const days=Math.ceil((limitDays*86400000-(Date.now()-u.nicknameUpdatedAt))/86400000);
        return {ok:false,msg:'昵称每'+limitDays+'天可修改一次，还需等待'+days+'天'};
      }
      if(AUTH_ONLINE() && window.Sess && Sess.user && Sess.user.id===userId){
        try{ await API.updateMyProfile({nickname}); }
        catch(e){ return {ok:false,msg:(e&&e.message)||'昵称保存失败'}; }
      }
      Store.update('users',userId,{nickname,nicknameUpdatedAt:Date.now()});
      Store.audit('修改昵称',nickname,userId);
      return {ok:true};
    },
    /* 提交实名信息：证件类型+证件号，状态→待审核 */
    async submitRealName(userId, info){
      const u=Store.find('users',userId); if(!u) return {ok:false,msg:'用户不存在'};
      if(!info || !info.idCardType || !info.idCardNo) return {ok:false,msg:'请填写证件类型和证件号'};
      if(u.verified || u.realNameStatus==='已通过') return {ok:false,msg:'已通过实名认证，无需重复提交'};
      /* 在线模式：走后端接口，失败时透出后端 message */
      if(AUTH_ONLINE()){
        try{
          const data = await API.request({
            path:'/api/users/me/realname', method:'POST',
            body:{ idCardType:info.idCardType, idCardNo:info.idCardNo }
          });
          if(data && data.alreadyPending){
            /* 幂等：后端已处于待审核，不改提交时间 */
            Store.update('users',userId,{ realNameStatus:'待审核' });
            return {ok:true};
          }
          const submitAt = data && data.realNameSubmitAt ? new Date(data.realNameSubmitAt).getTime() : Date.now();
          Store.update('users',userId,{
            idCardType:info.idCardType, idCardNo:'',
            idCardNoMasked:(data && data.idCardNoMasked) || U.maskIdCard(info.idCardNo),
            realNameStatus:'待审核', realNameSubmitAt:submitAt, realNameRejectReason:''
          });
          Store.audit('提交实名','用户 '+userId+' 提交实名认证',userId);
          return {ok:true};
        }catch(e){
          return {ok:false,msg:(e&&e.message)||'提交失败，请稍后重试'};
        }
      }
      Store.update('users',userId,{
        idCardType:info.idCardType, idCardNo:'',
        idCardNoMasked:U.maskIdCard(info.idCardNo),
        realNameStatus:'待审核', realNameSubmitAt:Date.now(), realNameRejectReason:''
      });
      Store.audit('提交实名','用户 '+userId+' 提交实名认证',userId);
      return {ok:true};
    }
  };

  /* ============ Post ============ */
  /* 标签归一化：库里既有带 # 的数据（本地种子/本地发帖），也有不带 # 的数据（云端回传），
   * 两边都去掉开头的 # 再比较，任意一侧写法变化都不会再匹配不到 */
  function normTag(t){ return String(t==null?'':t).trim().replace(/^#+/,''); }
  const Post = {
    list(filter){ let arr=T('posts'); if(filter){
      if(filter.tag){ const nt=normTag(filter.tag); arr=arr.filter(p=>(p.tags||[]).some(t=>normTag(t)===nt)); }
      if(filter.college){ const c=filter.college; arr=arr.filter(p=> c==='general' ? !p.college : p.college===c); }
      if(filter.notice) arr=arr.filter(p=>p.isNotice);
      if(filter.author) arr=arr.filter(p=>p.authorId===filter.author);
      if(filter.kw){ const k=filter.kw.toLowerCase(); arr=arr.filter(p=>p.title.toLowerCase().includes(k)||p.content.toLowerCase().includes(k)); }
    } return arr; },
    get(id){ const p=Store.find('posts',id); if(p){ p.author=Store.find('users',p.authorId); } return p; },
    create(data){
      const cw=canWrite(data.authorId,true); if(!cw.ok) return cw;
      const cp=checkPublish(data.authorId); if(!cp.ok) return cp;
      const notice = !!(cw.user && cw.user.isAdmin) && !!data.isNotice;
      const p={ id:U.uid('p'), authorId:data.authorId, title:data.title, content:data.content, tags:data.tags||[],
        college:data.college||null, isNotice:notice, anonymous:!!data.anonymous, images:data.images||[],
        likes:[], collects:[], commentCount:0, reportCount:0, createdAt:now(), updatedAt:now(),
        noticeMeta: notice ? { eventTime: data.eventTime||now()+3*86400000, location: data.location||'', sponsor: data.college||null, cover: data.cover||'', pinned: !!data.pinned } : null };
      Store.insert('posts',p); Store.audit('发帖'+(p.anonymous?'(匿名)':''),p.title,data.authorId);
      /* 在线模式：异步推云端（fire-and-forget，不阻塞用户）
       * pendingSync 标记本轮云端回包未到，syncFromCloud 会跳过同内容的云端副本，避免插入重复帖 */
      if(window.API && API.isOnline()){
        p.pendingSync=true; p.pendingAt=now(); Store.save();
        API.restCreate('posts', {
          authorId:data.authorId, title:data.title, content:data.content,
          tags:data.tags||[], collegeId:data.college||null, images:data.images||[],
          anonymous:!!data.anonymous, isNotice:!!data.isNotice, status:'active'
        }).then(remote=>{ const patch={pendingSync:false,pendingAt:0}; if(remote&&remote.id) patch.cloudId=remote.id;
          Store.update('posts', p.id, patch); Store.save(); })
          .catch(e=>{ Store.update('posts', p.id, {pendingSync:false, pendingAt:0}); Store.save();
            toastSyncError('Post.create', e, '发帖', '帖子已发布，但仅保存在本机'); });
      }
      return p;
    },
    update(id, patch){ patch.updatedAt=Date.now(); return Store.update('posts',id,patch); },
    /* 作者编辑帖子：标题/正文/标签/图片；在线由后端校验作者与 24 小时窗口，离线按本机时间兜底 */
    async edit(id, patch, actorId){
      const p=Store.find('posts',id); if(!p) return {ok:false,msg:'帖子不存在或已删除'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(p.authorId!==actor) return {ok:false,msg:'只有作者本人可以编辑该帖子'};
      const next={
        title:String(patch&&patch.title!=null?patch.title:p.title||'').trim(),
        content:String(patch&&patch.content!=null?patch.content:p.content||'').trim(),
        tags:Array.isArray(patch&&patch.tags)?patch.tags:(p.tags||[]),
        images:Array.isArray(patch&&patch.images)?patch.images:(p.images||[])
      };
      if(!next.title||next.title.length>100) return {ok:false,msg:'标题需为 1–100 字'};
      if(!next.content||next.content.length>5000) return {ok:false,msg:'正文需为 1–5000 字'};
      const online=!!(p.cloudId && window.API && API.isOnline());
      if(online){
        try{ await API.updatePost(p.cloudId, next); }
        catch(e){ return {ok:false,msg:(e&&e.message)||'保存失败，请稍后重试',code:e&&e.code,status:e&&e.status}; }
      } else if(!within24h(p.createdAt)){
        return {ok:false,msg:'超过 24 小时，不能再编辑'};
      }
      Store.update('posts',id,Object.assign({},next,{updatedAt:now()})); Store.save();
      return {ok:true};
    },
    /* 作者随时可删除；云端走软删除接口，避免旧通用 DELETE 的硬删除与越权 */
    async remove(id, opts){
      const p=Store.find('posts',id); if(!p) return {ok:false,msg:'帖子不存在或已删除'};
      const authorId=p.authorId; const byAdmin=!!(opts&&opts.byAdmin);
      if(!byAdmin){
        const actor=(opts&&opts.actor)||Store.getSession();
        if(!actor) return {ok:false,msg:'请先登录'};
        if(p.authorId!==actor) return {ok:false,msg:'只有作者本人可以删除该帖子'};
      }
      if(p.cloudId && window.API && API.isOnline()){
        try{
          if(byAdmin){
            await API.request({ path:'/api/admin/posts/'+encodeURIComponent(p.cloudId), method:'DELETE' })
              .catch(e=>console.warn('[Post.remove] 管理员云端删帖失败', e&&e.message));
          } else {
            await API.deletePost(p.cloudId);
          }
        }catch(e){
          console.warn('[Post.remove] 作者云端删帖失败', e&&e.message);
          return {ok:false,msg:(e&&e.message)||'删除失败，请稍后重试',code:e&&e.code,status:e&&e.status};
        }
      }
      Store.remove('posts',id); Store.where('comments',c=>c.postId===id).forEach(c=>Store.remove('comments',c.id));
      Store.save(); Store.audit(byAdmin?'管理员删帖':'作者自删帖','',Store.getSession());
      /* 仅管理员删除才扣 POST_DELETED；作者自删、级联清理不扣分（幂等，按帖子id） */
      if(byAdmin && authorId && window.S && S.Credit) S.Credit.apply(authorId, 'POST_DELETED', id, '帖子被管理员删除：'+(p.title||''), 'system');
      return {ok:true};
    },
    like(postId, userId){
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      const p=Store.find('posts',postId); if(!p) return {ok:false};
      const rec=Store.all('likes').find(l=>l.targetType==='post'&&l.targetId===postId&&l.userId===userId);
      if(p.likes.includes(userId)){ p.likes=p.likes.filter(x=>x!==userId); if(rec) Store.remove('likes',rec.id);
        if(window.API&&API.isOnline()&&rec&&rec.cloudId) API.restDelete('likes',{id:rec.cloudId}).catch(e=>console.warn('[like]取消云端失败',e&&e.message));
      }
      else { p.likes.push(userId);
        const like={id:U.uid('l'),targetType:'post',targetId:postId,userId,ts:Date.now()};
        Store.insert('likes',like);
        notify(p.authorId,'点赞',User.get(userId)?.name+' 赞了你的帖子《'+p.title+'》','post',postId);
        if(window.API&&API.isOnline()&&p.cloudId) API.restCreate('likes',{userId,targetType:'post',targetId:p.cloudId})
          .then(remote=>{ if(remote&&remote.id){ Store.update('likes',like.id,{cloudId:remote.id}); Store.save(); } })
          .catch(e=>console.warn('[like]云端失败',e&&e.message));
      }
      Store.save(); return {ok:true};
    },
    collect(postId, userId){
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      const p=Store.find('posts',postId); if(!p) return {ok:false};
      if(p.collects.includes(userId)){
        p.collects=p.collects.filter(x=>x!==userId);
        const rec=Store.all('collections').find(c=>c.targetType==='post'&&c.targetId===postId&&c.userId===userId);
        if(rec) Store.remove('collections',rec.id);
        if(window.API&&API.isOnline()&&p.cloudId){
          if(rec&&rec.cloudId) API.restDelete('collections',{id:'eq.'+rec.cloudId}).catch(e=>console.warn('[collect]取消云端失败',e&&e.message));
          else API.restDelete('collections',{user_id:'eq.'+userId,target_type:'eq.post',target_id:'eq.'+p.cloudId}).catch(e=>console.warn('[collect]取消云端失败',e&&e.message));
        }
      }
      else {
        p.collects.push(userId);
        const rec=Store.insert('collections',{id:U.uid('col'),userId,targetType:'post',targetId:postId,ts:Date.now()});
        if(window.API&&API.isOnline()&&p.cloudId){
          API.restCreate('collections',{userId,targetType:'post',targetId:p.cloudId})
            .then(remote=>{ if(remote&&remote.id&&rec){ Store.update('collections',rec.id,{cloudId:remote.id}); Store.save(); } })
            .catch(e=>console.warn('[collect]云端失败',e&&e.message));
        }
      }
      Store.save(); return {ok:true};
    },
    report(postId, userId, reason){
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      const rec=Store.insert('reports',{id:U.uid('rp'),reporterId:userId,targetType:'post',targetId:postId,reason,status:'待处理',verifyStatus:'待审核',ts:Date.now()});
      const p=Store.find('posts',postId); if(p){ p.reportCount=(p.reportCount||0)+1; Store.save(); }
      if(window.API&&API.isOnline()&&p&&p.cloudId){
        API.restCreate('reports',{reporterId:userId,targetType:'post',targetId:p.cloudId,reason,status:'待处理'})
          .then(remote=>{ if(remote&&remote.id&&rec){ Store.update('reports',rec.id,{cloudId:remote.id}); Store.save(); } })
          .catch(e=>console.warn('[report]云端失败',e&&e.message));
      }
      return {ok:true};
    }
  };

  /* ============ Comment ============ */  const Comment = {
    list(postId){ return T('comments').filter(c=>c.postId===postId).sort((a,b)=>(a.createdAt||a.ts)-(b.createdAt||b.ts)); },
    create(data){
      const cw=canWrite(data.authorId,true); if(!cw.ok) return cw;
      const c={ id:U.uid('c'), postId:data.postId, authorId:data.authorId, content:data.content, parentId:data.parentId||null, likes:[], createdAt:Date.now(), updatedAt:Date.now(), ts:Date.now() };
      Store.insert('comments',c); const p=Store.find('posts',data.postId); if(p){ p.commentCount=(p.commentCount||0)+1; Store.save(); }
      if(data.parentId){ const pc=Store.find('comments',data.parentId); if(pc) notify(pc.authorId,'回复',User.get(data.authorId)?.name+' 回复了你的评论','post',data.postId); }
      else if(p) notify(p.authorId,'评论',User.get(data.authorId)?.name+' 评论了你的帖子《'+p.title+'》','post',data.postId);
      /* 在线模式：异步推云端（父评论需映射为云端 id，否则后端 UUID 校验失败） */
      if(window.API && API.isOnline() && p && p.cloudId){
        var cloudParentId=null;
        if(data.parentId){ var pc=Store.find('comments', data.parentId); cloudParentId=(pc && pc.cloudId) || null; }
        c.pendingSync=true; c.pendingAt=Date.now(); Store.save();
        API.restCreate('comments', { postId:p.cloudId, authorId:data.authorId, content:data.content, parentId:cloudParentId, status:'active' })
          .then(remote=>{ const patch={pendingSync:false,pendingAt:0}; if(remote&&remote.id) patch.cloudId=remote.id;
            Store.update('comments', c.id, patch); Store.save(); })
          .catch(e=>{ Store.update('comments', c.id, {pendingSync:false, pendingAt:0}); Store.save();
            toastSyncError('Comment.create', e, '评论', '评论已发表，但仅保存在本机'); });
      }
      return c;
    },
    like(commentId, userId){ const c=Store.find('comments',commentId); if(!c) return;
      if(c.likes.includes(userId)) c.likes=c.likes.filter(x=>x!==userId); else c.likes.push(userId); Store.save(); },
    remove(id){ const c=Store.find('comments',id); if(!c) return; Store.remove('comments',id);
      const p=Store.find('posts',c.postId); if(p){ p.commentCount=Math.max(0,(p.commentCount||0)-1); Store.save(); } }
  };

  /* ============ Commission ============ */
  const Comm = {
    CATS:['代取快递','代买代购','学习辅导','资料分享','跑腿办事','其他'],
    STATUS:['待接单','已接单','进行中','待验收','已完成','已取消','已过期'],
    list(filter){ let arr=T('commissions'); if(filter){
      if(filter.cat) arr=arr.filter(c=>c.category===filter.cat);
      if(filter.status) arr=arr.filter(c=>c.status===filter.status);
      if(filter.publisher) arr=arr.filter(c=>c.publisherId===filter.publisher);
      if(filter.acceptedBy) arr=arr.filter(c=>c.acceptedBy===filter.acceptedBy);
      if(filter.kw){ const k=filter.kw.toLowerCase(); arr=arr.filter(c=>c.title.toLowerCase().includes(k)||c.desc.toLowerCase().includes(k)); }
      if(filter.minPrice!=null) arr=arr.filter(c=>c.price>=filter.minPrice);
      if(filter.maxPrice!=null) arr=arr.filter(c=>c.price<=filter.maxPrice);
    } return arr; },
    get(id){ const c=Store.find('commissions',id); if(c){ c.publisher=Store.find('users',c.publisherId); c.accepter=c.acceptedBy?Store.find('users',c.acceptedBy):null; } return c; },
    create(data){
      const cw=canWrite(data.publisherId,true); if(!cw.ok) return cw;
      const cp=checkPublish(data.publisherId); if(!cp.ok) return cp;
      const price=Number(data.price);
      if(!isFinite(price) || !(price>0) || price>10000) return {ok:false,msg:'委托金额需为 0–10000 之间的正数'};
      const c={ id:U.uid('m'), publisherId:data.publisherId, title:data.title, desc:data.desc, category:data.category,
        price:price, deadline:data.deadline, location:data.location, bargainable:!!data.bargainable,
        pickupArea:data.pickupArea||'', pickupDetail:data.pickupDetail||'',
        dropoffArea:data.dropoffArea||'', dropoffDetail:data.dropoffDetail||'', urgent:!!data.urgent,
        sourcePostId:data.sourcePostId||'',
        status:'待接单', acceptedBy:null, orderNo:genOrderNo('CM'), frozen:false, frozenAmount:0,
        images:data.images||[], timeline:[{status:'待接单',ts:now()}],
        collectCount:0, collectors:[], createdAt:now(), updatedAt:now() };
      Store.insert('commissions',c); Store.audit('发布委托',c.title,data.publisherId);
      /* 在线模式：异步推云端 */
      if(window.API && API.isOnline()){
        var cloudPayload = { publisherId:data.publisherId, title:data.title, description:data.desc, category:data.category,
          price:price, deadline:new Date(data.deadline).toISOString(), location:data.location||'', orderNo:c.orderNo, status:'待接单',
          pickupArea:c.pickupArea, pickupDetail:c.pickupDetail, dropoffArea:c.dropoffArea, dropoffDetail:c.dropoffDetail, urgent:c.urgent,
          images:c.images||[] };
        /* 只有「帖子转委托」才带来源帖子字段，避免未执行迁移时普通发布受影响 */
        if(data.sourcePostCloudId) cloudPayload.sourcePostId = data.sourcePostCloudId;
        API.restCreate('commissions', cloudPayload)
          .then(remote=>{ if(remote&&remote.id){ Store.update('commissions', c.id, {cloudId:remote.id}); Store.save(); } })
          .catch(e=>toastSyncError('Comm.create', e, '发布', '委托已发布，但仅保存在本机'));
      }
      return {ok:true, comm:c};
    },
    /* 委托人编辑委托：仅「待接单」且发布 24 小时内；被接单后后端同样会拒绝 */
    async edit(id, patch, actorId){
      const c=Store.find('commissions',id); if(!c) return {ok:false,msg:'委托不存在或已删除'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(c.publisherId!==actor) return {ok:false,msg:'只有委托人可以编辑该委托'};
      if(c.status!=='待接单') return {ok:false,msg:'该委托已被接单或已结束，不能再编辑'};
      const has=function(k){ return !!(patch && Object.prototype.hasOwnProperty.call(patch,k)); };
      const next={
        title:String(has('title')?patch.title:c.title||'').trim(),
        desc:String((has('desc')?patch.desc:(has('description')?patch.description:c.desc))||'').trim(),
        category:String(has('category')?patch.category:c.category||'').trim(),
        price:Number(has('price')?patch.price:c.price),
        deadline:has('deadline')?Number(patch.deadline):Number(c.deadline)||0,
        urgent:has('urgent')?!!patch.urgent:!!c.urgent,
        pickupArea:has('pickupArea')?patch.pickupArea:(c.pickupArea||''),
        pickupDetail:has('pickupDetail')?patch.pickupDetail:(c.pickupDetail||''),
        dropoffArea:has('dropoffArea')?patch.dropoffArea:(c.dropoffArea||''),
        dropoffDetail:has('dropoffDetail')?patch.dropoffDetail:(c.dropoffDetail||''),
        images:Array.isArray(patch&&patch.images)?patch.images:(c.images||[])
      };
      if(!next.title||next.title.length>100) return {ok:false,msg:'标题需为 1–100 字'};
      if(!next.desc||next.desc.length>2000) return {ok:false,msg:'详细描述需为 1–2000 字'};
      if(!isFinite(next.price)||!(next.price>0)||next.price>10000) return {ok:false,msg:'委托金额需为 0–10000 之间的正数'};
      if(!isFinite(next.deadline)||next.deadline<=Date.now()) return {ok:false,msg:'截止时间需晚于当前时间'};
      if(has('pickupArea')&&!next.pickupArea) return {ok:false,msg:'请选择取件区域'};
      if(has('dropoffArea')&&!next.dropoffArea) return {ok:false,msg:'请选择送达区域'};
      const shortArea=function(code){ return (window.Campus&&Campus.shortArea)?Campus.shortArea(code):String(code||''); };
      if(next.pickupArea||next.dropoffArea){
        next.location='取件：'+shortArea(next.pickupArea)+(next.pickupDetail?'（'+next.pickupDetail+'）':'')
          +' → 送达：'+shortArea(next.dropoffArea)+(next.dropoffDetail?'（'+next.dropoffDetail+'）':'');
      } else {
        next.location=c.location||'';
      }
      const online=!!(c.cloudId && window.API && API.isOnline());
      if(online){
        try{
          await API.updateCommission(c.cloudId, {
            title:next.title, description:next.desc, category:next.category, price:next.price,
            deadline:new Date(next.deadline).toISOString(), urgent:next.urgent,
            pickupArea:next.pickupArea, pickupDetail:next.pickupDetail,
            dropoffArea:next.dropoffArea, dropoffDetail:next.dropoffDetail
          });
        }catch(e){ return {ok:false,msg:(e&&e.message)||'保存失败，请稍后重试',code:e&&e.code,status:e&&e.status}; }
      } else if(!within24h(c.createdAt)){
        return {ok:false,msg:'超过 24 小时，不能再编辑'};
      }
      Store.update('commissions',id,Object.assign({},next,{updatedAt:now()})); Store.save();
      return {ok:true};
    },
    /* 删除委托：仅「待接单」时允许，云端硬删除并级联关闭接单申请；本地同步清理关联记录 */
    async remove(id, actorId){
      const c=Store.find('commissions',id); if(!c) return {ok:false,msg:'委托不存在或已删除'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(c.publisherId!==actor) return {ok:false,msg:'只有委托人可以删除该委托'};
      if(c.status!=='待接单') return {ok:false,msg:'该委托已被接单，不能删除'};
      if(c.cloudId && window.API && API.isOnline()){
        try{ await API.deleteCommission(c.cloudId); }
        catch(e){ return {ok:false,msg:(e&&e.message)||'删除失败，请稍后重试',code:e&&e.code,status:e&&e.status}; }
      }
      Store.remove('commissions',id);
      ['bids','messages','commSubmissions','commCancelRequests','commArbitrations'].forEach(function(t){
        Store.where(t,x=>x.commissionId===id).forEach(x=>Store.remove(t,x.id));
      });
      Store.where('collections',x=>x.targetType==='commission'&&x.targetId===id).forEach(x=>Store.remove('collections',x.id));
      Store.save(); Store.audit('删除委托',c.title||'',actor);
      return {ok:true};
    },
    bid(commId, userId, quote, note){
      const cw=canWrite(userId,true); if(!cw.ok) return cw;
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      if(c.publisherId===userId) return {ok:false,msg:'不能接自己发布的单'};
      if(c.status!=='待接单') return {ok:false,msg:'该订单已被接单或不可接单'};
      const q=Number(quote);
      if(!isFinite(q) || !(q>0) || q>c.price*3) return {ok:false,msg:'报价需为大于 0 且不超过发布价 3 倍的数字'};
      if(T('bids').some(b=>b.commissionId===commId&&b.userId===userId&&b.status!=='未选中')) return {ok:false,msg:'你已提交过接单申请'};
      /* 撤回/未被选中后重新申请：复用同一条记录，云端 bids 有(commission_id,user_id)唯一约束 */
      const prev=T('bids').find(b=>b.commissionId===commId&&b.userId===userId&&b.status==='未选中');
      if(prev){
        Store.update('bids',prev.id,{quote:q,note:note||'',ts:Date.now(),status:'待选'});
        notify(c.publisherId,'接单申请',User.get(userId)?.name+' 重新申请接单《'+c.title+'》','commission',commId);
        if(window.API&&API.isOnline()){
          const p = prev.cloudId ? API.reapplyBid(prev.cloudId, q, note||'') : null;
          if(p) p.catch(e=>toastSyncError('Comm.bid.reapply', e, '重新提交接单申请', '已在本机重新提交，但云端尚未同步'));
          else if(c.cloudId){
            API.restCreate('bids',{commissionId:c.cloudId,userId,quote:q,note:note||'',status:'待选'})
              .then(remote=>{ if(remote&&remote.id) Store.update('bids',prev.id,{cloudId:remote.id}); })
              .catch(e=>toastSyncError('Comm.bid', e, '提交接单申请', '已在本机提交，但云端尚未同步'));
          }
        }
        return {ok:true};
      }
      const b=Store.insert('bids',{id:U.uid('b'),commissionId:commId,userId,quote:q,note:note||'',ts:Date.now(),status:'待选'});
      notify(c.publisherId,'接单申请',User.get(userId)?.name+' 申请接单《'+c.title+'》','commission',commId);
      if(window.API&&API.isOnline()&&c.cloudId){
        API.restCreate('bids',{commissionId:c.cloudId,userId,quote:q,note:note||'',status:'待选'})
          .then(remote=>{ if(remote&&remote.id){ const rec=Store.all('bids').find(x=>x.id===b.id); if(rec) Store.update('bids',rec.id,{cloudId:remote.id}); Store.save(); } })
          .catch(e=>console.warn('[bid]云端失败',e&&e.message));
      }
      return {ok:true};
    },
    bids(commId){ return T('bids').filter(b=>b.commissionId===commId); },
    /* 撤回自己的接单申请：仅「待选」且委托仍「待接单」时可撤，不影响其他人的申请
     * 云端 bids.status 枚举只有 待选/选中/未选中，撤回统一落为「未选中」 */
    withdrawBid(bidId, actorId){
      const b=Store.find('bids',bidId); if(!b) return {ok:false,msg:'接单申请不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(b.userId!==actor) return {ok:false,msg:'只能撤回自己的申请'};
      const c=Store.find('commissions',b.commissionId);
      if(c&&c.status!=='待接单') return {ok:false,msg:'该订单已进入下一阶段，无法撤回'};
      if(b.status!=='待选') return {ok:false,msg:'该申请已被处理，无法撤回'};
      Store.update('bids',bidId,{status:'未选中'});
      if(window.API&&API.isOnline()&&b.cloudId){
        API.withdrawBid(b.cloudId).catch(e=>toastSyncError('Comm.withdrawBid', e, '取消接单申请', '已在本机撤回，但云端尚未同步'));
      }
      return {ok:true};
    },
    /* 急单一键接单：必须联网，由服务端原子抢占；成功后把云端结果写回本地缓存 */
    async grab(commId, userId){
      const cw=canWrite(userId,true); if(!cw.ok) return cw;
      const cp=checkPublish(userId); if(!cp.ok) return cp;
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      if(!c.urgent) return {ok:false,msg:'该委托不是急单，请走接单申请流程'};
      if(c.publisherId===userId) return {ok:false,msg:'不能接自己发布的委托'};
      if(c.status!=='待接单') return {ok:false,msg:'该订单已被接走或不可接单'};
      if(!(window.API && API.isOnline())) return {ok:false,msg:'急单抢单需要联网，请检查网络后重试'};
      if(!c.cloudId) return {ok:false,msg:'该急单尚未同步到云端，请稍后刷新重试'};
      try{
        const remote=await API.grabCommission(c.cloudId);
        const patch={ acceptedBy:remote.acceptedBy||userId, status:remote.status||'已接单', updatedAt:Date.now() };
        const tl=Array.isArray(remote.timeline)&&remote.timeline.length?remote.timeline:(c.timeline||[]).concat([{status:'已接单',ts:Date.now()}]);
        patch.timeline=tl;
        if(c.frozenAmount==null){ patch.frozenAmount=Number(c.price)||0; }
        Store.update('commissions',c.id,patch); Store.save();
        return {ok:true,remote};
      }catch(e){
        const msg = e && (e.code==='INVALID_STATE' || e.status===409) ? (e.message||'手慢了，该急单已被其他同学接走')
          : (e && e.code==='NOT_VERIFIED' ? '接单前请先完成实名认证'
          : (e && e.message ? e.message : '抢单失败，请稍后重试'));
        return {ok:false,msg};
      }
    },
    acceptBid(commId, bidId, actorId){
      const c=Store.find('commissions',commId), b=Store.find('bids',bidId); if(!c||!b) return {ok:false,msg:'数据不存在'};
      const actor=actorId||Store.getSession();
      if(c.publisherId!==actor) return {ok:false,msg:'只有委托人可以选定接单人'};
      if(b.commissionId!==commId) return {ok:false,msg:'接单申请不属于该订单'};
      if(b.status!=='待选') return {ok:false,msg:'该申请已被处理'};
      if(c.status!=='待接单') return {ok:false,msg:'该订单已不可选定接单人'};
      const amt = Number(b.quote)||c.price;
      if(!(amt>0)) return {ok:false,msg:'金额异常'};
      // 冻结发布人金额（余额足够才冻结，保证演示闭环）
      const wP = User.wallet(c.publisherId);
      if(wP.balance>=amt){ wP.balance-=amt; wP.frozen=(wP.frozen||0)+amt; c.frozen=true; c.frozenAmount=amt; }
      else { c.frozen=false; c.frozenAmount=amt; }
      /* 选定即进入「进行中」：双方收到通知，并自动生成聊天会话（在线由服务端建，离线用私信页按对方 id 打开） */
      c.acceptedBy=b.userId; c.status='进行中'; c.timeline.push({status:'进行中',ts:now()}); c.updatedAt=now();
      Store.update('bids',bidId,{status:'选中'});
      Store.where('bids',x=>x.commissionId===commId && x.id!==bidId).forEach(o=>Store.update('bids',o.id,{status:'未选中'}));
      Store.save();
      notify(b.userId,'接单','你已被选定接单《'+c.title+'》，请在委托详情与委托人确认需求，完成后提交交付凭证','commission',commId);
      notify(c.publisherId,'订单状态','《'+c.title+'》已进入进行中，已为你们建好聊天会话，可随时沟通细节','commission',commId);
      if(window.API&&API.isOnline()&&c.cloudId){
        if(b.cloudId){
          API.commissionSelectBidder(c.cloudId, b.cloudId)
            .then(r=>{
              if(r&&r.commission&&r.commission.status) Store.update('commissions',c.id,{status:r.commission.status,acceptedBy:r.acceptedBy||b.userId,updatedAt:now()});
              if(r&&r.conversationId) Store.update('commissions',c.id,{dmConversationId:r.conversationId});
              Store.save();
            })
            .catch(e=>toastSyncError('Comm.acceptBid', e, '选定接单人', '已在本机选定，但云端尚未同步'));
        } else {
          API.restUpdate('commissions',{id:'eq.'+c.cloudId},{status:'进行中',acceptedBy:b.userId,updatedAt:new Date().toISOString()}).catch(e=>console.warn('[acceptBid]委托云端失败',e&&e.message));
        }
      }
      return {ok:true};
    },
    changeStatus(commId, status, cancelInfo, actorId){
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      const actor = actorId || Store.getSession();
      const isPub = actor && c.publisherId===actor;
      const isAcc = actor && c.acceptedBy===actor;
      if(!isPub && !isAcc) return {ok:false,msg:'无权操作该订单'};
      /* 状态机：选定接单人后自动「进行中」；「待验收」只能由接单人提交完成进入；
       * 「已完成」只能由委托人核验通过；取消需双方同意（取消申请）或未接单时直接撤销 */
      const FLOW = { '待接单':['已取消'], '已接单':['进行中','已取消'], '进行中':['已取消'], '待验收':['已完成','进行中','已取消'] };
      const ALLOW = FLOW[c.status] || [];
      if(!ALLOW.includes(status)) return {ok:false,msg:'当前状态不能变更为「'+this.statusLabel(status)+'」'};
      if(status==='已完成' && !isPub) return {ok:false,msg:'只有委托人可以确认完成'};
      if(status==='已取消' && !isPub) return {ok:false,msg:'取消需要双方同意，请发起取消申请'};
      if(status==='进行中' && c.status==='待验收' && !isPub) return {ok:false,msg:'只有委托人可以驳回交付'};
      const prevStatus=c.status;
      c.status=status; c.timeline.push({status,ts:now()}); c.updatedAt=now();
      if(status==='已完成'){
        this._settle(c);
        /* 按时完成订单：接单方信用 +2（ORDER_DONE，幂等） */
        if(c.acceptedBy && window.S && S.Credit) S.Credit.apply(c.acceptedBy, 'ORDER_DONE', c.cloudId||c.id, '委托订单按时完成：'+c.title, 'system');
      }
      if(status==='已取消'){
        this._refund(c);
        if(cancelInfo){
          c.cancelReason=cancelInfo.reason||'';
          c.cancelBy=cancelInfo.by||null;
          if(cancelInfo.reason==='个人原因' && c.cancelBy && ['已接单','进行中','待验收'].includes(prevStatus) && !c.cancelPenalized){
            const rule=Store.all('creditRules').find(r=>r.code==='TRADE_CANCEL'&&r.enabled);
            if(rule && window.S && S.Credit) S.Credit.deduct(c.cancelBy, rule.code, c.id, '交易无故取消（个人原因）', 'system');
            c.cancelPenalized=true;
          }
        }
      }
      Store.save();
      notify(c.publisherId,'订单状态','委托《'+c.title+'》状态变为 '+this.statusLabel(status),'commission',commId);
      if(c.acceptedBy) notify(c.acceptedBy,'订单状态','委托《'+c.title+'》状态变为 '+this.statusLabel(status),'commission',commId);
      if(window.API&&API.isOnline()&&c.cloudId) API.restUpdate('commissions',{id:'eq.'+c.cloudId},{status,updatedAt:new Date().toISOString()}).catch(e=>console.warn('[changeStatus]云端失败',e&&e.message));
      return {ok:true};
    },
    /* ============ 委托新流程：交付凭证 / 核验 / 取消申请 / 仲裁 ============
     * 「待验收」与「待核验」是同一状态：数据仍用「待验收」，对外统一显示「待核验」。
     * 本地即时生效（离线可用），在线时再调后端专用接口落库，云端返回后覆盖本机状态。 */
    STATUS_LABEL:{ '待验收':'待核验' },
    statusLabel(s){ return this.STATUS_LABEL[s]||s; },
    submissions(commId){ return T('commSubmissions').filter(x=>x.commissionId===commId).sort((a,b)=>(b.ts||0)-(a.ts||0)); },
    cancelRequests(commId){ return T('commCancelRequests').filter(x=>x.commissionId===commId).sort((a,b)=>(b.ts||0)-(a.ts||0)); },
    arbitrations(commId){ return T('commArbitrations').filter(x=>x.commissionId===commId).sort((a,b)=>(b.ts||0)-(a.ts||0)); },
    pendingCancel(commId){ return this.cancelRequests(commId).find(x=>x.status==='待处理')||null; },
    pendingArbitration(commId){ return this.arbitrations(commId).find(x=>x.status==='待处理')||null; },
    conversationId(commId){ const c=Store.find('commissions',commId); return (c&&c.dmConversationId)||''; },
    /* 进入与对方（委托人 ↔ 接单人）的私信会话：复用现有私信能力，不另建聊天 */
    openChat(commId, actorId){
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      const peerId=c.publisherId===actor?c.acceptedBy:c.publisherId;
      if(!peerId) return {ok:false,msg:'尚无对方账号，暂不能聊天'};
      if(!(window.API&&API.isOnline())) return {ok:false,msg:'聊天需要联网，当前为离线模式'};
      Router.go('/dm/'+peerId);
      return {ok:true};
    },
    submitComplete(commId, actorId, proofText, images){
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(c.acceptedBy!==actor) return {ok:false,msg:'只有接单人可以提交完成'};
      if(c.status!=='进行中'&&c.status!=='已接单') return {ok:false,msg:'当前状态（'+this.statusLabel(c.status)+'）不能提交完成'};
      if(this.submissions(commId).some(s=>s.status==='待核验')) return {ok:false,msg:'已提交过交付凭证，请等待委托人核验'};
      const text=String(proofText||'').trim();
      if(!text) return {ok:false,msg:'请填写交付说明'};
      const imgs=(images||[]).filter(Boolean).slice(0,3);
      const sub={id:U.uid('sub'),commissionId:commId,submitterId:actor,proofText:text,proofImages:imgs,status:'待核验',rejectReason:'',ts:now()};
      Store.insert('commSubmissions',sub);
      c.status='待验收'; c.timeline.push({status:'待验收',ts:now()}); c.updatedAt=now(); Store.save();
      notify(c.publisherId,'订单状态','接单人已提交《'+c.title+'》的交付凭证，请查看后确认完成或驳回','commission',commId);
      if(window.API&&API.isOnline()&&c.cloudId){
        API.commissionSubmitCompletion(c.cloudId,text,imgs)
          .then(r=>{
            if(r&&r.commission&&r.commission.status) Store.update('commissions',c.id,{status:r.commission.status,updatedAt:now()});
            if(r&&r.submission&&r.submission.id) Store.update('commSubmissions',sub.id,{cloudId:r.submission.id});
            Store.save();
          })
          .catch(e=>toastSyncError('Comm.submitComplete', e, '提交完成', '已在本机提交，但云端尚未同步'));
      }
      return {ok:true,sub};
    },
    reviewComplete(commId, actorId, action, reason){
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(c.publisherId!==actor) return {ok:false,msg:'只有委托人可以核验交付凭证'};
      if(c.status!=='待验收') return {ok:false,msg:'当前状态（'+this.statusLabel(c.status)+'）没有待核验的交付'};
      const sub=this.submissions(commId).find(s=>s.status==='待核验');
      if(!sub) return {ok:false,msg:'没有待核验的交付凭证'};
      const isConfirm=action==='confirm';
      const rs=String(reason||'').trim();
      if(!isConfirm&&!rs) return {ok:false,msg:'请填写不合格原因'};
      Store.update('commSubmissions',sub.id,{status:isConfirm?'已通过':'已驳回',rejectReason:isConfirm?'':rs,reviewedBy:actor,reviewedAt:now()});
      if(isConfirm){
        c.status='已完成'; c.timeline.push({status:'已完成',ts:now()}); c.updatedAt=now();
        this._settle(c);
        if(c.acceptedBy && window.S && S.Credit) S.Credit.apply(c.acceptedBy, 'ORDER_DONE', c.cloudId||c.id, '委托订单按时完成：'+c.title, 'system');
        Store.save();
        notify(c.acceptedBy,'订单状态','委托人已确认《'+c.title+'》完成，请线下收取报酬','commission',commId);
        notify(c.publisherId,'订单状态','《'+c.title+'》已完成，平台不代管资金，请线下自行转账并可为对方评价','commission',commId);
      } else {
        c.status='进行中'; c.timeline.push({status:'进行中',ts:now()}); c.updatedAt=now(); Store.save();
        notify(c.acceptedBy,'订单状态','《'+c.title+'》的交付被驳回：'+rs+'。请按要求重做后再次提交','commission',commId);
      }
      if(window.API&&API.isOnline()&&c.cloudId){
        API.commissionReviewCompletion(c.cloudId, isConfirm?'confirm':'reject', rs)
          .then(r=>{
            if(r&&r.commission&&r.commission.status) Store.update('commissions',c.id,{status:r.commission.status,updatedAt:now()});
            Store.save();
          })
          .catch(e=>toastSyncError('Comm.reviewComplete', e, isConfirm?'确认完成':'驳回交付', '已在本机处理，但云端尚未同步'));
      }
      return {ok:true};
    },
    requestCancel(commId, actorId, reason){
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(c.publisherId!==actor && c.acceptedBy!==actor) return {ok:false,msg:'只有委托双方可以申请取消'};
      if(['已完成','已取消','已过期'].indexOf(c.status)>=0) return {ok:false,msg:'当前状态（'+this.statusLabel(c.status)+'）不可申请取消'};
      if(this.pendingCancel(commId)) return {ok:false,msg:'已有待处理的取消申请，请等待对方回应'};
      const req={id:U.uid('can'),commissionId:commId,requesterId:actor,reason:String(reason||'').trim(),status:'待处理',ts:now()};
      Store.insert('commCancelRequests',req);
      const peer=c.publisherId===actor?c.acceptedBy:c.publisherId;
      if(peer) notify(peer,'订单状态',(User.get(actor)?.name||'对方')+' 申请取消《'+c.title+'》'+(req.reason?'：'+req.reason:'')+'，请处理','commission',commId);
      if(window.API&&API.isOnline()&&c.cloudId){
        API.commissionCancelRequest(c.cloudId, req.reason)
          .then(r=>{ if(r&&r.request&&r.request.id) Store.update('commCancelRequests',req.id,{cloudId:r.request.id}); Store.save(); })
          .catch(e=>toastSyncError('Comm.requestCancel', e, '申请取消', '已在本机发起，但云端尚未同步'));
      }
      return {ok:true,request:req};
    },
    respondCancel(commId, reqId, actorId, agree, note){
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      const r=Store.find('commCancelRequests',reqId); if(!r) return {ok:false,msg:'取消申请不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(c.publisherId!==actor && c.acceptedBy!==actor) return {ok:false,msg:'只有委托双方可以处理取消申请'};
      if(r.requesterId===actor) return {ok:false,msg:'不能处理自己发起的取消申请'};
      if(r.status!=='待处理') return {ok:false,msg:'该取消申请已处理'};
      Store.update('commCancelRequests',r.id,{status:agree?'已同意':'已拒绝',responderId:actor,respondNote:String(note||'').trim(),respondedAt:now()});
      if(agree){
        c.status='已取消'; c.timeline.push({status:'已取消',ts:now()}); c.updatedAt=now(); this._refund(c); Store.save();
        notify(r.requesterId,'订单状态','对方已同意取消《'+c.title+'》，订单已关闭','commission',commId);
      } else {
        notify(r.requesterId,'订单状态','对方拒绝了取消《'+c.title+'》的申请'+(note?'：'+note:'')+'，可继续沟通或申请后台仲裁','commission',commId);
      }
      if(window.API&&API.isOnline()&&c.cloudId&&r.cloudId){
        API.commissionCancelRespond(c.cloudId, r.cloudId, agree, note)
          .then(res=>{
            if(res&&res.commission&&res.commission.status) Store.update('commissions',c.id,{status:res.commission.status,updatedAt:now()});
            Store.save();
          })
          .catch(e=>toastSyncError('Comm.respondCancel', e, '处理取消申请', '已在本机处理，但云端尚未同步'));
      }
      return {ok:true};
    },
    requestArbitration(commId, actorId, reason){
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(c.publisherId!==actor && c.acceptedBy!==actor) return {ok:false,msg:'只有委托双方可以申请仲裁'};
      if(['已完成','已取消','已过期'].indexOf(c.status)>=0) return {ok:false,msg:'当前状态（'+this.statusLabel(c.status)+'）不可申请仲裁'};
      const rs=String(reason||'').trim();
      if(!rs) return {ok:false,msg:'请填写仲裁说明'};
      if(this.pendingArbitration(commId)) return {ok:false,msg:'该委托已在仲裁中，请等待管理员判定'};
      const rec={id:U.uid('arb'),commissionId:commId,applicantId:actor,reason:rs,status:'待处理',result:'',decisionNote:'',ts:now()};
      Store.insert('commArbitrations',rec);
      const peer=c.publisherId===actor?c.acceptedBy:c.publisherId;
      if(peer) notify(peer,'订单状态',(User.get(actor)?.name||'对方')+' 已申请后台仲裁《'+c.title+'》，管理员会查看聊天与凭证记录后判定','commission',commId);
      if(window.API&&API.isOnline()&&c.cloudId){
        API.commissionArbitration(c.cloudId, rs)
          .then(r=>{ if(r&&r.arbitration&&r.arbitration.id) Store.update('commArbitrations',rec.id,{cloudId:r.arbitration.id}); Store.save(); })
          .catch(e=>toastSyncError('Comm.requestArbitration', e, '申请仲裁', '已在本机提交，但云端尚未同步'));
      }
      return {ok:true,arbitration:rec};
    },
    /* 云端流程快照 → 本机缓存（详情页首屏先本地渲染，再异步用服务端结果校正） */
    applyFlow(commId, data){
      if(!data) return;
      const c=Store.find('commissions',commId);
      const localId=c?c.id:commId;
      if(data.commission && c){
        const patch={status:data.commission.status||c.status, acceptedBy:data.commission.acceptedBy||null, updatedAt:now()};
        if(data.conversationId) patch.dmConversationId=data.conversationId;
        Store.update('commissions',c.id,patch);
      }
      const upsert=(table, rows, mapper, same)=>{
        const keep=[];
        (rows||[]).forEach(row=>{
          let rec=T(table).find(x=>x.cloudId===row.id);
          if(!rec) rec=T(table).find(x=>!x.cloudId && same(x,row));
          const patch=mapper(row);
          if(rec){ Store.update(table,rec.id,Object.assign({cloudId:row.id},patch)); keep.push(rec.id); }
          else { const ins=Object.assign({id:'cloud_'+row.id,cloudId:row.id},patch); Store.insert(table,ins); keep.push(ins.id); }
        });
        T(table).filter(x=>x.commissionId===localId && x.cloudId && keep.indexOf(x.id)<0).forEach(x=>Store.remove(table,x.id));
      };
      const tsOf=v=>{ if(!v) return now(); const t=typeof v==='number'?v:Date.parse(v); return isFinite(t)?t:now(); };
      upsert('commSubmissions', data.submissions, s=>({commissionId:localId,submitterId:s.submitterId,proofText:s.proofText||'',proofImages:s.proofImages||[],status:s.status,rejectReason:s.rejectReason||'',ts:tsOf(s.createdAt)}),
        (x,s)=>x.submitterId===s.submitterId && x.proofText===(s.proofText||''));
      upsert('commCancelRequests', data.cancelRequests, r=>({commissionId:localId,requesterId:r.requesterId,reason:r.reason||'',status:r.status,respondNote:r.respondNote||'',ts:tsOf(r.createdAt)}),
        (x,r)=>x.requesterId===r.requesterId && x.reason===(r.reason||''));
      upsert('commArbitrations', data.arbitrations, r=>({commissionId:localId,applicantId:r.applicantId,reason:r.reason||'',status:r.status,result:r.result||'',decisionNote:r.decisionNote||'',ts:tsOf(r.createdAt)}),
        (x,r)=>x.applicantId===r.applicantId && x.reason===(r.reason||''));
      Store.save();
    },
    _settle(c){
      if(c.settled) return;
      if(!c.acceptedBy) return;
      const amt = c.frozenAmount || (Store.all('bids').find(b=>b.commissionId===c.id&&b.status==='选中')?.quote) || c.price;
      const wP=User.wallet(c.publisherId), wA=User.wallet(c.acceptedBy);
      if(c.frozen){ wP.frozen=Math.max(0,(wP.frozen||0)-amt); } else { wP.balance-=amt; }
      wA.balance+=amt; c.frozen=false; c.settled=true;
      Store.insert('transactions',{id:U.uid('t'),type:'委托结算',refId:c.id,from:c.publisherId,to:c.acceptedBy,amount:amt,balanceAfter:wP.balance,ts:now(),desc:'委托《'+c.title+'》完成结算',orderNo:c.orderNo||genOrderNo('CM')});
    },
    _refund(c){
      if(c.refunded) return;
      if(!c.frozen) return;
      const amt=c.frozenAmount||0; const wP=User.wallet(c.publisherId);
      wP.frozen=Math.max(0,(wP.frozen||0)-amt); wP.balance+=amt; c.frozen=false; c.refunded=true;
      Store.insert('transactions',{id:U.uid('t'),type:'委托退款',refId:c.id,from:'system',to:c.publisherId,amount:amt,balanceAfter:wP.balance,ts:now(),desc:'委托《'+c.title+'》取消退款',orderNo:c.orderNo||genOrderNo('CM')});
    },
    collect(commId, userId){ const c=Store.find('commissions',commId); if(!c) return {ok:false};
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      if(c.collectors.includes(userId)){
        c.collectors=c.collectors.filter(x=>x!==userId);
        const rec=Store.all('collections').find(x=>x.targetType==='commission'&&x.targetId===commId&&x.userId===userId); if(rec) Store.remove('collections',rec.id);
        if(window.API&&API.isOnline()&&c.cloudId){
          if(rec&&rec.cloudId) API.restDelete('collections',{id:'eq.'+rec.cloudId}).catch(e=>console.warn('[ccollect]云端失败',e&&e.message));
          else API.restDelete('collections',{user_id:'eq.'+userId,target_type:'eq.commission',target_id:'eq.'+c.cloudId}).catch(e=>console.warn('[ccollect]云端失败',e&&e.message));
        }
      }
      else {
        c.collectors.push(userId);
        const rec=Store.insert('collections',{id:U.uid('col'),userId,targetType:'commission',targetId:commId,ts:Date.now()});
        if(window.API&&API.isOnline()&&c.cloudId){
          API.restCreate('collections',{userId,targetType:'commission',targetId:c.cloudId})
            .then(remote=>{ if(remote&&remote.id&&rec){ Store.update('collections',rec.id,{cloudId:remote.id}); Store.save(); } })
            .catch(e=>console.warn('[ccollect]云端失败',e&&e.message));
        }
      }
      c.collectCount=c.collectors.length; Store.save(); return {ok:true};
    },
    messages(commId){ return T('messages').filter(m=>m.commId===commId).sort((a,b)=>a.ts-b.ts); },
    sendMsg(commId, from, content){ const cw=canWrite(from,false); if(!cw.ok) return cw;
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      if(!(c.publisherId===from || c.acceptedBy===from)) return {ok:false,msg:'无权在该订单留言'};
      Store.insert('messages',{id:U.uid('msg'),commId,from,content,ts:Date.now()}); return {ok:true}; },
    review(commId, from, to, score, content){
      const cw=canWrite(from,false); if(!cw.ok) return cw;
      if(!to) return {ok:false,msg:'无评价对象'};
      Store.insert('reviews',{id:U.uid('r'),commissionId:commId,from,to,score,content,ts:Date.now()});
      if(window.API&&API.isOnline()){ const c=Store.find('commissions',commId); API.restCreate('reviews',{commissionId:c&&c.cloudId||commId,from,to,score,content}).catch(e=>console.warn('[review]云端失败',e&&e.message)); }
      /* 评价走信用规则：好评≥4 → GOOD_REVIEW +1；差评≤2 → 手动 -2；并检测连续好评奖励 */
      if(window.S && S.Credit){
        if(score>=4){
          S.Credit.apply(to, 'GOOD_REVIEW', commId+'_'+from, '交易好评（'+score+'星）', 'system');
          /* 连续好评检测：被评价方最近 N 次好评连续则触发 CONTINUOUS_GOOD */
          const cfg=Store.creditConfig||{recoverStreak:3};
          const streak=cfg.recoverStreak||3;
          const myReviews=T('reviews').filter(r=>r.to===to).sort((a,b)=>b.ts-a.ts).slice(0,streak);
          if(myReviews.length>=streak && myReviews.every(r=>r.score>=4)){
            /* 幂等键用"第 streak 个好评的时间戳"避免每次都触发 */
            S.Credit.apply(to, 'CONTINUOUS_GOOD', 'streak_'+myReviews[0].ts, '连续 '+streak+' 次好评守信奖励', 'system');
          }
        } else if(score<=2){
          S.Credit.adjust(to, -2, '交易差评（'+score+'星）：'+(content||''), 'system');
        }
      }
      return {ok:true};
    },
    checkExpire(){ const t=Date.now(); let changed=false;
      T('commissions').forEach(c=>{ if((c.status==='待接单')&&c.deadline<t){ c.status='已过期'; c.timeline.push({status:'已过期',ts:t}); changed=true; } });
      /* 超时提醒：已到约定截止时间仍未处理（进行中 / 待核验），每 12 小时提醒双方一次 */
      T('commissions').forEach(c=>{
        if(c.status!=='进行中' && c.status!=='待验收') return;
        if(!c.deadline || c.deadline>t) return;
        if(c.remindAt && t-c.remindAt < 12*3600000) return;
        c.remindAt=t; changed=true;
        notify(c.publisherId,'订单状态','提醒：委托《'+c.title+'》已到约定截止时间仍未处理，请尽快核验，或申请后台仲裁','commission',c.id);
        if(c.acceptedBy) notify(c.acceptedBy,'订单状态','提醒：委托《'+c.title+'》已到约定截止时间仍未完成核验，请尽快处理，或申请后台仲裁','commission',c.id);
      });
      if(changed) Store.save();
      /* 连续 30 天无违规自动恢复：每月最多触发一次（幂等键按年月） */
      try{
        const ym=new Date(); const monthKey=ym.getFullYear()+'-'+String(ym.getMonth()+1).padStart(2,'0');
        const THIRTY=30*86400000;
        T('users').filter(u=>!u.isAdmin).forEach(u=>{
          const recentDeduct=T('creditLogs').some(l=>l.userId===u.id && l.delta<0 && l.ts>=t-THIRTY);
          if(recentDeduct) return;
          /* 当前月已触发过则跳过 */
          const triggered=T('creditLogs').some(l=>l.userId===u.id && l.ruleCode==='NO_VIOLATION_30D' && l.idempotentKey && l.idempotentKey.endsWith('_'+monthKey));
          if(triggered) return;
          if(window.S && S.Credit) S.Credit.apply(u.id, 'NO_VIOLATION_30D', monthKey, '连续 30 天无违规，自动恢复信用', 'system');
        });
      }catch(e){} }
  };

  /* ============ Goods ============ */
  const Goods = {
    CATS:['数码电子','图书教材','衣物鞋包','生活用品','运动户外','美妆个护','其他闲置'],
    QUALITY:['全新','九成新','八成新','七成新','六成新以下'],
    list(filter){ let arr=T('goods'); if(filter){
      if(filter.cat) arr=arr.filter(g=>g.category===filter.cat);
      if(filter.quality) arr=arr.filter(g=>g.quality===filter.quality);
      if(filter.seller) arr=arr.filter(g=>g.sellerId===filter.seller);
      if(filter.status) arr=arr.filter(g=>g.status===filter.status);
      if(filter.kw){ const k=filter.kw.toLowerCase(); arr=arr.filter(g=>g.title.toLowerCase().includes(k)||g.desc.toLowerCase().includes(k)); }
      if(filter.minPrice!=null) arr=arr.filter(g=>g.price>=filter.minPrice);
      if(filter.maxPrice!=null) arr=arr.filter(g=>g.price<=filter.maxPrice);
    } return arr; },
    get(id){ const g=Store.find('goods',id); if(g){ g.seller=Store.find('users',g.sellerId); } return g; },
    create(data){
      const cw=canWrite(data.sellerId,true); if(!cw.ok) return cw;
      const cp=checkPublish(data.sellerId); if(!cp.ok) return cp;
      const price=Number(data.price);
      if(!isFinite(price) || !(price>0) || price>10000) return {ok:false,msg:'价格需为 0–10000 之间的正数'};
      const g={ id:U.uid('g'), sellerId:data.sellerId, title:data.title, desc:data.desc, category:data.category,
        quality:data.quality, price:price, origin:Number(data.origin)||0, location:data.location,
        locationArea:data.locationArea||'', locationDetail:data.locationDetail||'', contact:data.contact||'',
        bargainable:!!data.bargainable, status:'在售', orderNo:genOrderNo('GD'),
        images:(data.images&&data.images.length)?data.images:[U.placeholder(data.title.slice(0,4),300,300)], collectCount:0, collectors:[],
        buyerId:null, soldAt:null, createdAt:now(), updatedAt:now() };
      Store.insert('goods',g); Store.audit('发布闲置',g.title,data.sellerId);
      /* 在线模式：异步推云端 */
      if(window.API && API.isOnline()){
        API.restCreate('goods', { sellerId:data.sellerId, title:data.title, description:data.desc, category:data.category,
          quality:data.quality, price:Number(data.price), origin:Number(data.origin)||0, location:data.location||'',
          locationArea:data.locationArea||'', locationDetail:data.locationDetail||'',
          contact:data.contact||'', orderNo:g.orderNo, status:'在售' })
          .then(remote=>{ if(remote&&remote.id){ Store.update('goods', g.id, {cloudId:remote.id}); Store.save(); } })
          .catch(e=>toastSyncError('Goods.create', e, '发布', '闲置已发布，但仅保存在本机'));
      }
      return {ok:true, goods:g};
    },
    update(id, patch){ const g=Store.find('goods',id); if(!g||g.status==='已售出') return null; patch.updatedAt=Date.now(); return Store.update('goods',id,patch); },
    /* 卖家编辑闲置：标题/描述/价格/图片/位置；仅「在售」且无有效预订，且发布 24 小时内 */
    async edit(id, patch, actorId){
      const g=Store.find('goods',id); if(!g) return {ok:false,msg:'闲置不存在或已删除'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(g.sellerId!==actor) return {ok:false,msg:'只有卖家可以编辑该闲置'};
      if(goodsReserved(g)) return {ok:false,msg:'该闲置已被预订或售出，不能再编辑'};
      const has=function(k){ return !!(patch && Object.prototype.hasOwnProperty.call(patch,k)); };
      const next={
        title:String(has('title')?patch.title:g.title||'').trim(),
        desc:String((has('desc')?patch.desc:(has('description')?patch.description:g.desc))||'').trim(),
        category:String(has('category')?patch.category:g.category||'').trim(),
        quality:String(has('quality')?patch.quality:g.quality||'').trim(),
        price:Number(has('price')?patch.price:g.price),
        origin:Number(has('origin')?patch.origin:(g.origin||0)),
        locationArea:has('locationArea')?patch.locationArea:(g.locationArea||''),
        locationDetail:has('locationDetail')?patch.locationDetail:(g.locationDetail||''),
        contact:has('contact')?patch.contact:(g.contact||''),
        images:Array.isArray(patch&&patch.images)?patch.images:(g.images||[])
      };
      if(!next.title||next.title.length>100) return {ok:false,msg:'标题需为 1–100 字'};
      if(!next.desc||next.desc.length>2000) return {ok:false,msg:'详细描述需为 1–2000 字'};
      if(!isFinite(next.price)||!(next.price>0)||next.price>10000) return {ok:false,msg:'价格需为 0–10000 之间的正数'};
      if(has('locationArea')&&!next.locationArea) return {ok:false,msg:'请选择交易地点'};
      const shortArea=function(code){ return (window.Campus&&Campus.shortArea)?Campus.shortArea(code):String(code||''); };
      next.location=next.locationArea
        ? shortArea(next.locationArea)+(next.locationDetail?'（'+next.locationDetail+'）':'')
        : (g.location||'');
      const online=!!(g.cloudId && window.API && API.isOnline());
      if(online){
        try{
          await API.updateGoods(g.cloudId, {
            title:next.title, description:next.desc, category:next.category, quality:next.quality,
            price:next.price, origin:next.origin, images:next.images,
            location:next.location, locationArea:next.locationArea, locationDetail:next.locationDetail,
            contact:next.contact
          });
        }catch(e){ return {ok:false,msg:(e&&e.message)||'保存失败，请稍后重试',code:e&&e.code,status:e&&e.status}; }
      } else if(!within24h(g.createdAt)){
        return {ok:false,msg:'超过 24 小时，不能再编辑'};
      }
      Store.update('goods',id,Object.assign({},next,{updatedAt:now()})); Store.save();
      return {ok:true};
    },
    offshelf(id){ const g=Store.find('goods',id); if(!g) return null; const r=Store.update('goods',id,{status:'已下架',updatedAt:Date.now()});
      if(window.API&&API.isOnline()&&g.cloudId) API.restUpdate('goods',{id:'eq.'+g.cloudId},{status:'已下架',updatedAt:new Date().toISOString()}).catch(e=>console.warn('[offshelf]云端失败',e&&e.message));
      return r; },
    onshelf(id){ const g=Store.find('goods',id); if(!g||g.status!=='已下架') return null; return Store.update('goods',id,{status:'在售',updatedAt:Date.now()}); },
    collect(goodsId, userId){ const g=Store.find('goods',goodsId); if(!g) return {ok:false};
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      if(g.collectors.includes(userId)){
        g.collectors=g.collectors.filter(x=>x!==userId);
        const rec=Store.all('collections').find(c=>c.targetType==='goods'&&c.targetId===goodsId&&c.userId===userId); if(rec) Store.remove('collections',rec.id);
        if(window.API&&API.isOnline()&&g.cloudId){
          if(rec&&rec.cloudId) API.restDelete('collections',{id:'eq.'+rec.cloudId}).catch(e=>console.warn('[gcollect]云端失败',e&&e.message));
          else API.restDelete('collections',{user_id:'eq.'+userId,target_type:'eq.goods',target_id:'eq.'+g.cloudId}).catch(e=>console.warn('[gcollect]云端失败',e&&e.message));
        }
      }
      else {
        g.collectors.push(userId);
        const rec=Store.insert('collections',{id:U.uid('col'),userId,targetType:'goods',targetId:goodsId,ts:Date.now()});
        if(window.API&&API.isOnline()&&g.cloudId){
          API.restCreate('collections',{userId,targetType:'goods',targetId:g.cloudId})
            .then(remote=>{ if(remote&&remote.id&&rec){ Store.update('collections',rec.id,{cloudId:remote.id}); Store.save(); } })
            .catch(e=>console.warn('[gcollect]云端失败',e&&e.message));
        }
      }
      g.collectCount=g.collectors.length; Store.save(); return {ok:true};
    },
    want(goodsId, userId, note){
      const cw=canWrite(userId,true); if(!cw.ok) return cw;
      const g=Store.find('goods',goodsId); if(!g) return {ok:false,msg:'物品不存在'};
      if(g.sellerId===userId) return {ok:false,msg:'不能想要自己的物品'};
      if(g.status!=='在售') return {ok:false,msg:'该物品当前不可预订'};
      if(T('goodsWants').some(w=>w.goodsId===goodsId&&w.userId===userId&&w.status==='待处理')) return {ok:false,msg:'你已发送过想要'};
      const rec=Store.insert('goodsWants',{id:U.uid('gw'),goodsId,userId,note:note||'',ts:Date.now(),status:'待处理'});
      notify(g.sellerId,'闲置预订',User.get(userId)?.name+' 想要你的《'+g.title+'》','goods',goodsId);
      if(window.API&&API.isOnline()&&g.cloudId){
        API.restCreate('wants',{goodsId:g.cloudId,userId,note:note||'',status:'待处理'})
          .then(remote=>{ if(remote&&remote.id&&rec){ Store.update('goodsWants',rec.id,{cloudId:remote.id}); Store.save(); } })
          .catch(e=>console.warn('[want]云端失败',e&&e.message));
      }
      return {ok:true};
    },
    wants(sellerId){ return T('goodsWants').filter(w=>{ const g=Store.find('goods',w.goodsId); return g&&g.sellerId===sellerId; }); },
    /* 买家撤回尚未被确认的预订申请：云端 wants 置为已拒绝，卖家端详情/列表同步消失 */
    withdrawWant(wantId, actorId){
      const w=Store.find('goodsWants',wantId); if(!w) return {ok:false,msg:'预订申请不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(w.userId!==actor) return {ok:false,msg:'只能撤回自己的申请'};
      if(w.status!=='待处理') return {ok:false,msg:'该申请已被处理，无法撤回'};
      Store.update('goodsWants',wantId,{status:'已拒绝'});
      if(window.API&&API.isOnline()&&w.cloudId){
        API.withdrawWant(w.cloudId).catch(e=>toastSyncError('Goods.withdrawWant', e, '撤回申请', '已在本机撤回，但云端尚未同步'));
      }
      return {ok:true};
    },
    acceptWant(wantId, actorId){
      const w=Store.find('goodsWants',wantId); if(!w) return {ok:false,msg:'预订记录不存在'};
      const g=Store.find('goods',w.goodsId); if(!g||g.status!=='在售') return {ok:false,msg:'物品已不可预订'};
      const actor=actorId||Store.getSession();
      if(g.sellerId!==actor) return {ok:false,msg:'只有卖家可以接受预订'};
      Store.update('goodsWants',wantId,{status:'已接受'});
      g.status='已预订'; g.buyerId=w.userId; g.updatedAt=Date.now(); Store.save();
      Store.where('goodsWants',x=>x.goodsId===w.goodsId && x.id!==wantId && x.status==='待处理').forEach(o=>Store.update('goodsWants',o.id,{status:'已拒绝'}));
      notify(w.userId,'闲置预订',User.get(g.sellerId)?.name+' 接受了你对《'+g.title+'》的预订','goods',g.id);
      if(window.API&&API.isOnline()){
        if(w.cloudId) API.restUpdate('wants',{id:'eq.'+w.cloudId},{status:'已接受'}).catch(e=>console.warn('[acceptWant]云端失败',e&&e.message));
        if(g.cloudId) API.restUpdate('goods',{id:'eq.'+g.cloudId},{status:'已预订',buyerId:w.userId,updatedAt:new Date().toISOString()}).catch(e=>console.warn('[acceptWant]物品云端失败',e&&e.message));
      }
      return {ok:true};
    },
    rejectWant(wantId, actorId){
      const w=Store.find('goodsWants',wantId); if(!w) return {ok:false,msg:'预订记录不存在'};
      const g=Store.find('goods',w.goodsId); const actor=actorId||Store.getSession();
      if(!g||g.sellerId!==actor) return {ok:false,msg:'只有卖家可以拒绝预订'};
      Store.update('goodsWants',wantId,{status:'已拒绝'});
      if(window.API&&API.isOnline()&&w.cloudId) API.restUpdate('wants',{id:'eq.'+w.cloudId},{status:'已拒绝'}).catch(e=>console.warn('[rejectWant]云端失败',e&&e.message));
      return {ok:true}; },
    /* 取消预订：卖家或买家都可操作，物品回到「在售」；在线模式由后端统一落库，保证多端一致 */
    cancelReservation(goodsId, actorId){
      const g=Store.find('goods',goodsId); if(!g) return {ok:false,msg:'物品不存在'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(g.sellerId!==actor && g.buyerId!==actor) return {ok:false,msg:'只有卖家或买家可以取消预订'};
      if(g.status!=='已预订') return {ok:false,msg:'该物品当前没有可取消的预订'};
      g.status='在售'; g.buyerId=null; g.updatedAt=Date.now();
      Store.where('goodsWants',x=>x.goodsId===goodsId && x.status==='已接受').forEach(o=>Store.update('goodsWants',o.id,{status:'已拒绝'}));
      Store.save();
      if(window.API&&API.isOnline()&&g.cloudId){
        API.cancelGoodsReservation(g.cloudId).catch(e=>toastSyncError('Goods.cancelReservation', e, '取消预订', '已在本机取消，但云端尚未同步'));
      }
      return {ok:true}; },
    pay(goodsId, userId){
      const cw=canWrite(userId,true); if(!cw.ok) return cw;
      const g=Store.find('goods',goodsId); if(!g) return {ok:false,msg:'物品不存在'};
      if(g.sellerId===userId) return {ok:false,msg:'不能购买自己的物品'};
      if(g.status==='已售出'||g.status==='已下架') return {ok:false,msg:'物品不可购买'};
      if(!(Number(g.price)>0) || Number(g.price)>10000) return {ok:false,msg:'物品价格异常，无法支付'};
      if(g.status==='已预订' && g.buyerId!==userId) return {ok:false,msg:'该物品已被他人预订'};
      const wB=User.wallet(userId), wS=User.wallet(g.sellerId);
      if(wB.balance<g.price) return {ok:false,msg:'余额不足，请先完成支付'};
      const orderNo = g.orderNo||genOrderNo('GD');
      wB.balance-=g.price; wS.balance+=g.price;
      g.status='已售出'; g.buyerId=userId; g.soldAt=Date.now(); g.updatedAt=Date.now(); Store.save();
      // 双流水：买家支出 + 卖家收入
      Store.insert('transactions',{id:U.uid('t'),type:'闲置购买',refId:goodsId,from:userId,to:g.sellerId,amount:g.price,balanceAfter:wB.balance,ts:Date.now(),desc:'购买《'+g.title+'》',orderNo});
      Store.insert('transactions',{id:U.uid('t'),type:'闲置收入',refId:goodsId,from:userId,to:g.sellerId,amount:g.price,balanceAfter:wS.balance,ts:Date.now(),desc:'售出《'+g.title+'》收入',orderNo});
      // 拒绝其他待处理想要
      Store.where('goodsWants',x=>x.goodsId===goodsId&&x.status==='待处理').forEach(o=>Store.update('goodsWants',o.id,{status:'已拒绝'}));
      notify(g.sellerId,'闲置售出',User.get(userId)?.name+' 购买了你的《'+g.title+'》','goods',goodsId);
      /* 云端落库 Promise 一并返回：调用方需等买家/售出状态同步后再发起面交确认 */
      let cloudSync=Promise.resolve();
      if(window.API&&API.isOnline()&&g.cloudId){
        cloudSync = API.restUpdate('goods',{id:'eq.'+g.cloudId},{status:'已售出',buyerId:userId,soldAt:new Date().toISOString(),updatedAt:new Date().toISOString()})
          .catch(e=>console.warn('[pay]云端失败',e&&e.message));
      }
      Store.audit('闲置交易',g.title,userId);
      return {ok:true, cloudSync};
    },
    /* ---------- 闲置交易闭环：还价 / 面交双方确认 / 完成后互评（服务端为准，多设备一致） ---------- */
    _tradeGate(goodsId){
      const g=Store.find('goods',goodsId);
      if(!g) return {ok:false,msg:'物品不存在'};
      if(!(window.API && API.isOnline())) return {ok:false,msg:'当前为离线模式，还价/面交确认/互评需联网后使用'};
      if(!g.cloudId) return {ok:false,msg:'该物品尚未同步到云端，请稍后刷新重试'};
      return {ok:true,goods:g,cloudId:g.cloudId};
    },
    async negotiation(goodsId){
      const gate=Goods._tradeGate(goodsId); if(!gate.ok) return gate;
      try{ const data=await API.goodsNegotiation(gate.cloudId); return {ok:true,data}; }
      catch(e){ return {ok:false,msg:(e&&e.message)||'加载协商记录失败'}; }
    },
    async offer(goodsId, amount, message){
      const gate=Goods._tradeGate(goodsId); if(!gate.ok) return gate;
      try{ await API.goodsOffer(gate.cloudId, amount, message||''); await Store.syncFromCloud(); return {ok:true}; }
      catch(e){ return {ok:false,msg:(e&&e.message)||'出价失败'}; }
    },
    async offerAction(offerId, action, body){
      if(!(window.API && API.isOnline())) return {ok:false,msg:'当前为离线模式，需联网后操作'};
      try{ await API.goodsOfferAction(offerId, action, body||{}); await Store.syncFromCloud(); return {ok:true}; }
      catch(e){ return {ok:false,msg:(e&&e.message)||'操作失败'}; }
    },
    async openTrade(goodsId){
      const gate=Goods._tradeGate(goodsId); if(!gate.ok) return gate;
      try{ const trade=await API.goodsOpenTrade(gate.cloudId); await Store.syncFromCloud(); return {ok:true,trade}; }
      catch(e){ return {ok:false,msg:(e&&e.message)||'发起面交确认失败'}; }
    },
    async confirmTrade(tradeId){
      if(!(window.API && API.isOnline())) return {ok:false,msg:'当前为离线模式，需联网后确认面交'};
      try{ const data=await API.goodsTradeConfirm(tradeId); await Store.syncFromCloud(); return {ok:true,data}; }
      catch(e){ return {ok:false,msg:(e&&e.message)||'确认失败'}; }
    },
    async reviewTrade(tradeId, rating, content){
      if(!(window.API && API.isOnline())) return {ok:false,msg:'当前为离线模式，需联网后评价'};
      try{
        const data=await API.goodsTradeReview(tradeId, rating, content||'');
        const to=data&&data.toUser, score=data&&data.creditScore;
        if(to && typeof score==='number'){ if(Store.find('users',to)) Store.update('users',to,{credit:score}); }
        return {ok:true,data};
      }catch(e){ return {ok:false,msg:(e&&e.message)||'评价失败'}; }
    },
    /* 卖家删除闲置：仅「在售」且无有效预订；云端硬删除，关联预订申请由后端级联清理 */
    async remove(id, actorId){
      const g=Store.find('goods',id); if(!g) return {ok:false,msg:'闲置不存在或已删除'};
      const actor=actorId||Store.getSession();
      if(!actor) return {ok:false,msg:'请先登录'};
      if(g.sellerId!==actor) return {ok:false,msg:'只有卖家可以删除该闲置'};
      if(goodsReserved(g)) return {ok:false,msg:'该闲置已被预订或售出，不能删除'};
      if(g.cloudId && window.API && API.isOnline()){
        try{ await API.deleteGoods(g.cloudId); }
        catch(e){ return {ok:false,msg:(e&&e.message)||'删除失败，请稍后重试',code:e&&e.code,status:e&&e.status}; }
      }
      Store.remove('goods',id);
      Store.where('goodsWants',w=>w.goodsId===id).forEach(w=>Store.remove('goodsWants',w.id));
      Store.where('collections',x=>x.targetType==='goods'&&x.targetId===id).forEach(x=>Store.remove('collections',x.id));
      Store.save(); Store.audit('删除闲置',g.title||'',actor);
      return {ok:true};
    },
    report(goodsId, userId, reason){ const cw=canWrite(userId,false); if(!cw.ok) return cw;
      const rec=Store.insert('reports',{id:U.uid('rp'),reporterId:userId,targetType:'goods',targetId:goodsId,reason,status:'待处理',verifyStatus:'待审核',ts:Date.now()});
      const g=Store.find('goods',goodsId);
      if(window.API&&API.isOnline()&&g&&g.cloudId){
        API.restCreate('reports',{reporterId:userId,targetType:'goods',targetId:g.cloudId,reason,status:'待处理'})
          .then(remote=>{ if(remote&&remote.id&&rec){ Store.update('reports',rec.id,{cloudId:remote.id}); Store.save(); } })
          .catch(e=>console.warn('[greport]云端失败',e&&e.message));
      }
      return {ok:true}; }
  };

  /* ============ Notification ============ */
  const Notif = {
    list(userId){ return T('notifications').filter(n=>n.userId===userId).sort((a,b)=>b.ts-a.ts); },
    unreadCount(userId){ return T('notifications').filter(n=>n.userId===userId&&!n.read).length; },
    read(id){ Store.update('notifications',id,{read:true}); },
    readAll(userId){ T('notifications').filter(n=>n.userId===userId).forEach(n=>Store.update('notifications',n.id,{read:true})); }
  };

  /* ============ Wallet / Transaction ============ */
  const Wallet = {
    get(userId){ return User.wallet(userId); },
    txs(userId){ return T('transactions').filter(t=>t.from===userId||t.to===userId).sort((a,b)=>b.ts-a.ts); }
  };

  /* ============ Collection ============ */
  const Collect = {
    list(userId, type){ return T('collections').filter(c=>c.userId===userId && (type?c.targetType===type:true)); }
  };

  /* ============ Report ============ */
  const Report = {
    list(){ return T('reports').sort((a,b)=>b.ts-a.ts); },
    handle(id, result){ Store.update('reports',id,{status:'已处理',result,handledAt:Date.now()}); Store.audit('处理举报',id,Store.getSession()); },
    /* 核实举报：pass=true→核实通过扣分，pass=false→驳回不扣分（仅管理员） */
    audit(id, pass, reason){
      if(!Admin._gate()) return {ok:false,msg:'仅管理员可操作'};
      const r=Store.find('reports',id); if(!r) return {ok:false,msg:'举报不存在'};
      if(r.verifyStatus!=='待审核' && r.status!=='待处理') return {ok:false,msg:'该举报已处理'};
      if(!r.verifyStatus) r.verifyStatus='待审核';
      const status = pass ? '核实通过' : '驳回';
      Store.update('reports',id,{verifyStatus:status, verifyReason:reason||'', status:'已处理', handledAt:Date.now()});
      Store.audit('举报核实', (pass?'核实通过':'驳回')+'：'+(reason||''), Store.getSession());
      if(pass && !r.penalized){
        let targetUserId=null;
        if(r.targetType==='post'){ const p=Store.find('posts',r.targetId); if(p) targetUserId=p.authorId; }
        else if(r.targetType==='goods'){ const g=Store.find('goods',r.targetId); if(g) targetUserId=g.sellerId; }
        else if(r.targetType==='commission'){ const c=Store.find('commissions',r.targetId); if(c) targetUserId=c.publisherId; }
        if(targetUserId){
          const rule=Store.all('creditRules').find(x=>x.code==='REPORT_VERIFIED'&&x.enabled);
          if(rule && window.S && S.Credit) S.Credit.deduct(targetUserId, rule.code, r.id, '举报核实通过：'+(reason||''), Store.getSession());
          r.penalized=true; Store.save();
        }
      }
      if(r.cloudId && window.API && API.isOnline() && API.adminHandleReport){
        API.adminHandleReport(r.cloudId,'已处理',reason||status)
          .catch(e=>console.warn('[Report.audit]云端处理失败',e&&e.message));
      }
      return {ok:true};
    }
  };

  /* ============ Credit（信用分） ============ */
  const Credit = {
    config(){ return { rules:Store.all('creditRules'), config:Store.creditConfig || {initial:80,min:0,max:100,excellent:85,good:60,lowThreshold:40,warnThreshold:60,recoverStreak:3,noReviewDays:7} }; },
    /* 通用加/扣分（幂等：ruleCode+refId+userId 唯一）；delta>0 加分，delta<0 扣分 */
    apply(userId, ruleCode, refId, reason, operator){
      const u=Store.find('users',userId); if(!u) return {ok:false,msg:'用户不存在'};
      const rule=Store.all('creditRules').find(r=>r.code===ruleCode); if(!rule) return {ok:false,msg:'规则不存在'};
      if(!rule.enabled) return {ok:false,msg:'规则未启用'};
      const cfg=Store.creditConfig||{min:0,max:100};
      const delta=Number(rule.delta)||0;
      const idempotentKey=ruleCode+'_'+(refId||'null')+'_'+userId;
      if(Store.all('creditLogs').some(l=>l.idempotentKey===idempotentKey)) return {ok:false,msg:'已处理，不重复加减分'};
      const before=u.credit||0;
      const after=Math.max(cfg.min||0, Math.min(cfg.max||100, before+delta));
      const realDelta=after-before;
      Store.update('users',userId,{credit:after});
      Store.insert('creditLogs',{ id:U.uid('cl'), userId, delta:realDelta, before, after, ruleCode, refId:refId||null, reason:reason||'', operator:operator||'system', ts:Date.now(), idempotentKey });
      Store.audit(delta<0?'信用扣分':'信用加分','用户 '+userId+' '+ruleCode+' '+realDelta+'（'+before+'→'+after+'）', operator||'system');
      /* 以云端为准：写入受信接口，回包覆盖本地分数 */
      if(window.API&&API.isOnline()&&API.creditApply){
        const cloudRef=/^[0-9a-fA-F-]{36}$/.test(String(refId||''))?refId:null;
        const payload={userId, ruleCode, idempotentKey, refId:cloudRef, reason:reason||''};
        /* 评价/订单先异步上云，信用请求可能早到：403 时延迟 2 秒重试一次 */
        API.creditApply(payload).catch(e=>{
          if(e&&e.status===403) return new Promise(r=>setTimeout(r,2000)).then(()=>API.creditApply(payload));
          throw e;
        }).then(r=>{ if(r&&typeof r.credit==='number'){ Store.update('users',userId,{credit:r.credit}); Store.save(); } })
          .catch(e=>console.warn('[Credit.apply]云端失败',e&&e.message));
      }
      return {ok:true,before,after,delta:realDelta};
    },
    /* 扣分（向后兼容：等价于 apply） */
    deduct(userId, ruleCode, refId, reason, operator){ return Credit.apply(userId, ruleCode, refId, reason, operator); },
    /* 查看扣分明细 */
    logs(userId, forSelf){
      const logs=Store.all('creditLogs').filter(l=>l.userId===userId).sort((a,b)=>b.ts-a.ts);
      if(forSelf) return logs;
      return logs.map(l=>({ id:l.id, delta:l.delta, before:l.before, after:l.after, ruleCode:l.ruleCode, ts:l.ts, reason:l.reason.replace(/举报人[：:].*?[，。]/g,'') }));
    },
    /* 手动调整（管理员），走流水 */
    adjust(userId, delta, reason, operator){
      const u=Store.find('users',userId); if(!u) return {ok:false,msg:'用户不存在'};
      const cfg=Store.creditConfig||{min:0,max:100};
      const before=u.credit||0;
      const after=Math.max(cfg.min||0, Math.min(cfg.max||100, before+(Number(delta)||0)));
      const realDelta=after-before;
      Store.update('users',userId,{credit:after});
      Store.insert('creditLogs',{ id:U.uid('cl'), userId, delta:realDelta, before, after, ruleCode:'MANUAL', refId:null, reason:reason||'管理员手动调整', operator:operator||'system', ts:Date.now(), idempotentKey:'MANUAL_'+Date.now()+'_'+userId });
      Store.audit('信用调整','用户 '+userId+' '+realDelta+'（'+before+'→'+after+'）原因：'+(reason||''), operator||'system');
      const meId=Store.getSession(); const meU=meId?Store.find('users',meId):null;
      if(meU&&meU.isAdmin&&window.API&&API.isOnline()&&API.adminCreditAdjust){
        API.adminCreditAdjust(userId, Number(delta)||0, reason||'管理员手动调整')
          .then(()=>API.me()).then(p=>{ if(p&&typeof p.credit==='number'){ Store.update('users',userId,{credit:p.credit}); Store.save(); } })
          .catch(e=>console.warn('[Credit.adjust]云端失败',e&&e.message));
      }
      return {ok:true,before,after,delta:realDelta};
    },
    /* 直接设置信用分（管理员），走流水，等价于一次性 adjust */
    set(userId, value, reason, operator){
      const u=Store.find('users',userId); if(!u) return {ok:false,msg:'用户不存在'};
      const cfg=Store.creditConfig||{min:0,max:100};
      const before=u.credit||0;
      const after=Math.max(cfg.min||0, Math.min(cfg.max||100, Number(value)||0));
      const realDelta=after-before;
      if(realDelta===0) return {ok:true,before,after,delta:0,msg:'分数未变化'};
      Store.update('users',userId,{credit:after});
      Store.insert('creditLogs',{ id:U.uid('cl'), userId, delta:realDelta, before, after, ruleCode:'MANUAL_SET', refId:null, reason:reason||'管理员设置信用分', operator:operator||'system', ts:Date.now(), idempotentKey:'MANUAL_SET_'+Date.now()+'_'+userId });
      Store.audit('设置信用分','用户 '+userId+' '+realDelta+'（'+before+'→'+after+'）原因：'+(reason||''), operator||'system');
      const meId=Store.getSession(); const meU=meId?Store.find('users',meId):null;
      if(meU&&meU.isAdmin&&window.API&&API.isOnline()&&API.adminCreditAdjust&&realDelta!==0){
        API.adminCreditAdjust(userId, realDelta, reason||'管理员设置信用分')
          .then(()=>API.me()).then(p=>{ if(p&&typeof p.credit==='number'){ Store.update('users',userId,{credit:p.credit}); Store.save(); } })
          .catch(e=>console.warn('[Credit.set]云端失败',e&&e.message));
      }
      return {ok:true,before,after,delta:realDelta};
    },
    /* 规则 CRUD */
    addRule(rule, operator){
      if(!rule||!rule.code||!rule.name) return {ok:false,msg:'规则编码与名称必填'};
      const rules=Store.all('creditRules');
      if(rules.some(r=>r.code===rule.code)) return {ok:false,msg:'规则编码已存在'};
      Store.insert('creditRules',{ code:rule.code, name:rule.name, delta:Number(rule.delta)||0, enabled:rule.enabled!==false, scene:rule.scene||'其他', desc:rule.desc||'' });
      Store.audit('新增信用规则', rule.code+' '+rule.name+' delta='+rule.delta, operator||null);
      return {ok:true};
    },
    updateRule(code, patch, operator){
      const rules=Store.all('creditRules');
      const r=rules.find(x=>x.code===code); if(!r) return {ok:false,msg:'规则不存在'};
      if(patch.name!=null) r.name=patch.name;
      if(patch.delta!=null) r.delta=Number(patch.delta)||0;
      if(patch.enabled!=null) r.enabled=!!patch.enabled;
      if(patch.scene!=null) r.scene=patch.scene;
      if(patch.desc!=null) r.desc=patch.desc;
      Store.save();
      Store.audit('编辑信用规则', code+' → delta='+r.delta+' enabled='+r.enabled, operator||null);
      return {ok:true};
    },
    toggleRule(code, operator){
      const r=Store.all('creditRules').find(x=>x.code===code); if(!r) return {ok:false,msg:'规则不存在'};
      r.enabled=!r.enabled; Store.save();
      Store.audit(r.enabled?'启用信用规则':'停用信用规则', code, operator||null);
      return {ok:true, enabled:r.enabled};
    },
    removeRule(code, operator){
      const rules=Store.all('creditRules');
      const idx=rules.findIndex(x=>x.code===code); if(idx<0) return {ok:false,msg:'规则不存在'};
      if(['TRADE_CANCEL','REPORT_VERIFIED'].includes(code)) return {ok:false,msg:'核心规则不可删除，可停用'};
      rules.splice(idx,1); Store.save();
      Store.audit('删除信用规则', code, operator||null);
      return {ok:true};
    },
    /* 保存信用配置（阈值/门槛等） */
    saveConfig(patch, operator){
      const cfg=Store.creditConfig||{};
      Object.assign(cfg, patch||{});
      Store.creditConfig=cfg; Store.save();
      Store.audit('保存信用配置', JSON.stringify(patch||{}), operator||null);
      return {ok:true};
    },
    /* 信用分布统计 + 低信用预警 + 扣分原因 Top */
    stats(){
      const users=T('users').filter(u=>!u.isAdmin);
      const cfg=Store.creditConfig||{excellent:85,good:60,warnThreshold:60,lowThreshold:40};
      const ex=cfg.excellent??85, gd=cfg.good??60, warn=cfg.warnThreshold??60, low=cfg.lowThreshold??40;
      const dist={ excellent:0, good:0, poor:0, warn:0, blocked:0 };
      users.forEach(u=>{ const s=u.credit||0;
        if(s>=ex) dist.excellent++; else if(s>=gd) dist.good++; else dist.poor++;
        if(s<warn) dist.warn++;
        if(s<low) dist.blocked++;
      });
      const logs=T('creditLogs');
      const ruleTop={};
      logs.forEach(l=>{ ruleTop[l.ruleCode]=(ruleTop[l.ruleCode]||0)+1; });
      const ruleTopArr=Object.entries(ruleTop).sort((a,b)=>b[1]-a[1]).slice(0,5);
      const recent7=logs.filter(l=>l.ts>=Date.now()-7*86400000).length;
      return { total:users.length, dist, ruleTop:ruleTopArr, totalLogs:logs.length, recent7 };
    },
    /* 低信用预警用户列表 */
    lowList(){
      const cfg=Store.creditConfig||{warnThreshold:60};
      const warn=cfg.warnThreshold??60;
      return T('users').filter(u=>!u.isAdmin && (u.credit||0)<warn).sort((a,b)=>(a.credit||0)-(b.credit||0));
    }
  };

  /* ============ Admin ============ */
  const Admin = {
    is(userId){ const u=Store.find('users',userId); return !!u&&!!u.isAdmin; },
    _gate(){ return this.is(Store.getSession()); },
    ban(userId){ if(!this._gate()) return {ok:false,msg:'仅管理员可操作'}; Store.update('users',userId,{banned:true}); Store.audit('禁言',userId,Store.getSession()); return {ok:true}; },
    unban(userId){ if(!this._gate()) return {ok:false,msg:'仅管理员可操作'}; Store.update('users',userId,{banned:false}); Store.audit('启用',userId,Store.getSession()); return {ok:true}; },
    setCredit(userId,v,reason){ if(!this._gate()) return {ok:false,msg:'仅管理员可操作'}; return Credit.set(userId, v, reason, Store.getSession()); },
    stats(){ return {
      users:T('users').filter(u=>!u.isAdmin).length, posts:T('posts').length, commissions:T('commissions').length,
      goods:T('goods').length, txAmount:T('transactions').filter(t=>t.type!=='委托退款').reduce((s,t)=>s+t.amount,0),
      reports:T('reports').filter(r=>r.status==='待处理').length,
      hotTags:(function(){ const m={}; T('posts').forEach(p=>p.tags.forEach(t=>m[t]=(m[t]||0)+1)); return Object.entries(m).sort((a,b)=>b[1]-a[1]).slice(0,8); })(),
      commByStatus: (function(){ const m={}; T('commissions').forEach(c=>m[c.status]=(m[c.status]||0)+1); return m; })(),
      goodsByStatus: (function(){ const m={}; T('goods').forEach(g=>m[g.status]=(m[g.status]||0)+1); return m; })()
    }; },
    logs(){ return T('auditLogs').sort((a,b)=>b.ts-a.ts); },
    /* 实名认证列表：优先走 txc-backend /api/admin/realname-list（跨设备可见），失败回退本地缓存；证件号脱敏 */
    async realNameList(filter){
      const ADMIN_API = !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.txcApiBase) && !!(window.API && API.isOnline && API.isOnline());
      if(ADMIN_API && window.API && API.adminRealNameList){
        try{
          const res = await API.adminRealNameList({ page:1, pageSize:50, status:(filter&&filter.status)||'', kw:(filter&&filter.kw)||'' });
          /* 兼容两种返回：分页信封 {data,total} 或直接的行数组 */
          const rows = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : null);
          if(rows){
            return rows.filter(u=>u && u.sid!=='admin').map(u=>({
              id:u.id, name:u.name, sid:u.sid, class:u.class||u.className||'', college:u.college,
              realNameStatus:u.realNameStatus||'未提交', idCardType:u.idCardType||'',
              idCardNoMasked:u.idCardNoMasked || U.maskIdCard(u.idCardNo||''), realNameSubmitAt:u.realNameSubmitAt,
              realNameAuditAt:u.realNameAuditAt, realNameAuditor:u.realNameAuditor,
              realNameRejectReason:u.realNameRejectReason||''
            }));
          }
        }catch(e){ console.warn('[Admin.realNameList] 云端查询失败，回退本地缓存', e&&e.message); }
      }
      let arr=T('users').filter(u=>!u.isAdmin);
      if(filter){
        if(filter.status) arr=arr.filter(u=>u.realNameStatus===filter.status);
        if(filter.kw){ const k=filter.kw.toLowerCase(); arr=arr.filter(u=>(u.name||'').toLowerCase().includes(k)||(u.sid||'').includes(k)); }
      }
      return arr.map(u=>({
        id:u.id, name:u.name, sid:u.sid, class:u.class, college:u.college,
        realNameStatus:u.realNameStatus, idCardType:u.idCardType,
        idCardNoMasked:u.idCardNoMasked || U.maskIdCard(u.idCardNo), realNameSubmitAt:u.realNameSubmitAt,
        realNameAuditAt:u.realNameAuditAt, realNameAuditor:u.realNameAuditor,
        realNameRejectReason:u.realNameRejectReason
      }));
    },
    /* 实名详情：优先走 /api/admin/realname-detail（证件号仅返回脱敏值），失败回退本地缓存，写审计日志 */
    async realNameDetail(userId, operator){
      const ADMIN_API = !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.txcApiBase) && !!(window.API && API.isOnline && API.isOnline());
      if(ADMIN_API && window.API && API.adminRealNameDetail){
        try{
          const u = await API.adminRealNameDetail(userId);
          if(u){
            Store.audit('查看实名详情','用户 '+userId, operator||null);
            const masked = U.maskIdCard(u.idCardNo||'');
            return { id:u.id, name:u.name, sid:u.sid, class:u.class||u.className||'', phone:u.phone, college:u.college,
              idCardType:u.idCardType, idCardNoMasked:masked, idCardNo:masked, realNameStatus:u.realNameStatus||'未提交',
              realNameSubmitAt:u.realNameSubmitAt, realNameAuditAt:u.realNameAuditAt,
              realNameAuditor:u.realNameAuditor, realNameRejectReason:u.realNameRejectReason||'' };
          }
        }catch(e){ console.warn('[Admin.realNameDetail] 云端查询失败，回退本地缓存', e&&e.message); }
      }
      const u=Store.find('users',userId); if(!u) return null;
      Store.audit('查看实名详情','用户 '+userId, operator||null);
      return { id:u.id, name:u.name, sid:u.sid, class:u.class, phone:u.phone, college:u.college,
        idCardType:u.idCardType, idCardNo:u.idCardNoMasked || U.maskIdCard(u.idCardNo), realNameStatus:u.realNameStatus,
        realNameSubmitAt:u.realNameSubmitAt, realNameAuditAt:u.realNameAuditAt,
        realNameAuditor:u.realNameAuditor, realNameRejectReason:u.realNameRejectReason };
    },
    /* 审核实名：pass=true→已通过，pass=false→已驳回（需原因）。admin 接口只走 txc-backend，没配则本地降级 */
    async realNameAudit(userId, pass, reason, operator){
      if(!this._gate()) return {ok:false,msg:'仅管理员可操作'};
      const u=Store.find('users',userId); if(!u) return {ok:false,msg:'用户不存在'};
      if(u.realNameStatus!=='待审核') return {ok:false,msg:'该用户不在待审核状态'};
      if(!pass && !reason) return {ok:false,msg:'驳回必须填写原因'};
      /* 在线模式：admin REST 只存在于 txc-backend，CloudBase 托管无自建 admin 接口 */
      const ADMIN_API = !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.txcApiBase);
      if(ADMIN_API){
        try{
          if(pass) await API.adminRealNameApprove(userId);
          else await API.adminRealNameReject(userId, reason||'');
          /* 同步更新本地缓存 */
          Store.update('users',userId,{
            realNameStatus: pass?'已通过':'已驳回',
            realNameAuditAt:Date.now(), realNameAuditor:operator||null,
            realNameRejectReason: pass?'':(reason||''),
            verified: !!pass
          });
          Store.audit('实名审核', (pass?'通过':'驳回')+' 用户 '+userId+(pass?'':'，原因：'+reason), operator||null);
          return {ok:true};
        }catch(e){
          if(e && e.status) return {ok:false,msg:e.message||'审核失败'};
          /* 网络异常：走本地降级 */
        }
      }
      /* 降级模式：本地审核 */
      Store.update('users',userId,{
        realNameStatus: pass?'已通过':'已驳回',
        realNameAuditAt:Date.now(), realNameAuditor:operator||null,
        realNameRejectReason: pass?'':(reason||''),
        verified: !!pass
      });
      Store.audit('实名审核', (pass?'通过':'驳回')+' 用户 '+userId+(pass?'':'，原因：'+reason), operator||null);
      return {ok:true};
    },
    /* 信用流水查询 */
    creditList(filter){
      let arr=T('creditLogs').sort((a,b)=>b.ts-a.ts);
      if(filter){
        if(filter.ruleCode) arr=arr.filter(l=>l.ruleCode===filter.ruleCode);
        if(filter.kw){ const k=filter.kw.toLowerCase(); arr=arr.filter(l=>{ const u=Store.find('users',l.userId); return u&&((u.name||'').toLowerCase().includes(k)||(u.sid||'').includes(k)); }); }
      }
      return arr;
    },
    /* 管理员手动调整信用分 */
    creditAdjust(userId, delta, reason, operator){
      if(!this._gate()) return {ok:false,msg:'仅管理员可操作'};
      return Credit.adjust(userId, delta, reason, operator);
    }
  };

  /* ============ Search ============ */
  const Search = {
    all(kw, type){ if(!kw) return {posts:[],commissions:[],goods:[],users:[]}; const k=kw.toLowerCase();
      const has = (t)=> !type || type==='all' || type===t;
      return {
        posts: has('post')? T('posts').filter(p=>p.title.toLowerCase().includes(k)||p.content.toLowerCase().includes(k)).slice(0,20):[],
        commissions: has('commission')? T('commissions').filter(c=>c.title.toLowerCase().includes(k)||c.desc.toLowerCase().includes(k)).slice(0,20):[],
        goods: has('goods')? T('goods').filter(g=>g.title.toLowerCase().includes(k)||g.desc.toLowerCase().includes(k)).slice(0,20):[],
        users: has('user')? T('users').filter(u=>!u.isAdmin&&(u.name.toLowerCase().includes(k)||u.sid.includes(k))).slice(0,20):[]
      };
    }
  };

  return { Auth, User, Post, Comment, Comm, Goods, Notif, Wallet, Collect, Report, Credit, Admin, Search, canWrite };
})();
// 启动时检查过期委托
try{ S.Comm.checkExpire(); }catch(e){}