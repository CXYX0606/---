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
import { hitRateLimit } from "../utils/rateLimit.js";
import {
  buildDraftMessages,
  extractJsonObject,
  normalizeCommissionDraft,
  type CommissionDraftSource,
} from "../services/commissionDraftService.js";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface AskOptions {
  temperature?: number;
  maxTokens?: number;
  // 要求上游按 JSON 对象返回（DeepSeek 的 response_format=json_object）
  json?: boolean;
}

const MAX_QUESTION_LENGTH = 2000;
const MAX_HISTORY = 10;
const MAX_DRAFT_INPUT = 3000;
const DRAFT_RATE_LIMIT = 8;
const DRAFT_RATE_WINDOW_MS = 60000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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

async function askDeepSeek(
  messages: ChatMessage[],
  options: AskOptions = {},
): Promise<{ answer: string; model: string }> {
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
        max_tokens: options.maxTokens ?? 1024,
        temperature: options.temperature ?? 0.7,
        response_format: options.json ? { type: "json_object" } : undefined,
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

  // AI 一句话发单 / 论坛帖子转委托：DeepSeek 输出结构化草稿，后端做字段校验与归一化
  // 只返回草稿，不写库、不发布；真正发布仍由用户在前端表单里点「发布」
  app.post("/api/ai/commission-draft", async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const text = String(body.text ?? "").trim();
    const source = readDraftSource(body.source);
    const inputLength = text.length + (source?.postTitle.length ?? 0) + (source?.postContent.length ?? 0);
    if (inputLength === 0) {
      throw new ApiError("VALIDATION_ERROR", "请先写一句话描述你的委托需求", 400);
    }
    if (inputLength > MAX_DRAFT_INPUT) {
      throw new ApiError("VALIDATION_ERROR", `描述内容过长（上限 ${MAX_DRAFT_INPUT} 字），请精简后再试`, 400);
    }

    const limit = hitRateLimit(`ai-draft:${user.id}`, DRAFT_RATE_LIMIT, DRAFT_RATE_WINDOW_MS);
    if (!limit.ok) {
      throw new ApiError(
        "RATE_LIMITED",
        `AI 发单有点频繁（每分钟最多 ${DRAFT_RATE_LIMIT} 次），请 ${limit.retryAfterSec} 秒后再试`,
        429,
        { limit: DRAFT_RATE_LIMIT, windowSec: DRAFT_RATE_WINDOW_MS / 1000, retryAfterSec: limit.retryAfterSec },
      );
    }

    // 同一帖子重复转委托：直接返回已创建的委托，避免重复建单
    if (source?.postId && UUID_RE.test(source.postId)) {
      try {
        const existed = await query<{ id: string; title: string; order_no: string }>(
          "SELECT id, title, order_no FROM commissions WHERE source_post_id = $1 AND publisher_id = $2 LIMIT 1",
          [source.postId, user.id],
        );
        if (existed.rows.length > 0) {
          const row = existed.rows[0];
          throw new ApiError("DUPLICATE", `该帖子已经转成委托《${row.title}》，无需重复创建`, 409, {
            commissionId: row.id,
            orderNo: row.order_no,
          });
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;
        // 迁移尚未执行时 source_post_id 列可能不存在：不影响解析，仅跳过重复校验
        console.warn("[ai] 委托来源帖子查重失败", err instanceof Error ? err.message : String(err));
      }
    }

    const now = new Date();
    const { answer, model } = await askDeepSeek(buildDraftMessages({ text, source }, now), {
      temperature: 0.2,
      maxTokens: 800,
      json: true,
    });
    const parsed = extractJsonObject(answer);
    if (!parsed) {
      console.error(`[ai] 委托草稿 JSON 解析失败: ${answer.slice(0, 300)}`);
      throw new ApiError(
        "AI_PARSE_FAILED",
        "AI 没能把这段内容整理成草稿，请把地点、时间和金额说得更具体一些再试",
        502,
      );
    }
    const normalized = normalizeCommissionDraft(parsed, now);
    return reply.code(200).send(ok({ ...normalized, source: "deepseek", model }));
  });
}

// 帖子来源信息：字段做长度上限，避免超长正文把提示词撑爆
function readDraftSource(raw: unknown): CommissionDraftSource | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const pick = (key: string, max: number): string => String(record[key] ?? "").trim().slice(0, max);
  const source: CommissionDraftSource = {
    postId: pick("postId", 64),
    postTitle: pick("postTitle", 200),
    postContent: pick("postContent", 2000),
    authorName: pick("authorName", 50),
    collegeName: pick("collegeName", 50),
  };
  if (!source.postId && !source.postTitle && !source.postContent) return undefined;
  return source;
}
