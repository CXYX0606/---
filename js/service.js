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

  /* 写操作统一校验：登录 / 禁言 / 实名 */
  function canWrite(userId, needVerify){
    const u = userId?Store.find('users',userId):null;
    if(!u) return { ok:false, msg:'请先登录' };
    if(u.banned) return { ok:false, msg:'账号已被禁言，无法操作' };
    if(needVerify && !u.verified && !u.isAdmin) return { ok:false, msg:'请先完成实名认证' };
    return { ok:true, user:u };
  }

  /* ============ Auth（双模式：API 优先 + localStorage 降级） ============ */
  const AUTH_ONLINE = ()=> !!(window.CAMPUSHUB_CONFIG && CAMPUSHUB_CONFIG.supabaseUrl);
  /* 在线登录成功后，把用户 upsert 进 Store 作为缓存，业务方法无需改动 */
  function upsertUser(u){
    if(!u||!u.id) return;
    const ex = Store.find('users', u.id);
    const norm = {
      id:u.id, name:u.name||u.sid||'用户', sid:u.sid||'', password:'',
      class:u.class||u.className||'', phone:u.phone||'', avatar:u.avatar||u.avatarUrl||U.placeholder((u.name||'?').slice(0,1),64,64),
      college:u.college||u.collegeId||'col1', verified:!!u.verified, credit:u.credit||80, bio:u.bio||'',
      banned:!!u.banned, isAdmin:u.role==='admin'||!!u.isAdmin,
      follows:u.follows||[], fans:u.fans||[], balance:u.balance, frozen:u.frozen||0,
      createdAt:u.createdAt||Date.now()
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
      /* 在线模式：走 Edge Function */
      if(AUTH_ONLINE()){
        try{
          const data = await API.login(sid, password);
          if(!data||!data.user) return {ok:false,msg:'登录失败'};
          upsertUser(data.user);
          if(window.Sess) Sess.set({ user:data.user, accessToken:data.accessToken, refreshToken:data.refreshToken, expiresIn:data.expiresIn });
          Store.setSession(data.user.id);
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
      const u = T('users').find(x=>x.sid===sid && (x.password===password || !x.password));
      if(!u) return {ok:false, msg:'学号或密码错误'};
      if(u.banned) return {ok:false, msg:'该账号已被禁言，无法登录'};
      Store.setSession(u.id);
      if(window.Sess) Sess.set({ user:u, accessToken:null, refreshToken:null, expiresIn:0 });
      return {ok:true, user:u};
    },
    demoLogin(){ const u=T('users').find(x=>x.sid==='20210001'); Store.setSession(u.id); return u; },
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
          return {ok:true, user:Store.find('users', data.user.id)};
        }catch(e){
          if(e && e.status) return {ok:false,msg:e.message||('注册失败（'+e.code+'）')};
          /* 网络异常：走本地分支 */
        }
      }
      /* 降级模式 */
      const u = { id:U.uid('u'), name:info.name, sid:info.sid, password:info.password, class:info.class,
        phone:info.phone, avatar:U.placeholder(info.name.slice(0,1),64,64), college:'col1', verified:false,
        credit:80, bio:'', banned:false, follows:[], fans:[], createdAt:Date.now() };
      Store.insert('users',u); Store.insert('wallets',{id:U.uid('w'),userId:u.id,balance:200,frozen:0,createdAt:Date.now()});
      Store.audit('注册','新用户 '+info.sid, u.id);
      Store.setSession(u.id);
      if(window.Sess) Sess.set({ user:u, accessToken:null, refreshToken:null, expiresIn:0 });
      return {ok:true,user:u};
    },
    async logout(){
      if(AUTH_ONLINE() && window.Sess && Sess.refreshToken){
        try{ await API.logout(); }catch(e){ /* 忽略登出失败 */ }
      }
      if(window.Sess) Sess.clear();
      Store.clearSession();
    },
    current(){
      /* 优先在线会话快照 */
      if(window.Sess && Sess.isLogin() && Sess.user){
        const local = Store.find('users', Sess.user.id);
        return local || Sess.user;
      }
      const id=Store.getSession(); return id?Store.find('users',id):null;
    },
    _upsert: upsertUser
  };

  /* ============ User ============ */
  const User = {
    get(id){ return Store.find('users',id); },
    update(id, patch){ const u=Store.update('users',id,patch); Store.audit('修改资料','',id); return u; },
    verify(id){ const u=Store.update('users',id,{verified:true}); Store.audit('实名认证','用户 '+id,id); return u; },
    wallet(userId){ let w=T('wallets').find(x=>x.userId===userId); if(!w){ w={id:U.uid('w'),userId,balance:0,frozen:0,createdAt:Date.now()}; Store.insert('wallets',w); } if(w.frozen==null) w.frozen=0; return w; },
    follow(from, to){
      if(from===to) return {ok:false,msg:'不能关注自己'};
      const gu=canWrite(from,false); if(!gu.ok) return gu;
      const fu=Store.find('users',from), tu=Store.find('users',to);
      if(!fu||!tu) return {ok:false,msg:'用户不存在'};
      if(fu.follows.includes(to)) return {ok:false,msg:'已关注'};
      fu.follows.push(to); tu.fans.push(from); Store.insert('follows',{id:U.uid('f'),from,to,ts:Date.now()});
      Store.save(); notify(to,'关注',fu.name+' 关注了你','user',from);
      return {ok:true};
    },
    unfollow(from,to){
      const fu=Store.find('users',from), tu=Store.find('users',to);
      if(!fu||!tu) return {ok:false};
      fu.follows = fu.follows.filter(x=>x!==to); tu.fans = tu.fans.filter(x=>x!==from);
      const rec = Store.all('follows').find(f=>f.from===from&&f.to===to); if(rec) Store.remove('follows', rec.id);
      Store.save(); return {ok:true};
    },
    reviews(userId){ return T('reviews').filter(r=>r.to===userId); },
    credit(userId){ return Store.find('users',userId)?.credit||0; }
  };

  /* ============ Post ============ */
  const Post = {
    list(filter){ let arr=T('posts'); if(filter){
      if(filter.tag) arr=arr.filter(p=>(p.tags||[]).includes(filter.tag));
      if(filter.college){ const c=filter.college; arr=arr.filter(p=> c==='general' ? !p.college : p.college===c); }
      if(filter.notice) arr=arr.filter(p=>p.isNotice);
      if(filter.author) arr=arr.filter(p=>p.authorId===filter.author);
      if(filter.kw){ const k=filter.kw.toLowerCase(); arr=arr.filter(p=>p.title.toLowerCase().includes(k)||p.content.toLowerCase().includes(k)); }
    } return arr; },
    get(id){ const p=Store.find('posts',id); if(p){ p.author=Store.find('users',p.authorId); } return p; },
    create(data){
      const cw=canWrite(data.authorId,true); if(!cw.ok) return cw;
      const p={ id:U.uid('p'), authorId:data.authorId, title:data.title, content:data.content, tags:data.tags||[],
        college:data.college||null, isNotice:!!data.isNotice, anonymous:!!data.anonymous, images:data.images||[],
        likes:[], collects:[], commentCount:0, reportCount:0, createdAt:now(), updatedAt:now(),
        noticeMeta: data.isNotice ? { eventTime: data.eventTime||now()+3*86400000, location: data.location||'', sponsor: data.college||null, cover: data.cover||'', pinned: !!data.pinned } : null };
      Store.insert('posts',p); Store.audit('发帖'+(p.anonymous?'(匿名)':''),p.title,data.authorId);
      return p;
    },
    update(id, patch){ patch.updatedAt=Date.now(); return Store.update('posts',id,patch); },
    remove(id){ const p=Store.find('posts',id); if(!p) return false;
      Store.remove('posts',id); Store.where('comments',c=>c.postId===id).forEach(c=>Store.remove('comments',c.id));
      Store.save(); Store.audit('删帖','',Store.getSession()); return true; },
    like(postId, userId){
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      const p=Store.find('posts',postId); if(!p) return {ok:false};
      if(p.likes.includes(userId)){ p.likes=p.likes.filter(x=>x!==userId); const rec=Store.all('likes').find(l=>l.targetType==='post'&&l.targetId===postId&&l.userId===userId); if(rec) Store.remove('likes',rec.id); }
      else { p.likes.push(userId); Store.insert('likes',{id:U.uid('l'),targetType:'post',targetId:postId,userId,ts:Date.now()});
        notify(p.authorId,'点赞',User.get(userId)?.name+' 赞了你的帖子《'+p.title+'》','post',postId); }
      Store.save(); return {ok:true};
    },
    collect(postId, userId){
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      const p=Store.find('posts',postId); if(!p) return {ok:false};
      if(p.collects.includes(userId)){ p.collects=p.collects.filter(x=>x!==userId); const rec=Store.all('collections').find(c=>c.targetType==='post'&&c.targetId===postId&&c.userId===userId); if(rec) Store.remove('collections',rec.id); }
      else { p.collects.push(userId); Store.insert('collections',{id:U.uid('col'),userId,targetType:'post',targetId:postId,ts:Date.now()}); }
      Store.save(); return {ok:true};
    },
    report(postId, userId, reason){
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      Store.insert('reports',{id:U.uid('rp'),reporterId:userId,targetType:'post',targetId:postId,reason,status:'待处理',ts:Date.now()});
      const p=Store.find('posts',postId); if(p){ p.reportCount=(p.reportCount||0)+1; Store.save(); }
      return {ok:true};
    }
  };

  /* ============ Comment ============ */
  const Comment = {
    list(postId){ return T('comments').filter(c=>c.postId===postId).sort((a,b)=>(a.createdAt||a.ts)-(b.createdAt||b.ts)); },
    create(data){
      const cw=canWrite(data.authorId,true); if(!cw.ok) return cw;
      const c={ id:U.uid('c'), postId:data.postId, authorId:data.authorId, content:data.content, parentId:data.parentId||null, likes:[], createdAt:Date.now(), updatedAt:Date.now(), ts:Date.now() };
      Store.insert('comments',c); const p=Store.find('posts',data.postId); if(p){ p.commentCount=(p.commentCount||0)+1; Store.save(); }
      if(data.parentId){ const pc=Store.find('comments',data.parentId); if(pc) notify(pc.authorId,'回复',User.get(data.authorId)?.name+' 回复了你的评论','post',data.postId); }
      else if(p) notify(p.authorId,'评论',User.get(data.authorId)?.name+' 评论了你的帖子《'+p.title+'》','post',data.postId);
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
      const c={ id:U.uid('m'), publisherId:data.publisherId, title:data.title, desc:data.desc, category:data.category,
        price:Number(data.price), deadline:data.deadline, location:data.location, bargainable:!!data.bargainable,
        status:'待接单', acceptedBy:null, orderNo:genOrderNo('CM'), frozen:false, frozenAmount:0,
        images:data.images||[], timeline:[{status:'待接单',ts:now()}],
        collectCount:0, collectors:[], createdAt:now(), updatedAt:now() };
      Store.insert('commissions',c); Store.audit('发布委托',c.title,data.publisherId); return {ok:true, comm:c};
    },
    bid(commId, userId, quote, note){
      const cw=canWrite(userId,true); if(!cw.ok) return cw;
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      if(c.publisherId===userId) return {ok:false,msg:'不能接自己发布的单'};
      if(c.status!=='待接单') return {ok:false,msg:'该订单已被接单或不可接单'};
      if(T('bids').some(b=>b.commissionId===commId&&b.userId===userId)) return {ok:false,msg:'你已提交过接单申请'};
      Store.insert('bids',{id:U.uid('b'),commissionId:commId,userId,quote:Number(quote)||c.price,note:note||'',ts:Date.now(),status:'待选'});
      notify(c.publisherId,'接单申请',User.get(userId)?.name+' 申请接单《'+c.title+'》','commission',commId);
      return {ok:true};
    },
    bids(commId){ return T('bids').filter(b=>b.commissionId===commId); },
    acceptBid(commId, bidId){
      const c=Store.find('commissions',commId), b=Store.find('bids',bidId); if(!c||!b) return {ok:false,msg:'数据不存在'};
      if(c.status!=='待接单') return {ok:false,msg:'该订单已不可选定接单人'};
      const amt = Number(b.quote)||c.price;
      // 冻结发布人金额（余额足够才冻结，保证演示闭环）
      const wP = User.wallet(c.publisherId);
      if(wP.balance>=amt){ wP.balance-=amt; wP.frozen=(wP.frozen||0)+amt; c.frozen=true; c.frozenAmount=amt; }
      else { c.frozen=false; c.frozenAmount=amt; }
      c.acceptedBy=b.userId; c.status='已接单'; c.timeline.push({status:'已接单',ts:now()}); c.updatedAt=now();
      Store.update('bids',bidId,{status:'选中'});
      Store.where('bids',x=>x.commissionId===commId && x.id!==bidId).forEach(o=>Store.update('bids',o.id,{status:'未选中'}));
      Store.save(); notify(b.userId,'接单',User.get(c.publisherId)?.name+' 选定了你接单《'+c.title+'》','commission',commId);
      return {ok:true};
    },
    changeStatus(commId, status){
      const c=Store.find('commissions',commId); if(!c) return {ok:false,msg:'订单不存在'};
      c.status=status; c.timeline.push({status,ts:now()}); c.updatedAt=now();
      if(status==='已完成') this._settle(c);
      if(status==='已取消') this._refund(c);
      Store.save();
      notify(c.publisherId,'订单状态','委托《'+c.title+'》状态变为 '+status,'commission',commId);
      if(c.acceptedBy) notify(c.acceptedBy,'订单状态','委托《'+c.title+'》状态变为 '+status,'commission',commId);
      return {ok:true};
    },
    _settle(c){
      if(!c.acceptedBy) return;
      const amt = c.frozenAmount || (Store.all('bids').find(b=>b.commissionId===c.id&&b.status==='选中')?.quote) || c.price;
      const wP=User.wallet(c.publisherId), wA=User.wallet(c.acceptedBy);
      if(c.frozen){ wP.frozen=Math.max(0,(wP.frozen||0)-amt); } else { wP.balance-=amt; }
      wA.balance+=amt; c.frozen=false;
      Store.insert('transactions',{id:U.uid('t'),type:'委托结算',refId:c.id,from:c.publisherId,to:c.acceptedBy,amount:amt,balanceAfter:wP.balance,ts:now(),desc:'委托《'+c.title+'》完成结算',orderNo:c.orderNo||genOrderNo('CM')});
    },
    _refund(c){
      if(!c.frozen) return;
      const amt=c.frozenAmount||0; const wP=User.wallet(c.publisherId);
      wP.frozen=Math.max(0,(wP.frozen||0)-amt); wP.balance+=amt; c.frozen=false;
      Store.insert('transactions',{id:U.uid('t'),type:'委托退款',refId:c.id,from:'system',to:c.publisherId,amount:amt,balanceAfter:wP.balance,ts:now(),desc:'委托《'+c.title+'》取消退款',orderNo:c.orderNo||genOrderNo('CM')});
    },
    collect(commId, userId){ const c=Store.find('commissions',commId); if(!c) return {ok:false};
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      if(c.collectors.includes(userId)){ c.collectors=c.collectors.filter(x=>x!==userId); const rec=Store.all('collections').find(x=>x.targetType==='commission'&&x.targetId===commId&&x.userId===userId); if(rec) Store.remove('collections',rec.id); }
      else { c.collectors.push(userId); Store.insert('collections',{id:U.uid('col'),userId,targetType:'commission',targetId:commId,ts:Date.now()}); }
      c.collectCount=c.collectors.length; Store.save(); return {ok:true};
    },
    messages(commId){ return T('messages').filter(m=>m.commId===commId).sort((a,b)=>a.ts-b.ts); },
    sendMsg(commId, from, content){ const cw=canWrite(from,false); if(!cw.ok) return cw;
      Store.insert('messages',{id:U.uid('msg'),commId,from,content,ts:Date.now()}); return {ok:true}; },
    review(commId, from, to, score, content){
      const cw=canWrite(from,false); if(!cw.ok) return cw;
      if(!to) return {ok:false,msg:'无评价对象'};
      Store.insert('reviews',{id:U.uid('r'),commissionId:commId,from,to,score,content,ts:Date.now()});
      const tu=Store.find('users',to); if(tu){ tu.credit=Math.min(100,Math.max(0,tu.credit + (score>=4?1:(score<=2?-2:0)))); Store.save(); }
      return {ok:true};
    },
    checkExpire(){ const t=Date.now(); let changed=false;
      T('commissions').forEach(c=>{ if((c.status==='待接单')&&c.deadline<t){ c.status='已过期'; c.timeline.push({status:'已过期',ts:t}); changed=true; } });
      if(changed) Store.save(); }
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
      const g={ id:U.uid('g'), sellerId:data.sellerId, title:data.title, desc:data.desc, category:data.category,
        quality:data.quality, price:Number(data.price), origin:Number(data.origin)||0, location:data.location, contact:data.contact||'',
        bargainable:!!data.bargainable, status:'在售', orderNo:genOrderNo('GD'),
        images:(data.images&&data.images.length)?data.images:[U.placeholder(data.title.slice(0,4),300,300)], collectCount:0, collectors:[],
        buyerId:null, soldAt:null, createdAt:now(), updatedAt:now() };
      Store.insert('goods',g); Store.audit('发布闲置',g.title,data.sellerId); return {ok:true, goods:g};
    },
    update(id, patch){ const g=Store.find('goods',id); if(!g||g.status==='已售出') return null; patch.updatedAt=Date.now(); return Store.update('goods',id,patch); },
    offshelf(id){ const g=Store.find('goods',id); if(!g) return null; return Store.update('goods',id,{status:'已下架',updatedAt:Date.now()}); },
    onshelf(id){ const g=Store.find('goods',id); if(!g||g.status!=='已下架') return null; return Store.update('goods',id,{status:'在售',updatedAt:Date.now()}); },
    collect(goodsId, userId){ const g=Store.find('goods',goodsId); if(!g) return {ok:false};
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      if(g.collectors.includes(userId)){ g.collectors=g.collectors.filter(x=>x!==userId); const rec=Store.all('collections').find(c=>c.targetType==='goods'&&c.targetId===goodsId&&c.userId===userId); if(rec) Store.remove('collections',rec.id); }
      else { g.collectors.push(userId); Store.insert('collections',{id:U.uid('col'),userId,targetType:'goods',targetId:goodsId,ts:Date.now()}); }
      g.collectCount=g.collectors.length; Store.save(); return {ok:true};
    },
    want(goodsId, userId, note){
      const cw=canWrite(userId,true); if(!cw.ok) return cw;
      const g=Store.find('goods',goodsId); if(!g) return {ok:false,msg:'物品不存在'};
      if(g.sellerId===userId) return {ok:false,msg:'不能想要自己的物品'};
      if(g.status!=='在售') return {ok:false,msg:'该物品当前不可预订'};
      if(T('goodsWants').some(w=>w.goodsId===goodsId&&w.userId===userId&&w.status==='待处理')) return {ok:false,msg:'你已发送过想要'};
      Store.insert('goodsWants',{id:U.uid('gw'),goodsId,userId,note:note||'',ts:Date.now(),status:'待处理'});
      notify(g.sellerId,'闲置预订',User.get(userId)?.name+' 想要你的《'+g.title+'》','goods',goodsId);
      return {ok:true};
    },
    wants(sellerId){ return T('goodsWants').filter(w=>{ const g=Store.find('goods',w.goodsId); return g&&g.sellerId===sellerId; }); },
    acceptWant(wantId){
      const w=Store.find('goodsWants',wantId); if(!w) return {ok:false};
      const g=Store.find('goods',w.goodsId); if(!g||g.status!=='在售') return {ok:false,msg:'物品已不可预订'};
      Store.update('goodsWants',wantId,{status:'已接受'});
      g.status='已预订'; g.buyerId=w.userId; g.updatedAt=Date.now(); Store.save();
      Store.where('goodsWants',x=>x.goodsId===w.goodsId && x.id!==wantId && x.status==='待处理').forEach(o=>Store.update('goodsWants',o.id,{status:'已拒绝'}));
      notify(w.userId,'闲置预订',User.get(g.sellerId)?.name+' 接受了你对《'+g.title+'》的预订','goods',g.id);
      return {ok:true};
    },
    rejectWant(wantId){ Store.update('goodsWants',wantId,{status:'已拒绝'}); return {ok:true}; },
    pay(goodsId, userId){
      const cw=canWrite(userId,false); if(!cw.ok) return cw;
      const g=Store.find('goods',goodsId); if(!g) return {ok:false,msg:'物品不存在'};
      if(g.sellerId===userId) return {ok:false,msg:'不能购买自己的物品'};
      if(g.status==='已售出'||g.status==='已下架') return {ok:false,msg:'物品不可购买'};
      if(g.status==='已预订' && g.buyerId!==userId) return {ok:false,msg:'该物品已被他人预订'};
      const wB=User.wallet(userId), wS=User.wallet(g.sellerId);
      if(wB.balance<g.price) return {ok:false,msg:'钱包余额不足（可在「我的-钱包」查看演示余额）'};
      const orderNo = g.orderNo||genOrderNo('GD');
      wB.balance-=g.price; wS.balance+=g.price;
      g.status='已售出'; g.buyerId=userId; g.soldAt=Date.now(); g.updatedAt=Date.now(); Store.save();
      // 双流水：买家支出 + 卖家收入
      Store.insert('transactions',{id:U.uid('t'),type:'闲置购买',refId:goodsId,from:userId,to:g.sellerId,amount:g.price,balanceAfter:wB.balance,ts:Date.now(),desc:'购买《'+g.title+'》',orderNo});
      Store.insert('transactions',{id:U.uid('t'),type:'闲置收入',refId:goodsId,from:userId,to:g.sellerId,amount:g.price,balanceAfter:wS.balance,ts:Date.now(),desc:'售出《'+g.title+'》收入',orderNo});
      // 拒绝其他待处理想要
      Store.where('goodsWants',x=>x.goodsId===goodsId&&x.status==='待处理').forEach(o=>Store.update('goodsWants',o.id,{status:'已拒绝'}));
      notify(g.sellerId,'闲置售出',User.get(userId)?.name+' 购买了你的《'+g.title+'》','goods',goodsId);
      Store.audit('闲置交易',g.title,userId);
      return {ok:true};
    },
    remove(id){ const g=Store.find('goods',id); if(!g) return false; Store.remove('goods',id);
      Store.where('goodsWants',w=>w.goodsId===id).forEach(w=>Store.remove('goodsWants',w.id)); Store.save(); return true; },
    report(goodsId, userId, reason){ const cw=canWrite(userId,false); if(!cw.ok) return cw;
      Store.insert('reports',{id:U.uid('rp'),reporterId:userId,targetType:'goods',targetId:goodsId,reason,status:'待处理',ts:Date.now()}); return {ok:true}; }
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
    handle(id, result){ Store.update('reports',id,{status:'已处理',result,handledAt:Date.now()}); Store.audit('处理举报',id,Store.getSession()); }
  };

  /* ============ Admin ============ */
  const Admin = {
    is(userId){ const u=Store.find('users',userId); return !!u&&!!u.isAdmin; },
    ban(userId){ Store.update('users',userId,{banned:true}); Store.audit('禁言',userId,Store.getSession()); },
    unban(userId){ Store.update('users',userId,{banned:false}); Store.audit('启用',userId,Store.getSession()); },
    setCredit(userId,v){ Store.update('users',userId,{credit:Math.max(0,Math.min(100,Number(v)||0))}); Store.audit('调整信用分','用户 '+userId+' → '+v,Store.getSession()); },
    stats(){ return {
      users:T('users').filter(u=>!u.isAdmin).length, posts:T('posts').length, commissions:T('commissions').length,
      goods:T('goods').length, txAmount:T('transactions').filter(t=>t.type!=='委托退款').reduce((s,t)=>s+t.amount,0),
      reports:T('reports').filter(r=>r.status==='待处理').length,
      hotTags:(function(){ const m={}; T('posts').forEach(p=>p.tags.forEach(t=>m[t]=(m[t]||0)+1)); return Object.entries(m).sort((a,b)=>b[1]-a[1]).slice(0,8); })(),
      commByStatus: (function(){ const m={}; T('commissions').forEach(c=>m[c.status]=(m[c.status]||0)+1); return m; })(),
      goodsByStatus: (function(){ const m={}; T('goods').forEach(g=>m[g.status]=(m[g.status]||0)+1); return m; })()
    }; },
    logs(){ return T('auditLogs').sort((a,b)=>b.ts-a.ts); }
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

  return { Auth, User, Post, Comment, Comm, Goods, Notif, Wallet, Collect, Report, Admin, Search, canWrite };
})();
// 启动时检查过期委托
try{ S.Comm.checkExpire(); }catch(e){}