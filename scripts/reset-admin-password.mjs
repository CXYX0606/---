// scripts/reset-admin-password.mjs —— 重置管理员密码（不删除内容）
// 用法：SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY/ADMIN_SID 设置后执行 node scripts/reset-admin-password.mjs

const URL_BASE = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SID = (process.env.ADMIN_SID || "").trim();
const EMAIL_DOMAIN = process.env.CAMPUS_EMAIL_DOMAIN || "campus.local";

function bail(message) {
  console.error(`[reset-admin] ${message}`);
  process.exit(1);
}

if (!URL_BASE) bail("缺少 SUPABASE_URL");
if (!SERVICE_KEY) bail("缺少 SUPABASE_SERVICE_ROLE_KEY");
if (!SID) bail("缺少 ADMIN_SID");

function randomPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

async function api(path, options = {}) {
  const res = await fetch(`${URL_BASE}${path}`, {
    ...options,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${options.method || "GET"} ${path} -> ${res.status} ${text}`);
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

async function main() {
  const email = `${SID}@${EMAIL_DOMAIN}`;
  const list = await api("/auth/v1/admin/users?per_page=200");
  const user = (list?.users || []).find((u) => u.email === email);

  if (!user) bail(`未找到 ${email}，请先执行 create-admin.mjs`);

  const password = randomPassword();

  await api(`/auth/v1/admin/users/${user.id}`, {
    method: "PUT",
    body: JSON.stringify({
      password,
      email_confirm: true,
      app_metadata: { role: "admin" },
    }),
  });

  await api("/rest/v1/profiles?id=eq." + encodeURIComponent(user.id), {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ role: "admin", verified: true }),
  });

  await api("/rest/v1/audit_logs", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      action: "admin_password_reset",
      detail: "重置管理员密码",
      operator_id: user.id,
    }),
  });

  console.log("");
  console.log("============== 新的一次性管理员密码 ==============");
  console.log(`学号：${SID}`);
  console.log(`密码：${password}`);
  console.log("==== 请立即登录并修改密码，关闭终端后不再显示 ====");
  console.log("");
}

main().catch((err) => {
  console.error(`[reset-admin] 失败：${err.message}`);
  process.exit(1);
});