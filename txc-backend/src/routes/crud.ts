// routes/crud.ts —— CRUD 通用路由（等价 PostgREST）
// GET/POST/PATCH/DELETE /api/{table}，按表白名单分发

import { FastifyInstance, FastifyRequest } from "fastify";
import { crudList, crudGet, crudCreate, crudUpdate, crudDelete, CRUD_TABLES } from "../services/crudService.js";
import { resolveCurrentUser } from "../middlewares/jwt.js";
import { readJson } from "../utils/validate.js";
import { ok, page, ApiError } from "../utils/response.js";

export async function crudRoutes(app: FastifyInstance): Promise<void> {
  // 前端 api.js 的 restUpdate/restDelete 传 PostgREST 风格过滤（id=eq.<uuid>），
  // 这里统一剥掉操作符前缀，否则 id 会带着 "eq." 参与 uuid 比较并直接 500。
  function idFromFilters(filters: Record<string, unknown>, body?: Record<string, unknown>): string | undefined {
    const raw = filters.id ?? (body ? body.id : undefined);
    if (typeof raw !== "string" || raw === "") return undefined;
    return raw.startsWith("eq.") ? raw.slice(3) : raw;
  }

  // GET /api/{table} 列表查询
  app.get("/api/:table", async (req, reply) => {
    const { table } = req.params as { table: string };
    if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);

    const user = await resolveCurrentUser(req);
    const filters = req.query as Record<string, unknown>;
    const result = await crudList(table, { user, filters });
    return reply.code(200).send(page(result.data, {
      page: Math.max(1, parseInt((filters.page as string) ?? "1", 10) || 1),
      pageSize: Math.min(50, parseInt((filters.limit as string) ?? "20", 10) || 20),
      total: result.total,
    }));
  });

  // GET /api/{table}/{id} 单条查询
  app.get("/api/:table/:id", async (req, reply) => {
    const { table, id } = req.params as { table: string; id: string };
    if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);

    const user = await resolveCurrentUser(req);
    const data = await crudGet(table, id, user);
    return reply.code(200).send(ok(data));
  });

  // POST /api/{table} 创建
  app.post("/api/:table", async (req, reply) => {
    const { table } = req.params as { table: string };
    if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);

    const user = await resolveCurrentUser(req);
    const body = readJson(req.body);
    const data = await crudCreate(table, body, user);
    return reply.code(201).send(ok(data));
  });

  // PATCH /api/{table}?{filters} 批量更新（PostgREST 兼容）
  app.patch("/api/:table", async (req, reply) => {
    const { table } = req.params as { table: string };
    if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);

    const user = await resolveCurrentUser(req);
    const body = readJson(req.body);
    const filters = req.query as Record<string, unknown>;
    // 简化：按 id 更新（前端 api.js 的 restUpdate 传 filters 含 id）
    const id = idFromFilters(filters, body);
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少 id", 400);
    const data = await crudUpdate(table, id, body, user);
    return reply.code(200).send(ok(data));
  });

  // DELETE /api/{table}?{filters} 删除
  app.delete("/api/:table", async (req, reply) => {
    const { table } = req.params as { table: string };
    if (!CRUD_TABLES.has(table)) throw new ApiError("NOT_FOUND", "表不存在", 404);

    const user = await resolveCurrentUser(req);
    const filters = req.query as Record<string, unknown>;
    const id = idFromFilters(filters);
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少 id", 400);
    await crudDelete(table, id, user);
    return reply.code(200).send(ok({ ok: true }));
  });
}