// services/crudService.ts —— 通用 CRUD 服务（等价 PostgREST）
// GET（过滤+RLS+脱敏+mapDto）/ POST / PATCH / DELETE，按表白名单分发

import { withTx, query, TxClient } from "../db/pool.js";
import { parseQueryParams, buildSelectClause } from "../db/parser.js";
import { maskFields, toCamelCase, toSnakeCase } from "../db/mask.js";
import { setRlsClaims } from "../middlewares/rls.js";
import { CurrentUser } from "../middlewares/jwt.js";
import { ApiError } from "../utils/response.js";
import { notifyUser } from "./notifyService.js";
import { releaseExpiredReservations } from "./reservationService.js";
import { isCampusArea } from "../config/campusAreas.js";
import { assertPublishContentPatch, hasPublishContentFields } from "./publishManageService.js";

const PUBLISH_TABLES = new Set(["posts", "commissions", "goods"]);

// 允许通过 CRUD 通道访问的表白名单
export const CRUD_TABLES = new Set([
  "posts", "comments", "likes", "collections", "follows", "college_follows",
  "commissions", "bids", "goods", "wants", "messages",
  "notifications", "transactions", "reviews", "reports",
  "wallets", "profiles", "colleges", "feature_flags",
  "credit_rules", "credit_config", "credit_logs", "ai_knowledge",
]);

// 需要登录的表
const AUTH_REQUIRED_TABLES = new Set([
  "wallets", "sessions", "likes", "collections", "follows", "college_follows",
  "bids", "wants", "messages", "notifications", "transactions",
  "reports", "audit_logs", "migration_runs", "legacy_map",
  "credit_logs", "profiles",
]);

// 仅管理员可写的表
const ADMIN_WRITE_TABLES = new Set([
  "feature_flags", "credit_config", "credit_rules", "ai_knowledge", "colleges",
]);

/* ---------- 「我的」数据强制归属 ----------
 * 后端用单个数据库角色直连 PG，该角色可绕过 RLS；因此凡是「我的」私有数据，
 * 一律以 token 解析出的 user_id 在应用层强制过滤，绝不信任 query / body 里的 id。
 * 管理员走 requireAdmin 的专用接口，通用 CRUD 仅对管理员放开越权读写。 */

// 单列归属：读强制 column = 当前用户，写创建时强制覆盖为该值
const SELF_COLUMN_SCOPE: Record<string, string> = {
  likes: "user_id",
  collections: "user_id",
  notifications: "user_id",
  wallets: "user_id",
  college_follows: "user_id",
  credit_logs: "user_id",
  reports: "reporter_id",
};

// 创建时归属字段必须由 token 决定（不允许 body 指定他人 id）
const FORCED_CREATE_OWNER: Record<string, string> = {
  likes: "user_id",
  collections: "user_id",
  notifications: "user_id",
  college_follows: "user_id",
  bids: "user_id",
  wants: "user_id",
  follows: "follower_id",
  reports: "reporter_id",
  reviews: "from_user",
};

// 财务 / 审计类表只允许管理员经通用 CRUD 写（业务写入走受信服务层）
const ADMIN_ONLY_WRITE_TABLES = new Set(["wallets", "transactions", "credit_logs"]);

// 私有表默认排序列（credit_logs 没有 created_at）
const DEFAULT_ORDER_COLUMN: Record<string, string> = { credit_logs: "ts" };

interface ScopeClause {
  clause: string;
  params: unknown[];
}

// 生成「当前用户可见」的 SQL 条件；startIndex 为参数占位符起始序号
function personalScopeClause(table: string, user: CurrentUser, startIndex: number): ScopeClause | null {
  const selfColumn = SELF_COLUMN_SCOPE[table];
  const p = `$${startIndex}`;
  if (selfColumn) return { clause: `${selfColumn} = ${p}`, params: [user.id] };

  switch (table) {
    case "follows":
      return { clause: `(follower_id = ${p} OR followee_id = ${p})`, params: [user.id] };
    case "transactions":
    case "reviews":
      return { clause: `(from_user = ${p} OR to_user = ${p})`, params: [user.id] };
    case "bids":
      // 我的接单申请 + 我发布的委托收到的申请
      return {
        clause: `(user_id = ${p} OR EXISTS (SELECT 1 FROM commissions c WHERE c.id = bids.commission_id AND c.publisher_id = ${p}))`,
        params: [user.id],
      };
    case "wants":
      // 我的预订申请 + 我发布的闲置收到的预订
      return {
        clause: `(user_id = ${p} OR EXISTS (SELECT 1 FROM goods g WHERE g.id = wants.goods_id AND g.seller_id = ${p}))`,
        params: [user.id],
      };
    case "messages":
      // 我发出的消息 + 我作为委托发布人/接单人的消息
      return {
        clause: `(sender_id = ${p} OR EXISTS (SELECT 1 FROM commissions c WHERE c.id = messages.commission_id AND (c.publisher_id = ${p} OR c.accepted_by = ${p})))`,
        params: [user.id],
      };
    default:
      return null;
  }
}

function hasPersonalScope(table: string): boolean {
  return table in SELF_COLUMN_SCOPE
    || ["follows", "transactions", "reviews", "bids", "wants", "messages"].includes(table);
}

// 判断一条已读出的记录是否属于当前用户（管理员放行）
async function canAccessRow(
  client: TxClient,
  table: string,
  row: Record<string, unknown>,
  user: CurrentUser,
): Promise<boolean> {
  if (user.role === "admin") return true;

  const selfColumn = SELF_COLUMN_SCOPE[table];
  if (selfColumn) return row[selfColumn] === user.id;

  switch (table) {
    case "follows":
      return row.follower_id === user.id || row.followee_id === user.id;
    case "transactions":
    case "reviews":
      return row.from_user === user.id || row.to_user === user.id;
    case "bids": {
      if (row.user_id === user.id) return true;
      const result = await client.query(
        "SELECT 1 FROM commissions WHERE id = $1 AND publisher_id = $2",
        [row.commission_id, user.id],
      );
      return result.rows.length > 0;
    }
    case "wants": {
      if (row.user_id === user.id) return true;
      const result = await client.query(
        "SELECT 1 FROM goods WHERE id = $1 AND seller_id = $2",
        [row.goods_id, user.id],
      );
      return result.rows.length > 0;
    }
    case "messages": {
      if (row.sender_id === user.id) return true;
      const result = await client.query(
        "SELECT 1 FROM commissions WHERE id = $1 AND (publisher_id = $2 OR accepted_by = $2)",
        [row.commission_id, user.id],
      );
      return result.rows.length > 0;
    }
    default:
      return true;
  }
}

// 写操作不允许把记录改挂到他人名下
function assertOwnerFieldsUnchanged(table: string, patch: Record<string, unknown>, user: CurrentUser): void {
  if (user.role === "admin") return;
  const ownerKey = FORCED_CREATE_OWNER[table] ?? SELF_COLUMN_SCOPE[table];
  if (!ownerKey) return;
  if (patch[ownerKey] !== undefined && patch[ownerKey] !== user.id) {
    throw new ApiError("FORBIDDEN", "不能修改数据归属", 403);
  }
}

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

  // 闲置列表：先结算超时未支付的预订，保证任何设备读到的都是最新的可售状态
  if (table === "goods") await releaseExpiredReservations();

  const parsed = parseQueryParams(opts.filters);

  return withTx(async (client) => {
    await setRlsClaims(client, opts.user);

    const selectClause = buildSelectClause(parsed.select);
    const params: unknown[] = [...(parsed.where?.params ?? [])];
    const whereParts: string[] = [];
    if (parsed.where) whereParts.push(parsed.where.clause);

    // 「我的」数据强制按 token 用户过滤：query 里指定他人 id 只会查到空结果
    // 管理员通用列表不做范围限制，跨用户读取仍走 /api/admin/* 的明确接口
    const scope = opts.user && opts.user.role !== "admin"
      ? personalScopeClause(table, opts.user, params.length + 1)
      : null;
    if (scope) {
      whereParts.push(scope.clause);
      params.push(...scope.params);
    }
    const whereClause = whereParts.length > 0 ? `WHERE ${whereParts.join(" AND ")}` : "";

    const orderColumn = DEFAULT_ORDER_COLUMN[table] ?? "created_at";
    const orderClause = parsed.orderBy ? `ORDER BY ${parsed.orderBy.column} ${parsed.orderBy.desc ? "DESC" : "ASC"}` : `ORDER BY ${orderColumn} DESC`;
    const limitClause = `LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;

    const dataResult = await client.query(
      `SELECT ${selectClause} FROM ${table} ${whereClause} ${orderClause} ${limitClause}`,
      [...params, parsed.limit, parsed.offset],
    );
    const countResult = await client.query(
      `SELECT count(*)::int as total FROM ${table} ${whereClause}`,
      params,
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

  if (table === "goods") await releaseExpiredReservations();

  return withTx(async (client) => {
    await setRlsClaims(client, user);
    const result = await client.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
    if (result.rows.length === 0) throw new ApiError("NOT_FOUND", "记录不存在", 404);

    // 私有表：非本人（且非管理员）一律按不存在处理，不暴露他人记录是否存在
    if (user && hasPersonalScope(table) && !(await canAccessRow(client, table, result.rows[0] as Record<string, unknown>, user))) {
      throw new ApiError("NOT_FOUND", "记录不存在", 404);
    }

    const masked = maskFields(result.rows[0] as Record<string, unknown>, {
      isOwner: (result.rows[0] as Record<string, unknown>).user_id === user?.id
        || (result.rows[0] as Record<string, unknown>).author_id === user?.id
        || (result.rows[0] as Record<string, unknown>).id === user?.id,
      isAdmin: user?.role === "admin",
    });
    return toCamelCase(masked);
  });
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const actorName = (user: CurrentUser): string => user.name || "有人";

/* ---------- 创建类互动通知 ---------- */

// 评论/回复：帖子作者收到「评论」，被回复人收到「回复」
async function notifyForComment(row: Record<string, unknown>, user: CurrentUser): Promise<void> {
  const postId = str(row.postId);
  const authorId = str(row.authorId) || user.id;
  const parentId = str(row.parentId);
  if (!postId) return;
  try {
    const postResult = await query<{ author_id: string | null; title: string }>(
      "SELECT author_id, title FROM posts WHERE id = $1",
      [postId],
    );
    const post = postResult.rows[0];
    if (post?.author_id && post.author_id !== authorId) {
      await notifyUser(post.author_id, "评论", `${actorName(user)} 评论了你的帖子《${post.title || ""}》`, "post", postId);
    }
    if (!parentId) return;
    const parentResult = await query<{ author_id: string | null }>(
      "SELECT author_id FROM comments WHERE id = $1",
      [parentId],
    );
    const parentAuthor = parentResult.rows[0]?.author_id;
    if (parentAuthor && parentAuthor !== authorId && parentAuthor !== post?.author_id) {
      await notifyUser(parentAuthor, "回复", `${actorName(user)} 回复了你的评论`, "post", postId);
    }
  } catch (err) {
    console.warn("[notify] 评论通知失败", err instanceof Error ? err.message : String(err));
  }
}

// 点赞：帖子作者 / 评论作者
async function notifyForLike(row: Record<string, unknown>, user: CurrentUser): Promise<void> {
  const targetType = str(row.targetType);
  const targetId = str(row.targetId);
  const likerId = str(row.userId) || user.id;
  if (!targetId) return;
  try {
    if (targetType === "post") {
      const r = await query<{ author_id: string | null; title: string }>(
        "SELECT author_id, title FROM posts WHERE id = $1",
        [targetId],
      );
      const post = r.rows[0];
      if (post?.author_id && post.author_id !== likerId) {
        await notifyUser(post.author_id, "点赞", `${actorName(user)} 赞了你的帖子《${post.title || ""}》`, "post", targetId);
      }
      return;
    }
    if (targetType === "comment") {
      const r = await query<{ author_id: string | null; post_id: string }>(
        "SELECT author_id, post_id FROM comments WHERE id = $1",
        [targetId],
      );
      const c = r.rows[0];
      if (c?.author_id && c.author_id !== likerId) {
        await notifyUser(c.author_id, "点赞", `${actorName(user)} 赞了你的评论`, "post", c.post_id);
      }
    }
  } catch (err) {
    console.warn("[notify] 点赞通知失败", err instanceof Error ? err.message : String(err));
  }
}

// 收藏：帖子/委托/闲置作者（沿用「点赞」类型归入互动分类）
async function notifyForCollection(row: Record<string, unknown>, user: CurrentUser): Promise<void> {
  const targetType = str(row.targetType);
  const targetId = str(row.targetId);
  const collectorId = str(row.userId) || user.id;
  if (!targetId) return;
  try {
    let ownerId: string | null = null;
    let title = "";
    let label = "";
    if (targetType === "post") {
      const r = await query<{ author_id: string | null; title: string }>("SELECT author_id, title FROM posts WHERE id = $1", [targetId]);
      ownerId = r.rows[0]?.author_id ?? null; title = r.rows[0]?.title || ""; label = "帖子";
    } else if (targetType === "commission") {
      const r = await query<{ publisher_id: string | null; title: string }>("SELECT publisher_id, title FROM commissions WHERE id = $1", [targetId]);
      ownerId = r.rows[0]?.publisher_id ?? null; title = r.rows[0]?.title || ""; label = "委托";
    } else if (targetType === "goods") {
      const r = await query<{ seller_id: string | null; title: string }>("SELECT seller_id, title FROM goods WHERE id = $1", [targetId]);
      ownerId = r.rows[0]?.seller_id ?? null; title = r.rows[0]?.title || ""; label = "闲置";
    }
    if (ownerId && ownerId !== collectorId) {
      await notifyUser(ownerId, "点赞", `${actorName(user)} 收藏了你的${label}《${title}》`, targetType as "post" | "commission" | "goods", targetId);
    }
  } catch (err) {
    console.warn("[notify] 收藏通知失败", err instanceof Error ? err.message : String(err));
  }
}

async function notifyForFollow(row: Record<string, unknown>, user: CurrentUser): Promise<void> {
  const fromId = str(row.followerId) || user.id;
  const toId = str(row.followeeId);
  if (!toId || toId === fromId) return;
  try {
    await notifyUser(toId, "关注", `${actorName(user)} 关注了你`, "user", fromId);
  } catch (err) {
    console.warn("[notify] 关注通知失败", err instanceof Error ? err.message : String(err));
  }
}

async function notifyForBid(row: Record<string, unknown>, user: CurrentUser): Promise<void> {
  const commissionId = str(row.commissionId);
  if (!commissionId) return;
  try {
    const r = await query<{ publisher_id: string | null; title: string }>(
      "SELECT publisher_id, title FROM commissions WHERE id = $1",
      [commissionId],
    );
    const c = r.rows[0];
    if (c?.publisher_id && c.publisher_id !== user.id) {
      await notifyUser(c.publisher_id, "接单申请", `${actorName(user)} 申请接单《${c.title || ""}》`, "commission", commissionId);
    }
  } catch (err) {
    console.warn("[notify] 接单申请通知失败", err instanceof Error ? err.message : String(err));
  }
}

async function notifyForWant(row: Record<string, unknown>, user: CurrentUser): Promise<void> {
  const goodsId = str(row.goodsId);
  if (!goodsId) return;
  try {
    const r = await query<{ seller_id: string | null; title: string }>(
      "SELECT seller_id, title FROM goods WHERE id = $1",
      [goodsId],
    );
    const g = r.rows[0];
    if (g?.seller_id && g.seller_id !== user.id) {
      await notifyUser(g.seller_id, "闲置预订", `${actorName(user)} 咨询/预订了你的《${g.title || ""}》`, "goods", goodsId);
    }
  } catch (err) {
    console.warn("[notify] 闲置咨询通知失败", err instanceof Error ? err.message : String(err));
  }
}

/* ---------- 更新类状态通知 ---------- */

async function notifyOnUpdate(
  table: string,
  prev: Record<string, unknown>,
  row: Record<string, unknown>,
  user: CurrentUser,
): Promise<void> {
  try {
    if (table === "commissions") {
      if (str(prev.status) !== str(row.status)) {
        const title = str(row.title);
        const publisher = str(row.publisherId);
        const acceptedBy = str(row.acceptedBy);
        if (publisher && publisher !== user.id) {
          await notifyUser(publisher, "订单状态", `委托《${title}》状态变为 ${str(row.status)}`, "commission", str(row.id));
        }
        if (acceptedBy && acceptedBy !== user.id) {
          await notifyUser(acceptedBy, "订单状态", `委托《${title}》状态变为 ${str(row.status)}`, "commission", str(row.id));
        }
      }
      const newAccepted = str(row.acceptedBy);
      if (newAccepted && newAccepted !== str(prev.acceptedBy) && newAccepted !== user.id) {
        await notifyUser(newAccepted, "接单", `你已被选定接单《${str(row.title)}》`, "commission", str(row.id));
      }
      return;
    }
    if (table === "bids" && str(prev.status) !== "选中" && str(row.status) === "选中") {
      const bidder = str(row.userId);
      if (bidder && bidder !== user.id) {
        const r = await query<{ title: string }>("SELECT title FROM commissions WHERE id = $1", [str(row.commissionId)]);
        await notifyUser(bidder, "接单", `你的接单申请已被选中《${r.rows[0]?.title || ""}》`, "commission", str(row.commissionId));
      }
      return;
    }
    if (table === "goods" && str(prev.status) !== str(row.status)) {
      const status = str(row.status);
      const title = str(row.title);
      const goodsId = str(row.id);
      const seller = str(row.sellerId);
      const buyer = str(row.buyerId);
      if (status === "已售出" && seller && seller !== user.id) {
        await notifyUser(seller, "闲置售出", `${actorName(user)} 购买了你的《${title}》`, "goods", goodsId);
      }
      if (status === "已预订" && buyer && buyer !== user.id) {
        await notifyUser(buyer, "闲置预订", `${actorName(user)} 接受了你对《${title}》的预订`, "goods", goodsId);
      }
      return;
    }
    if (table === "wants" && str(prev.status) !== str(row.status)) {
      const wanter = str(row.userId);
      const status = str(row.status);
      if (wanter && wanter !== user.id && (status === "已接受" || status === "已拒绝")) {
        const r = await query<{ title: string }>("SELECT title FROM goods WHERE id = $1", [str(row.goodsId)]);
        await notifyUser(wanter, "闲置预订", `你对《${r.rows[0]?.title || ""}》的预订${status}`, "goods", str(row.goodsId));
      }
      return;
    }
    if (table === "reports" && str(prev.status) !== str(row.status) && str(row.status) === "已处理") {
      const reporter = str(row.reporterId);
      if (reporter && reporter !== user.id) {
        await notifyUser(reporter, "系统", `你的举报已处理：${str(row.result) || "已处理"}`, null, null);
      }
    }
  } catch (err) {
    console.warn("[notify] 状态通知失败", err instanceof Error ? err.message : String(err));
  }
}

// 委托区域编码必须来自校园区域配置（允许空值兼容历史数据）
function assertCommissionAreas(body: Record<string, unknown>): void {
  const checks: Array<[string, string]> = [
    ["pickupArea", "取件区域"],
    ["dropoffArea", "送达区域"],
  ];
  for (const [key, label] of checks) {
    const value = body[key];
    if (value === undefined || value === null || value === "") continue;
    if (!isCampusArea(String(value))) {
      throw new ApiError("VALIDATION_ERROR", `${label}不在校园区域配置内`, 400);
    }
  }
}

function assertGoodsLocation(body: Record<string, unknown>): void {
  const value = body.locationArea ?? body.location_area;
  if (value === undefined || value === null || value === "") return;
  if (!isCampusArea(String(value))) {
    throw new ApiError("VALIDATION_ERROR", "交易地点不在校园区域配置内", 400);
  }
}

// POST 创建
export async function crudCreate(table: string, body: Record<string, unknown>, user: CurrentUser | null): Promise<Record<string, unknown>> {
  if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);
  assertProfilesWritable(table, "create");
  if (!user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);
  if (ADMIN_WRITE_TABLES.has(table) && user.role !== "admin") throw new ApiError("FORBIDDEN", "仅管理员可写", 403);
  if (ADMIN_ONLY_WRITE_TABLES.has(table) && user.role !== "admin") throw new ApiError("FORBIDDEN", "仅管理员可写", 403);

  // 私有数据的归属只认 token：body 里的 userId / followerId 等一律被当前用户覆盖
  const ownerKey = FORCED_CREATE_OWNER[table];
  if (ownerKey && user.role !== "admin") body[ownerKey] = user.id;

  if (table === "commissions") assertCommissionAreas(body);
  if (table === "goods") assertGoodsLocation(body);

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

  if (table === "comments") await notifyForComment(row, user);
  if (table === "likes") await notifyForLike(row, user);
  if (table === "collections") await notifyForCollection(row, user);
  if (table === "follows") await notifyForFollow(row, user);
  if (table === "bids") await notifyForBid(row, user);
  if (table === "wants") await notifyForWant(row, user);

  return row;
}

// PATCH 更新
export async function crudUpdate(table: string, id: string, patch: Record<string, unknown>, user: CurrentUser | null): Promise<Record<string, unknown>> {
  if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);
  assertProfilesWritable(table, "update");
  if (!user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);
  if (ADMIN_ONLY_WRITE_TABLES.has(table) && user.role !== "admin") throw new ApiError("FORBIDDEN", "仅管理员可改", 403);
  if (table === "commissions") assertCommissionAreas(patch);
  if (table === "goods") assertGoodsLocation(patch);

  const dbPatch = toSnakeCase(patch);
  assertOwnerFieldsUnchanged(table, dbPatch, user);

  const result = await withTx(async (client) => {
    await setRlsClaims(client, user);
    const prevResult = await client.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
    if (prevResult.rows.length === 0) throw new ApiError("NOT_FOUND", "记录不存在或无权限", 404);
    // 私有表：只能改自己的记录（委托发布人可改收到的接单申请、闲置卖家可改收到的预订）
    if (hasPersonalScope(table) && !(await canAccessRow(client, table, prevResult.rows[0] as Record<string, unknown>, user))) {
      throw new ApiError("NOT_FOUND", "记录不存在或无权限", 404);
    }
    const prev = toCamelCase(prevResult.rows[0] as Record<string, unknown>);

    // 内容字段（标题/正文/价格/图片/区域等）必须与专用编辑接口一样校验作者、状态与 24 小时窗口，
    // 状态流转（status / acceptedBy / buyerId 等）不受影响，保持既有接单、预订、上下架流程可用。
    if (PUBLISH_TABLES.has(table) && hasPublishContentFields(table, patch)) {
      await assertPublishContentPatch(client, table as "posts" | "commissions" | "goods", id, user, patch);
    }

    const columns = Object.keys(dbPatch);
    const values = Object.values(dbPatch);
    const setClause = columns.map((col, i) => `${col} = $${i + 2}`).join(", ");
    const updated = await client.query(
      `UPDATE ${table} SET ${setClause} WHERE id = $1 RETURNING *`,
      [id, ...values],
    );
    if (updated.rows.length === 0) throw new ApiError("NOT_FOUND", "记录不存在或无权限", 404);
    return { prev, row: toCamelCase(updated.rows[0] as Record<string, unknown>) };
  });

  await notifyOnUpdate(table, result.prev, result.row, user);
  return result.row;
}

// DELETE 删除
export async function crudDelete(table: string, id: string, user: CurrentUser | null): Promise<void> {
  if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);
  assertProfilesWritable(table, "delete");
  if (!user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);
  if (ADMIN_ONLY_WRITE_TABLES.has(table) && user.role !== "admin") throw new ApiError("FORBIDDEN", "仅管理员可删", 403);
  // 帖子/委托/闲置的删除必须走 /api/{table}/:id 的专用接口：
  // 那里会校验作者归属、委托是否已接单、闲置是否已被预订，并保证帖子是软删除。
  if (PUBLISH_TABLES.has(table) && user.role !== "admin") {
    throw new ApiError("FORBIDDEN", "请使用内容删除接口，仅作者本人可删除", 403);
  }

  await withTx(async (client) => {
    await setRlsClaims(client, user);
    const prevResult = await client.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
    if (prevResult.rows.length === 0) throw new ApiError("NOT_FOUND", "记录不存在或无权限", 404);
    if (hasPersonalScope(table) && !(await canAccessRow(client, table, prevResult.rows[0] as Record<string, unknown>, user))) {
      throw new ApiError("NOT_FOUND", "记录不存在或无权限", 404);
    }
    const result = await client.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
    if (result.rowCount === 0) throw new ApiError("NOT_FOUND", "记录不存在或无权限", 404);
  });
}
