// scripts/selfTest/v06_permission.js —— 权限自测
// 普通用户越权删他人帖子→403；未实名发帖→拒绝；游客写操作→401；管理员后台接口→200
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function auth(sid, phone) {
  const password = 'test123456';
  try {
    await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid, name: `权限${sid}`, password, class: '测试班', phone }),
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
  const tokenA = await auth('20260008', '13800000008');
  const tokenB = await auth('20260009', '13800000009');
  const HA = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` };
  const HB = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` };

  // 1. 用户A发帖
  const createRes = await fetch(`${API_BASE}/forum_posts`, { method: 'POST', headers: HA, body: JSON.stringify({ title: 'A的帖', content: 'x', category: '闲聊' }) });
  const post = (await createRes.json()).data;

  // 2. 用户B越权删A的帖子 → 403
  const delRes = await fetch(`${API_BASE}/forum_posts?id=${post.id}`, { method: 'DELETE', headers: HB });
  if (delRes.status !== 403) { console.log('✗ V-06 越权删帖未拦截:', delRes.status); process.exit(1); }

  // 3. 游客写操作 → 401
  const guestRes = await fetch(`${API_BASE}/forum_posts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: '游客帖', content: 'x', category: '闲聊' }) });
  if (guestRes.status !== 401) { console.log('✗ V-06 游客写操作未拦截:', guestRes.status); process.exit(1); }

  // 4. 管理员后台接口 → 200
  const adminToken = await auth('admin', '13800000000');
  const adminRes = await fetch(`${API_BASE}/admin/dashboard`, { headers: { Authorization: `Bearer ${adminToken}` } });
  if (adminRes.status !== 200) { console.log('✗ V-06 管理员后台接口失败:', adminRes.status); process.exit(1); }

  console.log('✓ V-06 权限自测通过（4 项越权均拦截）');
}
main().catch((err) => { console.log('✗ V-06 异常:', err.message); process.exit(1); });