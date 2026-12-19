// routes/goodsTrade.ts —— 闲置交易闭环专用接口
// 出价还价：POST /api/goods/:id/offers、POST /api/goods/offers/:id/{accept,reject,counter}
// 协商查询：GET  /api/goods/:id/negotiation
// 面交确认：POST /api/goods/:id/trade、POST /api/goods/trades/:id/confirm
// 交易互评：POST /api/goods/trades/:id/review

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { readJson } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";
import {
  createOffer,
  counterOffer,
  acceptOffer,
  rejectOffer,
  getNegotiation,
  openTrade,
  confirmTrade,
  createReview,
} from "../services/goodsTradeService.js";

function idFrom(params: unknown): string {
  const id = (params as { id?: string } | undefined)?.id;
  if (!id) throw new ApiError("VALIDATION_ERROR", "缺少记录 id", 400);
  return id;
}

export async function goodsTradeRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/goods/:id/negotiation", async (req, reply) => {
    const user = await requireUser(req);
    const data = await getNegotiation(idFrom(req.params), user);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/goods/:id/offers", async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const data = await createOffer(idFrom(req.params), user, body.amount, body.message);
    return reply.code(201).send(ok(data));
  });

  app.post("/api/goods/offers/:id/accept", async (req, reply) => {
    const user = await requireUser(req);
    const data = await acceptOffer(idFrom(req.params), user);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/goods/offers/:id/reject", async (req, reply) => {
    const user = await requireUser(req);
    const data = await rejectOffer(idFrom(req.params), user);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/goods/offers/:id/counter", async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const data = await counterOffer(idFrom(req.params), user, body.amount, body.message);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/goods/:id/trade", async (req, reply) => {
    const user = await requireUser(req);
    const data = await openTrade(idFrom(req.params), user);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/goods/trades/:id/confirm", async (req, reply) => {
    const user = await requireUser(req);
    const data = await confirmTrade(idFrom(req.params), user);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/goods/trades/:id/review", async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const data = await createReview(idFrom(req.params), user, body.rating, body.content);
    return reply.code(201).send(ok(data));
  });
}
