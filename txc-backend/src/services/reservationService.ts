// services/reservationService.ts —— 闲置预订生命周期（超时释放 + 手动取消）
// 预订保留 24 小时：超时未支付由后端懒释放（任一设备查询闲置时顺手结算），
// 所有客户端最终都读到同一条数据库记录，多设备/多用户看到的状态一致。

import { query, withTx } from "../db/pool.js";
import { toCamelCase } from "../db/mask.js";
import { ApiError } from "../utils/response.js";
import { notifyUser } from "./notifyService.js";

// 预订保留时长（小时）
export const RESERVE_TTL_HOURS = 24;
// 懒释放节流：列表/详情高频查询时不必每次都执行释放语句
const RELEASE_COOLDOWN_MS = 15_000;
let lastReleaseAt = 0;

interface ReleasedRow {
  id: string;
  title: string;
  buyer_id: string | null;
}

// 释放超时未支付的预订：商品回到「在售」，对应预订记录转为「已拒绝」
export async function releaseExpiredReservations(force = false): Promise<number> {
  const nowTs = Date.now();
  if (!force && nowTs - lastReleaseAt < RELEASE_COOLDOWN_MS) return 0;
  lastReleaseAt = nowTs;

  // 以 goods.updated_at 作为「预订开始时间」：卖家接受预订时后端会刷新这一列
  const expired = `status = '已预订' AND updated_at < now() - interval '${RESERVE_TTL_HOURS} hours'`;

  let released: ReleasedRow[] = [];
  try {
    released = await withTx(async (client) => {
      // 先锁住待释放的商品行：多实例并发时只有一个实例能真正释放并发出通知
      const stale = await client.query<ReleasedRow>(
        `SELECT id, title, buyer_id FROM goods WHERE ${expired} FOR UPDATE`,
      );
      if ((stale.rowCount ?? 0) === 0) return [] as ReleasedRow[];

      await client.query(
        `UPDATE wants SET status = '已拒绝'
         WHERE status = '已接受' AND goods_id IN (SELECT id FROM goods WHERE ${expired})`,
      );
      const updated = await client.query<{ id: string }>(
        `UPDATE goods SET status = '在售', buyer_id = NULL, updated_at = now()
         WHERE ${expired} RETURNING id`,
      );
      const updatedIds = new Set(updated.rows.map((row) => row.id));
      return stale.rows.filter((row) => updatedIds.has(row.id));
    });
  } catch (err) {
    // 释放是列表读取的附带动作，失败只告警，不能连带把闲置列表打挂
    console.warn("[reservation] 超时预订释放失败", err instanceof Error ? err.message : String(err));
    return 0;
  }

  for (const row of released) {
    await notifyUser(
      row.buyer_id,
      "闲置预订",
      `《${row.title}》的预订已超过 ${RESERVE_TTL_HOURS} 小时未支付，系统已自动释放，物品重新上架`,
      "goods",
      row.id,
    );
  }
  return released.length;
}

// 手动取消预订：卖家或买家都可以操作，商品回到「在售」
export async function cancelReservation(goodsId: string, actorId: string): Promise<Record<string, unknown>> {
  const current = await query<{
    id: string;
    title: string;
    seller_id: string;
    buyer_id: string | null;
    status: string;
  }>("SELECT id, title, seller_id, buyer_id, status FROM goods WHERE id = $1", [goodsId]);

  const goods = current.rows[0];
  if (!goods) throw new ApiError("NOT_FOUND", "物品不存在", 404);
  if (goods.status !== "已预订") throw new ApiError("INVALID_STATE", "该物品当前没有可取消的预订", 409);
  if (goods.seller_id !== actorId && goods.buyer_id !== actorId) {
    throw new ApiError("FORBIDDEN", "只有卖家或买家可以取消预订", 403);
  }

  const released = await query(
    `WITH closed AS (
       UPDATE wants SET status = '已拒绝'
       WHERE goods_id = $1 AND status = '已接受'
     )
     UPDATE goods SET status = '在售', buyer_id = NULL, updated_at = now()
     WHERE id = $1 AND status = '已预订'
     RETURNING *`,
    [goodsId],
  );
  if (released.rows.length === 0) throw new ApiError("INVALID_STATE", "该物品当前没有可取消的预订", 409);

  const targetUserId = goods.seller_id === actorId ? goods.buyer_id : goods.seller_id;
  await notifyUser(
    targetUserId,
    "闲置预订",
    `《${goods.title}》的预订已取消，物品重新上架`,
    "goods",
    goods.id,
  );

  return toCamelCase(released.rows[0] as Record<string, unknown>);
}
