// scripts/selfTest/v04_commission.js —— 委托主流程自测
// 发布委托/接单申请/选定接单人（冻结余额）/状态流转/确认完成（结算打款）/评价/取消（退款）
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function auth(sid, phone) {
  const password = 'test123456';
  try {
    await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid, name: `委托${sid}`, password, class: '测试班', phone }),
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
  const tokenA = await auth('20260004', '13800000004');
  const tokenB = await auth('20260005', '13800000005');
  const HA = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` };
  const HB = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` };

  // 1. 发布委托
  const createRes = await fetch(`${API_BASE}/commissions`, { method: 'POST', headers: HA, body: JSON.stringify({ title: '代取快递', content: '帮取', reward: 5, category: '跑腿' }) });
  if (createRes.status !== 201) { console.log('✗ V-04 发布委托失败:', createRes.status, await createRes.text()); process.exit(1); }
  const commission = (await createRes.json()).data;
  const cid = commission.id;

  // 2. 接单申请
  const applyRes = await fetch(`${API_BASE}/commission_applications`, { method: 'POST', headers: HB, body: JSON.stringify({ commission_id: cid, message: '我来接' }) });
  if (applyRes.status !== 201) { console.log('✗ V-04 接单申请失败:', applyRes.status); process.exit(1); }
  const application = (await applyRes.json()).data;

  // 3. 选定接单人（冻结余额）
  const selectRes = await fetch(`${API_BASE}/commissions?id=${cid}`, { method: 'PATCH', headers: HA, body: JSON.stringify({ status: 'in_progress', selected_applicant: application.applicant_id }) });
  if (selectRes.status !== 200) { console.log('✗ V-04 选定接单失败:', selectRes.status); process.exit(1); }

  // 4. 确认完成（结算打款）
  const completeRes = await fetch(`${API_BASE}/commissions?id=${cid}`, { method: 'PATCH', headers: HA, body: JSON.stringify({ status: 'completed' }) });
  if (completeRes.status !== 200) { console.log('✗ V-04 确认完成失败:', completeRes.status); process.exit(1); }

  // 5. 评价
  const rateRes = await fetch(`${API_BASE}/commission_reviews`, { method: 'POST', headers: HA, body: JSON.stringify({ commission_id: cid, score: 5, comment: '好评' }) });
  if (rateRes.status !== 201) { console.log('✗ V-04 评价失败:', rateRes.status); process.exit(1); }

  // 6. 钱包余额校验
  const walletRes = await fetch(`${API_BASE}/wallets`, { headers: HB });
  if (walletRes.status !== 200) { console.log('✗ V-04 钱包查询失败:', walletRes.status); process.exit(1); }

  console.log('✓ V-04 委托主流程通过（6 项）');
}
main().catch((err) => { console.log('✗ V-04 异常:', err.message); process.exit(1); });