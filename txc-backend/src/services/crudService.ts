// services/crudService.ts —— 通用 CRUD 服务（等价 PostgREST）
// GET（过滤+RLS+脱敏+mapDto）/ POST / PATCH / DELETE，按表白名单分发

import { withTx, TxClient, query } from "../db/pool.js";
import { parseQueryParams, buildSelectClause, ParsedQuery } from "../db/parser.js";
import { maskFields, toCamelCase, toSnakeCase } from "../db/mask.js";
import { setRlsClaims } from "../middlewares/rls.js";
import { CurrentUser } from "../middlewares/jwt.js";
import { ApiError } from "../utils/response.js";

// 允许通过 CRUD 通道访问的表白名单
export const CRUD_TABLES = new Set([
  "posts", "comments", "likes", "collections", "follows",
  "commissions", "bids", "goods", "wants", "messages",
  "notifications", "transactions", "reviews", "reports",
  "wallets", "profiles", "colleges", "feature_flags",
  "credit_rules", "credit_config", "credit_logs", "ai_knowledge",
]);

// 需要登录的表
const AUTH_REQUIRED_TABLES = new Set([
  "wallets", "sessions", "likes", "collections", "follows",
  "bids", "wants", "messages", "notifications", "transactions",
  "reports", "audit_logs", "migration_runs", "legacy_map",
  "credit_logs", "profiles",
]);

// 仅管理员可写的表
const ADMIN_WRITE_TABLES = new Set([
  "feature_flags", "credit_config", "credit_rules", "ai_knowledge", "colleges",
]);

// profiles 仅保留专用写入口（PATCH /api/users/me/profile）
function assertProfilesWritable(table: string, action: "create" | "update" | "delete"): void {
  if (table !== "profiles") return;
  if (action === "create") {
    throw new ApiError("METHOD_NOT_ALLOWED", "profiles 已关闭通用创建通道，注册请使用 POST /api/auth/register", 405);
  }
  if (action === "update") {
    throw new ApiError("METHOD_NOT_ALLOWED", "profiles 已关闭通用写通道，请使用 PATCH /api/users/me/profile", 405);
  }
  throw new ApiError("METHOD_NOT_ALLOWED", "profiles 已关闭通用删除通道，请使用管理后台的禁用能力", 405);
}

export interface CrudOptions {
  user: CurrentUser | null;
  filters: Record<string, unknown>;
  select?: string[];
  page?: number;
  pageSize?: number;
}

// GET 列表查询
export async function crudList(table: string, opts: CrudOptions): Promise<{ data: Record<string, unknown>[]; total: number }> {
  if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);
  if (AUTH_REQUIRED_TABLES.has(table) && !opts.user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);

  const parsed = parseQueryParams(opts.filters);

  return withTx(async (client) => {
    await setRlsClaims(client, opts.user);

    const selectClause = buildSelectClause(parsed.select);
    const whereClause = parsed.where ? `WHERE ${parsed.where.clause}` : "";
    const orderClause = parsed.orderBy ? `ORDER BY ${parsed.orderBy.column} ${parsed.orderBy.desc ? "DESC" : "ASC"}` : "ORDER BY created_at DESC";
    const limitClause = `LIMIT $${(parsed.where?.params.length ?? 0) + 1} OFFSET $${(parsed.where?.params.length ?? 0) + 2}`;

    const params = [...(parsed.where?.params ?? []), parsed.limit, parsed.offset];

    const dataResult = await client.query(
      `SELECT ${selectClause} FROM ${table} ${whereClause} ${orderClause} ${limitClause}`,
      params,
    );
    const countResult = await client.query(
      `SELECT count(*)::int as total FROM ${table} ${whereClause}`,
      parsed.where?.params ?? [],
    );

    const data = dataResult.rows.map((row) => {
      const masked = maskFields(row as Record<string, unknown>, {
        isOwner: (row as Record<string, unknown>).user_id === opts.user?.id
          || (row as Record<string, unknown>).author_id === opts.user?.id
          || (row as Record<string, unknown>).id === opts.user?.id,
        isAdmin: opts.user?.role === "admin",
      });
      return toCamelCase(masked);
    });

    return { data, total: countResult.rows[0].total };
  });
}

// GET 单条查询
export async function crudGet(table: string, id: string, user: CurrentUser | null): Promise<Record<string, unknown>> {
  if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);
  if (AUTH_REQUIRED_TABLES.has(table) && !user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);

  return withTx(async (client) => {
    await setRlsClaims(client, user);
    const result = await client.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
    if (result.rows.length === 0) throw new ApiError("NOT_FOUND", "记录不存在", 404);

    const masked = maskFields(result.rows[0] as Record<string, unknown>, {
      isOwner: (result.rows[0] as Record<string, unknown>).user_id === user?.id
        || (result.rows[0] as Record<string, unknown>).author_id === user?.id
        || (result.rows[0] as Record<string, unknown>).id === user?.id,
      isAdmin: user?.role === "admin",
    });
    return toCamelCase(masked);
  });
}

// 评论创建后给帖子作者写一条通知（不改动接口响应签名；失败仅记录日志，不影响评论创建）
async function notifyCommentAuthor(row: Record<string, unknown>, user: CurrentUser): Promise<void> {
  const postId = typeof row.postId === "string" ? row.postId : "";
  const authorId = typeof row.authorId === "string" ? row.authorId : user.id;
  if (!postId) return;
  try {
    const postResult = await query<{ author_id: string | null; title: string }>(
      "SELECT author_id, title FROM posts WHERE id = $1",
      [postId],
    );
    const post = postResult.rows[0];
    if (!post || !post.author_id) return;
    // 自己评论自己的帖子不产生通知
    if (post.author_id === authorId || post.author_id === user.id) return;
    await query(
      `INSERT INTO notifications (user_id, type, content, ref_type, ref_id, is_read)
       VALUES ($1, '评论', $2, 'post', $3, false)`,
      [post.author_id, `${user.name || "有人"} 评论了你的帖子《${post.title || ""}》`, postId],
    );
  } catch (err) {
    console.warn("[crudCreate] 评论通知写入失败", err instanceof Error ? err.message : String(err));
  }
}

// 点赞创建后给帖子作者写一条通知（仅 likes 表；收藏走 collections，不在此触发）
async function notifyLikeAuthor(row: Record<string, unknown>, user: CurrentUser): Promise<void> {
  const targetType = typeof row.targetType === "string" ? row.targetType : "";
  const targetId = typeof row.targetId === "string" ? row.targetId : "";
  if (targetType !== "post" || !targetId) return;
  const likerId = typeof row.userId === "string" ? row.userId : user.id;
  try {
    const postResult = await query<{ author_id: string | null; title: string }>(
      "SELECT author_id, title FROM posts WHERE id = $1",
      [targetId],
    );
    const post = postResult.rows[0];
    if (!post || !post.author_id) return;
    // 自己赞自己的帖子不产生通知
    if (post.author_id === likerId || post.author_id === user.id) return;
    await query(
      `INSERT INTO notifications (user_id, type, content, ref_type, ref_id, is_read)
       VALUES ($1, '点赞', $2, 'post', $3, false)`,
      [post.author_id, `${user.name || "有人"} 赞了你的帖子《${post.title || ""}》`, targetId],
    );
  } catch (err) {
    console.warn("[crudCreate] 点赞通知写入失败", err instanceof Error ? err.message : String(err));
  }
}

// POST 创建
export async function crudCreate(table: string, body: Record<string, unknown>, user: CurrentUser | null): Promise<Record<string, unknown>> {
  if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);
  assertProfilesWritable(table, "create");
  if (!user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);
  if (ADMIN_WRITE_TABLES.has(table) && user.role !== "admin") throw new ApiError("FORBIDDEN", "仅管理员可写", 403);

  const dbBody = toSnakeCase(body);

  const row = await withTx(async (client) => {
    await setRlsClaims(client, user);
    const columns = Object.keys(dbBody);
    const values = Object.values(dbBody);
    const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
    const result = await client.query(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) RETURNING *`,
      values,
    );
    return toCamelCase(result.rows[0] as Record<string, unknown>);
  });

  // 评论/点赞落库成功后，通知帖子作者（跨设备通知；失败不影响接口响应）
  if (table === "comments") await notifyCommentAuthor(row, user);
  if (table === "likes") await notifyLikeAuthor(row, user);

  return row;
}

// PATCH 更新
export async function crudUpdate(table: string, id: string, patch: Record<string, unknown>, user: CurrentUser | null): Promise<Record<string, unknown>> {
  if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);
  assertProfilesWritable(table, "update");
  if (!user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);

  const dbPatch = toSnakeCase(patch);

  return withTx(async (client) => {
    await setRlsClaims(client, user);
    const columns = Object.keys(dbPatch);
    const values = Object.values(dbPatch);
    const setClause = columns.map((col, i) => `${col} = $${i + 2}`).join(", ");
    const result = await client.query(
      `UPDATE ${table} SET ${setClause} WHERE id = $1 RETURNING *`,
      [id, ...values],
    );
    if (result.rows.length === 0) throw new ApiError("NOT_FOUND", "记录不存在或无权限", 404);
    return toCamelCase(result.rows[0] as Record<string, unknown>);
  });
}

// DELETE 删除
export async function crudDelete(table: string, id: string, user: CurrentUser | null): Promise<void> {
  if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);
  assertProfilesWritable(table, "delete");
  if (!user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);

  await withTx(async (client) => {
    await setRlsClaims(client, user);
    const result = await client.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
    if (result.rowCount === 0) throw new ApiError("NOT_FOUND", "记录不存在或无权限", 404);
  });
}