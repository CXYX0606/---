# 管理员初始化脚本

这两个脚本只在本机执行，用 `service_role` 直接调用 Supabase Admin API，**不会**把密钥写入任何文件。

## 前置

1. 已创建 Supabase 项目（U-01）。
2. 已在 SQL Editor 执行 `supabase/migrations/` 下全部脚本。
3. 本机 Node.js ≥ 18（内置 fetch 与 crypto）。

## 创建管理员

PowerShell：

```powershell
$env:SUPABASE_URL="https://<项目ref>.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="<控制台 Settings → API → service_role>"
$env:ADMIN_SID="90000001"
$env:ADMIN_NAME="平台管理员"
$env:ADMIN_PHONE="13800000000"
node scripts/create-admin.mjs
```

git bash / macOS / Linux：

```bash
export SUPABASE_URL="https://<项目ref>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="<service_role>"
export ADMIN_SID="90000001"
export ADMIN_NAME="平台管理员"
export ADMIN_PHONE="13800000000"
node scripts/create-admin.mjs
```

执行完成后终端会打印一次**一次性密码**，请立刻保存到密码管理器，并登录后台修改密码。

脚本可重复执行：已存在时只更新角色与资料，不再创建新用户。

## 重置管理员密码

```bash
export SUPABASE_URL="..."
export SUPABASE_SERVICE_ROLE_KEY="..."
export ADMIN_SID="90000001"
node scripts/reset-admin-password.mjs
```

只重置密码与角色，不删除任何内容，并向 `audit_logs` 写一条 `admin_password_reset`。

## 验收

在 SQL Editor 执行：

```sql
select sid, role, verified, credit from profiles where role = 'admin';
```

应返回 1 行，`verified = true`、`credit = 100`。

## 禁止事项

- 不要把 `service_role` 写进 `js/`、`config.js`、`.env` 并提交到仓库。
- 不要把终端打印的密码贴到聊天、文档或 issue 中。