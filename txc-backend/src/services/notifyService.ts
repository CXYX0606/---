// services/notifyService.ts —— 统一通知写入（失败只记日志，绝不影响主接口）
// type 必须落在 notification_type 枚举内：点赞/评论/回复/关注/接单申请/接单/订单状态/闲置预订/闲置售出/系统

import { query } from "../db/pool.js";

export type NotificationType =
  | "点赞" | "评论" | "回复" | "关注"
  | "接单申请" | "接单" | "订单状态"
  | "闲置预订" | "闲置售出" | "系统";

export type RefType = "post" | "comment" | "commission" | "goods" | "user";

export async function notifyUser(
  userId: string | null | undefined,
  type: NotificationType,
  content: string,
  refType?: RefType | null,
  refId?: string | null,
): Promise<void> {
  if (!userId) return;
  try {
    await query(
      `INSERT INTO notifications (user_id, type, content, ref_type, ref_id, is_read)
       VALUES ($1, $2, $3, $4, $5, false)`,
      [userId, type, content, refType ?? null, refId ?? null],
    );
  } catch (err) {
    console.warn("[notify] 通知写入失败", err instanceof Error ? err.message : String(err));
  }
}
