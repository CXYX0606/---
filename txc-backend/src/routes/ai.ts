// routes/ai.ts —— AI 助手对话路由（DeepSeek 大模型服务端代理）
// 1) 浏览器只调用本服务，DeepSeek 的接入信息仅来自服务端环境变量
//    （DEEPSEEK_API_BASE / DEEPSEEK_API_KEY / DEEPSEEK_MODEL / DEEPSEEK_TIMEOUT_MS）；
// 2) 先查 ai_knowledge 关键词命中，命中直接返回；
// 3) 未配置 Key 时返回 AI_NOT_CONFIGURED（503），前端据此给出「AI 助手暂未配置」的友好提示并降级本地知识库。

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { readJson } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";
import { query } from "../db/pool.js";
import { loadConfig } from "../config/loader.js";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const MAX_QUESTION_LENGTH = 2000;
const MAX_HISTORY = 10;
const SYSTEM_PROMPT =
  "你是校园帮 AI 助手，帮助大学生解决校园生活中的问题，包括学习答疑、委托推荐、闲置交易等。请用简洁友好的中文回答。";

// DeepSeek 为 OpenAI 兼容接口：base 可填 https://api.deepseek.com、.../v1 或完整 /chat/completions 地址
function chatEndpoint(base: string): string {
  const trimmed = base.trim().replace(/\/+$/, "");
  if (/\/chat\/completions$/.test(trimmed)) return trimmed;
  if (/\/v1$/.test(trimmed)) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

// 前端历史消息：只接受 user/assistant，限制条数与长度，防止把 system 提示词透传进来
function normalizeHistory(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const messages: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const role = record.role;
    const content = String(record.content ?? "").trim();
    if (!content || (role !== "user" && role !== "assistant")) continue;
    messages.push({ role, content: content.slice(0, MAX_QUESTION_LENGTH) });
  }
  return messages.slice(-MAX_HISTORY);
}

// 兼容 OpenAI 风格（DeepSeek）及其他常见返回结构
function pickAnswer(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const body = data as Record<string, unknown>;
  const choices = body.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown> | null;
    const message = first && (first.message as Record<string, unknown> | undefined);
    const content = message && message.content;
    if (typeof content === "string" && content.trim()) return content.trim();
    const text = first && first.text;
    if (typeof text === "string" && text.trim()) return text.trim();
  }
  for (const key of ["output", "result", "content", "response", "answer"]) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (value && typeof value === "object") {
      const nested = (value as Record<string, unknown>).content ?? (value as Record<string, unknown>).text;
      if (typeof nested === "string" && nested.trim()) return nested.trim();
    }
  }
  return null;
}

// 上游 HTTP 状态 → 可读错误（余额不足单独成码，便于前端给出明确提示）
function upstreamError(status: number): ApiError {
  if (status === 402) {
    return new ApiError("AI_BALANCE_INSUFFICIENT", "DeepSeek 账户余额不足，请到开放平台充值", 402);
  }
  if (status === 401 || status === 403) {
    return new ApiError("AI_UPSTREAM_ERROR", "DeepSeek 鉴权失败，请检查服务端 DEEPSEEK_API_KEY 配置", 502);
  }
  if (status === 429) {
    return new ApiError("AI_UPSTREAM_ERROR", "DeepSeek 请求过于频繁（触发限流），请稍后再试", 429);
  }
  if (status >= 500) {
    return new ApiError("AI_UPSTREAM_ERROR", `DeepSeek 服务暂时不可用（HTTP ${status}），请稍后再试`, 502);
  }
  return new ApiError(
    "AI_UPSTREAM_ERROR",
    `DeepSeek 拒绝了本次请求（HTTP ${status}），请检查模型名或请求参数`,
    502,
  );
}

async function askDeepSeek(messages: ChatMessage[]): Promise<{ answer: string; model: string }> {
  const { deepseek } = loadConfig();
  if (!deepseek.apiKey) {
    throw new ApiError(
      "AI_NOT_CONFIGURED",
      "AI 助手暂未配置：服务端缺少 DEEPSEEK_API_KEY 环境变量，请在云托管控制台配置后重启服务",
      503,
    );
  }

  const endpoint = chatEndpoint(deepseek.apiBase);
  const startedAt = Date.now();
  let resp: Response;
  try {
    resp = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${deepseek.apiKey}`,
      },
      body: JSON.stringify({
        model: deepseek.model,
        messages,
        max_tokens: 1024,
        temperature: 0.7,
        stream: false,
      }),
      signal: AbortSignal.timeout(deepseek.timeoutMs),
    });
  } catch (err) {
    const elapsed = Date.now() - startedAt;
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      console.error(`[ai] DeepSeek 请求超时 elapsed=${elapsed}ms budget=${deepseek.timeoutMs}ms`);
      throw new ApiError(
        "AI_UPSTREAM_ERROR",
        `AI 助手响应超时（已等待 ${Math.round(deepseek.timeoutMs / 1000)} 秒），请稍后重试或把问题描述得更简短`,
        504,
      );
    }
    // 连接阶段失败：请求未送达 DeepSeek（DNS/网络/连接池问题）
    const reason = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.error(`[ai] DeepSeek 连接失败 elapsed=${elapsed}ms ${reason}`);
    throw new ApiError("AI_UPSTREAM_ERROR", "AI 助手暂时连不上 DeepSeek（网络异常），请稍后再试", 502);
  }

  const raw = await resp.text();
  const elapsed = Date.now() - startedAt;
  if (!resp.ok) {
    // 上游错误详情只写服务端日志，避免密钥/内网信息回传浏览器
    console.error(`[ai] DeepSeek 调用失败 HTTP ${resp.status} elapsed=${elapsed}ms: ${raw.slice(0, 300)}`);
    throw upstreamError(resp.status);
  }

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const answer = pickAnswer(parsed);
  if (!answer) {
    console.error(`[ai] DeepSeek 返回结构无法解析 elapsed=${elapsed}ms: ${raw.slice(0, 300)}`);
    throw new ApiError("AI_UPSTREAM_ERROR", "DeepSeek 返回内容为空，请稍后再试", 502);
  }
  return { answer, model: deepseek.model };
}

export async function aiRoutes(app: FastifyInstance): Promise<void> {
  // 模型接入状态（前端用于显示「DeepSeek / 校园知识库」）
  app.get("/api/ai/status", async (req, reply) => {
    await requireUser(req);
    const { deepseek } = loadConfig();
    const configured = !!(deepseek.apiBase && deepseek.apiKey);
    return reply.code(200).send(ok({ configured, model: configured ? deepseek.model : "" }));
  });

  app.post("/api/ai/chat", async (req, reply) => {
    await requireUser(req);
    const body = readJson(req.body);
    const question = String(body.question ?? "").trim();
    if (!question) throw new ApiError("VALIDATION_ERROR", "问题不能为空", 400);
    if (question.length > MAX_QUESTION_LENGTH) {
      throw new ApiError("VALIDATION_ERROR", `问题长度不能超过 ${MAX_QUESTION_LENGTH} 字`, 400);
    }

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

    // 2. 代理调用 DeepSeek（未配置 Key 时抛 AI_NOT_CONFIGURED）
    const history = normalizeHistory(body.history);
    const messages: ChatMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      ...history,
      { role: "user", content: question },
    ];
    const { answer, model } = await askDeepSeek(messages);
    return reply.code(200).send(ok({ answer, source: "deepseek", model }));
  });
}
