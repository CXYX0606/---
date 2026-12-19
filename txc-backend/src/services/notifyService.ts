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

/* 私信通知：类别固定为「私信」，并带 dm_conversation_id 便于与「系统」区分。
 * notification_type 是枚举，若迁移未成功新增「私信」或未加 dm_conversation_id 列，
 * 逐级降级写入（「系统」+ 专用列 → 仅「系统」），保证发私信接口不因通知失败而 500。 */
export async function notifyDm(
  userId: string | null | undefined,
  content: string,
  senderId: string,
  conversationId: string,
): Promise<void> {
  if (!userId) return;
  const attempts: Array<[string, unknown[]]> = [
    [
      `INSERT INTO notifications (user_id, type, content, ref_type, ref_id, is_read, dm_conversation_id)
       VALUES ($1, '私信', $2, 'user', $3, false, $4)`,
      [userId, content, senderId, conversationId],
    ],
    [
      `INSERT INTO notifications (user_id, type, content, ref_type, ref_id, is_read, dm_conversation_id)
       VALUES ($1, '系统', $2, 'user', $3, false, $4)`,
      [userId, content, senderId, conversationId],
    ],
    [
      `INSERT INTO notifications (user_id, type, content, ref_type, ref_id, is_read)
       VALUES ($1, '系统', $2, 'user', $3, false)`,
      [userId, content, senderId],
    ],
  ];
  for (const [sql, params] of attempts) {
    try {
      await query(sql, params);
      return;
    } catch {
      /* 枚举值或列缺失时继续降级 */
    }
  }
  console.warn("[notify] 私信通知写入失败");
}
