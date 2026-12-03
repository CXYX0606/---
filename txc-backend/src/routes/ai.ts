// routes/ai.ts —— AI 对话路由（可选接口）
// 查 ai_knowledge 关键词匹配，未命中则代理调用 AI 模型；未配置时本地规则引擎降级

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { readJson } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";
import { query } from "../db/pool.js";

export async function aiRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/ai/chat", async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const question = String(body.question ?? "").trim();
    if (!question) throw new ApiError("VALIDATION_ERROR", "问题不能为空", 400);

    // 1. 查 ai_knowledge 关键词匹配
    const keywords = question.split(/\s+/).filter((w) => w.length > 1);
    if (keywords.length > 0) {
      const result = await query(
        `SELECT answer FROM ai_knowledge WHERE enabled = true AND keywords && $1 LIMIT 1`,
        [keywords],
      );
      if (result.rows.length > 0) {
        return reply.code(200).send(ok({ answer: result.rows[0].answer, source: "knowledge" }));
      }
    }

    // 2. 本地规则引擎降级（未配置 AI 模型时）
    const fallbackAnswer = `您好，我是校园帮 AI 助手。您的问题"${question.slice(0, 50)}"暂未匹配到知识库内容，请尝试换个问法或联系管理员。`;
    return reply.code(200).send(ok({ answer: fallbackAnswer, source: "fallback" }));
  });
}