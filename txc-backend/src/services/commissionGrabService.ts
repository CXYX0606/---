// services/commissionGrabService.ts —— 急单「一键接单」
// 并发安全：单条 UPDATE ... WHERE status='待接单' AND accepted_by IS NULL 原子抢占，
// 只有第一个事务能返回行，其余并发请求必然拿到 0 行并收到「已被接走」。

import { query } from "../db/pool.js";
import { toCamelCase } from "../db/mask.js";
import { ApiError } from "../utils/response.js";
import { CurrentUser } from "../middlewares/jwt.js";
import { notifyUser } from "./notifyService.js";

export async function grabUrgentCommission(commissionId: string, user: CurrentUser): Promise<Record<string, unknown>> {
  if (user.banned) throw new ApiError("FORBIDDEN", "账号已被禁言，无法接单", 403);

  const updated = await query<Record<string, unknown>>(
    `UPDATE commissions
     SET accepted_by = $2,
         status = '已接单',
         updated_at = now(),
         timeline = coalesce(timeline, '[]'::jsonb)
           || jsonb_build_array(jsonb_build_object(
                'status', '已接单',
                'ts', (extract(epoch from now()) * 1000)::bigint
              ))
     WHERE id = $1
       AND status = '待接单'
       AND accepted_by IS NULL
       AND urgent = true
       AND publisher_id <> $2
       AND (deadline IS NULL OR deadline > now())
     RETURNING *`,
    [commissionId, user.id],
  );

  if (updated.rows.length === 0) {
    const info = await query<{
      status: string;
      accepted_by: string | null;
      urgent: boolean;
      publisher_id: string;
      deadline: Date | null;
      title: string;
    }>(
      "SELECT status, accepted_by, urgent, publisher_id, deadline, title FROM commissions WHERE id = $1",
      [commissionId],
    );
    const row = info.rows[0];
    if (!row) throw new ApiError("NOT_FOUND", "委托不存在", 404);
    if (row.publisher_id === user.id) throw new ApiError("FORBIDDEN", "不能接自己发布的委托", 403);
    if (!row.urgent) throw new ApiError("INVALID_STATE", "该委托不是急单，请走接单申请流程", 409);
    if (row.status !== "待接单" || row.accepted_by) {
      throw new ApiError("INVALID_STATE", "手慢了，该急单已被其他同学接走", 409);
    }
    if (row.deadline && row.deadline.getTime() <= Date.now()) {
      throw new ApiError("INVALID_STATE", "该急单已超过截止时间", 409);
    }
    throw new ApiError("INVALID_STATE", "该急单当前不可接", 409);
  }

  const row = toCamelCase(updated.rows[0]);
  await notifyUser(
    String(row.publisherId ?? ""),
    "接单",
    `${user.name || "有同学"} 一键接单了你的急单《${String(row.title ?? "")}》`,
    "commission",
    commissionId,
  );
  return row;
}
