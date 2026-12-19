// services/commissionDraftService.ts —— AI 一句话发单：提示词构建 + 模型输出归一化
// 纯函数模块：不直接访问网络/数据库，DeepSeek 调用由 routes/ai.ts 统一代理。
// 区域合法性以后端 campusAreas 为唯一权威来源，非法值一律丢弃并写入 warnings。

import { CAMPUS_AREA_GROUPS, areaName, isCampusArea, matchCampusArea } from "../config/campusAreas.js";

export interface DraftChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CommissionDraftSource {
  postId: string;
  postTitle: string;
  postContent: string;
  authorName: string;
  collegeName: string;
}

export interface CommissionDraftInput {
  text: string;
  source?: CommissionDraftSource;
}

export interface CommissionDraft {
  title: string;
  description: string;
  price: number | null;
  deadline: string | null;
  pickupArea: string;
  pickupAreaName: string;
  pickupDetail: string;
  dropoffArea: string;
  dropoffAreaName: string;
  dropoffDetail: string;
  urgent: boolean;
  category: string;
}

export interface MissingDraftField {
  field: string;
  label: string;
}

export interface NormalizedDraft {
  draft: CommissionDraft;
  missing: MissingDraftField[];
  warnings: string[];
}

export const COMMISSION_CATEGORIES = ["代取快递", "代买代购", "学习辅导", "资料分享", "跑腿办事", "其他"];

const MAX_TITLE = 30;
const MAX_DESCRIPTION = 500;
const MAX_DETAIL = 40;
const MAX_PRICE = 10000;
const MAX_DEADLINE_AHEAD_MS = 30 * 86400000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

// 北京时间（UTC+8）文本，给模型做相对时间换算的锚点
function beijingNowText(now: Date): string {
  const shifted = new Date(now.getTime() + 8 * 3600000);
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return (
    `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())} ` +
    `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())} ${weekdays[shifted.getUTCDay()]}`
  );
}

function areaCatalog(): string {
  return CAMPUS_AREA_GROUPS.map(
    (group) => `${group.name}：${group.areas.map((area) => `${area.code}(${area.name})`).join("、")}`,
  ).join("\n");
}

export function buildDraftMessages(input: CommissionDraftInput, now: Date): DraftChatMessage[] {
  const system = [
    "你是校园帮的「委托发布助手」。把用户的一句话或一条论坛帖子整理成校园委托草稿。",
    "只输出一个 JSON 对象，不要输出解释、前后缀或 markdown 代码块。",
    `当前北京时间：${beijingNowText(now)}。`,
    "校园区域编码（区域字段只能填下列 code，没提到就填 null，禁止编造）：",
    areaCatalog(),
    `分类字段只能是：${COMMISSION_CATEGORIES.join(" / ")}。`,
    'JSON 字段：{"title":"不超过 20 字的标题","description":"2~3 句具体说明，含事项、时间、地点","price":数字或null（单位元）,',
    '"deadline":"YYYY-MM-DDTHH:mm"或null,"pickupArea":"区域code或null","pickupDetail":"具体楼栋/门牌，可为空字符串",',
    '"dropoffArea":"区域code或null","dropoffDetail":"具体楼栋/门牌，可为空字符串","urgent":true或false,"category":"分类"}',
    "规则：",
    "1. 截止时间必须晚于当前北京时间；用户说「今天/明天/下周」「下午三点」等相对时间要换算成具体日期时间。",
    "2. 报酬只取数字（如「8块钱」→8），没提到填 null，不要虚构。",
    "3. 只有出现「急/马上/立刻/尽快/半小时内」这类表述时 urgent 才为 true。",
    "4. 地点只映射到上面给出的区域；区域内更细的楼栋、驿站、门口写进 pickupDetail/dropoffDetail。",
    "5. 信息不足的字段填 null 或空字符串，不要猜测。",
  ].join("\n");

  const parts: string[] = [];
  if (input.text.trim()) parts.push(`用户描述：${input.text.trim()}`);
  const source = input.source;
  if (source) {
    const meta: string[] = [];
    if (source.authorName) meta.push(`作者：${source.authorName}`);
    if (source.collegeName) meta.push(`学院：${source.collegeName}`);
    parts.push(`来源：校园论坛帖子${meta.length ? `（${meta.join("，")}）` : ""}`);
    if (source.postTitle) parts.push(`帖子标题：${source.postTitle}`);
    if (source.postContent) parts.push(`帖子正文：${source.postContent}`);
  }
  return [
    { role: "system", content: system },
    { role: "user", content: `请把下面的内容整理成委托草稿 JSON：\n${parts.join("\n")}` },
  ];
}

// 模型可能带 ```json 围栏或前后说明文字：截取第一个 { 到最后一个 } 再解析
export function extractJsonObject(raw: string): Record<string, unknown> | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function pickText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function isBlank(value: unknown): boolean {
  const text = pickText(value);
  return !text || /^(null|undefined|无|none)$/i.test(text);
}

// 模型给出的「2026-12-20T15:00」按北京时间理解，避免服务器 UTC 时区导致整体偏移 8 小时
function parseDeadlineText(text: string): number {
  const naive = /^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (naive) {
    const [, year, month, day, hour, minute, second] = naive;
    return Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour) - 8,
      Number(minute),
      Number(second ?? 0),
    );
  }
  return Date.parse(text);
}

function normalizeDeadline(raw: unknown, now: Date, warnings: string[]): string | null {
  if (isBlank(raw)) return null;
  const text = pickText(raw).replace(/\//g, "-");
  const ts = parseDeadlineText(text);
  if (!Number.isFinite(ts)) {
    warnings.push(`截止时间「${text}」格式无法识别，已留空`);
    return null;
  }
  if (ts <= now.getTime() + 60000) {
    warnings.push(`截止时间「${text}」不晚于当前时间，已留空`);
    return null;
  }
  if (ts - now.getTime() > MAX_DEADLINE_AHEAD_MS) {
    warnings.push("截止时间超过 30 天，请确认是否填写正确");
  }
  return new Date(ts).toISOString();
}

function normalizePrice(raw: unknown, warnings: string[]): number | null {
  if (isBlank(raw)) return null;
  const text = pickText(raw);
  const matched = /\d+(?:\.\d+)?/.exec(text);
  if (!matched) {
    warnings.push(`报酬金额「${text}」不是有效数字，已留空`);
    return null;
  }
  const num = Number(matched[0]);
  if (!Number.isFinite(num) || num <= 0) {
    warnings.push(`报酬金额「${text}」需大于 0，已留空`);
    return null;
  }
  if (num > MAX_PRICE) {
    warnings.push(`报酬金额超过 ${MAX_PRICE} 元，已按上限 ${MAX_PRICE} 元处理`);
    return MAX_PRICE;
  }
  return Math.round(num * 100) / 100;
}

function normalizeArea(raw: unknown, label: string, warnings: string[]): string {
  if (isBlank(raw)) return "";
  const text = pickText(raw);
  if (isCampusArea(text)) return text;
  const matched = matchCampusArea(text);
  if (matched) return matched;
  warnings.push(`${label}「${text}」不在校园区域配置内，已丢弃`);
  return "";
}

function normalizeCategory(raw: unknown, warnings: string[]): string {
  if (isBlank(raw)) return "其他";
  const text = pickText(raw);
  if (COMMISSION_CATEGORIES.includes(text)) return text;
  if (/快递|取件|取货|寄件|包裹/.test(text)) return "代取快递";
  if (/买|购|饭|奶茶|超市|水果/.test(text)) return "代买代购";
  if (/辅导|讲题|教|陪练|答疑|补课/.test(text)) return "学习辅导";
  if (/资料|笔记|真题|打印|课件/.test(text)) return "资料分享";
  if (/跑|送|带|搬|排队/.test(text)) return "跑腿办事";
  warnings.push(`分类「${text}」不在预设分类内，已归为「其他」`);
  return "其他";
}

function normalizeUrgent(raw: unknown, warnings: string[]): boolean {
  if (typeof raw === "boolean") return raw;
  const text = pickText(raw).toLowerCase();
  if (!text || /^(false|no|否|0)$/.test(text)) return false;
  if (/^(true|yes|是|1)$/.test(text)) return true;
  // 模型偶尔会写中文解释，按关键字兜底
  if (/急|加急|urgent/.test(text)) return true;
  if (/不急|不紧急/.test(text)) return false;
  warnings.push("急单标记无法识别，已按普通单处理");
  return false;
}

function clip(text: string, max: number, label: string, warnings: string[]): string {
  if (text.length <= max) return text;
  warnings.push(`${label}超过 ${max} 字，已截断`);
  return text.slice(0, max);
}

export function normalizeCommissionDraft(raw: Record<string, unknown>, now: Date): NormalizedDraft {
  const warnings: string[] = [];
  const missing: MissingDraftField[] = [];

  let title = clip(pickText(raw.title).replace(/\s+/g, " "), MAX_TITLE, "标题", warnings);
  let description = clip(pickText(raw.description), MAX_DESCRIPTION, "详细描述", warnings);
  if (!title && description) {
    title = description.slice(0, 20);
    warnings.push("模型没有给出标题，已用描述前 20 字代替");
  }
  if (!description && title) description = title;

  const price = normalizePrice(raw.price, warnings);
  const deadline = normalizeDeadline(raw.deadline, now, warnings);
  const pickupArea = normalizeArea(raw.pickupArea, "取件区域", warnings);
  const dropoffArea = normalizeArea(raw.dropoffArea, "送达区域", warnings);
  const urgent = normalizeUrgent(raw.urgent, warnings);
  const category = normalizeCategory(raw.category, warnings);

  if (!title) missing.push({ field: "title", label: "标题" });
  if (!description) missing.push({ field: "description", label: "详细描述" });
  if (price === null) missing.push({ field: "price", label: "报酬金额" });
  if (!deadline) missing.push({ field: "deadline", label: "截止时间" });
  if (!pickupArea) missing.push({ field: "pickupArea", label: "取件区域" });
  if (!dropoffArea) missing.push({ field: "dropoffArea", label: "送达区域" });

  return {
    draft: {
      title,
      description,
      price,
      deadline,
      pickupArea,
      pickupAreaName: pickupArea ? areaName(pickupArea) : "",
      pickupDetail: clip(pickText(raw.pickupDetail), MAX_DETAIL, "取件具体地点", warnings),
      dropoffArea,
      dropoffAreaName: dropoffArea ? areaName(dropoffArea) : "",
      dropoffDetail: clip(pickText(raw.dropoffDetail), MAX_DETAIL, "送达具体地点", warnings),
      urgent,
      category,
    },
    missing,
    warnings,
  };
}
