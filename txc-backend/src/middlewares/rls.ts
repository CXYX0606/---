// middlewares/rls.ts —— RLS 会话注入中间件
// 对需 RLS 的查询，在事务内 SET LOCAL request.jwt.claims，使 PostgreSQL 原生 RLS 的 auth_uid()/auth_jwt() 可解析
// service_role 连接绕过 RLS

import { TxClient } from "../db/pool.js";
import { CurrentUser } from "./jwt.js";

// 在事务内注入 RLS 会话声明
export async function setRlsClaims(client: TxClient, user: CurrentUser | null): Promise<void> {
  if (!user) {
    // 匿名访问：清空 claims
    await client.query("SET LOCAL request.jwt.claims = '{}'");
    return;
  }
  const claims = {
    sub: user.id,
    role: user.role,
    app_metadata: { role: user.role },
  };
  await client.query(`SET LOCAL request.jwt.claims = '${JSON.stringify(claims)}'`);
}

// service_role 连接绕过 RLS（用于受信服务层调用）
export async function bypassRls(client: TxClient): Promise<void> {
  await client.query("SET LOCAL row_security = off");
}