// scripts/create-admin.mjs —— 管理员初始化（幂等）
// 用法：设置环境变量后执行 node scripts/create-admin.mjs
// 必需：SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY、ADMIN_SID、ADMIN_NAME、ADMIN_PHONE
// 一次性密码只输出到终端，不写文件、不写日志、不写仓库。

const URL_BASE = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SID = (process.env.ADMIN_SID || "").trim();
const NAME = (process.env.ADMIN_NAME || "平台管理员").trim();
const PHONE = (process.env.ADMIN_PHONE || "").trim();
const EMAIL_DOMAIN = process.env.CAMPUS_EMAIL_DOMAIN || "campus.local";

function bail(message) {
  console.error(`[create-admin] ${message}`);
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

function headers(extra = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function api(path, options = {}) {
  const res = await fetch(`${URL_BASE}${path}`, {
    ...options,
    headers: headers(options.headers || {}),
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    throw new Error(`${options.method || "GET"} ${path} -> ${res.status} ${text}`);
  }
  return body;
}

async function main() {
  const email = `${SID}@${EMAIL_DOMAIN}`;

  const list = await api("/auth/v1/admin/users?per_page=200");
  const existing = (list?.users || []).find((u) => u.email === email);

  let userId;
  let password = null;

  if (existing) {
    userId = existing.id;
    console.log(`[create-admin] 已存在 ${email}，将更新角色与资料`);
    await api(`/auth/v1/admin/users/${userId}`, {
      method: "PUT",
      body: JSON.stringify({ app_metadata: { role: "admin" }, email_confirm: true }),
    });
  } else {
    password = randomPassword();
    const created = await api("/auth/v1/admin/users", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        app_metadata: { role: "admin" },
        user_metadata: { sid: SID, name: NAME },
      }),
    });
    userId = created.id;
    console.log(`[create-admin] 已创建 Auth 用户 ${email}`);
  }

  const profileRows = await api(
    `/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id`,
  );
  const profileBody = {
    id: userId,
    name: NAME,
    sid: SID,
    class_name: "平台管理员",
    phone: PHONE || null,
    verified: true,
    role: "admin",
    credit: 100,
    bio: "平台管理员",
  };

  if (Array.isArray(profileRows) && profileRows.length > 0) {
    await api(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ role: "admin", verified: true, credit: 100 }),
    });
  } else {
    await api("/rest/v1/profiles", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(profileBody),
    });
  }

  const walletRows = await api(
    `/rest/v1/wallets?user_id=eq.${encodeURIComponent(userId)}&select=user_id`,
  );
  if (!Array.isArray(walletRows) || walletRows.length === 0) {
    await api("/rest/v1/wallets", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ user_id: userId, balance: 0, frozen: 0 }),
    });
  }

  await api("/rest/v1/audit_logs", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      action: "admin_bootstrap",
      detail: existing ? "更新管理员角色" : "创建管理员账号",
      operator_id: userId,
    }),
  });

  if (password) {
    console.log("");
    console.log("================ 一次性管理员密码 ================");
    console.log(`学号：${SID}`);
    console.log(`密码：${password}`);
    console.log("==== 请立即登录并修改密码，关闭终端后不再显示 ====");
    console.log("");
  } else {
    console.log("[create-admin] 密码未改动，如需重置请执行 node scripts/reset-admin-password.mjs");
  }
}

main().catch((err) => {
  console.error(`[create-admin] 失败：${err.message}`);
  process.exit(1);
});