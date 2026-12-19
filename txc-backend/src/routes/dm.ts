// routes/dm.ts —— 私信接口（全部需登录，会话归属在服务层校验）
// GET  /api/dm/conversations                  会话列表（含未读数、最后消息）
// GET  /api/dm/conversations/with/:peerId     发起/获取与某用户的会话
// GET  /api/dm/conversations/:id/messages     消息分页拉取（after 增量 / before 翻页）
// POST /api/dm/conversations/:id/messages     发送消息（文字/图片）
// POST /api/dm/conversations/:id/read         标记已读

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { readJson } from "../utils/validate.js";
import { ok } from "../utils/response.js";
import { listConversations, openConversation, listMessages, sendMessage, markRead } from "../services/dmService.js";

export async function dmRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/dm/conversations", async (req, reply) => {
    const user = await requireUser(req);
    const data = await listConversations(user);
    return reply.code(200).send(ok(data));
  });

  app.get("/api/dm/conversations/with/:peerId", async (req, reply) => {
    const user = await requireUser(req);
    const { peerId } = req.params as { peerId: string };
    const data = await openConversation(user, peerId);
    return reply.code(200).send(ok(data));
  });

  app.get("/api/dm/conversations/:id/messages", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const data = await listMessages(user, id, req.query as Record<string, unknown>);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/dm/conversations/:id/messages", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const data = await sendMessage(user, id, body);
    return reply.code(201).send(ok(data));
  });

  app.post("/api/dm/conversations/:id/read", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const data = await markRead(user, id);
    return reply.code(200).send(ok(data));
  });
}
