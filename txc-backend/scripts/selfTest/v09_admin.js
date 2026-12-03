// scripts/selfTest/v09_admin.js —— 后台管理自测
// 管理员登录后台/看板统计/内容审计/用户禁言/信用调整/举报处理/审计日志查看
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function main() {
  // 管理员登录（学号 admin 放行）
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sid: 'admin', password: process.env.ADMIN_PASSWORD || 'admin123456' }),
  });
  if (loginRes.status !== 200) { console.log('✗ V-09 管理员登录失败:', loginRes.status); process.exit(1); }
  const token = (await loginRes.json()).data.accessToken;
  const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  // 1. 看板统计
  const dashRes = await fetch(`${API_BASE}/admin/dashboard`, { headers: H });
  if (dashRes.status !== 200) { console.log('✗ V-09 看板统计失败:', dashRes.status); process.exit(1); }

  // 2. 内容审计（帖子列表）
  const auditRes = await fetch(`${API_BASE}/admin/posts?limit=10`, { headers: H });
  if (auditRes.status !== 200) { console.log('✗ V-09 内容审计失败:', auditRes.status); process.exit(1); }

  // 3. 用户列表
  const usersRes = await fetch(`${API_BASE}/admin/users?limit=10`, { headers: H });
  if (usersRes.status !== 200) { console.log('✗ V-09 用户列表失败:', usersRes.status); process.exit(1); }

  // 4. 举报列表
  const reportsRes = await fetch(`${API_BASE}/admin/reports?limit=10`, { headers: H });
  if (reportsRes.status !== 200) { console.log('✗ V-09 举报列表失败:', reportsRes.status); process.exit(1); }

  // 5. 审计日志
  const logsRes = await fetch(`${API_BASE}/admin/audit_logs?limit=10`, { headers: H });
  if (logsRes.status !== 200) { console.log('✗ V-09 审计日志失败:', logsRes.status); process.exit(1); }

  console.log('✓ V-09 后台管理通过（5 项只读接口；禁言/信用调整需指定用户 ID）');
}
main().catch((err) => { console.log('✗ V-09 异常:', err.message); process.exit(1); });