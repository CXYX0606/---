// services/goodsTradeService.ts —— 闲置交易闭环：出价还价 / 面交双方确认 / 交易完成后互评
// 所有状态以数据库为准，服务端校验身份与状态机；并发用 SELECT ... FOR UPDATE + 条件 UPDATE 防重。

import { query, withTx, TxClient } from "../db/pool.js";
import { ApiError } from "../utils/response.js";
import { CurrentUser } from "../middlewares/jwt.js";
import { notifyUser } from "./notifyService.js";
import { applyCredit, getCredit } from "./creditService.js";

const OFFER_PENDING = "待回应";
const OFFER_ACCEPTED = "已接受";
const OFFER_REJECTED = "已拒绝";
const OFFER_COUNTERED = "已反报价";

const TRADE_PENDING = "待面交";
const TRADE_DONE = "已完成";

const RATINGS = ["好评", "中评", "差评"];

interface GoodsRow {
  id: string;
  title: string;
  seller_id: string;
  buyer_id: string | null;
  status: string;
  price: string;
}

interface OfferRow {
  id: string;
  goods_id: string;
  buyer_id: string;
  seller_id: string;
  from_role: string;
  amount: string;
  message: string;
  status: string;
  parent_id: string | null;
  round: number;
  created_at: Date;
  updated_at: Date;
  buyer_name?: string | null;
}

interface TradeRow {
  id: string;
  goods_id: string;
  buyer_id: string;
  seller_id: string;
  amount: string;
  status: string;
  seller_confirmed: boolean;
  buyer_confirmed: boolean;
  seller_confirmed_at: Date | null;
  buyer_confirmed_at: Date | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  buyer_name?: string | null;
  seller_name?: string | null;
  goods_title?: string | null;
}

interface ReviewRow {
  id: string;
  trade_id: string;
  goods_id: string;
  from_user: string;
  to_user: string;
  rating: string;
  content: string;
  created_at: Date;
  from_name?: string | null;
  to_name?: string | null;
}

function pgCode(err: unknown): string {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code?: unknown }).code ?? "")
    : "";
}

function money(value: unknown, field: string): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > 100000) {
    throw new ApiError("VALIDATION_ERROR", `${field}需为大于 0 且不超过 100000 的金额`, 400);
  }
  return Math.round(num * 100) / 100;
}

function text(value: unknown, max: number, field: string): string {
  const str = value === undefined || value === null ? "" : String(value).trim();
  if (str.length > max) throw new ApiError("VALIDATION_ERROR", `${field}不能超过 ${max} 字`, 400);
  return str;
}

function offerDto(row: OfferRow): Record<string, unknown> {
  return {
    id: row.id,
    goodsId: row.goods_id,
    buyerId: row.buyer_id,
    buyerName: row.buyer_name ?? "",
    sellerId: row.seller_id,
    fromRole: row.from_role,
    amount: Number(row.amount),
    message: row.message,
    status: row.status,
    parentId: row.parent_id,
    round: row.round,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function tradeDto(row: TradeRow): Record<string, unknown> {
  return {
    id: row.id,
    goodsId: row.goods_id,
    goodsTitle: row.goods_title ?? "",
    buyerId: row.buyer_id,
    buyerName: row.buyer_name ?? "",
    sellerId: row.seller_id,
    sellerName: row.seller_name ?? "",
    amount: Number(row.amount),
    status: row.status,
    sellerConfirmed: row.seller_confirmed,
    buyerConfirmed: row.buyer_confirmed,
    sellerConfirmedAt: row.seller_confirmed_at,
    buyerConfirmedAt: row.buyer_confirmed_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function reviewDto(row: ReviewRow): Record<string, unknown> {
  return {
    id: row.id,
    tradeId: row.trade_id,
    goodsId: row.goods_id,
    fromUser: row.from_user,
    fromName: row.from_name ?? "",
    toUser: row.to_user,
    toName: row.to_name ?? "",
    rating: row.rating,
    content: row.content,
    createdAt: row.created_at,
  };
}

async function loadGoods(goodsId: string): Promise<GoodsRow> {
  const result = await query<GoodsRow>(
    "SELECT id, title, seller_id, buyer_id, status, price FROM goods WHERE id = $1",
    [goodsId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "物品不存在", 404);
  return row;
}

async function loadGoodsTx(client: TxClient, goodsId: string, lock = false): Promise<GoodsRow> {
  const result = await client.query<GoodsRow>(
    `SELECT id, title, seller_id, buyer_id, status, price FROM goods WHERE id = $1${lock ? " FOR UPDATE" : ""}`,
    [goodsId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "物品不存在", 404);
  return row;
}

function callerRole(goods: GoodsRow, user: CurrentUser): "seller" | "buyer" | null {
  if (goods.seller_id === user.id) return "seller";
  if (goods.buyer_id === user.id) return "buyer";
  return null;
}

async function loadTradeByGoods(goodsId: string): Promise<TradeRow | null> {
  const result = await query<TradeRow>(
    `SELECT t.*, g.title AS goods_title, bp.name AS buyer_name, sp.name AS seller_name
     FROM goods_trades t
     JOIN goods g ON g.id = t.goods_id
     LEFT JOIN profiles bp ON bp.id = t.buyer_id
     LEFT JOIN profiles sp ON sp.id = t.seller_id
     WHERE t.goods_id = $1`,
    [goodsId],
  );
  return result.rows[0] ?? null;
}

async function loadTradeByGoodsTx(client: TxClient, goodsId: string, lock = false): Promise<TradeRow | null> {
  const result = await client.query<TradeRow>(
    `SELECT t.*, g.title AS goods_title, bp.name AS buyer_name, sp.name AS seller_name
     FROM goods_trades t
     JOIN goods g ON g.id = t.goods_id
     LEFT JOIN profiles bp ON bp.id = t.buyer_id
     LEFT JOIN profiles sp ON sp.id = t.seller_id
     WHERE t.goods_id = $1${lock ? " FOR UPDATE OF t" : ""}`,
    [goodsId],
  );
  return result.rows[0] ?? null;
}

// 买家出价：仅「在售」商品、非卖家本人；同一买家同一商品同时只能有一条「待回应」
export async function createOffer(
  goodsId: string,
  user: CurrentUser,
  amountRaw: unknown,
  messageRaw: unknown,
): Promise<Record<string, unknown>> {
  const amount = money(amountRaw, "出价金额");
  const message = text(messageRaw, 200, "留言");

  const result = await withTx(async (client) => {
    const goodsResult = await client.query<GoodsRow>(
      "SELECT id, title, seller_id, buyer_id, status, price FROM goods WHERE id = $1 FOR UPDATE",
      [goodsId],
    );
    const goods = goodsResult.rows[0];
    if (!goods) throw new ApiError("NOT_FOUND", "物品不存在", 404);
    if (goods.seller_id === user.id) throw new ApiError("FORBIDDEN", "不能对自己的物品出价", 403);
    if (goods.status !== "在售") throw new ApiError("INVALID_STATE", "该物品当前不可出价", 409);

    const cap = Math.max(Number(goods.price) * 3, 1);
    if (amount > cap) {
      throw new ApiError("VALIDATION_ERROR", `出价不能超过标价的 3 倍（¥${cap.toFixed(2)}）`, 400);
    }

    const pending = await client.query(
      `SELECT 1 FROM goods_offers WHERE goods_id = $1 AND buyer_id = $2 AND status = $3`,
      [goodsId, user.id, OFFER_PENDING],
    );
    if ((pending.rowCount ?? 0) > 0) {
      throw new ApiError("CONFLICT", "你已有一条待回应的出价，请等待对方处理", 409);
    }

    const countResult = await client.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM goods_offers WHERE goods_id = $1 AND buyer_id = $2",
      [goodsId, user.id],
    );
    const round = Number(countResult.rows[0]?.n ?? 0) + 1;

    const inserted = await client.query<OfferRow>(
      `INSERT INTO goods_offers (goods_id, buyer_id, seller_id, from_role, amount, message, status, round, updated_at)
       VALUES ($1, $2, $3, 'buyer', $4, $5, $6, $7, now())
       RETURNING *`,
      [goodsId, user.id, goods.seller_id, amount, message, OFFER_PENDING, round],
    );
    return { offer: inserted.rows[0], goods };
  }).catch((err: unknown) => {
    if (pgCode(err) === "23505") {
      throw new ApiError("CONFLICT", "你已有一条待回应的出价，请等待对方处理", 409);
    }
    throw err;
  });

  await notifyUser(
    result.goods.seller_id,
    "闲置预订",
    `${user.name || "有同学"} 对你的《${result.goods.title}》出价 ¥${amount.toFixed(2)}，可在闲置详情处理`,
    "goods",
    goodsId,
  );
  return offerDto(result.offer);
}

// 反报价：只有出价的对家能操作；旧出价置为「已反报价」，新出价成为唯一待回应记录
export async function counterOffer(
  offerId: string,
  user: CurrentUser,
  amountRaw: unknown,
  messageRaw: unknown,
): Promise<Record<string, unknown>> {
  const amount = money(amountRaw, "还价金额");
  const message = text(messageRaw, 200, "留言");

  const result = await withTx(async (client) => {
    const offerResult = await client.query<OfferRow>(
      "SELECT * FROM goods_offers WHERE id = $1 FOR UPDATE",
      [offerId],
    );
    const offer = offerResult.rows[0];
    if (!offer) throw new ApiError("NOT_FOUND", "出价记录不存在", 404);
    if (offer.status !== OFFER_PENDING) throw new ApiError("INVALID_STATE", "该出价已被处理，请刷新后重试", 409);

    const role = offer.seller_id === user.id ? "seller" : offer.buyer_id === user.id ? "buyer" : null;
    if (!role) throw new ApiError("FORBIDDEN", "只有该笔交易的买卖双方可以还价", 403);
    if (offer.from_role === role) throw new ApiError("INVALID_STATE", "不能对自己的出价反报价，请等待对方回应", 409);

    const goods = await loadGoodsTx(client, offer.goods_id, true);
    if (goods.status !== "在售") throw new ApiError("INVALID_STATE", "该物品当前不可还价", 409);
    const cap = Math.max(Number(goods.price) * 3, 1);
    if (amount > cap) {
      throw new ApiError("VALIDATION_ERROR", `还价不能超过标价的 3 倍（¥${cap.toFixed(2)}）`, 400);
    }

    const updated = await client.query(
      `UPDATE goods_offers SET status = $2, updated_at = now() WHERE id = $1 AND status = $3`,
      [offerId, OFFER_COUNTERED, OFFER_PENDING],
    );
    if ((updated.rowCount ?? 0) === 0) throw new ApiError("INVALID_STATE", "该出价已被处理，请刷新后重试", 409);

    const inserted = await client.query<OfferRow>(
      `INSERT INTO goods_offers
         (goods_id, buyer_id, seller_id, from_role, amount, message, status, parent_id, round, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
       RETURNING *`,
      [
        offer.goods_id,
        offer.buyer_id,
        offer.seller_id,
        role,
        amount,
        message,
        OFFER_PENDING,
        offer.id,
        offer.round + 1,
      ],
    );

    const targetUserId = role === "seller" ? offer.buyer_id : offer.seller_id;
    return { offer: inserted.rows[0], goods, targetUserId };
  }).catch((err: unknown) => {
    if (pgCode(err) === "23505") {
      throw new ApiError("CONFLICT", "该买家已有待回应的出价，请刷新后重试", 409);
    }
    throw err;
  });

  await notifyUser(
    result.targetUserId,
    "闲置预订",
    `${user.name || "有同学"} 对《${result.goods.title}》还价 ¥${amount.toFixed(2)}，可在闲置详情处理`,
    "goods",
    result.goods.id,
  );
  return offerDto(result.offer);
}

// 接受出价：只有对家能接受；原子把商品置为「已预订」并生成面交交易单
export async function acceptOffer(offerId: string, user: CurrentUser): Promise<Record<string, unknown>> {
  const result = await withTx(async (client) => {
    const offerResult = await client.query<OfferRow>(
      "SELECT * FROM goods_offers WHERE id = $1 FOR UPDATE",
      [offerId],
    );
    const offer = offerResult.rows[0];
    if (!offer) throw new ApiError("NOT_FOUND", "出价记录不存在", 404);
    if (offer.status !== OFFER_PENDING) throw new ApiError("INVALID_STATE", "该出价已被处理，请刷新后重试", 409);

    const role = offer.seller_id === user.id ? "seller" : offer.buyer_id === user.id ? "buyer" : null;
    if (!role) throw new ApiError("FORBIDDEN", "只有该笔交易的买卖双方可以接受出价", 403);
    if (offer.from_role === role) throw new ApiError("INVALID_STATE", "不能接受自己的出价", 409);

    const goods = await loadGoodsTx(client, offer.goods_id, true);
    if (goods.status !== "在售") throw new ApiError("INVALID_STATE", "该物品已被预订或售出", 409);

    const accepted = await client.query(
      `UPDATE goods_offers SET status = $2, updated_at = now() WHERE id = $1 AND status = $3 RETURNING *`,
      [offerId, OFFER_ACCEPTED, OFFER_PENDING],
    );
    if ((accepted.rowCount ?? 0) === 0) throw new ApiError("INVALID_STATE", "该出价已被处理，请刷新后重试", 409);

    await client.query(
      `UPDATE goods_offers SET status = $2, updated_at = now()
       WHERE goods_id = $1 AND status = $3 AND id <> $4`,
      [offer.goods_id, OFFER_REJECTED, OFFER_PENDING, offerId],
    );

    const reserved = await client.query<GoodsRow>(
      `UPDATE goods SET status = '已预订', buyer_id = $2, updated_at = now()
       WHERE id = $1 AND status = '在售' RETURNING *`,
      [offer.goods_id, offer.buyer_id],
    );
    if ((reserved.rowCount ?? 0) === 0) {
      throw new ApiError("INVALID_STATE", "该物品已被其他同学抢先预订", 409);
    }

    const createdTrade = await client.query<TradeRow>(
      `INSERT INTO goods_trades (goods_id, buyer_id, seller_id, amount, status, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (goods_id) DO UPDATE SET
         buyer_id = EXCLUDED.buyer_id,
         seller_id = EXCLUDED.seller_id,
         amount = EXCLUDED.amount,
         status = EXCLUDED.status,
         buyer_confirmed = false,
         seller_confirmed = false,
         buyer_confirmed_at = null,
         seller_confirmed_at = null,
         completed_at = null,
         updated_at = now()
       WHERE goods_trades.status = '已取消'
       RETURNING *`,
      [offer.goods_id, offer.buyer_id, offer.seller_id, offer.amount, TRADE_PENDING],
    );
    let trade = createdTrade.rows[0];
    if (!trade) {
      trade = (await loadTradeByGoodsTx(client, offer.goods_id, true)) as TradeRow;
      if (trade && trade.buyer_id !== offer.buyer_id) {
        throw new ApiError("INVALID_STATE", "该物品已有进行中的交易", 409);
      }
    }

    const targetUserId = role === "seller" ? offer.buyer_id : offer.seller_id;
    return { offer: accepted.rows[0] as OfferRow, goods: reserved.rows[0], trade, targetUserId };
  });

  await notifyUser(
    result.targetUserId,
    "闲置预订",
    `《${result.goods.title}》的出价已被接受，交易金额 ¥${Number(result.offer.amount).toFixed(2)}，请按约定面交`,
    "goods",
    result.goods.id,
  );
  return {
    offer: offerDto(result.offer),
    trade: tradeDto(result.trade),
    goods: { id: result.goods.id, status: result.goods.status, buyerId: result.goods.buyer_id },
  };
}

// 拒绝出价：只有对家能拒绝
export async function rejectOffer(offerId: string, user: CurrentUser): Promise<Record<string, unknown>> {
  const result = await withTx(async (client) => {
    const offerResult = await client.query<OfferRow>(
      "SELECT * FROM goods_offers WHERE id = $1 FOR UPDATE",
      [offerId],
    );
    const offer = offerResult.rows[0];
    if (!offer) throw new ApiError("NOT_FOUND", "出价记录不存在", 404);
    if (offer.status !== OFFER_PENDING) throw new ApiError("INVALID_STATE", "该出价已被处理，请刷新后重试", 409);

    const role = offer.seller_id === user.id ? "seller" : offer.buyer_id === user.id ? "buyer" : null;
    if (!role) throw new ApiError("FORBIDDEN", "只有该笔交易的买卖双方可以拒绝出价", 403);
    if (offer.from_role === role) throw new ApiError("INVALID_STATE", "不能拒绝自己的出价", 409);

    const updated = await client.query<OfferRow>(
      `UPDATE goods_offers SET status = $2, updated_at = now()
       WHERE id = $1 AND status = $3 RETURNING *`,
      [offerId, OFFER_REJECTED, OFFER_PENDING],
    );
    if ((updated.rowCount ?? 0) === 0) throw new ApiError("INVALID_STATE", "该出价已被处理，请刷新后重试", 409);

    const goods = await loadGoods(offer.goods_id);
    const targetUserId = role === "seller" ? offer.buyer_id : offer.seller_id;
    return { offer: updated.rows[0], goods, targetUserId };
  });

  await notifyUser(
    result.targetUserId,
    "闲置预订",
    `你对《${result.goods.title}》的出价已被拒绝`,
    "goods",
    result.goods.id,
  );
  return offerDto(result.offer);
}

// 协商聚合查询：卖家看全部买家出价，买家只看自己的出价；交易单与互评仅当事人可见
export async function getNegotiation(goodsId: string, user: CurrentUser): Promise<Record<string, unknown>> {
  const goods = await loadGoods(goodsId);
  const isSeller = goods.seller_id === user.id;
  const isAdmin = user.role === "admin";
  const trade = await loadTradeByGoods(goodsId);
  const isTradeParty = !!trade && (trade.buyer_id === user.id || trade.seller_id === user.id);

  const offerParams: unknown[] = [goodsId];
  let offerWhere = "o.goods_id = $1";
  if (!isSeller && !isAdmin) {
    offerWhere += " AND o.buyer_id = $2";
    offerParams.push(user.id);
  }
  const offersResult = await query<OfferRow>(
    `SELECT o.*, p.name AS buyer_name
     FROM goods_offers o
     LEFT JOIN profiles p ON p.id = o.buyer_id
     WHERE ${offerWhere}
     ORDER BY o.created_at ASC`,
    offerParams,
  );

  let reviews: ReviewRow[] = [];
  if (trade && (isTradeParty || isAdmin)) {
    const reviewsResult = await query<ReviewRow>(
      `SELECT r.*, fp.name AS from_name, tp.name AS to_name
       FROM goods_reviews r
       LEFT JOIN profiles fp ON fp.id = r.from_user
       LEFT JOIN profiles tp ON tp.id = r.to_user
       WHERE r.trade_id = $1
       ORDER BY r.created_at ASC`,
      [trade.id],
    );
    reviews = reviewsResult.rows;
  }

  const visibleTrade = trade && (isTradeParty || isAdmin) ? tradeDto(trade) : null;
  let role = callerRole({ ...goods, buyer_id: trade?.buyer_id ?? goods.buyer_id }, user);
  /* 在售商品上任何登录的非卖家都是潜在买家，否则前端拿不到出价入口 */
  if (!role && !isSeller && !isAdmin && (goods.status === "在售" || offersResult.rows.length > 0)) {
    role = "buyer";
  }

  return {
    goodsId,
    goodsStatus: goods.status,
    sellerId: goods.seller_id,
    buyerId: trade?.buyer_id ?? goods.buyer_id,
    myRole: role ?? (isAdmin ? "admin" : "visitor"),
    offers: offersResult.rows.map(offerDto),
    trade: visibleTrade,
    reviews: reviews.map(reviewDto),
  };
}

// 发起/补齐面交确认单：已付款或已接受出价后由买卖任一方发起，按商品唯一
export async function openTrade(goodsId: string, user: CurrentUser): Promise<Record<string, unknown>> {
  const result = await withTx(async (client) => {
    const goodsResult = await client.query<GoodsRow>(
      "SELECT id, title, seller_id, buyer_id, status, price FROM goods WHERE id = $1 FOR UPDATE",
      [goodsId],
    );
    const goods = goodsResult.rows[0];
    if (!goods) throw new ApiError("NOT_FOUND", "物品不存在", 404);
    if (goods.seller_id !== user.id && goods.buyer_id !== user.id) {
      throw new ApiError("FORBIDDEN", "只有该笔交易的买卖双方可以发起面交确认", 403);
    }
    if (!goods.buyer_id) throw new ApiError("INVALID_STATE", "该物品尚无买家，无法发起面交确认", 409);
    if (goods.status !== "已预订" && goods.status !== "已售出") {
      throw new ApiError("INVALID_STATE", "该物品尚未成交，无法发起面交确认", 409);
    }

    const agreed = await client.query<{ amount: string }>(
      `SELECT amount FROM goods_offers
       WHERE goods_id = $1 AND buyer_id = $2 AND status = $3
       ORDER BY created_at DESC LIMIT 1`,
      [goodsId, goods.buyer_id, OFFER_ACCEPTED],
    );
    const amount = Number(agreed.rows[0]?.amount ?? goods.price);

    const inserted = await client.query<TradeRow>(
      `INSERT INTO goods_trades (goods_id, buyer_id, seller_id, amount, status, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (goods_id) DO UPDATE SET
         buyer_id = EXCLUDED.buyer_id,
         seller_id = EXCLUDED.seller_id,
         amount = EXCLUDED.amount,
         status = EXCLUDED.status,
         buyer_confirmed = false,
         seller_confirmed = false,
         buyer_confirmed_at = null,
         seller_confirmed_at = null,
         completed_at = null,
         updated_at = now()
       WHERE goods_trades.status = '已取消'
       RETURNING *`,
      [goodsId, goods.buyer_id, goods.seller_id, amount, TRADE_PENDING],
    );
    const created = inserted.rows.length > 0;
    let trade = inserted.rows[0];
    if (!trade) {
      trade = (await loadTradeByGoodsTx(client, goodsId, true)) as TradeRow;
      if (!trade) throw new ApiError("INTERNAL_ERROR", "交易单创建失败，请重试", 500);
      if (trade.buyer_id !== goods.buyer_id) throw new ApiError("INVALID_STATE", "该物品已有进行中的交易", 409);
    }

    const targetUserId = goods.seller_id === user.id ? goods.buyer_id : goods.seller_id;
    return { trade, created, targetUserId, title: goods.title };
  });

  if (result.created) {
    await notifyUser(
      result.targetUserId,
      "闲置预订",
      `《${result.title}》已发起面交确认，请双方到场后确认`,
      "goods",
      goodsId,
    );
  }
  return tradeDto(result.trade);
}

// 面交确认：只有买卖双方能确认；重复确认幂等返回；双方都确认后才置为「已完成」
export async function confirmTrade(tradeId: string, user: CurrentUser): Promise<Record<string, unknown>> {
  const result = await withTx(async (client) => {
    const tradeResult = await client.query<TradeRow>(
      "SELECT * FROM goods_trades WHERE id = $1 FOR UPDATE",
      [tradeId],
    );
    let trade = tradeResult.rows[0];
    if (!trade) throw new ApiError("NOT_FOUND", "交易单不存在", 404);

    const isBuyer = trade.buyer_id === user.id;
    const isSeller = trade.seller_id === user.id;
    if (!isBuyer && !isSeller) throw new ApiError("FORBIDDEN", "只有该笔交易的买卖双方可以确认面交", 403);
    if (trade.status === TRADE_DONE) {
      return { trade, confirmChanged: false, completed: true };
    }
    if (trade.status !== TRADE_PENDING) throw new ApiError("INVALID_STATE", "交易状态异常，无法确认", 409);

    let confirmChanged = false;
    if (isBuyer && !trade.buyer_confirmed) {
      const updated = await client.query<TradeRow>(
        `UPDATE goods_trades SET buyer_confirmed = true, buyer_confirmed_at = now(), updated_at = now()
         WHERE id = $1 AND buyer_confirmed = false RETURNING *`,
        [tradeId],
      );
      if (updated.rows[0]) {
        trade.buyer_confirmed = true;
        trade.buyer_confirmed_at = updated.rows[0].buyer_confirmed_at;
        trade.updated_at = updated.rows[0].updated_at;
        confirmChanged = true;
      }
    } else if (isSeller && !trade.seller_confirmed) {
      const updated = await client.query<TradeRow>(
        `UPDATE goods_trades SET seller_confirmed = true, seller_confirmed_at = now(), updated_at = now()
         WHERE id = $1 AND seller_confirmed = false RETURNING *`,
        [tradeId],
      );
      if (updated.rows[0]) {
        trade.seller_confirmed = true;
        trade.seller_confirmed_at = updated.rows[0].seller_confirmed_at;
        trade.updated_at = updated.rows[0].updated_at;
        confirmChanged = true;
      }
    }

    let completed = false;
    if (trade.buyer_confirmed && trade.seller_confirmed && trade.status === TRADE_PENDING) {
      const done = await client.query<TradeRow>(
        `UPDATE goods_trades SET status = $2, completed_at = now(), updated_at = now()
         WHERE id = $1 AND status = $3 RETURNING *`,
        [tradeId, TRADE_DONE, TRADE_PENDING],
      );
      if (done.rows[0]) {
        trade = { ...trade, ...done.rows[0] };
        completed = true;
        await client.query(
          `UPDATE goods SET status = '已售出', buyer_id = $2, sold_at = coalesce(sold_at, now()), updated_at = now()
           WHERE id = $1 AND status <> '已下架'`,
          [trade.goods_id, trade.buyer_id],
        );
        await client.query(
          `UPDATE goods_offers SET status = $2, updated_at = now()
           WHERE goods_id = $1 AND status = $3`,
          [trade.goods_id, OFFER_REJECTED, OFFER_PENDING],
        );
      }
    }

    const targetUserId = isBuyer ? trade.seller_id : trade.buyer_id;
    return { trade, confirmChanged, completed, targetUserId };
  });

  if (result.confirmChanged) {
    await notifyUser(
      result.targetUserId,
      "闲置预订",
      result.completed
        ? `《${result.trade.goods_title || "闲置交易"}》双方已确认面交，交易完成，可互相评价`
        : `对方已确认面交，请你也确认后完成交易`,
      "goods",
      result.trade.goods_id,
    );
  }
  return {
    trade: tradeDto(result.trade as TradeRow),
    confirmChanged: result.confirmChanged,
    completed: result.completed,
  };
}

// 交易完成后互评：每人每笔只能评一次、不能自评、未完成不能评；信用分走 credit_rules
export async function createReview(
  tradeId: string,
  user: CurrentUser,
  ratingRaw: unknown,
  contentRaw: unknown,
): Promise<Record<string, unknown>> {
  const rating = String(ratingRaw ?? "").trim();
  if (!RATINGS.includes(rating)) {
    throw new ApiError("VALIDATION_ERROR", "评价需为好评 / 中评 / 差评", 400);
  }
  const content = text(contentRaw, 500, "评价内容");

  const result = await withTx(async (client) => {
    const tradeResult = await client.query<TradeRow>(
      `SELECT t.*, g.title AS goods_title FROM goods_trades t
       JOIN goods g ON g.id = t.goods_id
       WHERE t.id = $1 FOR UPDATE OF t`,
      [tradeId],
    );
    const trade = tradeResult.rows[0];
    if (!trade) throw new ApiError("NOT_FOUND", "交易单不存在", 404);
    if (trade.buyer_id !== user.id && trade.seller_id !== user.id) {
      throw new ApiError("FORBIDDEN", "只有该笔交易的买卖双方可以评价", 403);
    }
    if (trade.status !== TRADE_DONE) {
      throw new ApiError("INVALID_STATE", "交易尚未完成，暂不能评价", 409);
    }

    const toUser = trade.buyer_id === user.id ? trade.seller_id : trade.buyer_id;
    if (toUser === user.id) throw new ApiError("INVALID_STATE", "不能评价自己", 409);

    try {
      const inserted = await client.query<ReviewRow>(
        `INSERT INTO goods_reviews (trade_id, goods_id, from_user, to_user, rating, content)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [tradeId, trade.goods_id, user.id, toUser, rating, content],
      );
      return { review: inserted.rows[0], toUser, goodsId: trade.goods_id, title: trade.goods_title ?? "" };
    } catch (err: unknown) {
      if (pgCode(err) === "23505") {
        throw new ApiError("DUPLICATE", "你已评价过该笔交易，不能重复评价", 409);
      }
      throw err;
    }
  });

  const ruleCode = rating === "好评" ? "GOOD_REVIEW" : rating === "差评" ? "BAD_REVIEW" : "";
  let credit: Record<string, unknown> | null = null;
  let creditWarning = "";
  if (ruleCode) {
    try {
      const applied = await applyCredit(
        result.toUser,
        ruleCode,
        `goods_review_${tradeId}_${user.id}`,
        tradeId,
        `闲置交易${rating}：${content || result.title}`,
        user.id,
      );
      credit = { ruleCode, delta: applied.delta, before: applied.beforeVal, after: applied.afterVal };
    } catch (err: unknown) {
      creditWarning = err instanceof Error ? err.message : String(err);
      console.warn("[goodsTrade] 评价信用分写入失败", creditWarning);
    }
  }

  await notifyUser(
    result.toUser,
    "订单状态",
    `你收到一条闲置交易${rating}${content ? `：${content}` : ""}`,
    "goods",
    result.goodsId,
  );

  let creditScore: number | null = null;
  try {
    creditScore = await getCredit(result.toUser);
  } catch {
    creditScore = null;
  }

  return {
    review: reviewDto(result.review),
    toUser: result.toUser,
    credit,
    creditWarning,
    creditScore,
  };
}
