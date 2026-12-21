// services/publishManageService.ts —— 已发布内容的编辑 / 删除（作者归属 + 24 小时 + 状态双重校验）
// 帖子：作者随时可删除（status=deleted 软删），发布 24 小时内可编辑；
// 委托：仅「待接单」可编辑/删除，编辑限发布 24 小时内；
// 闲置：仅「在售」且无有效预订（已接受 wants / 待面交 goods_trades）可编辑/删除，编辑限 24 小时内。
// 所有校验都在服务端完成，越权 403、状态或超时 409，参数不合法 400，绝不把校验错误抛成 500。

import { withTx, TxClient } from "../db/pool.js";
import { toCamelCase } from "../db/mask.js";
import { ApiError } from "../utils/response.js";
import { CurrentUser } from "../middlewares/jwt.js";
import { notifyUser } from "./notifyService.js";
import { isCampusArea, areaName } from "../config/campusAreas.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMAGES = 9;
const MAX_IMAGE_CHARS = 700000;
const IMAGE_RE = /^(data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+|https?:\/\/\S+|images\/\S+)$/;

const POST_CONTENT_FIELDS = ["title", "content", "tags", "images", "anonymous", "isNotice", "is_notice", "college", "collegeId", "college_id"];
const COMMISSION_CONTENT_FIELDS = [
  "title", "description", "desc", "category", "price", "deadline",
  "urgent", "pickupArea", "pickup_area", "pickupDetail", "pickup_detail",
  "dropoffArea", "dropoff_area", "dropoffDetail", "dropoff_detail", "images", "location",
];
const GOODS_CONTENT_FIELDS = [
  "title", "description", "desc", "category", "quality", "price", "origin",
  "images", "location", "locationArea", "location_area", "locationDetail", "location_detail", "contact",
];

export type PublishTable = "posts" | "commissions" | "goods";

function assertUuid(id: string): string {
  if (!id || !UUID_RE.test(id)) throw new ApiError("VALIDATION_ERROR", "记录 id 不合法", 400);
  return id;
}

function has(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
}

function pick(body: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (has(body, key)) return body[key];
  }
  return undefined;
}

function textOf(value: unknown, label: string, min: number, max: number): string {
  const text = value === null || value === undefined ? "" : String(value).trim();
  if (text.length < min) {
    throw new ApiError("VALIDATION_ERROR", min > 0 ? `请填写${label}` : `${label}不合法`, 400);
  }
  if (text.length > max) throw new ApiError("VALIDATION_ERROR", `${label}不能超过 ${max} 字`, 400);
  return text;
}

function tagsOf(value: unknown): string[] {
  if (!Array.isArray(value)) throw new ApiError("VALIDATION_ERROR", "标签必须是数组", 400);
  const tags = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().replace(/^#+/, ""))
    .filter(Boolean);
  if (tags.length > 10) throw new ApiError("VALIDATION_ERROR", "标签最多 10 个", 400);
  for (const tag of tags) {
    if (tag.length > 20) throw new ApiError("VALIDATION_ERROR", "单个标签不能超过 20 字", 400);
  }
  return tags;
}

function imagesOf(value: unknown): string[] {
  if (!Array.isArray(value)) throw new ApiError("VALIDATION_ERROR", "图片必须是数组", 400);
  const images = value.filter((item): item is string => typeof item === "string" && item.length > 0);
  if (images.length > MAX_IMAGES) throw new ApiError("VALIDATION_ERROR", `最多 ${MAX_IMAGES} 张图片`, 400);
  for (const image of images) {
    if (!IMAGE_RE.test(image)) throw new ApiError("VALIDATION_ERROR", "图片格式不支持，请重新选择", 400);
    if (image.length > MAX_IMAGE_CHARS) throw new ApiError("PAYLOAD_TOO_LARGE", "图片过大，请压缩后再提交", 413);
  }
  return images;
}

function priceOf(value: unknown, label = "金额"): number {
  const price = Number(value);
  if (!Number.isFinite(price) || !(price > 0) || price > 10000) {
    throw new ApiError("VALIDATION_ERROR", `${label}需为 0–10000 之间的正数`, 400);
  }
  return Math.round(price * 100) / 100;
}

function futureTimeOf(value: unknown, label: string): string {
  const ts = typeof value === "number" ? value : Date.parse(String(value ?? ""));
  if (!Number.isFinite(ts)) throw new ApiError("VALIDATION_ERROR", `${label}格式不正确`, 400);
  if (ts <= Date.now()) throw new ApiError("VALIDATION_ERROR", `${label}需晚于当前时间`, 400);
  return new Date(ts).toISOString();
}

function areaOf(value: unknown, label: string): string {
  const code = String(value ?? "").trim();
  if (!isCampusArea(code)) throw new ApiError("VALIDATION_ERROR", `${label}不在校园区域配置内`, 400);
  return code;
}

function booleanOf(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

function assertOwner(actual: string, userId: string, message: string): void {
  if (actual !== userId) throw new ApiError("FORBIDDEN", message, 403);
}

function assertEditWindow(overtime: boolean): void {
  if (overtime) throw new ApiError("INVALID_STATE", "超过 24 小时，不能再编辑", 409);
}

/* ================= 帖子 ================= */

interface PostRow {
  id: string;
  author_id: string;
  status: string;
  overtime: boolean;
}

async function lockPost(client: TxClient, postId: string): Promise<PostRow> {
  const result = await client.query<PostRow>(
    `SELECT id, author_id, status, (created_at < now() - interval '24 hours') AS overtime
       FROM posts WHERE id = $1 FOR UPDATE`,
    [postId],
  );
  const row = result.rows[0];
  if (!row || row.status === "deleted") throw new ApiError("NOT_FOUND", "帖子不存在或已删除", 404);
  return row;
}

export async function editPost(id: string, user: CurrentUser, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertUuid(id);
  return withTx(async (client) => {
    const row = await lockPost(client, id);
    assertOwner(row.author_id, user.id, "只有作者本人可以编辑该帖子");
    assertEditWindow(row.overtime);

    const columns: string[] = [];
    const values: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      columns.push(`${column} = $${values.length + 2}`);
      values.push(value);
    };

    if (has(body, "title")) set("title", textOf(body.title, "标题", 1, 100));
    if (has(body, "content")) set("content", textOf(body.content, "正文", 1, 5000));
    if (has(body, "tags")) set("tags", tagsOf(body.tags));
    if (has(body, "images")) set("images", imagesOf(body.images));
    if (columns.length === 0) throw new ApiError("VALIDATION_ERROR", "没有可更新的内容", 400);

    const updated = await client.query(
      `UPDATE posts SET ${columns.join(", ")}, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, ...values],
    );
    return toCamelCase(updated.rows[0] as Record<string, unknown>);
  });
}

export async function deletePost(id: string, user: CurrentUser): Promise<Record<string, unknown>> {
  assertUuid(id);
  return withTx(async (client) => {
    const row = await lockPost(client, id);
    assertOwner(row.author_id, user.id, "只有作者本人可以删除该帖子");
    await client.query("UPDATE posts SET status = 'deleted', updated_at = now() WHERE id = $1", [id]);
    return { ok: true, id, status: "deleted" };
  });
}

/* ================= 委托 ================= */

interface CommissionRow {
  id: string;
  publisher_id: string;
  status: string;
  title: string;
  overtime: boolean;
  pickup_area: string;
  pickup_detail: string;
  dropoff_area: string;
  dropoff_detail: string;
  location: string;
}

async function lockCommission(client: TxClient, commissionId: string): Promise<CommissionRow> {
  const result = await client.query<CommissionRow>(
    `SELECT id, publisher_id, status, title,
            (created_at < now() - interval '24 hours') AS overtime,
            pickup_area, pickup_detail, dropoff_area, dropoff_detail, location
       FROM commissions WHERE id = $1 FOR UPDATE`,
    [commissionId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "委托不存在或已删除", 404);
  return row;
}

function commissionRoute(area: string, detail: string): string {
  const name = area ? `${areaName(area) || area}${detail ? `（${detail}）` : ""}` : "";
  return name;
}

export async function editCommission(id: string, user: CurrentUser, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertUuid(id);
  const notifyIds = await withTx(async (client) => {
    const row = await lockCommission(client, id);
    assertOwner(row.publisher_id, user.id, "只有委托人可以编辑该委托");
    if (row.status !== "待接单") throw new ApiError("INVALID_STATE", "该委托已被接单或已结束，不能再编辑", 409);
    assertEditWindow(row.overtime);

    const columns: string[] = [];
    const values: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      columns.push(`${column} = $${values.length + 2}`);
      values.push(value);
    };

    if (has(body, "title")) set("title", textOf(body.title, "标题", 1, 100));
    const description = pick(body, ["description", "desc"]);
    if (description !== undefined) set("description", textOf(description, "详细描述", 1, 2000));
    if (has(body, "category")) set("category", textOf(body.category, "分类", 1, 20));
    if (has(body, "price")) set("price", priceOf(body.price, "委托金额"));
    if (has(body, "deadline")) set("deadline", futureTimeOf(body.deadline, "截止时间"));
    if (has(body, "urgent")) set("urgent", booleanOf(body.urgent));

    let pickupArea = row.pickup_area;
    let pickupDetail = row.pickup_detail;
    let dropoffArea = row.dropoff_area;
    let dropoffDetail = row.dropoff_detail;
    if (has(body, "pickupArea")) pickupArea = areaOf(body.pickupArea, "取件区域");
    if (has(body, "pickupDetail")) pickupDetail = textOf(body.pickupDetail, "取件详情", 0, 200);
    if (has(body, "dropoffArea")) dropoffArea = areaOf(body.dropoffArea, "送达区域");
    if (has(body, "dropoffDetail")) dropoffDetail = textOf(body.dropoffDetail, "送达详情", 0, 200);
    if (has(body, "pickupArea") || has(body, "pickupDetail")) {
      set("pickup_area", pickupArea);
      set("pickup_detail", pickupDetail);
    }
    if (has(body, "dropoffArea") || has(body, "dropoffDetail")) {
      set("dropoff_area", dropoffArea);
      set("dropoff_detail", dropoffDetail);
    }
    if (has(body, "pickupArea") || has(body, "pickupDetail") || has(body, "dropoffArea") || has(body, "dropoffDetail")) {
      const parts: string[] = [];
      const from = commissionRoute(pickupArea, pickupDetail);
      const to = commissionRoute(dropoffArea, dropoffDetail);
      if (from) parts.push(`取件：${from}`);
      if (to) parts.push(`送达：${to}`);
      if (parts.length > 0) set("location", parts.join(" → "));
    }
    if (has(body, "images")) set("images", imagesOf(body.images));
    if (columns.length === 0) throw new ApiError("VALIDATION_ERROR", "没有可更新的内容", 400);

    const updated = await client.query(
      `UPDATE commissions SET ${columns.join(", ")}, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, ...values],
    );

    const bidders = await client.query<{ user_id: string }>(
      "SELECT DISTINCT user_id FROM bids WHERE commission_id = $1 AND status = '待选'",
      [id],
    );
    return {
      row: toCamelCase(updated.rows[0] as Record<string, unknown>),
      bidderIds: bidders.rows.map((item) => item.user_id),
      title: String(updated.rows[0]?.title ?? row.title),
    };
  });

  for (const bidderId of notifyIds.bidderIds) {
    if (bidderId === user.id) continue;
    await notifyUser(
      bidderId,
      "接单申请",
      `《${notifyIds.title}》的委托内容已更新，你的接单申请仍然有效；请查看最新要求，如不合适可撤回申请`,
      "commission",
      id,
    );
  }
  return notifyIds.row;
}

export async function deleteCommission(id: string, user: CurrentUser): Promise<Record<string, unknown>> {
  assertUuid(id);
  const info = await withTx(async (client) => {
    const row = await lockCommission(client, id);
    assertOwner(row.publisher_id, user.id, "只有委托人可以删除该委托");
    // 委托删除入口仅保留给管理员后台；作者侧待接单走「撤销委托」，已接单走「申请取消」，均留痕。
    if (user.role !== "admin") {
      if (row.status === "待接单") {
        throw new ApiError("INVALID_STATE", "待接单的委托请使用撤销委托", 409);
      }
      throw new ApiError("INVALID_STATE", "已接单的委托请使用申请取消", 409);
    }

    const bidders = await client.query<{ user_id: string }>(
      "SELECT DISTINCT user_id FROM bids WHERE commission_id = $1 AND status = '待选'",
      [id],
    );
    await client.query("DELETE FROM commissions WHERE id = $1", [id]);
    return { title: row.title, bidderIds: bidders.rows.map((item) => item.user_id) };
  });

  for (const bidderId of info.bidderIds) {
    if (bidderId === user.id) continue;
    await notifyUser(bidderId, "接单申请", `《${info.title}》已被发布者删除，你的接单申请已关闭`, "commission", id);
  }
  return { ok: true, id };
}

/* ================= 闲置 ================= */

interface GoodsRow {
  id: string;
  seller_id: string;
  status: string;
  buyer_id: string | null;
  title: string;
  overtime: boolean;
  location: string;
  location_area: string;
  location_detail: string;
}

async function lockGoods(client: TxClient, goodsId: string): Promise<GoodsRow> {
  const result = await client.query<GoodsRow>(
    `SELECT id, seller_id, status, buyer_id, title,
            (created_at < now() - interval '24 hours') AS overtime,
            location, location_area, location_detail
       FROM goods WHERE id = $1 FOR UPDATE`,
    [goodsId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "闲置不存在或已删除", 404);
  return row;
}

async function assertGoodsFree(client: TxClient, row: GoodsRow, action: "编辑" | "删除"): Promise<void> {
  if (row.status !== "在售" || row.buyer_id) {
    throw new ApiError("INVALID_STATE", `该闲置已被预订或售出，不能再${action}`, 409);
  }
  const accepted = await client.query(
    "SELECT 1 FROM wants WHERE goods_id = $1 AND status = '已接受' LIMIT 1",
    [row.id],
  );
  if ((accepted.rowCount ?? 0) > 0) {
    throw new ApiError("INVALID_STATE", `该闲置已有有效预订，不能再${action}`, 409);
  }
  const table = await client.query<{ ok: boolean }>("SELECT to_regclass('public.goods_trades') IS NOT NULL AS ok");
  if (table.rows[0]?.ok) {
    const trade = await client.query(
      "SELECT 1 FROM goods_trades WHERE goods_id = $1 AND status = '待面交' LIMIT 1",
      [row.id],
    );
    if ((trade.rowCount ?? 0) > 0) {
      throw new ApiError("INVALID_STATE", `该闲置已有进行中的面交单，不能再${action}`, 409);
    }
  }
}

export async function editGoods(id: string, user: CurrentUser, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertUuid(id);
  return withTx(async (client) => {
    const row = await lockGoods(client, id);
    assertOwner(row.seller_id, user.id, "只有卖家可以编辑该闲置");
    await assertGoodsFree(client, row, "编辑");
    assertEditWindow(row.overtime);

    const columns: string[] = [];
    const values: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      columns.push(`${column} = $${values.length + 2}`);
      values.push(value);
    };

    if (has(body, "title")) set("title", textOf(body.title, "标题", 1, 100));
    const description = pick(body, ["description", "desc"]);
    if (description !== undefined) set("description", textOf(description, "详细描述", 1, 2000));
    if (has(body, "category")) set("category", textOf(body.category, "分类", 1, 20));
    if (has(body, "quality")) set("quality", textOf(body.quality, "成色", 1, 20));
    if (has(body, "price")) set("price", priceOf(body.price, "售价"));
    if (has(body, "origin")) {
      const origin = Number(body.origin);
      if (!Number.isFinite(origin) || origin < 0) throw new ApiError("VALIDATION_ERROR", "原价不能为负数", 400);
      set("origin", Math.round(origin * 100) / 100);
    }
    if (has(body, "images")) set("images", imagesOf(body.images));
    if (has(body, "contact")) set("contact", textOf(body.contact, "联系方式", 0, 50));

    let locationArea = row.location_area;
    let locationDetail = row.location_detail;
    if (has(body, "locationArea")) locationArea = areaOf(body.locationArea, "交易地点");
    if (has(body, "locationDetail")) locationDetail = textOf(body.locationDetail, "交易地点详情", 0, 200);
    if (has(body, "locationArea") || has(body, "locationDetail")) {
      set("location_area", locationArea);
      set("location_detail", locationDetail);
      if (locationArea) set("location", `${areaName(locationArea) || locationArea}${locationDetail ? `（${locationDetail}）` : ""}`);
    } else if (has(body, "location")) {
      set("location", textOf(body.location, "交易地点", 1, 200));
    }
    if (columns.length === 0) throw new ApiError("VALIDATION_ERROR", "没有可更新的内容", 400);

    const updated = await client.query(
      `UPDATE goods SET ${columns.join(", ")}, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, ...values],
    );
    return toCamelCase(updated.rows[0] as Record<string, unknown>);
  });
}

export async function deleteGoods(id: string, user: CurrentUser): Promise<Record<string, unknown>> {
  assertUuid(id);
  const info = await withTx(async (client) => {
    const row = await lockGoods(client, id);
    assertOwner(row.seller_id, user.id, "只有卖家可以删除该闲置");
    await assertGoodsFree(client, row, "删除");

    const wanters = await client.query<{ user_id: string }>(
      "SELECT DISTINCT user_id FROM wants WHERE goods_id = $1 AND status = '待处理'",
      [id],
    );
    await client.query("DELETE FROM goods WHERE id = $1", [id]);
    return { title: row.title, wanterIds: wanters.rows.map((item) => item.user_id) };
  });

  for (const wanterId of info.wanterIds) {
    if (wanterId === user.id) continue;
    await notifyUser(wanterId, "闲置预订", `《${info.title}》已被卖家删除，你的预订申请已关闭`, "goods", id);
  }
  return { ok: true, id };
}

/* ================= 通用 PATCH 内容字段守卫 ================= */
// 前端历史代码仍会用 PostgREST 兼容的 PATCH 更新状态；只要补丁里出现「内容字段」，
// 就必须走与专用编辑接口一致的作者/状态/24 小时校验，避免绕过归属校验改他人内容。

export function hasPublishContentFields(table: string, patch: Record<string, unknown>): boolean {
  const fields = table === "posts" ? POST_CONTENT_FIELDS
    : table === "commissions" ? COMMISSION_CONTENT_FIELDS
      : table === "goods" ? GOODS_CONTENT_FIELDS
        : [];
  return fields.some((field) => has(patch, field));
}

export async function assertPublishContentPatch(
  client: TxClient,
  table: PublishTable,
  id: string,
  user: CurrentUser,
  patch: Record<string, unknown>,
): Promise<void> {
  if (user.role === "admin") return;
  if (!hasPublishContentFields(table, patch)) return;

  if (table === "posts") {
    const row = await lockPost(client, id);
    assertOwner(row.author_id, user.id, "只有作者本人可以编辑该帖子");
    assertEditWindow(row.overtime);
    return;
  }
  if (table === "commissions") {
    const row = await lockCommission(client, id);
    assertOwner(row.publisher_id, user.id, "只有委托人可以编辑该委托");
    if (row.status !== "待接单") throw new ApiError("INVALID_STATE", "该委托已被接单或已结束，不能再编辑", 409);
    assertEditWindow(row.overtime);
    return;
  }
  const row = await lockGoods(client, id);
  assertOwner(row.seller_id, user.id, "只有卖家可以编辑该闲置");
  await assertGoodsFree(client, row, "编辑");
  assertEditWindow(row.overtime);
}
