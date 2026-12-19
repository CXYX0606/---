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

// 迁移未执行时（goods_trades 不存在）预订流程仍可用，仅跳过面交单清理
async function goodsTradeTableExists(): Promise<boolean> {
  try {
    const result = await query<{ ok: boolean }>("SELECT to_regclass('public.goods_trades') IS NOT NULL AS ok");
    return !!result.rows[0]?.ok;
  } catch {
    return false;
  }
}

// 释放超时未支付的预订：商品回到「在售」，对应预订记录转为「已拒绝」
export async function releaseExpiredReservations(force = false): Promise<number> {
  const nowTs = Date.now();
  if (!force && nowTs - lastReleaseAt < RELEASE_COOLDOWN_MS) return 0;
  lastReleaseAt = nowTs;

  // 以 goods.updated_at 作为「预订开始时间」：卖家接受预订时后端会刷新这一列
  const expired = `status = '已预订' AND updated_at < now() - interval '${RESERVE_TTL_HOURS} hours'`;
  const hasTradeTable = await goodsTradeTableExists();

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
      if (hasTradeTable && updatedIds.size > 0) {
        await client.query(
          `UPDATE goods_trades SET status = '已取消', updated_at = now()
           WHERE status = '待面交' AND goods_id = ANY($1::uuid[])`,
          [Array.from(updatedIds)],
        );
      }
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

  if (await goodsTradeTableExists()) {
    await query(
      "UPDATE goods_trades SET status = '已取消', updated_at = now() WHERE goods_id = $1 AND status = '待面交'",
      [goodsId],
    );
  }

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

// 买家撤回自己的预订申请：未被确认前随时可撤；若卖家已接受，则连同商品一起释放回「在售」
export async function withdrawWant(wantId: string, actorId: string): Promise<Record<string, unknown>> {
  const current = await query<{
    id: string;
    goods_id: string;
    user_id: string;
    status: string;
    title: string;
    seller_id: string;
    goods_status: string;
    buyer_id: string | null;
  }>(
    `SELECT w.id, w.goods_id, w.user_id, w.status, g.title, g.seller_id,
            g.status AS goods_status, g.buyer_id
     FROM wants w JOIN goods g ON g.id = w.goods_id
     WHERE w.id = $1`,
    [wantId],
  );

  const want = current.rows[0];
  if (!want) throw new ApiError("NOT_FOUND", "预订申请不存在", 404);
  if (want.user_id !== actorId) throw new ApiError("FORBIDDEN", "只能撤回自己的预订申请", 403);
  if (want.status === "已拒绝") throw new ApiError("INVALID_STATE", "该申请已结束，无需撤回", 409);

  const accepted = want.status === "已接受";
  const hasTradeTable = await goodsTradeTableExists();
  await withTx(async (client) => {
    await client.query("UPDATE wants SET status = '已拒绝' WHERE id = $1 AND status = $2", [wantId, want.status]);
    // 卖家已接受的预订被买家撤回：商品同时回到在售，其他人可以继续预订
    if (accepted && want.goods_status === "已预订" && want.buyer_id === actorId) {
      await client.query(
        "UPDATE goods SET status = '在售', buyer_id = NULL, updated_at = now() WHERE id = $1",
        [want.goods_id],
      );
      if (hasTradeTable) {
        await client.query(
          "UPDATE goods_trades SET status = '已取消', updated_at = now() WHERE goods_id = $1 AND status = '待面交'",
          [want.goods_id],
        );
      }
    }
  });

  await notifyUser(
    want.seller_id,
    "闲置预订",
    `买家撤回了对《${want.title}》的预订申请`,
    "goods",
    want.goods_id,
  );

  return { wantId: want.id, goodsId: want.goods_id };
}
