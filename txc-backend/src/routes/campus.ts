// routes/campus.ts —— 校园区域 / 课表设置 / 顺路推荐
// GET  /api/campus/areas              区域配置（公开，前端下拉与排序共用）
// GET  /api/campus/schedule           我的课表 + 当前周 + 推荐
// PUT  /api/campus/schedule           保存开学日期 / 接单状态 / 常用区域 / 课表图片
// POST /api/campus/schedule/courses   手动新增课程
// DELETE /api/campus/schedule/courses/:id 删除课程
// POST /api/campus/schedule/import    CSV / ICS / PDF 导入
// GET  /api/campus/recommendations    顺路推荐（委托列表顶部推荐区）
// 管理员可用 ?now=2026-12-14T09:30:00+08:00 注入时间，便于端到端自测。

import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { CAMPUS_AREA_CONFIG } from "../config/campusAreas.js";
import {
  createCourse,
  deleteCourse,
  getRecommendations,
  getScheduleBundle,
  importCourses,
  saveSettings,
} from "../services/scheduleService.js";
import { readJson } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";

function readTestNow(req: FastifyRequest, user: { role: string }): Date | undefined {
  if (user.role !== "admin") return undefined;
  const raw = (req.query as Record<string, unknown> | undefined)?.now;
  if (typeof raw !== "string" || !raw) return undefined;
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) {
    throw new ApiError("VALIDATION_ERROR", "now 需为合法的 ISO 时间", 400);
  }
  return date;
}

export async function campusRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/campus/areas", async (_req, reply) => {
    return reply.code(200).send(ok(CAMPUS_AREA_CONFIG));
  });

  app.get("/api/campus/schedule", async (req, reply) => {
    const user = await requireUser(req);
    const data = await getScheduleBundle(user.id, readTestNow(req, user));
    return reply.code(200).send(ok(data));
  });

  const saveSchedule = async (req: FastifyRequest, reply: FastifyReply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    await saveSettings(user.id, body);
    const data = await getScheduleBundle(user.id);
    return reply.code(200).send(ok(data));
  };
  app.put("/api/campus/schedule", saveSchedule);
  app.patch("/api/campus/schedule", saveSchedule);

  app.post("/api/campus/schedule/courses", async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const course = await createCourse(user.id, body);
    return reply.code(201).send(ok(course));
  });

  app.delete("/api/campus/schedule/courses/:id", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少课程 id", 400);
    await deleteCourse(user.id, id);
    return reply.code(200).send(ok({ ok: true }));
  });

  app.post("/api/campus/schedule/import", { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const format = String(body.format ?? "").toLowerCase();
    const content = String(body.content ?? "");
    const data = await importCourses(user.id, format, content);
    const bundle = await getScheduleBundle(user.id, readTestNow(req, user));
    return reply.code(200).send(ok({ ...data, ...bundle }));
  });

  app.get("/api/campus/recommendations", async (req, reply) => {
    const user = await requireUser(req);
    const data = await getRecommendations(user.id, readTestNow(req, user));
    return reply.code(200).send(ok({ ...data, generatedAt: Date.now() }));
  });
}
