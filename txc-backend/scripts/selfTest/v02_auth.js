// scripts/selfTest/v02_auth.js —— 认证主流程自测
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function main() {
  const sid = '20260001';
  const password = 'test123456';
  let accessToken = '';

  // 1. 注册
  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid, name: '测试用户', password, class: '测试班', phone: '13800000001' }),
    });
    if (res.status === 200) {
      const body = await res.json();
      accessToken = body.data.accessToken;
    }
  } catch {}

  // 2. 登录
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sid, password }),
  });
  const loginBody = await loginRes.json();
  if (loginRes.status !== 200 || !loginBody.data?.accessToken) {
    console.log('✗ V-02 登录失败:', loginRes.status, JSON.stringify(loginBody));
    process.exit(1);
  }
  accessToken = loginBody.data.accessToken;

  // 3. GET me
  const meRes = await fetch(`${API_BASE}/users/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (meRes.status !== 200) { console.log('✗ V-02 GET me 失败:', meRes.status); process.exit(1); }

  // 4. 登出
  const logoutRes = await fetch(`${API_BASE}/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } });
  if (logoutRes.status !== 200) { console.log('✗ V-02 登出失败:', logoutRes.status); process.exit(1); }

  console.log('✓ V-02 认证主流程通过');
}
main().catch((err) => { console.log('✗ V-02 异常:', err.message); process.exit(1); });