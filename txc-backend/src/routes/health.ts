// routes/health.ts —— 健康检查端点

import { FastifyInstance } from "fastify";
import { query } from "../db/pool.js";
import { ok, fail } from "../utils/response.js";

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/health", async (_req, reply) => {
    const start = Date.now();
    try {
      await query("SELECT 1");
      return reply.code(200).send(ok({
        ok: true,
        service: "campushub",
        ts: Date.now(),
        db: "ok",
        uptime: process.uptime(),
        version: "1.0.0",
      }));
    } catch {
      return reply.code(503).send(fail("DB_UNAVAILABLE", "数据库不可用", 503));
    }
  });
}