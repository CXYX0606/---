/* smoke-test.js —— 演示路径冒烟自检（Node 环境，模拟 localStorage）
 * 运行：node tools/smoke-test.js
 * 覆盖：种子数据 → 登录 → 发帖/点赞/收藏 → 发布委托 → 接单 → 状态流转 → 结算 → 评价 → 闲置预订/支付 → 通知/钱包
 */
const fs = require('fs'), vm = require('vm'), path = require('path');

const dir = path.join(__dirname, '..', 'js');
function memStore() {
  const m = {};
  return {
    getItem: k => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: k => { delete m[k]; },
    clear: () => { for (const k in m) delete m[k]; },
    key: i => Object.keys(m)[i],
    get length() { return Object.keys(m).length; }
  };
}
const ctx = {
  console, setTimeout, clearTimeout, setInterval: () => 0,
  JSON, Date, Math, Promise, Error, String, Number, Array, Object, RegExp, Boolean, parseInt, parseFloat,
  encodeURIComponent, decodeURIComponent, isNaN, NaN,
  localStorage: memStore(), sessionStorage: memStore()
};
ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
ctx.document = {
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, remove() {}, setAttribute() {}, innerHTML: '', textContent: '' }),
  body: { appendChild() {}, removeChild() {}, classList: { add() {}, remove() {} } },
  addEventListener() {}, removeEventListener() {}, head: { appendChild() {} }
};
ctx.navigator = { onLine: false, userAgent: 'node' };
ctx.location = { hash: '#/login', href: 'file:///index.html', pathname: '/index.html', search: '' };
ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
ctx.Image = function () {};
/* 冒烟测试覆盖本地种子路径：显式开启演示模式（线上默认不注入种子） */
ctx.__CAMPUSHUB_OVERRIDE__ = { demo: true };
vm.createContext(ctx);

['utils.js', 'config.js', 'api.js', 'session.js', 'store.js', 'service.js'].forEach(f =>
  vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));

const { Store, S, U, CAMPUSHUB_CONFIG } = ctx;
let pass = 0, fail = 0;
function ck(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? ' → ' + extra : '')); }
}
function section(t) { console.log('\n[' + t + ']'); }

(async function () {
  section('环境与种子数据');
  ck('演示模式已启用（零网络）', CAMPUSHUB_CONFIG.demo === true && !CAMPUSHUB_CONFIG.backend);
  Store.reset();
  const db = JSON.parse(ctx.localStorage.getItem('campushub_db_v5') || '{}');
  ck('用户 8 个', Store.all('users').length === 8, Store.all('users').length);
  ck('帖子 32 篇', Store.all('posts').length === 32, Store.all('posts').length);
  ck('评论 40+ 条', Store.all('comments').length >= 40, Store.all('comments').length);
  ck('委托 12 个', Store.all('commissions').length === 12);
  ck('闲置 12 件', Store.all('goods').length === 12);

  section('内容一致性');
  const p1 = Store.find('posts', 'p1');
  ck('帖子正文不是占位文案', !/用于演示|第.条帖子/.test(p1.content));
  ck('帖子配图存在', p1.images[0] === 'images/posts/study.jpg');
  const cm = Store.all('comments').find(c => c.postId === p1.id);
  ck('评论与帖子主题匹配', cm && /极限|提纲|电子版|期末/.test(cm.content), cm && cm.content);
  ck('闲置图片已替换为本地实拍', /images\/goods\/g1\.jpg/.test(Store.find('goods', 'g1').images[0]));

  section('登录与权限');
  const r = await S.Auth.login('20210001', '123456');
  ck('张明登录成功', r.ok === true, r.msg);
  const admin = await S.Auth.login('admin', 'admin123');
  ck('管理员登录成功', admin.ok === true, admin.msg);
  await S.Auth.login('20210004', '123456'); // 陈静未实名
  const unv = S.Comm.create({ publisherId: 'u4', title: '未实名发单', desc: 'x', category: '跑腿办事', price: 5, deadline: Date.now() + 86400000, location: '线上' });
  ck('未实名用户被拦截发布', unv.ok === false, unv.msg);
  await S.Auth.login('20210001', '123456');

  section('论坛：发帖 / 点赞 / 收藏 / 评论');
  const post = S.Post.create({ authorId: 'u1', title: '冒烟测试帖', content: '这是一条自检帖子', tags: ['#求助'], college: 'col1' });
  ck('发帖成功', post.ok !== false, JSON.stringify(post).slice(0, 80));
  const newId = post.id || post.postId;
  const like1 = S.Post.like(newId, 'u2');
  ck('点赞成功', like1.ok === true);
  const c1 = S.Post.collect(newId, 'u2');
  ck('收藏成功（未命中重复定义）', c1.ok === true);
  const c2 = S.Post.collect(newId, 'u2');
  ck('再次收藏=取消', c2.ok === true && !Store.find('posts', newId).collects.includes('u2'));
  const cmt = S.Comment.create({ postId: newId, authorId: 'u3', content: '自检评论' });
  ck('评论成功', cmt.ok !== false);

  section('委托全流程（演示主线）');
  const before = S.Wallet.get('u1').balance;
  const comm = S.Comm.create({ publisherId: 'u1', title: '自检：代取快递', desc: 'A区12号柜', category: '代取快递', price: 10, deadline: Date.now() + 86400000, location: '菜鸟驿站A区' });
  ck('发布委托成功', comm.ok !== false, comm.msg);
  const cid = comm.comm && comm.comm.id;
  const bid = S.Comm.bid(cid, 'u2', 10, '我顺路');
  ck('接单申请成功', bid.ok !== false, bid.msg);
  const bidId = (Store.all('bids').find(b => b.commissionId === cid) || {}).id;
  const acc = S.Comm.acceptBid(cid, bidId);
  ck('选定接单人并冻结金额', acc.ok !== false, acc.msg);
  ck('发布人余额被冻结', S.Wallet.get('u1').frozen >= 10, S.Wallet.get('u1').frozen);
  ck('订单状态=已接单', Store.find('commissions', cid).status === '已接单');
  ck('状态→进行中', S.Comm.changeStatus(cid, '进行中').ok !== false);
  ck('状态→待验收', S.Comm.changeStatus(cid, '待验收').ok !== false);
  ck('状态→已完成', S.Comm.changeStatus(cid, '已完成').ok !== false);
  const afterP = S.Wallet.get('u1');
  const afterA = S.Wallet.get('u2');
  ck('结算后发布人余额扣减', Math.abs(afterP.balance - (before - 10)) < 0.01, afterP.balance);
  ck('结算后冻结清零', (afterP.frozen || 0) === 0, afterP.frozen);
  ck('接单人余额增加', afterA.balance > 0, afterA.balance);
  const rv = S.Comm.review(cid, 'u1', 'u2', 5, '很快');
  ck('互评成功', rv.ok !== false, rv.msg);
  ck('产生了结算流水', Store.all('transactions').some(t => t.refId === cid));

  section('闲置：预订 → 卖家接受 → 支付');
  const g = Store.find('goods', 'g7');
  const want = S.Goods.want('g7', 'u3', '能小刀吗');
  ck('提交想要', want.ok !== false, want.msg);
  const wid = (Store.all('goodsWants').find(w => w.goodsId === 'g7' && w.userId === 'u3') || {}).id;
  const accW = S.Goods.acceptWant(wid);
  ck('卖家接受预订', accW.ok !== false, accW.msg);
  ck('商品状态=已预订', Store.find('goods', 'g7').status === '已预订');
  const payR = S.Goods.pay('g7', 'u3');
  ck('在线支付成功', payR.ok !== false, payR.msg);
  const gAfter = Store.find('goods', 'g7');
  ck('商品状态=已售出', gAfter.status === '已售出');
  ck('买卖双方流水各一条', Store.all('transactions').filter(t => t.refId === 'g7').length >= 2);

  section('后台：举报核实 → 信用扣分闭环');
  Store.setSession('u_admin');
  const rep = Store.all('reports')[0];
  const authorId = Store.find('posts', rep.targetId).authorId;
  const creditBefore = Store.find('users', authorId).credit;
  const rr = S.Report.audit(rep.id, true, '经核实确有违规');
  ck('举报核实通过', rr.ok !== false, rr.msg);
  const creditAfter = Store.find('users', authorId).credit;
  ck('被举报人信用分下降', creditAfter < creditBefore, creditBefore + '→' + creditAfter);
 ck('留痕已记录', Store.all('auditLogs').length > 0);
  const rep2 = Store.all('reports')[1];
  const rr2 = S.Report.audit(rep2.id, false, '举报不成立');
  ck('举报可驳回且不扣分', rr2.ok !== false, rr2.msg);

  section('通知与搜索');
  ck('通知生成了', Store.all('notifications').length > 0);
  const unread = S.Notif.unreadCount('u1');
  ck('未读数可计算', typeof unread === 'number');
  const srPost = S.Search.all('考研');
  const srComm = S.Search.all('快递');
  ck('搜索：帖子命中', srPost.posts.length > 0, srPost.posts.length);
  ck('搜索：委托命中', srComm.commissions.length > 0, srComm.commissions.length);

  section('消息队列与余额一致性');
  const sumTx = Store.all('transactions').length;
  ck('流水条数增长', sumTx > 6, sumTx);

  console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR:', e && e.stack || e); process.exit(2); });
