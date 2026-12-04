/* 临时复现脚本：定位“切账号后头像/实名回退”问题。跑完可删。
 * 运行：node tools/repro-session.js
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
ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.Image = function () {};
vm.createContext(ctx);
['utils.js', 'config.js', 'api.js', 'session.js', 'store.js', 'service.js'].forEach(f =>
  vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));

const { Store, S } = ctx;

function dumpUser(uid, tag) {
  const raw = JSON.parse(ctx.localStorage.getItem('campushub_db_v5') || '{}');
  const inDb = Store.find('users', uid);
  const inRaw = (raw.users || []).find(u => u.id === uid);
  console.log(`\n[${tag}] uid=${uid}`);
  console.log('  内存 db :', { realNameStatus: inDb && inDb.realNameStatus, avatar: inDb && String(inDb.avatar).slice(0, 30), idCardNo: inDb && inDb.idCardNo });
  console.log('  落盘 v5 :', { realNameStatus: inRaw && inRaw.realNameStatus, avatar: inRaw && String(inRaw.avatar).slice(0, 30), idCardNo: inRaw && inRaw.idCardNo });
  return { inDb, inRaw };
}

(async function () {
  Store.reset();
  console.log('== 1. 登录陈静 u4（未实名）==');
  let r = await S.Auth.login('20210004', '123456');
  console.log('  login ok=', r.ok, r.msg || '');

  console.log('== 2. 提交实名 + 改头像 ==');
  const rn = S.User.submitRealName('u4', { idCardType: '身份证', idCardNo: '440101200001011234' });
  console.log('  submitRealName ok=', rn.ok, rn.msg || '');
  S.User.update('u4', { avatar: 'data:image/png;base64,TESTAVATAR123' });
  dumpUser('u4', '提交后');

  console.log('== 3. 退出 → 登管理员 → 退出 → 登回 u4 ==');
  await S.Auth.logout();
  const ar = await S.Auth.login('admin', 'admin123');
  console.log('  admin login ok=', ar.ok);
  await S.Auth.logout();
  const r2 = await S.Auth.login('20210004', '123456');
  console.log('  登回 u4 ok=', r2.ok, r2.msg || '');
  const cur = S.Auth.current();
  console.log('  current():', { realNameStatus: cur && cur.realNameStatus, avatar: cur && String(cur.avatar).slice(0, 30) });
  dumpUser('u4', '切账号登回后');

  console.log('== 4. 模拟在线 upsert 空 profile（云端不带头像/实名）==');
  S.Auth._upsert({ id:'u4', sid:'20210004', name:'陈静' });
  dumpUser('u4', '云端空资料合并后');

  console.log('\n== 判定 ==');
  const after = dumpUser('u4', '最终');
  const persistOk = after.inRaw && after.inRaw.realNameStatus === '待审核' && /TESTAVATAR123/.test(after.inRaw.avatar || '');
  console.log(persistOk ? '落盘正常 → 问题在读取/会话快照层' : '落盘已回退 → 问题在写盘/被覆盖层');
  const mergeOk = after.inDb && after.inDb.realNameStatus === '待审核' && /TESTAVATAR123/.test(after.inDb.avatar || '') && after.inDb.idCardNo === '440101200001011234';
  console.log(mergeOk ? '✓ 合并保护生效：云端空值未覆盖本地头像/实名/证件' : '✗ 合并保护失效：本地资料被空云端覆盖');
  process.exit(mergeOk ? 0 : 1);
})().catch(e => { console.error('REPRO ERROR:', e && e.stack || e); process.exit(2); });
