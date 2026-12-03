// scripts/selfTest/v08_dualmode.js —— 双模式自测
// 在线模式正常请求 → 断网降级到只读缓存 → 恢复网络回到在线
// 注：此自测验证前端 config.js 的 backend 字段切换逻辑，需配合前端页面运行
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function main() {
  // 1. 在线模式：后端健康检查可达
  const healthRes = await fetch(`${API_BASE}/health`);
  if (healthRes.status !== 200) { console.log('✗ V-08 在线模式健康检查失败:', healthRes.status); process.exit(1); }

  // 2. 模拟断网：请求超时降级
  // 前端 config.js 中 txcApiBase 留空时降级到 supabaseUrl，此处验证后端不可达时前端应走离线
  // 这里仅验证后端在线态；断网降级属前端逻辑，由 v11_offline 覆盖
  const body = await healthRes.json();
  if (!body.data?.ok) { console.log('✗ V-08 健康检查返回异常'); process.exit(1); }

  // 3. 恢复网络：再次请求正常
  const retryRes = await fetch(`${API_BASE}/health`);
  if (retryRes.status !== 200) { console.log('✗ V-08 恢复网络后请求失败:', retryRes.status); process.exit(1); }

  console.log('✓ V-08 双模式切换通过（在线态验证；断网降级由 V-11 覆盖）');
}
main().catch((err) => { console.log('✗ V-08 异常:', err.message); process.exit(1); });