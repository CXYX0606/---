// services/bidService.ts —— 接单申请（bids）相关写操作

import { query } from "../db/pool.js";
import { toCamelCase } from "../db/mask.js";
import { ApiError } from "../utils/response.js";
import { notifyUser } from "./notifyService.js";

// 接单者撤回自己的接单申请：委托仍在「待接单」且申请仍「待选」时才允许
// 注意：bids.status 是枚举（待选/选中/未选中），撤回统一落为「未选中」，不改数据库枚举
export async function withdrawBid(bidId: string, actorId: string): Promise<Record<string, unknown>> {
  const current = await query<{
    id: string;
    commission_id: string;
    user_id: string;
    status: string;
    title: string;
    publisher_id: string;
    commission_status: string;
  }>(
    `SELECT b.id, b.commission_id, b.user_id, b.status, c.title, c.publisher_id,
            c.status AS commission_status
     FROM bids b JOIN commissions c ON c.id = b.commission_id
     WHERE b.id = $1`,
    [bidId],
  );

  const bid = current.rows[0];
  if (!bid) throw new ApiError("NOT_FOUND", "接单申请不存在", 404);
  if (bid.user_id !== actorId) throw new ApiError("FORBIDDEN", "只能撤回自己的接单申请", 403);
  if (bid.commission_status !== "待接单") throw new ApiError("INVALID_STATE", "该订单已进入下一阶段，无法撤回", 409);
  if (bid.status !== "待选") throw new ApiError("INVALID_STATE", "该申请已被处理，无法撤回", 409);

  const updated = await query(
    "UPDATE bids SET status = '未选中' WHERE id = $1 AND status = '待选' RETURNING *",
    [bidId],
  );
  if (updated.rows.length === 0) throw new ApiError("INVALID_STATE", "该申请已被处理，无法撤回", 409);

  await notifyUser(
    bid.publisher_id,
    "接单申请",
    `有同学撤回了对《${bid.title}》的接单申请`,
    "commission",
    bid.commission_id,
  );

  return toCamelCase(updated.rows[0] as Record<string, unknown>);
}

// 撤回后重新申请：复用同一条 bids 记录（bids 上有 (commission_id,user_id) 唯一约束，
// 直接再 POST 一条会撞唯一键 500），把报价/说明覆盖并改回「待选」
export async function reapplyBid(
  bidId: string,
  actorId: string,
  quote: number,
  note: string,
): Promise<Record<string, unknown>> {
  const current = await query<{
    id: string;
    commission_id: string;
    user_id: string;
    status: string;
    title: string;
    price: string;
    publisher_id: string;
    commission_status: string;
  }>(
    `SELECT b.id, b.commission_id, b.user_id, b.status, c.title, c.price,
            c.publisher_id, c.status AS commission_status
     FROM bids b JOIN commissions c ON c.id = b.commission_id
     WHERE b.id = $1`,
    [bidId],
  );

  const bid = current.rows[0];
  if (!bid) throw new ApiError("NOT_FOUND", "接单申请不存在", 404);
  if (bid.user_id !== actorId) throw new ApiError("FORBIDDEN", "只能重新提交自己的接单申请", 403);
  if (bid.commission_status !== "待接单") throw new ApiError("INVALID_STATE", "该订单已进入下一阶段，无法重新申请", 409);
  if (bid.status !== "未选中") throw new ApiError("INVALID_STATE", "只有已撤回/未被选中的申请可以重新提交", 409);

  const maxQuote = Number(bid.price) * 3;
  const q = Number(quote);
  if (!isFinite(q) || !(q > 0) || q > maxQuote) {
    throw new ApiError("VALIDATION_ERROR", "报价需为大于 0 且不超过发布价 3 倍的数字", 400);
  }

  const updated = await query(
    `UPDATE bids SET quote = $2, note = $3, status = '待选'
     WHERE id = $1 AND status = '未选中' RETURNING *`,
    [bidId, q, note || ""],
  );
  if (updated.rows.length === 0) throw new ApiError("INVALID_STATE", "该申请状态已变化，请刷新后重试", 409);

  await notifyUser(
    bid.publisher_id,
    "接单申请",
    `有同学重新提交了《${bid.title}》的接单申请`,
    "commission",
    bid.commission_id,
  );

  return toCamelCase(updated.rows[0] as Record<string, unknown>);
}
