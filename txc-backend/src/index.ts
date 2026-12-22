// index.ts —— Fastify 入口与中间件链
// 组装 Fastify 实例，按序挂载 CORS → 日志 → JWT 解析 → 鉴权 → RLS，注册路由，监听端口

import Fastify, { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import { loadConfig } from "./config/loader.js";
import { corsOptions } from "./middlewares/cors.js";
import { logger, newRequestId, logError } from "./middlewares/logger.js";
import { ApiError, ERROR_STATUS, ErrorCode } from "./utils/response.js";
import { closePool } from "./db/pool.js";

// 路由模块
import { healthRoutes } from "./routes/health.js";
import { authRoutes } from "./routes/auth.js";
import { usersMeRoutes } from "./routes/usersMe.js";
import { crudRoutes } from "./routes/crud.js";
import { adminRoutes } from "./routes/admin.js";
import { creditRoutes } from "./routes/credit.js";
import { aiRoutes } from "./routes/ai.js";
import { uploadsRoutes } from "./routes/uploads.js";
import { goodsReservationRoutes } from "./routes/goodsReservation.js";
import { goodsTradeRoutes } from "./routes/goodsTrade.js";
import { bidsRoutes } from "./routes/bids.js";
import { campusRoutes } from "./routes/campus.js";
import { commissionRoutes } from "./routes/commissions.js";
import { dmRoutes } from "./routes/dm.js";
import { publishManageRoutes } from "./routes/publishManage.js";

// 统一错误处理
function errorHandler(err: unknown, req: FastifyRequest, reply: FastifyReply): void {
  const requestId = (req.headers["x-request-id"] as string) ?? newRequestId();

  if (err instanceof ApiError) {
    const payload: Record<string, unknown> = { code: err.code, message: err.message, requestId };
    if (err.details !== undefined) payload.details = err.details;
    reply.code(err.status).send(payload);
    return;
  }

  // CORS 错误
  if (err instanceof Error && err.message === "ORIGIN_FORBIDDEN") {
    reply.code(403).send({ code: "ORIGIN_FORBIDDEN", message: "来源不允许", requestId });
    return;
  }

  // 未知错误
  const pgCode = (err as { code?: unknown })?.code;
  if (pgCode === "42P01" || pgCode === "42703") {
    reply.code(503).send({
      code: "DB_UNAVAILABLE",
      message: "该功能依赖的数据库结构尚未就绪，请先执行根目录 024_commission_flow.sql 迁移后重试",
      requestId,
    });
    return;
  }
  logError({ requestId, method: req.method, path: req.url }, err);

  // 过滤参数值与列类型不匹配（uuid 列传了非 uuid、数组列传了标量等）属于入参问题：
  // PG 数据异常类错误码 22xxx 按 400 返回，而不是笼统的 500。
  if (typeof pgCode === "string" && pgCode.startsWith("22")) {
    reply.code(400).send({
      code: "VALIDATION_ERROR",
      message: "筛选条件的值与字段类型不匹配",
      requestId,
    });
    return;
  }

  const config = loadConfig();
  reply.code(500).send({
    code: "INTERNAL_ERROR",
    message: config.logLevel === "debug" ? (err instanceof Error ? err.message : String(err)) : "内部错误",
    requestId,
  });
}

async function bootstrap(): Promise<FastifyInstance> {
  const config = loadConfig();
  const app = Fastify({
    logger: false,
    bodyLimit: 6 * 1024 * 1024,
    trustProxy: true,
  });

  // CORS
  await app.register(cors, corsOptions);

  // 请求 ID 注入
  app.addHook("onRequest", async (req) => {
    req.headers["x-request-id"] = req.headers["x-request-id"] ?? newRequestId();
  });

  // 请求日志
  app.addHook("onResponse", async (req, reply) => {
    const requestId = (req.headers["x-request-id"] as string) ?? "";
    logger.info({
      requestId,
      method: req.method,
      path: req.url,
      status: reply.statusCode,
    });
  });

  // multipart 插件（uploads 路由依赖 req.file()）
  await app.register(multipart, {
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  // 注册路由
  await healthRoutes(app);
  await authRoutes(app);
  await usersMeRoutes(app);
  await crudRoutes(app);
  await adminRoutes(app);
  await creditRoutes(app);
  await aiRoutes(app);
  await uploadsRoutes(app);
  await goodsReservationRoutes(app);
  await goodsTradeRoutes(app);
  await bidsRoutes(app);
  await campusRoutes(app);
  await commissionRoutes(app);
  await dmRoutes(app);
  await publishManageRoutes(app);

  // 错误处理
  app.setErrorHandler(errorHandler);

  // 优雅关闭
  app.addHook("onClose", async () => {
    await closePool();
  });

  return app;
}

async function main(): Promise<void> {
  const app = await bootstrap();
  const config = loadConfig();

  app.listen({ port: config.port, host: "0.0.0.0" }, (err) => {
    if (err) {
      console.error("[server] 启动失败", err);
      process.exit(1);
    }
    console.log(`[server] 校园帮腾讯云后端已启动，端口 ${config.port}`);
  });

  // 信号处理
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, async () => {
      console.log(`[server] 收到 ${sig}，正在关闭...`);
      await app.close();
      process.exit(0);
    });
  }
}

main().catch((err) => {
  console.error("[server] 启动异常", err);
  process.exit(1);
});