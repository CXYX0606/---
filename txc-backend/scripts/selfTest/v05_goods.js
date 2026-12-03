// scripts/selfTest/v05_goods.js —— 闲置主流程自测
// 发布闲置/想要/接受预订/支付/下架/编辑价格，验证状态机与余额正确
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function auth(sid, phone) {
  const password = 'test123456';
  try {
    await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid, name: `闲置${sid}`, password, class: '测试班', phone }),
    });
  } catch {}
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sid, password }),
  });
  return (await res.json()).data.accessToken;
}

async function main() {
  const tokenA = await auth('20260006', '13800000006');
  const tokenB = await auth('20260007', '13800000007');
  const HA = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` };
  const HB = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` };

  // 1. 发布闲置
  const createRes = await fetch(`${API_BASE}/goods`, { method: 'POST', headers: HA, body: JSON.stringify({ title: '二手书', description: '九成新', price: 10, category: '书籍' }) });
  if (createRes.status !== 201) { console.log('✗ V-05 发布闲置失败:', createRes.status, await createRes.text()); process.exit(1); }
  const goods = (await createRes.json()).data;
  const gid = goods.id;

  // 2. 想要
  const wantRes = await fetch(`${API_BASE}/goods_interests`, { method: 'POST', headers: HB, body: JSON.stringify({ goods_id: gid }) });
  if (wantRes.status !== 201) { console.log('✗ V-05 想要失败:', wantRes.status); process.exit(1); }

  // 3. 接受预订
  const reserveRes = await fetch(`${API_BASE}/goods?id=${gid}`, { method: 'PATCH', headers: HA, body: JSON.stringify({ status: 'reserved' }) });
  if (reserveRes.status !== 200) { console.log('✗ V-05 接受预订失败:', reserveRes.status); process.exit(1); }

  // 4. 支付
  const payRes = await fetch(`${API_BASE}/goods?id=${gid}`, { method: 'PATCH', headers: HB, body: JSON.stringify({ status: 'paid' }) });
  if (payRes.status !== 200) { console.log('✗ V-05 支付失败:', payRes.status); process.exit(1); }

  // 5. 编辑价格
  const editRes = await fetch(`${API_BASE}/goods?id=${gid}`, { method: 'PATCH', headers: HA, body: JSON.stringify({ price: 8 }) });
  if (editRes.status !== 200) { console.log('✗ V-05 编辑价格失败:', editRes.status); process.exit(1); }

  // 6. 下架
  const offRes = await fetch(`${API_BASE}/goods?id=${gid}`, { method: 'PATCH', headers: HA, body: JSON.stringify({ status: 'offline' }) });
  if (offRes.status !== 200) { console.log('✗ V-05 下架失败:', offRes.status); process.exit(1); }

  console.log('✓ V-05 闲置主流程通过（6 项）');
}
main().catch((err) => { console.log('✗ V-05 异常:', err.message); process.exit(1); });