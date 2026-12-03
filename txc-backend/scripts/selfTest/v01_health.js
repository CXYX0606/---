// scripts/selfTest/v01_health.js —— 健康检查自测
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function main() {
  const res = await fetch(`${API_BASE}/health`);
  const body = await res.json();
  if (res.status !== 200 || !body.data?.ok || body.data?.db !== 'ok') {
    console.log('✗ V-01 健康检查失败:', res.status, JSON.stringify(body));
    process.exit(1);
  }
  console.log('✓ V-01 健康检查通过');
}
main().catch((err) => { console.log('✗ V-01 异常:', err.message); process.exit(1); });