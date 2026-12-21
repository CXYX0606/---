/* store.js —— localStorage 封装、数据模型、种子数据
 * 说明：数据读写统一经 service 层；本文件只负责持久化与种子。
 * 字段口径沿用业务自洽命名：anonymous（是否匿名）/ quality（成色）/ origin（原价）/
 * bargainable（可议价）/ acceptedBy（接单人）/ targetType+targetId（通用引用）等。
 */
window.Store = (function(){
  const KEY = 'campushub_db_v5';
  const SESSION = 'campushub_session';
  let db = null;
  let saveError = null;
  let saveToastShown = false;
  /* 演示模式（config.js 显式开启）才注入本地种子；线上默认只展示云端数据。
   * 这样列表条数与云端一致、多端可互通；断网时为空状态而不是本地假数据。 */
  const DEMO = !!(window.CAMPUSHUB_CONFIG && window.CAMPUSHUB_CONFIG.demo);
  const SEED_USER_IDS = ['u_admin','u1','u2','u3','u4','u5','u6','u7'];

  function defaultDB(){ return {
    users:[], posts:[], comments:[], likes:[], follows:[], collegeFollows:[], collections:[],
    commissions:[], bids:[], goods:[], goodsWants:[], transactions:[], reviews:[],
    notifications:[], messages:[], reports:[], aiKnowledge:[], wallets:[], auditLogs:[],
    commSubmissions:[], commCancelRequests:[], commArbitrations:[],
    colleges:[], creditRules:[], creditLogs:[], creditConfig:{initial:100,min:0,max:100}, meta:{ ver:1 }
  }; }

  function load(){ if(db) return db; try{ const raw=localStorage.getItem(KEY); if(raw){ db=JSON.parse(raw); if(!db.meta) db.meta={ver:1};
      /* 完整性检查：关键字段缺失则重新初始化，避免旧/残缺数据导致渲染崩溃 */
      if(!Array.isArray(db.users)||!Array.isArray(db.posts)||!Array.isArray(db.commissions)||!Array.isArray(db.goods)||!Array.isArray(db.colleges)){ db=defaultDB(); if(DEMO) seed(); else ensureStatic(); save(); return db; }
      /* 旧版本地库迁移：非演示模式清掉历史种子数据，避免与云端数据混排 */
      const stripped = DEMO ? false : stripSeedRecords(db);
      /* 字段补全：确保数组字段存在，防止 undefined.length/includes */
      const ensureArr=(o,fields)=>{ fields.forEach(f=>{ if(!Array.isArray(o[f])) o[f]=[]; }); };
      ensureArr(db,['commSubmissions','commCancelRequests','commArbitrations']);
      db.users.forEach(u=>ensureArr(u,['follows','fans']));
      /* 旧库字段补全：昵称/实名信息，避免读回默认“未提交” */
      db.users.forEach(u=>{
        if(!u.nickname) u.nickname = u.name;
        if(!u.idCardType) u.idCardType = '';
        if(!u.idCardNo) u.idCardNo = '';
        if(!u.realNameStatus) u.realNameStatus = u.verified ? '已通过' : '未提交';
        if(u.realNameSubmitAt==null) u.realNameSubmitAt = null;
        if(u.realNameAuditAt==null) u.realNameAuditAt = null;
        if(u.realNameAuditor==null) u.realNameAuditor = null;
        if(!u.realNameRejectReason) u.realNameRejectReason = '';
        if(u.nicknameUpdatedAt==null) u.nicknameUpdatedAt = null;
      });
      db.posts.forEach(p=>ensureArr(p,['tags','images','likes','collects']));
      db.commissions.forEach(c=>{ ensureArr(c,['images','timeline','collectors']); if(typeof c.collectCount!=='number') c.collectCount=0; });
      db.goods.forEach(g=>{ ensureArr(g,['images','collectors']); if(typeof g.collectCount!=='number') g.collectCount=0; });
      ensureStatic();
      if(stripped) save();
      return db; } }catch(e){}
    db = defaultDB(); if(DEMO) seed(); else ensureStatic(); save(); return db; }
  function save(){ try{ localStorage.setItem(KEY, JSON.stringify(db)); saveError=null; return true; }catch(e){ saveError=e; if(window&&window.console) console.warn('[Store] saveError 本地存储写入失败（可能超出浏览器配额），本次改动未持久化：', e&&e.message);
    /* 回滚到上一次成功持久化的状态，避免内存与磁盘脱节导致后续读写基于未持久化数据 */
    try{ const raw=localStorage.getItem(KEY); if(raw){ db=JSON.parse(raw); if(!db.meta) db.meta={ver:1}; } }catch(re){}
    /* 前端弹窗提示（节流，避免连续 save 失败刷屏） */
    if(window && window.U && U.toastError && !saveToastShown){ saveToastShown=true; U.toastError('本地存储写入失败，本次改动已回滚，请清理浏览器存储后重试'); setTimeout(()=>{ saveToastShown=false; }, 3000); }
    return false; } }
  function reset(){ db=defaultDB(); if(DEMO) seed(); else ensureStatic(); save(); return db; }

  /* ============ 静态字典（学院/信用规则）============
   * 这些是平台配置而非用户内容，任何模式都保留；种子业务数据只在 DEMO 模式注入。 */
  function seedColleges(){ return [
      {id:'col1',name:'人工智能学院',icon:'🤖',desc:'聚焦人工智能与机器学习前沿'},
      {id:'col2',name:'文旅与公共管理学院',icon:'🏛️',desc:'培养文旅运营与公共管理人才'},
      {id:'col3',name:'智能网联学院',icon:'🛰️',desc:'智能网联汽车与车联网技术'},
      {id:'col4',name:'食品健康学院',icon:'🍎',desc:'食品科学与健康营养研究'},
      {id:'col5',name:'数字商贸学院',icon:'💼',desc:'数字化商业与电子商务创新'},
      {id:'col6',name:'艺术与新媒体学院',icon:'🎨',desc:'艺术设计与新媒体创作'},
      {id:'col7',name:'智慧城建学院',icon:'🏙️',desc:'智慧城市与建筑工程技术'},
      {id:'col8',name:'智能制造学院',icon:'⚙️',desc:'智能制造与工业自动化'}
  ]; }
  function ensureStatic(){
    if(!Array.isArray(db.colleges) || !db.colleges.length) db.colleges = seedColleges();
    if(!Array.isArray(db.creditRules)) db.creditRules=[];
    const existCodes=new Set(db.creditRules.map(r=>r.code));
    seedRules().forEach(sr=>{ if(!existCodes.has(sr.code)){ db.creditRules.push(sr); } else { const r=db.creditRules.find(x=>x.code===sr.code); if(r.scene==null) r.scene=sr.scene; if(r.desc==null) r.desc=sr.desc; if(r.delta==null) r.delta=sr.delta; } });
    const sc=seedConfig(); db.creditConfig=db.creditConfig||{};
    Object.keys(sc).forEach(k=>{ if(db.creditConfig[k]==null) db.creditConfig[k]=sc[k]; });
  }
  /* 旧存储迁移：清理历史种子业务数据（只认种子确定性 id / 种子用户引用，不碰云端 UUID 记录） */
  function stripSeedRecords(d){
    let changed=false;
    /* 旧版本曾把云端 UUID 直接当本地 id 存（没有 cloudId），补上 cloudId 才能参与“以云端为准”的清理 */
    const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    ['posts','comments','commissions','goods','bids','goodsWants','reviews','notifications','collections','likes','follows','reports','transactions'].forEach(function(t){
      (d[t]||[]).forEach(function(r){ if(r && !r.cloudId && typeof r.id==='string' && UUID_RE.test(r.id)){ r.cloudId=r.id; changed=true; } });
    });
    const seedUser=id=>SEED_USER_IDS.indexOf(id)>=0;
    const isPost=id=>typeof id==='string' && /^p\d+$/.test(id);
    const isComment=id=>typeof id==='string' && (/^c\d+$/.test(id)||/^cR\d+$/.test(id));
    const isComm=id=>typeof id==='string' && /^m\d+$/.test(id);
    const isGoods=id=>typeof id==='string' && /^g\d+$/.test(id);
    const isSeedObj=id=>isPost(id)||isComment(id)||isComm(id)||isGoods(id);
    const take=(table,pred)=>{ const rows=Array.isArray(d[table])?d[table]:[]; const kept=rows.filter(pred); if(kept.length!==rows.length){ d[table]=kept; changed=true; } };
    take('users', u=>!seedUser(u&&u.id));
    take('posts', p=>!isPost(p&&p.id));
    take('comments', c=>!isComment(c&&c.id));
    take('commissions', c=>!isComm(c&&c.id));
    take('goods', g=>!isGoods(g&&g.id));
    take('bids', b=>b && !seedUser(b.userId) && !isComm(b.commissionId));
    take('goodsWants', w=>w && !seedUser(w.userId) && !isGoods(w.goodsId));
    take('likes', l=>l && !seedUser(l.userId) && !(isSeedObj(l.targetId)));
    take('collections', c=>c && !seedUser(c.userId) && !(isSeedObj(c.targetId)));
    take('follows', f=>f && !seedUser(f.from) && !seedUser(f.to));
    take('reviews', r=>r && !seedUser(r.from) && !seedUser(r.to) && !isComm(r.commissionId));
    take('transactions', t=>t && !seedUser(t.from) && !seedUser(t.to) && !isSeedObj(t.refId));
    take('notifications', n=>n && !seedUser(n.userId) && !isSeedObj(n.refId));
    take('reports', r=>r && !seedUser(r.reporterId) && !isSeedObj(r.targetId));
    take('commSubmissions', r=>r && !seedUser(r.submitterId) && !isComm(r.commissionId));
    take('commCancelRequests', r=>r && !seedUser(r.requesterId) && !isComm(r.commissionId));
    take('commArbitrations', r=>r && !seedUser(r.applicantId) && !isComm(r.commissionId));
    take('wallets', w=>w && !seedUser(w.userId));
    take('auditLogs', a=>a && !(a.detail==='种子数据已生成' || seedUser(a.operator)));
    return changed;
  }

  /* 表访问：非演示模式过滤掉任何残留的种子记录（双保险） */
  function all(t){ const rows=db[t]||[]; return DEMO ? rows : rows.filter(x=>!(x&&x.seed)); }
  /* 按本地 id 查找；未命中再按云端 id（cloudId）回退。
   * 后台列表跳转带的是云端 UUID，而同步到本地的记录 id 是 cloud_<uuid>，
   * 这里统一兼容，让详情页用云端 id 也能打开。 */
  function find(t, id){ if(id==null) return undefined; const rows=db[t]||[]; return rows.find(x=>x.id===id) || rows.find(x=>x.cloudId===id); }
  function findIdx(t, id){ return (db[t]||[]).findIndex(x=>x.id===id); }
  function insert(t, obj){ (db[t]=db[t]||[]).push(obj); save(); return obj; }
  function update(t, id, patch){ const i=findIdx(t,id); if(i<0) return null; db[t][i]=Object.assign(db[t][i],patch); save(); return db[t][i]; }
  function remove(t, id){ const i=findIdx(t,id); if(i>=0){ db[t].splice(i,1); save(); return true; } return false; }
  function where(t, fn){ return (db[t]||[]).filter(fn); }

  /* 会话 */
  function setSession(uid){ localStorage.setItem(SESSION, uid); }
  function getSession(){ return localStorage.getItem(SESSION); }
  function clearSession(){ localStorage.removeItem(SESSION); }

  /* 审计留痕 */
  function audit(action, detail, operator){ db.auditLogs.push({ id:U.uid('log'), action, detail:detail||'', operator:operator||null, ts:Date.now() }); save(); }

  /* ============ 信用规则与配置种子（供 seed 与 load 合并复用） ============ */
  function seedRules(){ return [
    // —— 负向规则 ——
    {code:'TRADE_CANCEL',     name:'交易过程中无故取消交易',         delta:-5,  enabled:true, scene:'委托', desc:'接单后因个人原因取消，冻结款退还并扣分'},
    {code:'ORDER_TIMEOUT',    name:'接单后超时未完成',               delta:-8,  enabled:true, scene:'委托', desc:'进入进行中后超过约定时长未交付'},
    {code:'NO_REVIEW',        name:'交易完成长期未评价',             delta:-2,  enabled:true, scene:'委托', desc:'订单完成后 7 日内未评价对方'},
    {code:'REPORT_VERIFIED',  name:'论坛打广告/辱骂他人，经举报核实', delta:-10, enabled:true, scene:'论坛', desc:'举报核实通过，按规则扣分'},
    {code:'FAKE_GOODS',       name:'发布虚假/欺诈闲置商品',          delta:-12, enabled:true, scene:'闲置', desc:'商品被举报核实为虚假或欺诈'},
    {code:'REFUND_FRAUD',     name:'恶意申请退款',                   delta:-6,  enabled:true, scene:'闲置', desc:'多次无正当理由申请退款'},
    {code:'REAL_NAME_FAKE',   name:'实名认证信息造假',               delta:-15, enabled:true, scene:'实名', desc:'实名审核发现证件造假，驳回并扣分'},
    // —— 正向规则 ——
    {code:'GOOD_REVIEW',      name:'交易获得好评（≥4星）',           delta:+1,  enabled:true, scene:'委托', desc:'每次好评自动 +1，上限 100'},
    {code:'BAD_REVIEW',       name:'交易收到差评',                   delta:-2,  enabled:true, scene:'闲置', desc:'闲置交易完成互评收到差评，自动扣分'},
    {code:'ORDER_DONE',       name:'按时完成委托订单',               delta:+2,  enabled:true, scene:'委托', desc:'订单正常进入已完成状态'},
    {code:'CONTINUOUS_GOOD',  name:'连续 3 次好评守信奖励',          delta:+3,  enabled:true, scene:'委托', desc:'累计连续 3 次好评触发一次额外奖励'},
    // —— 论坛内容质量类 ——
    {code:'POST_FEATURED',    name:'优质帖子被加精',                 delta:+3,  enabled:true, scene:'论坛', desc:'帖子被管理员加精，鼓励优质内容'},
    {code:'POST_DELETED',     name:'帖子被管理员删除',               delta:-3,  enabled:true, scene:'论坛', desc:'帖子因违规/低质被管理员删除'},
    {code:'AD_SPAM',          name:'频繁发布广告',                   delta:-8,  enabled:true, scene:'论坛', desc:'多次发布广告帖，经核实扣分'},
    // —— 闲置交易类 ——
    {code:'GOODS_SHIPPED',    name:'闲置按时发货',                   delta:+1,  enabled:true, scene:'闲置', desc:'闲置商品按时发货并完成交易'},
    {code:'PRICE_FRAUD',      name:'闲置恶意抬价/虚假标价',          delta:-4,  enabled:true, scene:'闲置', desc:'商品价格异常或恶意抬价，经核实扣分'},
    {code:'BUYER_NO_CONFIRM', name:'买家收货后长期不确认',           delta:-2,  enabled:true, scene:'闲置', desc:'闲置成交后超过 7 日未确认收货'},
    // —— 申诉恢复类 ——
    {code:'APPEAL_SUCCESS',   name:'申诉成功恢复信用',               delta:+5,  enabled:true, scene:'申诉', desc:'用户申诉经管理员核实通过，恢复信用'},
    {code:'NO_VIOLATION_30D', name:'连续 30 天无违规自动恢复',       delta:+5,  enabled:true, scene:'申诉', desc:'30 天内无任何扣分记录，自动恢复 +5'}
  ]; }
  function seedConfig(){ return {
    initial:80, min:0, max:100,
    excellent:85, good:60,            // 等级阈值：≥85 优秀，≥60 良好，否则待改进
    lowThreshold:40,                  // 低于此分禁止发布/接单
    warnThreshold:60,                 // 低于此分进入预警名单
    recoverStreak:3,                  // 连续好评次数触发 CONTINUOUS_GOOD
    noReviewDays:7                    // 多少天未评价触发 NO_REVIEW
  }; }

  /* ============ 种子数据 ============ */
  function seed(){
    const now = Date.now();
    const D = (n)=> now - n*86400000;
    const H = (n)=> now - n*3600000;
    const orderNo = (pfx,i)=> pfx + String(20260000000 + i*137);

    // 学院（八学院固定，名称不得改动）
    db.colleges = seedColleges();

    // 8 个用户（含管理员），分配到八学院
    db.users = [
      {id:'u_admin',isAdmin:true,name:'管理员',sid:'admin',password:'admin123',class:'平台管理员',phone:'13800000000',avatar:U.placeholder('管',64,64),college:'col1',verified:true,credit:100,bio:'平台管理员',banned:false,follows:[],fans:[],createdAt:D(120)},
      {id:'u1',name:'张明',sid:'20210001',password:'123456',class:'人工智能2101',phone:'13812345678',avatar:U.placeholder('张',64,64),college:'col1',verified:true,credit:95,bio:'热爱编程的大三学生',banned:false,follows:['u2','u3'],fans:['u2','u3','u4'],createdAt:D(100)},
      {id:'u2',name:'李婷',sid:'20210002',password:'123456',class:'数字商贸2102',phone:'13987654321',avatar:U.placeholder('李',64,64),college:'col5',verified:true,credit:92,bio:'爱学习的女生',banned:false,follows:['u1'],fans:['u1','u5'],createdAt:D(98)},
      {id:'u3',name:'王浩',sid:'20210003',password:'123456',class:'文旅公管2101',phone:'13711112222',avatar:U.placeholder('王',64,64),college:'col2',verified:true,credit:88,bio:'四六级冲鸭',banned:false,follows:['u1','u4'],fans:['u1'],createdAt:D(90)},
      {id:'u4',name:'陈静',sid:'20210004',password:'123456',class:'智能制造2103',phone:'13633334444',avatar:U.placeholder('陈',64,64),college:'col8',verified:false,credit:80,bio:'机械女孩',banned:false,follows:['u3'],fans:['u1','u3'],createdAt:D(80)},
      {id:'u5',name:'刘洋',sid:'20210005',password:'123456',class:'智能网联2101',phone:'13555556666',avatar:U.placeholder('刘',64,64),college:'col3',verified:true,credit:90,bio:'车联网研究',banned:false,follows:['u2'],fans:['u2'],createdAt:D(70)},
      {id:'u6',name:'赵雪',sid:'20210006',password:'123456',class:'艺术新媒体2102',phone:'13477778888',avatar:U.placeholder('赵',64,64),college:'col6',verified:true,credit:85,bio:'设计爱好者',banned:false,follows:[],fans:[],createdAt:D(60)},
      {id:'u7',name:'孙强',sid:'20210007',password:'123456',class:'智慧城建2102',phone:'13399990000',avatar:U.placeholder('孙',64,64),college:'col7',verified:false,credit:70,bio:'考研中',banned:false,follows:['u1'],fans:[],createdAt:D(50)}
    ];
    // 钱包（演示余额，足够覆盖交易演示）
    db.wallets = db.users.map(u=>({ id:U.uid('w'), userId:u.id, balance: u.isAdmin?0:200.00, createdAt:u.createdAt }));

    // 论坛帖子（八学院每学院≥3帖+1通知，三处同源；前15条保留ID供评论引用）
    const postSeed = [
      // p1-p3 人工智能学院
      ['u1','高数期末复习攻略','#高数','col1',false,false],
      ['u1','求助：电脑蓝屏怎么办','#求助','col1',false,false],
      ['u5','考研数据结构推荐书目','#考研','col1',false,false],
      // p4-p5 文旅与公共管理学院
      ['u3','四六级听力怎么练','#四六级','col2',false,false],
      ['u3','选课系统又崩了','#选课','col2',false,true],
      // p6-p7 智能网联学院
      ['u5','智能网联汽车实验报告分享','#实验','col3',false,false],
      ['u5','车联网协议栈学习笔记','#学习','col3',false,false],
      // p8-p9 食品健康学院
      ['u4','食品营养学重点整理','#学习','col4',false,false],
      ['u4','食堂二楼新窗口测评','#食堂','col4',false,false],
      // p10-p11 数字商贸学院
      ['u2','电商运营案例分析','#学习','col5',false,false],
      ['u2','求一份管理学原理笔记','#求助','col5',true,false],
      // p12 艺术与新媒体学院
      ['u6','海报作业求点评','#求助','col6',false,false],
      // p13 智慧城建学院
      ['u7','BIM建模入门经验分享','#学习','col7',false,false],
      // p14-p15 智能制造学院
      ['u4','机械制图作业求带','#求助','col8',false,false],
      ['u4','智能制造产线实习心得','#实习','col8',false,false],
      // p16-p23 八学院活动通知（各1条）
      ['u_admin','人工智能学院学术讲座通知','#活动','col1',true,false],
      ['u_admin','文旅学院社会实践动员会','#活动','col2',true,false],
      ['u_admin','智能网联技术沙龙通知','#活动','col3',true,false],
      ['u_admin','食品健康实验开放日','#活动','col4',true,false],
      ['u_admin','数字商贸创新创业大赛','#活动','col5',true,false],
      ['u_admin','艺术与新媒体毕业展通知','#活动','col6',true,false],
      ['u_admin','智慧城建实地考察活动','#活动','col7',true,false],
      ['u_admin','智能制造产线参观通知','#活动','col8',true,false],
      // p24-p32 补足各学院至≥3帖
      ['u1','机器学习入门书单推荐','#学习','col1',false,false],
      ['u3','公共管理案例分析','#学习','col2',false,false],
      ['u5','自动驾驶感知算法讨论','#讨论','col3',false,false],
      ['u4','食品安全检测标准解读','#学习','col4',false,false],
      ['u2','直播带货运营技巧','#学习','col5',false,false],
      ['u6','短视频剪辑教程分享','#学习','col6',false,false],
      ['u6','新媒体运营实习心得','#实习','col6',false,false],
      ['u7','智慧工地技术应用','#学习','col7',false,false],
      ['u7','城建项目管理模板分享','#学习','col7',false,false]
    ];
    /* 帖子正文（按标题写真实内容，避免演示占位文案） */
    const POST_TEXT = {
      '高数期末复习攻略':'期末周把高数（上）的复习提纲整理了一遍：极限与连续、导数与微分、中值定理、不定积分、定积分应用五块，每块列了常考题型和两道例题。建议先把课本例题过一遍，再刷历年期末卷，最后两天只看错题。要电子版的评论区留言，我发群里。',
      '求助：电脑蓝屏怎么办':'今早开机突然蓝屏，提示 0x0000007B，重启三次都一样。重插过内存条、也换了一根新的，还是在进系统前就崩。安全模式能进，怀疑是上次更新的驱动有问题。有同学遇到过吗，求一个排查顺序。',
      '考研数据结构推荐书目':'准备 26 考研，408 的数据结构想找一本能吃透的书。现在在看王道单科，配严蔚敏的教材做补充，但代码题还是没思路。想问问学长学姐还有没有别的推荐，最好带习题解析。',
      '四六级听力怎么练':'六级听力一直卡在 150 分上下。最近试了精听：一句一句听写，对完答案再跟读三遍，两周下来正确率明显上来了。泛听别浪费通勤时间，走路听真题原文就够。有一起练的可以约图书馆三楼。',
      '选课系统又崩了':'选课系统又崩了，页面一直转圈，刷新就是 502。宿舍四个人同时抢一门公选，全都没进去。听说往年凌晨一点反而好进，今晚准备定闹钟再试。有抢到的同学说说几点进去的吗？',
      '智能网联汽车实验报告分享':'感知实验做完了，报告整理成三部分：激光雷达点云预处理、相机与雷达的时间同步、融合后的目标检测结果。附了雨天和夜间的对比数据，雨天漏检率大概高了 8 个百分点。做同一套实验的同学可以对照看看。',
      '车联网协议栈学习笔记':'这周把车联网协议栈梳理了一遍，从物理层到应用层，重点记了 DSRC 和 C-V2X 的差异，以及 BSM、SPaT 几种消息的用途。做成了一张分层图，考前看一遍比翻书快。需要的评论区说一声。',
      '食品营养学重点整理':'食品营养学的重点集中在六大营养素、能量计算和各类人群膳食指南。我把 DRIs 里常用的几个表抄成了一页，蛋白质、脂肪供能比这些计算题一定要会。考前一周就靠这一页反复看。',
      '食堂二楼新窗口测评':'食堂二楼新开的窗口今天去试了：麻辣香锅自选，人均 12 块左右，米饭免费加。味道偏重，微辣也够辣，排队大概十分钟。相比一楼套餐性价比高一些，推荐错峰，十二点以后人少。',
      '电商运营案例分析':'课上分析了一个校园文创店的运营案例：三个月做到月销 800 单，靠开学季的宿舍地推加社群复购。最有意思的是它的转化漏斗，从曝光到下单只用了两步，比传统电商短很多。整理成 PPT 了，需要的找我。',
      '求一份管理学原理笔记':'管理学原理下周随堂测，我上课漏了两节，笔记不全。想求一份完整的课堂笔记，可以付费，也可以拿我的经济学笔记交换。重点是组织行为那几章和几个经典理论模型。',
      '海报作业求点评':'校园音乐节海报做完了，主视觉用紫绿撞色，想表达年轻和夜晚的感觉。自己看有点花，但老师说要有冲突感。想听大家的意见，特别是标题和日期的层级是不是不够清楚。',
      'BIM建模入门经验分享':'BIM 入门踩过的坑记录一下：先定项目基点和标高，再建轴网，族库别用太复杂的；Revit 版本尽量和课程一致，不然会提示版本不兼容。练手从一栋小教学楼开始，两天能出第一版模型。',
      '机械制图作业求带':'这周作业是支架的三视图加一个剖视图，画了两遍还是被退回，说剖面线方向不对。有没有同学能带一下，主要是剖切位置和可见轮廓那部分，可以请喝奶茶。',
      '智能制造产线实习心得':'在智能制造产线实习三个月，最有感触的是节拍：工位再快，瓶颈工位不改善，整线产量上不去。另外 MES 报工一定要及时，不然数据全是假的。写了一份实习总结，可以给准备实习的同学参考。',
      '人工智能学院学术讲座通知':'本周五晚七点，学院报告厅举办「大模型与智能体在校园场景的落地」讲座。主讲人为企业算法负责人，会讲到检索增强与工具调用，并现场演示一个校园问答智能体。座位先到先得，建议提前十分钟入场。',
      '文旅学院社会实践动员会':'暑期社会实践动员会：本次主题为乡村振兴与文旅融合，组队前往周边两个县做调研。会上讲选题、分组与经费报销流程，报名后统一建群。大一同学也可参加，计入实践学分。',
      '智能网联技术沙龙通知':'本期技术沙龙聊 C-V2X 外场测试，包括路侧单元部署与时延测量。现场会带一套测试设备演示。周四下午三点，实验楼 302，限 30 人，先报名先得。',
      '食品健康实验开放日':'实验室开放日：可参观理化检测与微生物两个实验室，并现场做一次农残快检。想了解实验流程或准备做大创的同学都欢迎，请穿实验服、长发扎起。',
      '数字商贸创新创业大赛':'创新创业大赛开始报名，赛道分校园服务、内容电商、数据分析三类。初赛提交商业计划书，决赛路演。一等奖 2000 元并推荐参加省赛，报名截止本月底。',
      '艺术与新媒体毕业展通知':'毕业展开展：视觉传达、数字媒体、动画三个方向共 80 余件作品，含两组交互装置。展期两周，工作日晚上同样开放，欢迎来看展拍照。',
      '智慧城建实地考察活动':'实地考察安排：前往装配式建筑工地，观摩预制构件吊装与灌浆工艺，现场由工程师讲解。早上八点集合，统一乘校车，安全帽由学院提供。名额 40 人。',
      '智能制造产线参观通知':'组织企业参观：前往本地一家汽车零部件工厂，参观自动化装配线与仓储机器人，并安排工程师座谈，可咨询就业与实习。报名后需提交身份证信息用于入园登记。',
      '机器学习入门书单推荐':'入门书单三本：先用《统计学习方法》打公式基础，再用《机器学习》（西瓜书）补算法直觉，最后用《动手学深度学习》写代码。顺序别反，不然容易被公式劝退。',
      '公共管理案例分析':'案例分析课要交 3000 字报告，我整理了一个通用框架：背景与问题界定、利益相关方、方案比较、实施与评估。套这个框架写起来快很多，附一份范文结构。',
      '自动驾驶感知算法讨论':'最近在讨论 BEV 与多传感器融合。纯视觉在逆光和雨天还是不稳，加毫米波雷达后鲁棒性明显好一些，但标定与同步成本上来了。想找同学一起复现一篇开源方案。',
      '食品安全检测标准解读':'两个标准经常被混：GB 2760 是添加剂使用，GB 2762 是污染物限量。做课程报告一定要写清标准号和年份，检测方法对应 GB 5009 系列。整理了一张对照表。',
      '直播带货运营技巧':'几个实操点：选品要看退货率而不是只看佣金；前 30 秒必须把利益点说清；停留时长比转化率更早反映问题。我们小组用这套方法把单场 GMV 做到了原来的两倍。',
      '短视频剪辑教程分享':'剪辑入门三步走：先粗剪去废镜头，再统一字幕样式，最后调节奏加转场。导出 1080P 30 帧就够，别盲目上 4K。附一条校园 vlog 的时间线截图。',
      '新媒体运营实习心得':'实习三个月，最大的体会是选题比拍摄重要。同一个校园题材，换一个提问式标题，播放量能差五倍。另外一定要建自己的素材库，临时找图最耗时间。',
      '智慧工地技术应用':'几个落地应用：塔吊限位与吊钩可视化、人员实名制闸机、扬尘噪声在线监测。数据汇总到一个平台，项目经理在手机上就能看。真正的难点是网络和供电，不是软件。',
      '城建项目管理模板分享':'常用三张表：进度计划（横道图加关键线路）、质量检查记录、安全隐患台账。每周更新一次，例会照着讲，比写长篇报告有用。模板已整理，评论区可索取。'
    };
    /* 帖子配图（本地实拍素材，缺失时自动不显示） */
    const POST_IMG = { '高数期末复习攻略':'images/posts/study.jpg', '食堂二楼新窗口测评':'images/posts/canteen.jpg', '海报作业求点评':'images/posts/poster.jpg', '人工智能学院学术讲座通知':'images/posts/lecture.jpg' };
    db.posts = postSeed.map((p,i)=>{ const id='p'+(i+1); const ts=D(32-i);
      const col = db.colleges.find(c=>c.id===p[3]);
      return { id, authorId:p[0], title:p[1],
        content: POST_TEXT[p[1]] || (p[1]+'。'+(p[4]?'活动时间地点详见正文，欢迎报名参加。':'欢迎在评论区交流讨论。')),
        tags:[p[2]], college:p[3], isNotice:!!p[4], anonymous:!!p[5],
        images: POST_IMG[p[1]]?[POST_IMG[p[1]]]:[], likes:[], collects:[], commentCount:0, reportCount:0,
        noticeMeta: p[4] ? { eventTime: D(-3-i), location: (col?col.name:'')+'活动中心', sponsor: p[3], cover: POST_IMG[p[1]]||'', pinned: i<3, signups:['u2','u3','u5'] } : null,
        createdAt:ts, updatedAt:ts };
    });

    // 评论（按帖子主题对应，内容与正文一致；含楼中楼）
    const CMT_SEED = [
      ['高数期末复习攻略','u2','整理得很清楚，极限那块正好卡住我'],
      ['高数期末复习攻略','u3','求电子版，评论区蹲一个'],
      ['高数期末复习攻略','u5','期末就靠这份提纲了，谢谢'],
      ['求助：电脑蓝屏怎么办','u2','先更新显卡驱动试试，我上次就是这个问题'],
      ['求助：电脑蓝屏怎么办','u6','也可能是硬盘模式变了，进 BIOS 看下 AHCI'],
      ['考研数据结构推荐书目','u5','王道配合视频过一遍就够了，代码题一定要手写'],
      ['考研数据结构推荐书目','u2','收藏了，谢谢学长'],
      ['四六级听力怎么练','u5','精听确实有用，我这样练涨了 20 分'],
      ['四六级听力怎么练','u2','阅读先看题干再定位，比通读快很多'],
      ['选课系统又崩了','u4','凌晨一点亲测能进，我蹲了两晚'],
      ['选课系统又崩了','u2','今年虽然扩容了，但还是抢不到'],
      ['智能网联汽车实验报告分享','u2','雨天漏检这块能发下原始数据吗'],
      ['车联网协议栈学习笔记','u1','分层图求一份，考试要用'],
      ['食品营养学重点整理','u3','DRIs 那几个表确实是重点，计算题必考'],
      ['食堂二楼新窗口测评','u3','中午去试了，微辣就很辣，量很足'],
      ['食堂二楼新窗口测评','u5','十二点半去基本不用排队'],
      ['电商运营案例分析','u3','转化漏斗那段能展开讲讲吗'],
      ['求一份管理学原理笔记','u6','我有完整笔记，可以换你的经济学笔记'],
      ['海报作业求点评','u5','标题再大一号会更清楚，配色挺好的'],
      ['BIM建模入门经验分享','u7','版本不兼容这个坑我也踩了，装 2020 版就好'],
      ['机械制图作业求带','u7','剖面线跟着剖切箭头方向走，私聊发你图'],
      ['智能制造产线实习心得','u2','节拍这段说到点上了，实习总结能借我看看吗'],
      ['人工智能学院学术讲座通知','u1','会去，报告厅几点开门'],
      ['文旅学院社会实践动员会','u3','请问大一能报名吗'],
      ['智能网联技术沙龙通知','u5','C-V2X 时延测量这块很感兴趣'],
      ['食品健康实验开放日','u4','开放日需要提前登记吗'],
      ['数字商贸创新创业大赛','u2','组队还缺一个做数据的'],
      ['艺术与新媒体毕业展通知','u6','毕业展几点关门，想下班过去'],
      ['智慧城建实地考察活动','u7','安全帽现场发还是自己带'],
      ['智能制造产线参观通知','u4','参观能问到实习机会吗'],
      ['机器学习入门书单推荐','u1','西瓜书公式太多，建议先看统计学习方法'],
      ['公共管理案例分析','u3','框架很实用，范文结构能发一份吗'],
      ['自动驾驶感知算法讨论','u5','复现算我一个，我这边有标定工具'],
      ['食品安全检测标准解读','u4','两个标准确实容易混，对照表求分享'],
      ['直播带货运营技巧','u2','退货率这点太真实了'],
      ['短视频剪辑教程分享','u6','导出 4K 是真的没必要，文件还大'],
      ['新媒体运营实习心得','u2','选题比拍摄重要，深有同感'],
      ['智慧工地技术应用','u7','供电确实是难点，工地经常断电'],
      ['城建项目管理模板分享','u7','三张表模板求一份']
    ];
    const pidOf = t => { const p=db.posts.find(x=>x.title===t); return p?p.id:'p1'; };
    db.comments = CMT_SEED.map((c,i)=>({ id:'c'+(i+1), postId:pidOf(c[0]), authorId:c[1], content:c[2], parentId:null, likes:[], createdAt:H(40-i), updatedAt:H(40-i), ts:H(40-i) }));
    // 楼中楼回复
    db.comments.push({ id:'cR1', postId:pidOf('高数期末复习攻略'), authorId:'u1', content:'@李婷 已经发群里了，查收～', parentId:'c1', likes:[], createdAt:H(28), updatedAt:H(28), ts:H(28) });
    db.comments.push({ id:'cR2', postId:pidOf('四六级听力怎么练'), authorId:'u3', content:'@刘洋 坚持两周就能感觉到差别，加油', parentId:'c8', likes:[], createdAt:H(6), updatedAt:H(6), ts:H(6) });

    // 帖子点赞 / 收藏
    db.likes = [
      {id:U.uid('l'),targetType:'post',targetId:'p1',userId:'u2',ts:H(19)},
      {id:U.uid('l'),targetType:'post',targetId:'p1',userId:'u3',ts:H(18)},
      {id:U.uid('l'),targetType:'post',targetId:'p1',userId:'u5',ts:H(17)},
      {id:U.uid('l'),targetType:'post',targetId:'p3',userId:'u2',ts:H(15)},
      {id:U.uid('l'),targetType:'post',targetId:'p6',userId:'u1',ts:H(12)},
      {id:U.uid('l'),targetType:'post',targetId:'p7',userId:'u1',ts:H(10)}
    ];
    db.collections = [
      {id:U.uid('col'),userId:'u2',targetType:'post',targetId:'p3',ts:H(12)},
      {id:U.uid('col'),userId:'u1',targetType:'post',targetId:'p5',ts:H(8)},
      {id:U.uid('col'),userId:'u1',targetType:'goods',targetId:'g5',ts:H(5)},
      {id:U.uid('col'),userId:'u2',targetType:'goods',targetId:'g1',ts:H(3)},
      {id:U.uid('col'),userId:'u1',targetType:'commission',targetId:'m9',ts:H(4)}
    ];
    // 关注关系
    db.follows = [];
    db.users.forEach(u=>{ (u.follows||[]).slice().forEach(fid=>{ db.follows.push({id:U.uid('f'),from:u.id,to:fid,ts:D(50)}); }); });
    db.users.forEach(u=>{ u.fans = db.follows.filter(f=>f.to===u.id).map(f=>f.from); u.follows = db.follows.filter(f=>f.from===u.id).map(f=>f.to); });

    // 12 条委托订单（覆盖：已完成×2 待验收 进行中 已接单 待接单×5 已取消 已过期）
    const commSeed = [
      // 发布人, 标题, 描述, 分类, 价格, 地点, 可议价, 状态
      ['u1','代取菜鸟驿站快递','帮取一个包裹，驿站A区12号柜，今天18点前','代取快递',8,'菜鸟驿站A区',false,'已完成'],
      ['u2','代买食堂午饭','二食堂三楼随便买，预算15含饭钱','代买代购',15,'二食堂',true,'已完成'],
      ['u3','辅导英语口语','陪练半小时口语，六级备考','学习辅导',30,'图书馆三楼',false,'待验收'],
      ['u4','分享机械制图笔记','上节课笔记拍照发我即可','资料分享',5,'线上',false,'进行中'],
      ['u5','跑腿取打印件','帮取打印资料，教学楼B打印室','跑腿办事',6,'教学楼B',false,'已接单'],
      ['u1','代取快递（大件）','一个大箱子，需要小推车','代取快递',12,'菜鸟驿站B区',true,'待接单'],
      ['u6','代购美术用品','校门口画材店买一盒马克笔','代买代购',20,'校门口',false,'已取消'],
      ['u3','辅导高数作业','几道积分题不会，求讲解','学习辅导',25,'自习室',false,'已过期'],
      ['u2','跑腿送文件','把文件从经管楼送到计科楼','跑腿办事',10,'经管楼',false,'待接单'],
      ['u5','代取快递（小件）','一个小信封','代取快递',5,'菜鸟驿站A区',false,'待接单'],
      ['u4','资料分享：考研真题','有偿分享近三年机械原理真题','资料分享',15,'线上',false,'待接单'],
      ['u7','其他：帮忙填问卷','填一份调研问卷，5分钟搞定','其他',3,'线上',false,'待接单']
    ];
    /* 委托配图（按订单类型匹配本地实拍素材） */
    const TASK_IMG = ['images/task/parcel.jpg','images/posts/canteen.jpg','','images/posts/study.jpg','images/task/printout.jpg','images/task/parcel.jpg','images/goods/g6.jpg','images/posts/study.jpg','images/task/printout.jpg','images/task/parcel.jpg','images/posts/study.jpg',''];
    db.commissions = commSeed.map((c,i)=>{
      const id='m'+(i+1); const ts=D(10-i); const status=c[7];
      // 截止时间：已过期用过去时间，其余用未来时间，避免误判
      const deadline = status==='已过期' ? now - 86400000 : now + (i+1)*86400000 + 3600000*3;
      const obj={ id, publisherId:c[0], title:c[1], desc:c[2], category:c[3], price:c[4], deadline,
        location:c[5], bargainable:!!c[6], status, acceptedBy:null, orderNo:orderNo('CM',i),
        frozen:false, images:TASK_IMG[i]?[TASK_IMG[i]]:[],
        timeline:[{status:'待接单',ts}], collectCount:0, collectors:[], createdAt:ts, updatedAt:ts };
      // 接单人（已完成/待验收/进行中/已接单都有接单人）
      if(['已完成','待验收','进行中','已接单'].includes(status)){
        obj.acceptedBy = c[0]==='u1'?'u2':'u1';
        obj.timeline.push({status:'已接单',ts:ts+3600000});
      }
      if(['已完成','待验收','进行中'].includes(status)) obj.timeline.push({status:'进行中',ts:ts+7200000});
      if(status==='待验收') obj.timeline.push({status:'待验收',ts:ts+9000000});
      if(status==='已完成'){ obj.timeline.push({status:'待验收',ts:ts+9000000}); obj.timeline.push({status:'已完成',ts:ts+86400000}); }
      if(status==='已取消') obj.timeline.push({status:'已取消',ts:ts+5000000});
      if(status==='已过期') obj.timeline.push({status:'已过期',ts:now-3600000});
      return obj;
    });
    // 接单申请
    db.bids = [
      {id:U.uid('b'),commissionId:'m1',userId:'u2',quote:8,note:'我现在就去取',ts:D(9),status:'选中'},
      {id:U.uid('b'),commissionId:'m1',userId:'u3',quote:8,note:'我也能取',ts:D(9),status:'未选中'},
      {id:U.uid('b'),commissionId:'m2',userId:'u1',quote:15,note:'我去食堂顺路',ts:D(8),status:'选中'},
      {id:U.uid('b'),commissionId:'m3',userId:'u1',quote:30,note:'我可以陪练',ts:D(7),status:'选中'},
      {id:U.uid('b'),commissionId:'m4',userId:'u1',quote:5,note:'我有笔记',ts:D(6),status:'选中'},
      {id:U.uid('b'),commissionId:'m5',userId:'u2',quote:6,note:'正好要去教学楼B',ts:D(5),status:'选中'},
      {id:U.uid('b'),commissionId:'m6',userId:'u3',quote:12,note:'我有小推车',ts:D(4),status:'待选'},
      {id:U.uid('b'),commissionId:'m9',userId:'u6',quote:10,note:'我顺路',ts:H(8),status:'待选'}
    ];
    // 互评
    db.reviews = [
      {id:U.uid('r'),commissionId:'m1',from:'u1',to:'u2',score:5,content:'取件很快，态度好',ts:D(1)},
      {id:U.uid('r'),commissionId:'m1',from:'u2',to:'u1',score:5,content:'付款爽快',ts:D(1)},
      {id:U.uid('r'),commissionId:'m2',from:'u2',to:'u1',score:4,content:'饭有点凉了',ts:H(2)},
      {id:U.uid('r'),commissionId:'m2',from:'u1',to:'u2',score:5,content:'沟通愉快',ts:H(2)}
    ];

    // 12 件闲置物品（含已售出/已预订/已下架/在售）
    const goodsSeed = [
      // 卖家, 标题, 描述, 分类, 成色, 售价, 原价, 地点, 可小刀, 状态
      ['u1','iPad mini6 9成新','自用半年，无磕碰，配原装充电器','数码电子','九成新',1800,2199,'校内面交',true,'已售出'],
      ['u2','高数教材同济版','用了一学期，有少量笔记','图书教材','八成新',15,39,'校内面交',false,'已售出'],
      ['u3','英语六级真题集','近五年真题，几乎全新','图书教材','九成新',20,45,'校内面交',true,'已预订'],
      ['u4','机械制图工具套装','圆规直尺套装，毕业出','生活用品','八成新',25,68,'校内面交',false,'已预订'],
      ['u5','罗技无线鼠标','用了一年，功能正常','数码电子','八成新',60,129,'校内面交',true,'在售'],
      ['u6','马克笔36色套装','设计课买的，用得少','美妆个护','九成新',80,168,'校内面交',false,'在售'],
      ['u1','篮球（斯伯丁）','打了半年，气密良好','运动户外','七成新',80,180,'操场面交',true,'在售'],
      ['u2','优衣库卫衣M码','买小了没穿过','衣物鞋包','全新',90,149,'校内面交',false,'在售'],
      ['u3','考研政治笔记','手写笔记，很详细','图书教材','八成新',10,0,'线上发图',false,'在售'],
      ['u4','台灯护眼款','宿舍用，毕业出','生活用品','九成新',35,89,'校内面交',true,'在售'],
      ['u5','Switch游戏卡带塞尔达','通关出','数码电子','九成新',180,299,'校内面交',false,'已下架'],
      ['u6','画板A3带支架','美术课用，几乎没用过','其他闲置','九成新',40,99,'校内面交',true,'在售']
    ];
    db.goods = goodsSeed.map((g,i)=>{
      const id='g'+(i+1); const ts=D(12-i); const status=g[9];
      const obj={ id, sellerId:g[0], title:g[1], desc:g[2], category:g[3], quality:g[4], price:g[5], origin:g[6],
        location:g[7], bargainable:!!g[8], status, orderNo:orderNo('GD',i),
        images:['images/goods/g'+(i+1)+'.jpg'], collectCount:0, collectors:[], buyerId:null, soldAt:null,
        createdAt:ts, updatedAt:ts };
      if(status==='已售出'){ obj.buyerId = g[0]==='u1'?'u2':'u1'; obj.soldAt=ts+86400000; }
      if(status==='已预订'){ obj.buyerId = g[0]==='u1'?'u3':'u2'; }
      return obj;
    });
    // 闲置想要（已预订物品对应"已接受"想要记录）
    db.goodsWants = [
      {id:U.uid('gw'),goodsId:'g3',userId:'u5',note:'想要，能便宜点吗',ts:D(2),status:'已接受'},
      {id:U.uid('gw'),goodsId:'g4',userId:'u1',note:'想要，什么时候方便面交',ts:D(1),status:'已接受'},
      {id:U.uid('gw'),goodsId:'g5',userId:'u3',note:'有意，能小刀吗',ts:H(6),status:'待处理'},
      {id:U.uid('gw'),goodsId:'g5',userId:'u6',note:'想要鼠标',ts:H(4),status:'待处理'}
    ];
    // 计数重算
    db.posts.forEach(p=>{ p.likes = db.likes.filter(l=>l.targetType==='post'&&l.targetId===p.id).map(l=>l.userId);
      p.collects = db.collections.filter(c=>c.targetType==='post'&&c.targetId===p.id).map(c=>c.userId);
      p.commentCount = db.comments.filter(c=>c.postId===p.id).length; });
    db.goods.forEach(g=>{ g.collectors = db.collections.filter(c=>c.targetType==='goods'&&c.targetId===g.id).map(c=>c.userId); g.collectCount=g.collectors.length; });
    db.commissions.forEach(c=>{ c.collectors = db.collections.filter(x=>x.targetType==='commission'&&x.targetId===c.id).map(x=>x.userId); c.collectCount=c.collectors.length; });

    // 交易流水（含 orderNo）
    db.transactions = [
      {id:U.uid('t'),type:'委托结算',refId:'m1',from:'u1',to:'u2',amount:8,balanceAfter:192,ts:D(1),desc:'委托 m1 完成结算',orderNo:'CM20260000000'},
      {id:U.uid('t'),type:'委托结算',refId:'m2',from:'u2',to:'u1',amount:15,balanceAfter:185,ts:H(2),desc:'委托 m2 完成结算',orderNo:'CM20260000137'},
      {id:U.uid('t'),type:'闲置购买',refId:'g1',from:'u2',to:'u1',amount:1800,balanceAfter:200,ts:D(1),desc:'闲置 g1 已售出',orderNo:'GD20260000000'},
      {id:U.uid('t'),type:'闲置收入',refId:'g1',from:'u2',to:'u1',amount:1800,balanceAfter:2000,ts:D(1),desc:'卖家收到货款',orderNo:'GD20260000000'},
      {id:U.uid('t'),type:'闲置购买',refId:'g2',from:'u1',to:'u2',amount:15,balanceAfter:200,ts:H(20),desc:'闲置 g2 已售出',orderNo:'GD20260000137'},
      {id:U.uid('t'),type:'闲置收入',refId:'g2',from:'u1',to:'u2',amount:15,balanceAfter:203,ts:H(20),desc:'卖家收到货款',orderNo:'GD20260000137'}
    ];

    // 通知（覆盖：点赞/评论/关注/接单申请/订单状态/闲置预订/闲置售出）
    db.notifications = [
      {id:U.uid('n'),userId:'u1',type:'点赞',content:'李婷 赞了你的帖子《高数期末复习攻略》',refType:'post',refId:'p1',read:false,ts:H(19)},
      {id:U.uid('n'),userId:'u1',type:'评论',content:'李婷 评论了你的帖子《高数期末复习攻略》',refType:'post',refId:'p1',read:false,ts:H(18)},
      {id:U.uid('n'),userId:'u1',type:'关注',content:'李婷 关注了你',refType:'user',refId:'u2',read:false,ts:D(50)},
      {id:U.uid('n'),userId:'u1',type:'接单申请',content:'王浩 申请接单《代取快递（大件）》',refType:'commission',refId:'m6',read:false,ts:D(4)},
      {id:U.uid('n'),userId:'u2',type:'订单状态',content:'你的委托《代取菜鸟驿站快递》已完成',refType:'commission',refId:'m1',read:true,ts:D(1)},
      {id:U.uid('n'),userId:'u2',type:'闲置预订',content:'王浩 想要你的《高数教材同济版》',refType:'goods',refId:'g2',read:false,ts:D(2)},
      {id:U.uid('n'),userId:'u1',type:'闲置售出',content:'李婷 购买了你的《iPad mini6 9成新》',refType:'goods',refId:'g1',read:true,ts:D(1)},
      {id:U.uid('n'),userId:'u1',type:'点赞',content:'陈静 赞了你的帖子《求助：电脑蓝屏怎么办》',refType:'post',refId:'p4',read:false,ts:H(5)}
    ];

    // AI 校园知识库（≥30 条）
    db.aiKnowledge = [
      {id:'k1',q:['选课','抢课','教务系统'],a:'选课一般在教务系统进行，高峰期容易卡顿，建议凌晨或清晨访问。先选必修再选公选，注意学分上限。'},
      {id:'k2',q:['四六级','英语','听力','六级','四级'],a:'四六级备考建议：听力多听真题精听，阅读先看题再定位关键词，写作背模板，翻译积累常见句型。每天坚持2小时，2个月可见效。'},
      {id:'k3',q:['图书馆','占座','自习','座位'],a:'图书馆开放时间一般7:00-22:30，高峰期需早起排队。可用校园卡刷卡入馆，座位先到先得，离开超过30分钟视为放弃。'},
      {id:'k4',q:['宿舍','报修','维修','宿管'],a:'宿舍设施报修请在后勤报修系统提交，或到宿管处登记，注明楼栋号、房间号、故障描述，一般1-3个工作日处理。'},
      {id:'k5',q:['考研','研究生','复习','上岸'],a:'考研复习建议分三轮：基础阶段(3-6月)过课本，强化阶段(7-9月)刷题，冲刺阶段(10-12月)真题模拟。数学重基础，英语重真题，政治重时政。'},
      {id:'k6',q:['社团','招新','活动','百团'],a:'社团招新一般在开学第一周，百团大战现场报名。加入2-3个为宜，注意活动时间与学业平衡。'},
      {id:'k7',q:['食堂','吃饭','菜品','饭'],a:'食堂一般11:00-13:00、17:00-19:00供餐。各食堂特色菜不同，可关注学校公众号每周菜单。刷校园卡支付，支持微信支付宝充值。'},
      {id:'k8',q:['奖助学金','奖学金','补助','助学金'],a:'奖学金分国家奖学金、校级奖学金、企业奖学金，一般按学年综测排名评定。助学金需提交家庭经济情况证明，每学年申请一次。'},
      {id:'k9',q:['教务','流程','手续','办事'],a:'常见教务手续：选课、退课、补考、缓考、转专业、休学、毕业。在教务系统或教务处办理，注意各流程截止时间。'},
      {id:'k10',q:['校园卡','一卡通','充值','饭卡'],a:'校园卡可在食堂、超市、图书馆、洗澡使用。充值方式：圈存机、微信小程序、支付宝生活号。丢失请到一卡通中心挂失补办。'},
      {id:'k11',q:['快递','取件','菜鸟','包裹'],a:'快递一般放在菜鸟驿站，凭取件码取件。大件在B区，小件在A区。取件免费，代取可发委托。'},
      {id:'k12',q:['二手','闲置','交易','出物'],a:'校园二手交易推荐使用本平台「闲置」板块，校内面交最安全。注意验货后再付款，贵重物品建议当面测试。'},
      {id:'k13',q:['转专业','换专业'],a:'转专业一般在大一末或大二初申请，需满足绩点要求并通过学院考核。具体政策以教务处当年通知为准，建议提前咨询辅导员。'},
      {id:'k14',q:['挂科','补考','重修'],a:'挂科后一般有补考机会，补考不过需重修。重修需在教务系统选课并缴纳学分费。建议及时关注补考安排，避免影响毕业。'},
      {id:'k15',q:['体测','体育','跑步','800米'],a:'大学生体测包括身高体重、肺活量、50米、坐位体前屈、立定跳远、引体向上/仰卧起坐、800/1000米。每年一次，不及格需补测。'},
      {id:'k16',q:['请假','病假','事假'],a:'请假需在教务或学工系统提交申请，病假附医院证明，事假说明原因。3天以内辅导员审批，超过需院系审批。'},
      {id:'k17',q:['宿舍','断电','熄灯','门禁'],a:'宿舍一般23:00熄灯断电，门禁同样23:00。部分宿舍楼有自习室可通宵。注意用电安全，禁用大功率电器。'},
      {id:'k18',q:['网费','校园网','宽带','WiFi'],a:'校园网需在信息中心开通，按月或按学期计费。高峰期可能限速。连接SSID后在认证页面用学号登录。'},
      {id:'k19',q:['打印','复印','打印店'],a:'校内打印店一般在教学楼或图书馆附近，黑白0.1元/张，彩色0.5元起。可U盘或微信传文件。'},
      {id:'k20',q:['洗衣','洗衣机','洗衣房'],a:'宿舍楼一般有公共洗衣房，扫码支付使用。注意分开深浅色衣物，贵重衣物建议手洗或送干洗。'},
      {id:'k21',q:['医保','报销','医疗'],a:'大学生医保一般在入学时统一办理，校医院就诊可报销。校外就医需保留票据，按学校规定流程报销。'},
      {id:'k22',q:['兼职','实习','打工'],a:'校内勤工助学岗位可关注学工系统；校外兼职注意安全，谨防诈骗，不交押金、不刷单。实习可关注就业中心发布的岗位。'},
      {id:'k23',q:['就业','秋招','春招','简历'],a:'秋招一般9-11月，春招3-4月。提前准备简历、项目经历，多参加宣讲会。学校就业中心提供简历修改与模拟面试。'},
      {id:'k24',q:['毕业','论文','答辩'],a:'毕业需完成学分、毕业论文（设计）并通过答辩。论文注意查重率要求，答辩前多与导师沟通修改。'},
      {id:'k25',q:['选课','退课','公选','学分'],a:'公选课注意学分要求与开课时间，退课有截止时间。抢不到热门课可关注退课释放的名额，或下学期再选。'},
      {id:'k26',q:['驾照','驾校','学车'],a:'大学期间考驾照时间充裕，校内或附近驾校可咨询。注意选择正规驾校，签订合同，警惕低价陷阱。'},
      {id:'k27',q:['考试','复习','备考','期末'],a:'期末复习建议提前2-3周开始，梳理重点、做往年真题、组建学习小组。合理分配时间，避免熬夜。'},
      {id:'k28',q:['心理','咨询','压力','情绪'],a:'学校心理中心提供免费心理咨询，可预约。压力大时多与朋友家人沟通，适当运动放松。如有严重情绪问题及时求助。'},
      {id:'k29',q:['安全','防骗','诈骗'],a:'谨防电信诈骗：不轻信陌生来电、不点陌生链接、不向陌生账户转账。遇到"刷单""中奖""退款"等一律警惕，及时报警。'},
      {id:'k30',q:['交通','校车','班车','出行'],a:'校区之间一般有校车，刷卡或扫码乘坐。校外出行可乘公交地铁，注意末班车时间。'},
      {id:'k31',q:['证件','学生证','补办'],a:'学生证丢失可到教务处补办，需带照片和身份证明。补办期间可用校园卡或教务系统证明身份。'},
      {id:'k32',q:['快递代取','代取','跑腿'],a:'需要代取快递可以在「委托」板块发布代取快递任务，填写驿站位置、时间和预算，等待同学接单。'}
    ];

    // 举报（进入后台待处理）
    db.reports = [
      {id:U.uid('rp'),reporterId:'u5',targetType:'post',targetId:'p11',reason:'内容不实/疑似广告',status:'待处理',verifyStatus:'待审核',ts:H(5)},
      {id:U.uid('rp'),reporterId:'u3',targetType:'goods',targetId:'g9',reason:'价格异常，疑似虚假',status:'待处理',verifyStatus:'待审核',ts:H(3)}
    ];

    // 信用规则配置（可扩展，不写死在业务代码里）
    // delta<0 为扣分，delta>0 为加分；scene 标记触发场景；autoRecover 标记可自动恢复
    db.creditRules = seedRules();
    // 信用配置：初始分/上下限/等级阈值/低信用门槛/恢复参数
    db.creditConfig = seedConfig();
    db.creditLogs = [];

    // 用户字段补全：昵称/实名信息/信用（向后兼容旧数据）
    db.users.forEach(u=>{
      if(!u.nickname) u.nickname = u.name;
      if(!u.idCardType) u.idCardType = '';
      if(!u.idCardNo) u.idCardNo = '';
      if(!u.realNameStatus) u.realNameStatus = u.verified ? '已通过' : '未提交';
      if(u.realNameSubmitAt==null) u.realNameSubmitAt = null;
      if(u.realNameAuditAt==null) u.realNameAuditAt = null;
      if(u.realNameAuditor==null) u.realNameAuditor = null;
      if(!u.realNameRejectReason) u.realNameRejectReason = '';
      if(u.nicknameUpdatedAt==null) u.nicknameUpdatedAt = null;
    });

    // 委托字段补全：取消原因/责任方/已扣分标记
    db.commissions.forEach(c=>{
      if(!c.cancelReason) c.cancelReason = '';
      if(!c.cancelBy) c.cancelBy = null;
      if(!c.cancelPenalized) c.cancelPenalized = false;
    });

    // 举报字段补全：核实状态/核实说明/已扣分标记
    db.reports.forEach(r=>{
      if(!r.verifyStatus) r.verifyStatus = r.status==='已处理' ? '核实通过' : '待审核';
      if(!r.verifyReason) r.verifyReason = '';
      if(!r.penalized) r.penalized = false;
    });

    audit('系统初始化','种子数据已生成','system');

    /* 标记种子记录：仅 DEMO 模式可见；线上模式加载时会清理掉旧种子数据 */
    ['users','posts','comments','likes','follows','collections','commissions','bids','goods','goodsWants',
      'transactions','reviews','notifications','messages','reports','wallets','auditLogs'].forEach(function(t){
      (db[t]||[]).forEach(function(r){ if(r && typeof r==='object') r.seed = true; });
    });
  }

  /* ============ 云端数据同步：拉帖子/委托/闲置/评论填充本地 Store ============ */
  /* upsert 辅助：按 cloudId 或 id 匹配已有记录，存在则更新，不存在则插入 */
  function upsertByCloudId(table, cloudItem, mapper, idPrefix){
    if(!cloudItem || !cloudItem.id) return null;
    var exist = all(table).find(x=>x.cloudId===cloudItem.id || x.id===cloudItem.id);
    var mapped = mapper(cloudItem) || {};
    if(exist){
      /* 只更新业务字段，保留本地扩展字段（likes/collects/collectors 等本地维护的数组） */
      var patch = Object.assign({}, mapped);
      delete patch.id; delete patch.cloudId;
      return update(table, exist.id, patch);
    }
    var rec = Object.assign({ id:(idPrefix||'cloud_')+cloudItem.id, cloudId:cloudItem.id }, mapped);
    return insert(table, rec);
  }
  /* 以云端为准：云端完整列表里已不存在的本地云记录（被删除/下架）从本机移除。
   * 只处理带 cloudId 且非本机待同步的记录；返回清理条数。 */
  function pruneMissingCloud(table, cloudRows, limit){
    if(!Array.isArray(cloudRows) || cloudRows.length >= (limit||100)) return 0;
    var ids = {};
    cloudRows.forEach(function(r){ if(r&&r.id) ids[r.id]=true; });
    var removed = 0;
    all(table).slice().forEach(function(x){
      if(!x || !x.cloudId || x.pendingSync) return;
      if(!ids[x.cloudId]){ remove(table, x.id); removed++; }
    });
    return removed;
  }
  function ensureUser(uid, college){
    if(uid && !find('users', uid)){
      insert('users',{ id:uid, name:'云端用户', nickname:'云端用户', sid:'-', class:'', phone:'',
        avatar:window.U?U.placeholder('云',64,64):'', college:college||'col1',
        verified:false, credit:80, bio:'', banned:false, isAdmin:false,
        follows:[], fans:[], createdAt:Date.now(), profileLoaded:false });
    }
  }
  /* 公开作者资料：批量拉取昵称/头像，替换 ensureUser 生成的「云端用户」占位 */
  async function loadPublicProfiles(ids){
    if(!window.API || !API.isOnline() || !API.publicProfiles) return;
    var uniq = [];
    (ids||[]).forEach(function(id){ if(id && uniq.indexOf(id)<0) uniq.push(id); });
    if(!uniq.length) return;
    try{
      var rows = await API.publicProfiles(uniq);
      var changed = false;
      (Array.isArray(rows)?rows:[]).forEach(function(p){
        if(!p || !p.id) return;
        var u = find('users', p.id);
        var patch = { profileLoaded:true };
        if(p.nickname) patch.nickname = p.nickname;
        if(p.name){ patch.name = p.name; if(!p.nickname && (!u || !u.nickname || u.nickname==='云端用户')) patch.nickname = p.name; }
        if(p.avatarUrl) patch.avatar = p.avatarUrl;
        if(u) update('users', p.id, patch);
        else insert('users', { id:p.id, name:p.name||'云端用户', nickname:patch.nickname||p.name||'云端用户',
          sid:'-', class:'', phone:'', avatar:p.avatarUrl||(window.U?U.placeholder('云',64,64):''),
          college:'col1', verified:false, credit:80, bio:'', banned:false, isAdmin:false,
          follows:[], fans:[], createdAt:Date.now(), profileLoaded:true });
        changed = true;
      });
      if(changed) save();
    }catch(e){ console.warn('[publicProfiles] 拉取失败', e&&e.message); }
  }
  /* 云端帖子 → 本地帖子字段（帖子同步与通知兜底拉取共用） */
  function mapCloudPost(p){
    return { authorId:p.authorId, title:p.title||'', content:p.content||'',
      tags:p.tags||[], college:p.collegeId, images:p.images||[],
      anonymous:!!p.anonymous, isNotice:!!p.isNotice,
      commentCount:p.commentCount||0, reportCount:0,
      likes:[], collects:[],
      createdAt:p.createdAt, updatedAt:p.updatedAt||p.createdAt, noticeMeta:null };
  }
  /* 通知里的 ref_id 可能是云端 UUID，尽量映射成本地 id */
  var REF_TABLES = { post:'posts', commission:'commissions', goods:'goods', user:'users' };
  function toLocalRefId(refType, refId){
    var table = REF_TABLES[refType];
    if(!table || !refId) return null;
    var hit = all(table).find(function(x){ return x.cloudId===refId || x.id===refId; });
    return hit ? hit.id : null;
  }
  /* 全量同步结束后再统一解析：收藏/点赞/通知里的云端 UUID → 本地 id。
   * 这些数据比内容先拉取时只能存 UUID，等内容到位后必须再映射一次，否则「我的收藏/点赞」会查不到对象。 */
  function resolveCloudRefs(){
    all('collections').forEach(function(c){
      var target = c && c.targetId && REF_TABLES[c.targetType] ? all(REF_TABLES[c.targetType]).find(function(x){ return x.cloudId===c.targetId || x.id===c.targetId; }) : null;
      if(target && target.id!==c.targetId) update('collections', c.id, { targetId:target.id });
    });
    all('likes').forEach(function(l){
      var table = l && l.targetType==='comment' ? 'comments' : 'posts';
      var target = l && l.targetId ? all(table).find(function(x){ return x.cloudId===l.targetId || x.id===l.targetId; }) : null;
      if(target && target.id!==l.targetId) update('likes', l.id, { targetId:target.id });
    });
    all('notifications').forEach(function(n){
      var refId = n && (n.refCloudId || n.refId);
      if(!n || !n.refType || !refId) return;
      var local = toLocalRefId(n.refType, refId);
      if(local && local!==n.refId) update('notifications', n.id, { refId:local });
    });
  }
  /* 按云端 id 确保帖子在本地：先查本地 cloudId，缺失则拉一次云端并 upsert。
   * 通知详情跳转使用，返回本地帖子或 null。 */
  async function ensureCloudPost(cloudId){
    if(!cloudId) return null;
    var local = all('posts').find(function(x){ return x.cloudId===cloudId || x.id===cloudId; });
    if(local) return local;
    if(!window.API || !API.isOnline()) return null;
    try{
      var rows = await API.rest('posts', {
        select:'id,author_id,title,content,tags,college_id,images,anonymous,is_notice,comment_count,status,created_at,updated_at',
        filters:{ id:'eq.'+cloudId }, limit:1, noCache:true
      });
      var rp = Array.isArray(rows) ? rows[0] : null;
      if(!rp || (rp.status && rp.status!=='active')) return null;
      ensureUser(rp.authorId, rp.collegeId);
      upsertByCloudId('posts', rp, mapCloudPost);
      await loadPublicProfiles([rp.authorId]);
      return all('posts').find(function(x){ return x.cloudId===rp.id || x.id===rp.id; }) || null;
    }catch(e){
      console.warn('[ensureCloudPost] 拉取失败', e&&e.message);
      return null;
    }
  }

  /* 详情页兜底：本地还没有该记录时，按云端 id 拉取一次并让调用方重渲染。
   * 返回 true 表示「已发起拉取，可先显示加载态」；同一 id 只尝试一次，避免反复请求。 */
  var _cloudTried = {}, _cloudDone = {};
  function isCloudId(id){ return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id||'')); }
  function ensureCloudOnce(table, id){
    if(!id || find(table, id) || !isCloudId(id)) return false;
    var key = table+':'+id;
    if(_cloudDone[key]) return false;
    if(_cloudTried[key]) return true;
    if(!window.API || !API.isOnline()) return false;
    _cloudTried[key] = true;
    var done = function(){ _cloudDone[key] = true; if(window.Router) Router.refresh(); };
    if(table==='users'){
      /* 用户走公开资料接口：loadPublicProfiles 会写入本地 users 表 */
      loadPublicProfiles([id]).then(done).catch(done);
      return true;
    }
    syncFromCloud().then(done).catch(done);
    return true;
  }

  /* 按需校正「我 ↔ 目标用户」的双向关注关系：用户主页渲染时调用。
   * 本机只同步过与我相关的关系，换设备或刚被对方关注/取关时可能陈旧；
   * 同一会话同一对用户只拉一次；拉取失败保持本地不动，绝不清空、也不默认成互关。 */
  var _pairTried = {}, _pairDone = {};
  function applyFollowPair(from, to, row){
    var exist = all('follows').find(function(f){ return f && f.from===from && f.to===to; });
    if(row && row.id){
      ensureUser(from); ensureUser(to);
      if(exist){ if(exist.cloudId!==row.id) update('follows', exist.id, {cloudId:row.id}); }
      else insert('follows', {from:from, to:to, ts:row.createdAt||Date.now(), cloudId:row.id});
      return true;
    }
    if(exist){
      /* 云端没有这条关系：本机是旧数据（其他设备已取关）。2 分钟内新建且未回包的记录保留 */
      if(!exist.cloudId && Date.now()-(exist.ts||0) < 120000) return false;
      remove('follows', exist.id); return true;
    }
    return false;
  }
  function rebuildPairFollows(ids){
    var uniqId = function(a){ return a.filter(function(v,i){ return a.indexOf(v)===i; }); };
    (ids||[]).forEach(function(id){
      var uu = find('users', id); if(!uu) return;
      uu.follows = uniqId(all('follows').filter(function(f){ return f.from===id; }).map(function(f){ return f.to; }));
      uu.fans = uniqId(all('follows').filter(function(f){ return f.to===id; }).map(function(f){ return f.from; }));
    });
    save();
  }
  async function ensureFollowPair(myId, uid){
    if(!myId || !uid || myId===uid) return false;
    if(!window.API || !API.isOnline()) return false;
    var key = myId+'>'+uid;
    if(_pairDone[key] || _pairTried[key]) return false;
    _pairTried[key] = true;
    try{
      var res = await Promise.all([
        API.rest('follows', {select:'id,follower_id,followee_id,created_at', filters:{follower_id:'eq.'+myId, followee_id:'eq.'+uid}, limit:1, noCache:true}),
        API.rest('follows', {select:'id,follower_id,followee_id,created_at', filters:{follower_id:'eq.'+uid, followee_id:'eq.'+myId}, limit:1, noCache:true})
      ]);
      if(!Array.isArray(res[0]) || !Array.isArray(res[1])){ _pairTried[key] = false; return false; }
      var changed = applyFollowPair(myId, uid, res[0][0]);
      if(applyFollowPair(uid, myId, res[1][0])) changed = true;
      if(changed) rebuildPairFollows([myId, uid]);
      _pairDone[key] = true;
      if(changed && window.Router) Router.refresh();
      return changed;
    }catch(e){
      _pairTried[key] = false;
      console.warn('[ensureFollowPair] 拉取失败', e&&e.message);
      return false;
    }
  }

  async function syncFromCloud(){
    if(!window.API || !API.isOnline()) return {newPosts:0,newComms:0,newGoods:0,newComments:0,ok:false,offline:true};
    var stats = {newPosts:0, newComms:0, newGoods:0, newComments:0, ok:false};
    var missingAuthors = [];
    var ensureUser = function(uid, college){
      if(!uid) return;
      var exist = find('users', uid);
      if(!exist){
        insert('users',{ id:uid, name:'云端用户', nickname:'云端用户', sid:'-', class:'', phone:'',
          avatar:window.U?U.placeholder('云',64,64):'', college:college||'col1',
          verified:false, credit:80, bio:'', banned:false, isAdmin:false,
          follows:[], fans:[], createdAt:Date.now(), profileLoaded:false });
        missingAuthors.push(uid);
      } else if(!exist.profileLoaded && exist.name==='云端用户'){
        missingAuthors.push(uid);
      }
    };
    /* 本机刚写入、云端回包未到时跳过同内容云端记录，避免重复副本（2 分钟窗口防止残留标记卡住） */
    var hasPendingLocal = function(table, pred){
      var nowTs = Date.now();
      return all(table).some(function(x){
        return !!x.pendingSync && (nowTs-(x.pendingAt||0)) < 120000 && pred(x);
      });
    };
    try{
      /* 拉帖子（upsert：云端更新会覆盖本地） */
      const posts = await API.rest('posts', {
        select:'id,author_id,title,content,tags,college_id,images,anonymous,is_notice,like_count,comment_count,created_at,updated_at',
        filters:{ status:'eq.active' },
        order:'created_at.desc', limit:100, noCache:true
      });
      if(Array.isArray(posts)){
        posts.forEach(rp=>{
          ensureUser(rp.authorId, rp.collegeId);
          if(hasPendingLocal('posts', function(x){
            return x.authorId===rp.authorId && x.title===rp.title && x.content===rp.content;
          })) return;
          const isNew = !all('posts').find(function(x){ return x.cloudId===rp.id || x.id===rp.id; });
          upsertByCloudId('posts', rp, mapCloudPost);
          if(isNew) stats.newPosts++;
        });
        pruneMissingCloud('posts', posts, 100);
      }
      /* 拉委托（upsert） */
      const comms = await API.rest('commissions', {
        select:'id,publisher_id,title,description,category,price,deadline,location,order_no,status,accepted_by,images,pickup_area,pickup_detail,dropoff_area,dropoff_detail,urgent,source_post_id,created_at,updated_at',
        order:'created_at.desc', limit:100, noCache:true
      });
      if(Array.isArray(comms)){
        comms.forEach(rc=>{
          ensureUser(rc.publisherId);
          if(rc.acceptedBy) ensureUser(rc.acceptedBy);
          const isNew = !all('commissions').find(function(x){ return x.cloudId===rc.id || x.id===rc.id; });
          upsertByCloudId('commissions', rc, function(c){
            const mapped = {
              publisherId:c.publisherId, title:c.title||'', desc:c.desc||'', category:c.category||'',
              price:Number(c.price)||0, deadline:c.deadline||0, location:c.location||'', bargainable:false,
              pickupArea:c.pickupArea||'', pickupDetail:c.pickupDetail||'',
              dropoffArea:c.dropoffArea||'', dropoffDetail:c.dropoffDetail||'', urgent:!!c.urgent,
              sourcePostId:c.sourcePostId||'',
              status:c.status||'待接单', acceptedBy:c.acceptedBy||null, orderNo:c.orderNo||'', frozen:false, frozenAmount:0,
              timeline:[{status:c.status||'待接单',ts:c.createdAt||Date.now()}],
              collectCount:0, collectors:[], createdAt:c.createdAt, updatedAt:c.updatedAt||c.createdAt
            };
            /* 云端有图才覆盖本机图，避免旧数据（images 为空）冲掉本机刚上传的图片 */
            if(Array.isArray(c.images) && c.images.length) mapped.images = c.images;
            return mapped;
          });
          if(isNew) stats.newComms++;
        });
        pruneMissingCloud('commissions', comms, 100);
      }
      /* 拉闲置（upsert） */
      const goods = await API.rest('goods', {
        select:'id,seller_id,title,description,category,quality,price,origin,location,location_area,location_detail,contact,order_no,status,buyer_id,sold_at,created_at,updated_at',
        order:'created_at.desc', limit:100, noCache:true
      });
      if(Array.isArray(goods)){
        goods.forEach(rg=>{
          ensureUser(rg.sellerId);
          if(rg.buyerId) ensureUser(rg.buyerId);
          const isNew = !all('goods').find(function(x){ return x.cloudId===rg.id || x.id===rg.id; });
          upsertByCloudId('goods', rg, function(g){
            return {
              sellerId:g.sellerId, title:g.title||'', desc:g.desc||'', category:g.category||'',
              quality:g.quality||'', price:Number(g.price)||0, origin:Number(g.origin)||0,
              location:g.location||'', locationArea:g.locationArea||'', locationDetail:g.locationDetail||'', contact:g.contact||'', bargainable:false,
              status:g.status||'在售', orderNo:g.orderNo||'',
              buyerId:g.buyerId||null, soldAt:g.soldAt||null,
              collectCount:0, collectors:[], createdAt:g.createdAt, updatedAt:g.updatedAt||g.createdAt
            };
          });
          if(isNew) stats.newGoods++;
        });
        pruneMissingCloud('goods', goods, 100);
      }
      /* 拉评论（upsert：评论跨设备可见；云端 post_id 映射为本地帖子 id） */
      const comments = await API.rest('comments', {
        select:'id,post_id,author_id,content,parent_id,like_count,status,created_at',
        filters:{ status:'eq.active' },
        order:'created_at.asc', limit:100, noCache:true
      });
      if(Array.isArray(comments)){
        comments.forEach(rc=>{
          ensureUser(rc.authorId);
          /* 帖子尚未同步到本地时先跳过，下一轮帖子到位后会自动补齐 */
          const post = all('posts').find(function(p){ return p.cloudId===rc.postId || p.id===rc.postId; });
          if(!post) return;
          if(hasPendingLocal('comments', function(x){
            return x.postId===post.id && x.authorId===rc.authorId && x.content===(rc.content||'');
          })) return;
          const parent = rc.parentId
            ? all('comments').find(function(c){ return c.cloudId===rc.parentId || c.id===rc.parentId; })
            : null;
          const rec = {
            postId: post.id, authorId: rc.authorId, content: rc.content||'',
            parentId: parent ? parent.id : null,
            createdAt: rc.createdAt||rc.ts, updatedAt: rc.updatedAt||rc.createdAt, ts: rc.createdAt||rc.ts
          };
          const exist = all('comments').find(function(c){ return c.cloudId===rc.id || c.id===rc.id; });
          if(exist){
            /* 只更新云端字段，保留本地维护的 likes */
            update('comments', exist.id, rec);
          } else {
            insert('comments', Object.assign({ id:'cloud_'+rc.id, cloudId:rc.id, likes:[], likeCount:Number(rc.likeCount)||0 }, rec));
            stats.newComments++;
          }
        });
        pruneMissingCloud('comments', comments, 100);
      }
      /* 闲置咨询（wants）与接单申请（bids）跨设备同步：卖家/发布人也能看到对方设备发起的互动 */
      try{
        const wants = await API.rest('wants', {select:'id,goods_id,user_id,note,status,created_at', limit:200, noCache:true});
        if(Array.isArray(wants)){
          wants.forEach(rw=>{
            const g=all('goods').find(x=>x.cloudId===rw.goodsId||x.id===rw.goodsId); if(!g) return;
            ensureUser(rw.userId);
            const rec={goodsId:g.id,userId:rw.userId,note:rw.note||'',status:rw.status||'待处理',ts:rw.createdAt,cloudId:rw.id};
            const ex=all('goodsWants').find(w=>w.cloudId===rw.id||w.id===rw.id
              ||(!w.cloudId && w.goodsId===g.id && w.userId===rw.userId && w.note===(rw.note||'')));
            if(ex) update('goodsWants',ex.id,rec); else insert('goodsWants',Object.assign({id:'cloud_'+rw.id},rec));
          });
        }
      }catch(e){ console.warn('[syncFromCloud] wants 失败', e&&e.message); }
      try{
        const bids = await API.rest('bids', {select:'id,commission_id,user_id,quote,note,status,created_at', limit:200, noCache:true});
        if(Array.isArray(bids)){
          bids.forEach(rb=>{
            const c=all('commissions').find(x=>x.cloudId===rb.commissionId||x.id===rb.commissionId); if(!c) return;
            ensureUser(rb.userId);
            const rec={commissionId:c.id,userId:rb.userId,quote:Number(rb.quote)||0,note:rb.note||'',status:rb.status||'待选',ts:rb.createdAt,cloudId:rb.id};
            const ex=all('bids').find(b=>b.cloudId===rb.id||b.id===rb.id
              ||(!b.cloudId && b.commissionId===c.id && b.userId===rb.userId));
            if(ex) update('bids',ex.id,rec); else insert('bids',Object.assign({id:'cloud_'+rb.id},rec));
          });
        }
      }catch(e){ console.warn('[syncFromCloud] bids 失败', e&&e.message); }
      await loadPublicProfiles(missingAuthors);
      resolveCloudRefs();
      save();
      stats.ok = true;
      return stats;
    }catch(e){ console.warn('[syncFromCloud] 拉取失败', e); return stats; }
  }

  /* ============ 用户个人数据全量同步（多设备互通核心） ============
   * 登录后/会话恢复时调用：从云端拉取该用户的个人数据并 upsert 到本地 Store，
   * 使同一账号在不同设备上数据一致（通知/收藏/关注/钱包/我的帖子/委托/闲置/评价/流水）。
   */
  async function syncUserData(userId){
    if(!userId || !window.API || !API.isOnline()) return;
    var synced = { profile:false, notifications:0, collections:0, likes:0, follows:0, collegeFollows:0, posts:0, commissions:0, goods:0, reviews:0, transactions:0 };

    /* 1. profile + wallet（经 API.me 拉取，含余额） */
    try{
      var profile = await API.me();
      if(profile && window.S && S.Auth && S.Auth._upsert){
        S.Auth._upsert(profile);
        var w = all('wallets').find(x=>x.userId===userId);
        if(w) update('wallets', w.id, { balance:profile.balance||0, frozen:profile.frozen||0 });
        synced.profile = true;
        /* 审核人是 profiles.id（uuid），拉一次公开资料用于展示姓名 */
        await loadPublicProfiles([userId, profile.realNameAuditor]);
      }
    }catch(e){ console.warn('[syncUserData] profile 失败', e&&e.message); }

    /* 2. notifications（该用户的通知） */
    try{
      var notifs = await API.rest('notifications', {
        select:'id,user_id,type,content,ref_type,ref_id,is_read,created_at,dm_conversation_id',
        filters:{ user_id:'eq.'+userId },
        order:'created_at.desc', limit:200, noCache:true
      }).catch(function(e1){
        /* 线上库还没加 dm_conversation_id（022 迁移未执行）时退回原查询，避免整块通知同步失败 */
        console.warn('[syncUserData] notifications 不带 dm_conversation_id 重试', e1&&e1.message);
        return API.rest('notifications', {
          select:'id,user_id,type,content,ref_type,ref_id,is_read,created_at',
          filters:{ user_id:'eq.'+userId },
          order:'created_at.desc', limit:200, noCache:true
        });
      });
      if(Array.isArray(notifs)){
        notifs.forEach(function(rn){
          var cts = rn.createdAt ? new Date(rn.createdAt).getTime() : Date.now();
          /* 本机先写了一条同内容通知时，用云端记录补齐 cloudId，避免同一条通知出现两份 */
          var exist = all('notifications').find(n=>n.cloudId===rn.id || n.id===rn.id
            || (!n.cloudId && n.userId===rn.userId && n.type===rn.type && n.content===(rn.content||'') && Math.abs((n.ts||0)-cts)<180000));
          var rec = { userId:rn.userId, type:rn.type, content:rn.content||'', refType:rn.refType||null,
            refId:toLocalRefId(rn.refType, rn.refId) || rn.refId || null, refCloudId:rn.refId||null,
            dmConversationId:rn.dmConversationId||null,
            read:!!(rn.isRead||rn.read), ts:cts, cloudId:rn.id };
          if(exist) update('notifications', exist.id, rec);
          else insert('notifications', Object.assign({ id:'cloud_'+rn.id }, rec));
        });
        synced.notifications = notifs.length;
      }
    }catch(e){ console.warn('[syncUserData] notifications 失败', e&&e.message); }

    /* 3. collections（该用户的收藏） */
    try{
      var cols = await API.rest('collections', {
        select:'id,user_id,target_type,target_id,created_at',
        filters:{ user_id:'eq.'+userId },
        order:'created_at.desc', limit:500, noCache:true
      });
      if(Array.isArray(cols)){
        cols.forEach(function(rc){
          var exist = all('collections').find(c=>c.cloudId===rc.id || c.id===rc.id);
          var rec = { userId:rc.userId, targetType:rc.targetType, targetId:rc.targetId, ts:rc.createdAt, cloudId:rc.id };
          if(exist) update('collections', exist.id, rec);
          else insert('collections', Object.assign({ id:'cloud_'+rc.id }, rec));
        });
        synced.collections = cols.length;
      }
    }catch(e){ console.warn('[syncUserData] collections 失败', e&&e.message); }

    /* 3.5 likes（该用户的点赞；云端 target_id 是 UUID，末尾统一映射为本地 id） */
    try{
      var likes = await API.rest('likes', {
        select:'id,user_id,target_type,target_id,created_at',
        filters:{ user_id:'eq.'+userId },
        order:'created_at.desc', limit:500, noCache:true
      });
      if(Array.isArray(likes)){
        likes.forEach(function(rl){
          var table = rl.targetType==='comment' ? 'comments' : 'posts';
          var localTarget = all(table).find(x=>x.cloudId===rl.targetId || x.id===rl.targetId);
          var exist = all('likes').find(l=>l.cloudId===rl.id || l.id===rl.id
            || (!l.cloudId && localTarget && l.userId===rl.userId && l.targetType===rl.targetType && l.targetId===localTarget.id));
          var rec = { userId:rl.userId, targetType:rl.targetType, targetId:localTarget?localTarget.id:rl.targetId, ts:rl.createdAt, cloudId:rl.id };
          if(exist) update('likes', exist.id, rec);
          else insert('likes', Object.assign({ id:'cloud_'+rl.id }, rec));
        });
        synced.likes = likes.length;
      }
    }catch(e){ console.warn('[syncUserData] likes 失败', e&&e.message); }

    /* 4. follows（该用户的关注与被关注，用于多设备同步关注列表）
     * 后端 limit 上限 50：不足 50 条说明本次拿到的是「与我相关」的完整关系，可据此清理本机陈旧关系 */
    try{
      var follows = await API.rest('follows', {
        select:'id,follower_id,followee_id,created_at',
        filters:{ or:'(follower_id.eq.'+userId+',followee_id.eq.'+userId+')' },
        order:'created_at.desc', limit:50, noCache:true
      });
      if(Array.isArray(follows)){
        /* 后端 select 白名单若裁掉了字段，这里跳过，避免把本地关注关系清空 */
        var validFollows = follows.filter(function(rf){ return rf && rf.followerId && rf.followeeId; });
        validFollows.forEach(function(rf){
          ensureUser(rf.followerId); ensureUser(rf.followeeId);
          var exist = all('follows').find(f=>f.cloudId===rf.id || f.id===rf.id);
          var rec = { from:rf.followerId, to:rf.followeeId, ts:rf.createdAt, cloudId:rf.id };
          if(exist) update('follows', exist.id, rec);
          else insert('follows', Object.assign({ id:'cloud_'+rf.id }, rec));
        });
        /* 用本地 follows 表重建相关用户的 follows/fans 数组（自己与他人主页的关注/粉丝数都靠它）
         * 若后端 select 白名单裁掉字段（validFollows 为空但返回非空）则跳过，避免误清空 */
        if(validFollows.length || follows.length===0){
          /* 换设备已取关/被取关：云端已不存在、本机仍留着的「与我相关」关系按云端为准删除。
           * 刚在本地新建、云端回包未到的记录（2 分钟内且无 cloudId）保留，避免误删。 */
          if(follows.length < 50){
            var pairKey = {};
            validFollows.forEach(function(rf){ pairKey[rf.followerId+'|'+rf.followeeId]=1; });
            all('follows').slice().forEach(function(f){
              if(!f || (f.from!==userId && f.to!==userId)) return;
              if(pairKey[f.from+'|'+f.to]) return;
              if(!f.cloudId && Date.now()-(f.ts||0) < 120000) return;
              remove('follows', f.id);
            });
          }
          var rows = all('follows');
          var uniqId = function(a){ return a.filter(function(v,i){ return a.indexOf(v)===i; }); };
          all('users').forEach(function(uu){
            uu.follows = uniqId(rows.filter(f=>f.from===uu.id).map(f=>f.to));
            uu.fans = uniqId(rows.filter(f=>f.to===uu.id).map(f=>f.from));
          });
        }
        synced.follows = validFollows.length;
      }
    }catch(e){ console.warn('[syncUserData] follows 失败', e&&e.message); }

    /* 4.5 college follows（关注学院：独立表 college_follows，多设备一致） */
    try{
      var colFollows = await API.rest('college_follows', {
        select:'id,user_id,college_id,created_at',
        filters:{ user_id:'eq.'+userId },
        order:'created_at.desc', limit:200, noCache:true
      });
      if(Array.isArray(colFollows)){
        var cloudCollegeKeys = {};
        colFollows.forEach(function(rf2){
          if(!rf2 || !rf2.collegeId) return;
          cloudCollegeKeys[rf2.collegeId] = 1;
          var exist2 = all('collegeFollows').find(x=>x.cloudId===rf2.id || (x.userId===userId && x.collegeId===rf2.collegeId));
          var rec2 = { userId:userId, collegeId:rf2.collegeId, ts:rf2.createdAt, cloudId:rf2.id };
          if(exist2) update('collegeFollows', exist2.id, rec2);
          else insert('collegeFollows', Object.assign({ id:'cloud_'+rf2.id }, rec2));
        });
        /* 云端为准：清掉本机残留（其他设备已取消关注） */
        all('collegeFollows').filter(x=>x.userId===userId && !cloudCollegeKeys[x.collegeId]).forEach(x=>remove('collegeFollows', x.id));
        synced.collegeFollows = colFollows.length;
      }
    }catch(e){ console.warn('[syncUserData] college_follows 失败', e&&e.message); }

    /* 5. my posts（作者=该用户） */
    try{
      var myPosts = await API.rest('posts', {
        select:'id,author_id,title,content,tags,college_id,images,anonymous,is_notice,like_count,comment_count,status,created_at,updated_at',
        filters:{ author_id:'eq.'+userId },
        order:'created_at.desc', limit:200, noCache:true
      });
      if(Array.isArray(myPosts)){
        myPosts.forEach(function(rp){
          if(rp.status && rp.status!=='active') return;
          upsertByCloudId('posts', rp, mapCloudPost);
        });
        synced.posts = myPosts.length;
      }
    }catch(e){ console.warn('[syncUserData] posts 失败', e&&e.message); }

    /* 6. my commissions（发布人或接单人=该用户） */
    try{
      var myComms = await API.rest('commissions', {
        select:'id,publisher_id,title,description,category,price,deadline,location,order_no,status,accepted_by,images,pickup_area,pickup_detail,dropoff_area,dropoff_detail,urgent,source_post_id,created_at,updated_at',
        filters:{ or:'(publisher_id.eq.'+userId+',accepted_by.eq.'+userId+')' },
        order:'created_at.desc', limit:200, noCache:true
      });
      if(Array.isArray(myComms)){
        myComms.forEach(function(rc){
          ensureUser(rc.publisherId); if(rc.acceptedBy) ensureUser(rc.acceptedBy);
          upsertByCloudId('commissions', rc, function(c){
            var mapped = { publisherId:c.publisherId, title:c.title||'', desc:c.desc||'', category:c.category||'',
              price:Number(c.price)||0, deadline:c.deadline||0, location:c.location||'', bargainable:false,
              pickupArea:c.pickupArea||'', pickupDetail:c.pickupDetail||'',
              dropoffArea:c.dropoffArea||'', dropoffDetail:c.dropoffDetail||'', urgent:!!c.urgent,
              sourcePostId:c.sourcePostId||'',
              status:c.status||'待接单', acceptedBy:c.acceptedBy||null, orderNo:c.orderNo||'', frozen:false, frozenAmount:0,
              timeline:[{status:c.status||'待接单',ts:c.createdAt||Date.now()}],
              collectCount:0, collectors:[], createdAt:c.createdAt, updatedAt:c.updatedAt||c.createdAt };
            if(Array.isArray(c.images) && c.images.length) mapped.images = c.images;
            return mapped;
          });
        });
        synced.commissions = myComms.length;
      }
    }catch(e){ console.warn('[syncUserData] commissions 失败', e&&e.message); }

    /* 7. my goods（卖家=该用户） */
    try{
      var myGoods = await API.rest('goods', {
        select:'id,seller_id,title,description,category,quality,price,origin,location,location_area,location_detail,contact,order_no,status,buyer_id,sold_at,created_at,updated_at',
        filters:{ seller_id:'eq.'+userId },
        order:'created_at.desc', limit:200, noCache:true
      });
      if(Array.isArray(myGoods)){
        myGoods.forEach(function(rg){
          upsertByCloudId('goods', rg, function(g){
            return { sellerId:g.sellerId, title:g.title||'', desc:g.desc||'', category:g.category||'',
              quality:g.quality||'', price:Number(g.price)||0, origin:Number(g.origin)||0,
              location:g.location||'', locationArea:g.locationArea||'', locationDetail:g.locationDetail||'', contact:g.contact||'', bargainable:false,
              status:g.status||'在售', orderNo:g.orderNo||'',
              buyerId:g.buyerId||null, soldAt:g.soldAt||null,
              collectCount:0, collectors:[], createdAt:g.createdAt, updatedAt:g.updatedAt||g.createdAt };
          });
        });
        synced.goods = myGoods.length;
      }
    }catch(e){ console.warn('[syncUserData] goods 失败', e&&e.message); }

    /* 8. reviews（评价方或被评价方=该用户） */
    try{
      var reviews = await API.rest('reviews', {
        select:'id,commission_id,from_user,to_user,score,content,created_at',
        filters:{ or:'(from_user.eq.'+userId+',to_user.eq.'+userId+')' },
        order:'created_at.desc', limit:200, noCache:true
      });
      if(Array.isArray(reviews)){
        reviews.forEach(function(rr){
          var exist = all('reviews').find(r=>r.cloudId===rr.id || r.id===rr.id);
          var rec = { commissionId:rr.commissionId, from:rr.fromUser, to:rr.toUser, score:rr.score, content:rr.content||'', ts:rr.createdAt, cloudId:rr.id };
          if(exist) update('reviews', exist.id, rec);
          else insert('reviews', Object.assign({ id:'cloud_'+rr.id }, rec));
        });
        synced.reviews = reviews.length;
      }
    }catch(e){ console.warn('[syncUserData] reviews 失败', e&&e.message); }

    /* 9. transactions（收支方=该用户） */
    try{
      var txs = await API.rest('transactions', {
        select:'id,type,ref_id,from_user,to_user,amount,balance_after,order_no,description,created_at',
        filters:{ or:'(from_user.eq.'+userId+',to_user.eq.'+userId+')' },
        order:'created_at.desc', limit:200, noCache:true
      });
      if(Array.isArray(txs)){
        txs.forEach(function(rt){
          var exist = all('transactions').find(t=>t.cloudId===rt.id || t.id===rt.id);
          var rec = { type:rt.type, refId:rt.refId||null, from:rt.fromUser, to:rt.toUser, amount:Number(rt.amount)||0, balanceAfter:Number(rt.balanceAfter)||0, orderNo:rt.orderNo||'', desc:rt.description||'', ts:rt.createdAt, cloudId:rt.id };
          if(exist) update('transactions', exist.id, rec);
          else insert('transactions', Object.assign({ id:'cloud_'+rt.id }, rec));
        });
        synced.transactions = txs.length;
      }
    }catch(e){ console.warn('[syncUserData] transactions 失败', e&&e.message); }

    /* 内容/互动都拉完后，把云端 UUID 统一映射成本地 id */
    resolveCloudRefs();

    save();
    console.log('[syncUserData] 同步完成', synced);
    return synced;
  }

  return { load, save, reset, all, find, findIdx, insert, update, remove, where,
    setSession, getSession, clearSession, audit, defaultDB, syncFromCloud, syncUserData, ensureCloudPost, ensureCloudOnce, ensureFollowPair,
    get saveError(){ return saveError; } };
})();
Store.load();