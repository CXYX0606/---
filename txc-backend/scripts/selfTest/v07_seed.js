// scripts/selfTest/v07_seed.js —— 种子数据自测
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function main() {
  // 学院 8 条
  const colRes = await fetch(`${API_BASE}/colleges?limit=50`);
  const colBody = await colRes.json();
  const colCount = colBody.data?.length ?? 0;
  if (colCount !== 8) { console.log(`✗ V-07 学院数=${colCount}，预期 8`); process.exit(1); }

  // 信用规则 17 条
  const ruleRes = await fetch(`${API_BASE}/credit_rules?limit=50`);
  const ruleBody = await ruleRes.json();
  const ruleCount = ruleBody.data?.length ?? 0;
  if (ruleCount !== 17) { console.log(`✗ V-07 信用规则数=${ruleCount}，预期 17`); process.exit(1); }

  // 功能开关 5 条
  const flagRes = await fetch(`${API_BASE}/feature_flags?limit=50`);
  const flagBody = await flagRes.json();
  const flagCount = flagBody.data?.length ?? 0;
  if (flagCount !== 5) { console.log(`✗ V-07 功能开关数=${flagCount}，预期 5`); process.exit(1); }

  console.log('✓ V-07 种子数据通过（学院8 信用规则17 功能开关5）');
}
main().catch((err) => { console.log('✗ V-07 异常:', err.message); process.exit(1); });