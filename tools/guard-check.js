/* 临时回归：越权与逻辑守卫断言。跑完可删。运行：node tools/guard-check.js */
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = path.join(__dirname, '..', 'js');
function memStore(){ const m={}; return { getItem:k=>(k in m?m[k]:null), setItem:(k,v)=>{m[k]=String(v);}, removeItem:k=>{delete m[k];}, clear:()=>{for(const k in m)delete m[k];}, key:i=>Object.keys(m)[i], get length(){return Object.keys(m).length;} }; }
const ctx = { console, setTimeout, clearTimeout, setInterval:()=>0, JSON, Date, Math, Promise, Error, String, Number, Array, Object, RegExp, Boolean, parseInt, parseFloat, encodeURIComponent, decodeURIComponent, isNaN, NaN, localStorage:memStore(), sessionStorage:memStore() };
ctx.window=ctx; ctx.globalThis=ctx; ctx.self=ctx;
ctx.document={ getElementById:()=>null, querySelector:()=>null, querySelectorAll:()=>[], createElement:()=>({style:{},classList:{add(){},remove(){}},appendChild(){},remove(){},setAttribute(){},innerHTML:'',textContent:''}), body:{appendChild(){},removeChild(){},classList:{add(){},remove(){}}}, addEventListener(){}, removeEventListener(){}, head:{appendChild(){}} };
ctx.navigator={onLine:false,userAgent:'node'}; ctx.location={hash:'#/login',href:'file:///index.html',pathname:'/index.html',search:''};
ctx.addEventListener=()=>{}; ctx.removeEventListener=()=>{}; ctx.Image=function(){};
/* 守卫测试针对本地种子逻辑：显式开启演示模式（线上默认不注入种子） */
ctx.__CAMPUSHUB_OVERRIDE__ = { demo: true };
vm.createContext(ctx);
['utils.js','config.js','api.js','session.js','store.js','service.js'].forEach(f=>vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),ctx,{filename:f}));
const { Store, S, U } = ctx;
let pass=0, fail=0;
function ck(name, cond, extra){ if(cond){pass++;console.log('  ✓ '+name);} else {fail++;console.log('  ✗ '+name+(extra?' → '+extra:''));} }

(async function(){
  Store.reset();
  Store.setSession('u1');
  const comm = S.Comm.create({ publisherId:'u1', title:'守卫测试委托', desc:'x', category:'跑腿办事', price:10, deadline:Date.now()+86400000, location:'线上' });
  const cid = comm.comm.id;
  const bid = S.Comm.bid(cid,'u2',10,'顺路');
  const bidId = (Store.all('bids').find(b=>b.commissionId===cid)||{}).id;

  console.log('\n[越权：选定接单人]');
  const wrongPick = S.Comm.acceptBid(cid, bidId, 'u3');
  ck('非发布人不能选定接单人', wrongPick.ok===false, wrongPick.msg);
  const rightPick = S.Comm.acceptBid(cid, bidId, 'u1');
  ck('发布人可选定接单人', rightPick.ok===true);

  console.log('\n[越权：订单留言]');
  const sp = S.Comm.sendMsg(cid, 'u7', '外人插话');
  ck('非参与人不能留言', sp.ok===false, sp.msg);
  const okMsg = S.Comm.sendMsg(cid, 'u2', '接单人沟通');
  ck('接单人可留言', okMsg.ok===true);

  console.log('\n[越权：闲置预订归属]');
  const g = Store.find('goods','g7');
  const want = S.Goods.want('g7','u3','小刀?');
  const wid = (Store.all('goodsWants').find(w=>w.goodsId==='g7')||{}).id;
  const wSeller = g.sellerId;
  const wrongAccept = S.Goods.acceptWant(wid, 'u4');
  ck('非卖家不能接受预订', wrongAccept.ok===false, wrongAccept.msg);
  const wrongReject = S.Goods.rejectWant(wid, 'u4');
  ck('非卖家不能拒绝预订', wrongReject.ok===false, wrongReject.msg);

  console.log('\n[活动通知仅管理员]');
  const np = S.Post.create({ authorId:'u2', title:'普通用户发帖', content:'x', tags:[], college:'col1', isNotice:true });
  ck('普通用户勾选活动通知被忽略', np.isNotice===false, np.isNotice);
  Store.setSession('u_admin');
  const ap = S.Post.create({ authorId:'u_admin', title:'管理员通知', content:'x', tags:[], college:'col1', isNotice:true });
  ck('管理员可发布活动通知', ap.isNotice===true);

  console.log('\n[自删帖不扣分 / 后台删帖扣分]');
  Store.setSession('u1');
  const before = Store.find('users','u1').credit;
  const own = S.Post.create({ authorId:'u1', title:'自删测试帖', content:'x', tags:[], college:'col1' });
  S.Post.remove(own.id);
  ck('作者自删帖信用分不变', Store.find('users','u1').credit===before, before+'→'+Store.find('users','u1').credit);
  const adminPost = S.Post.create({ authorId:'u3', title:'待后台删帖', content:'x', tags:[], college:'col1' });
  const cBefore = Store.find('users','u3').credit;
  S.Post.remove(adminPost.id, {byAdmin:true});
  ck('后台删帖作者被扣分', Store.find('users','u3').credit<cBefore, cBefore+'→'+Store.find('users','u3').credit);

  console.log('\n[越权：举报核实仅管理员]');
  Store.setSession('u1');
  const rep = Store.insert('reports',{id:U.uid('rp'),reporterId:'u1',targetType:'post',targetId:'p1',reason:'测试',status:'待处理',verifyStatus:'待审核',ts:Date.now()});
  const nonAdminAudit = S.Report.audit(rep.id, true, '非管理员试图核实');
  ck('非管理员不能核实举报', nonAdminAudit.ok===false, nonAdminAudit.msg);
  Store.setSession('u_admin');
  const adminAudit = S.Report.audit(rep.id, true, '管理员核实');
  ck('管理员可核实举报', adminAudit.ok===true, adminAudit.msg);

  console.log('\n[实名状态拦截文案]');
  Store.setSession('u7');
  const noSubmit = S.Post.create({authorId:'u7',title:'未实名发帖',content:'x',tags:[],college:'col1'});
  ck('未提交实名拦截', noSubmit.ok===false && /请提交实名认证/.test(noSubmit.msg), noSubmit.msg);
  S.User.submitRealName('u7',{idCardType:'居民身份证',idCardNo:'110101199001011234'});
  const pending = S.Post.create({authorId:'u7',title:'待审核发帖',content:'x',tags:[],college:'col1'});
  ck('待审核实名拦截', pending.ok===false && /实名正在管理员审核中/.test(pending.msg), pending.msg);
  Store.setSession('u_admin');
  await S.Admin.realNameAudit('u7', false, '证件信息不清晰');
  Store.setSession('u7');
  const rejected = S.Post.create({authorId:'u7',title:'已驳回发帖',content:'x',tags:[],college:'col1'});
  ck('已驳回实名拦截并展示原因', rejected.ok===false && /实名审核不通过.*证件信息不清晰/.test(rejected.msg), rejected.msg);
  /* 驳回后重新提交 → 待审核 → 通过 → 放行 */
  S.User.submitRealName('u7',{idCardType:'居民身份证',idCardNo:'110101199001011235'});
  Store.setSession('u_admin');
  await S.Admin.realNameAudit('u7', true, '');
  Store.setSession('u7');
  const passed = S.Post.create({authorId:'u7',title:'已通过发帖',content:'x',tags:[],college:'col1'});
  ck('已通过实名放行', passed.ok!==false && !!passed.id, passed&&passed.msg);

  console.log('\n结果：'+pass+' 通过 / '+fail+' 失败');
  process.exit(fail?1:0);
})().catch(e=>{ console.error('GUARD ERROR:', e&&e.stack||e); process.exit(2); });
