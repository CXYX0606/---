// db/parser.ts —— PostgREST 过滤语法解析器
// 解析 ?{col}=eq.{val}/neq.{val}/in.(a,b)/order={col}.desc/limit={n}/select={col1,col2}
// limit 强制 ≤50，防 SQL 注入（参数化绑定）

import { ApiError } from "../utils/response.js";

export interface ParsedQuery {
  where: { clause: string; params: unknown[] } | null;
  orderBy: { column: string; desc: boolean } | null;
  limit: number;
  offset: number;
  select: string[] | null;
}

const MAX_LIMIT = 50;
const ALLOWED_COLUMNS = new Set<string>([
  "id", "author_id", "title", "content", "tags", "images", "college_id", "anonymous", "is_notice",
  "like_count", "collect_count", "comment_count", "status", "created_at", "updated_at",
  "post_id", "goods_id", "parent_id", "user_id", "target_type", "target_id",
  "publisher_id", "accepted_by", "order_no", "category", "price", "deadline", "frozen", "source_post_id",
  "pickup_area", "pickup_detail", "dropoff_area", "dropoff_detail", "urgent",
  "seller_id", "buyer_id", "quality", "origin", "location", "contact", "bargainable", "sold_at",
  "location_area", "location_detail",
  "commission_id", "quote", "note", "score", "from_user", "to_user", "amount", "balance_after",
  "follower_id", "followee_id",
  "reporter_id", "reason", "handled_by", "handled_at", "verify_status",
  "sid", "name", "phone", "class_name", "verified", "role", "banned", "credit", "bio",
  "avatar_url", "nickname", "real_name_status", "college", "balance", "frozen_amount",
  "key", "value", "enabled", "code", "delta", "scene", "description",
  "is_read", "type", "ref_type", "ref_id", "action", "operator_id", "detail",
  "question", "keywords", "answer",
]);

// 仅允许出现在 select 中、不允许作为过滤条件的字段（实名字段只读返回）
const SELECT_ONLY_COLUMNS = new Set<string>([
  "id_card_type", "id_card_no",
  "real_name_submit_at", "real_name_audit_at", "real_name_reject_reason", "real_name_auditor",
]);

function isAllowedColumn(col: string): boolean {
  return ALLOWED_COLUMNS.has(col);
}

function isAllowedSelectColumn(col: string): boolean {
  return ALLOWED_COLUMNS.has(col) || SELECT_ONLY_COLUMNS.has(col);
}

// 解析 in.(v1,v2) / not.in.(v1,v2) 的列表体
// 返回逐个绑定的字面量数组；空列表返回 []（由调用方退化成恒真/恒假条件），
// 括号缺失、括号嵌套等明显非法的写法一律抛 400，避免落到 SQL 层报 500。
function parseInList(col: string, op: string, body: string): string[] {
  const raw = body.trim();
  if (!raw.startsWith("(") || !raw.endsWith(")") || raw.length < 2) {
    throw new ApiError("VALIDATION_ERROR", `${col} 的 ${op} 条件格式不合法，应写作 ${op}.(v1,v2)`, 400);
  }
  const inner = raw.slice(1, -1);
  if (/[()]/.test(inner)) {
    throw new ApiError("VALIDATION_ERROR", `${col} 的 ${op} 条件括号不匹配`, 400);
  }
  return inner.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
}

// 解析单个过滤条件；params 为按占位符顺序依次绑定的参数
function parseFilter(col: string, value: string, paramIdx: number): { clause: string; params: unknown[] } | null {
  if (!isAllowedColumn(col)) return null;

  // in./not.in. 单独处理：列表项各自占一个占位符（col IN ($1,$2)），
  // 这样每个值都由 PG 按列类型推导，不再依赖 string[] 的数组类型推断。
  const inMatch = /^(not\.in|in)\.(.*)$/i.exec(value);
  if (inMatch) {
    const op = inMatch[1].toLowerCase();
    const negated = op === "not.in";
    const items = parseInList(col, op, inMatch[2]);
    if (items.length === 0) return { clause: negated ? "TRUE" : "FALSE", params: [] };
    const placeholders = items.map((_, i) => `$${paramIdx + i}`).join(", ");
    return { clause: `${col} ${negated ? "NOT IN" : "IN"} (${placeholders})`, params: items };
  }

  const match = /^(eq|neq|gt|gte|lt|lte|like|ilike)\.(.+)$/i.exec(value);
  if (!match) {
    // 简写：直接 eq
    return { clause: `${col} = $${paramIdx}`, params: [value] };
  }

  const [, op, val] = match;
  switch (op.toLowerCase()) {
    case "eq": return { clause: `${col} = $${paramIdx}`, params: [val] };
    case "neq": return { clause: `${col} <> $${paramIdx}`, params: [val] };
    case "gt": return { clause: `${col} > $${paramIdx}`, params: [val] };
    case "gte": return { clause: `${col} >= $${paramIdx}`, params: [val] };
    case "lt": return { clause: `${col} < $${paramIdx}`, params: [val] };
    case "lte": return { clause: `${col} <= $${paramIdx}`, params: [val] };
    case "like": return { clause: `${col} LIKE $${paramIdx}`, params: [val] };
    case "ilike": return { clause: `${col} ILIKE $${paramIdx}`, params: [val] };
    default: return null;
  }
}

// 解析查询参数为 SQL WHERE/ORDER BY/LIMIT/SELECT
export function parseQueryParams(params: Record<string, unknown>): ParsedQuery {
  const result: ParsedQuery = {
    where: null,
    orderBy: null,
    limit: 20,
    offset: 0,
    select: null,
  };

  const whereClauses: string[] = [];
  const whereParams: unknown[] = [];
  let paramIdx = 1;

  for (const [key, value] of Object.entries(params)) {
    if (typeof value !== "string") continue;

    if (key === "order") {
      const orderMatch = /^(\w+)\.(asc|desc)$/i.exec(value);
      if (orderMatch && isAllowedColumn(orderMatch[1])) {
        result.orderBy = { column: orderMatch[1], desc: orderMatch[2].toLowerCase() === "desc" };
      }
      continue;
    }

    if (key === "limit") {
      result.limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(value, 10) || 20));
      continue;
    }

    if (key === "offset") {
      result.offset = Math.max(0, parseInt(value, 10) || 0);
      continue;
    }

    if (key === "select") {
      result.select = value.split(",").map((s) => s.trim()).filter(isAllowedSelectColumn);
      continue;
    }

    if (key === "page") {
      const page = Math.max(1, parseInt(value, 10) || 1);
      result.offset = (page - 1) * result.limit;
      continue;
    }

    // 或查询：?or=(col.eq.v,col.eq.v)，用于「我关注的或关注我的」这类双向条件
    if (key === "or") {
      const inner = /^\((.+)\)$/.exec(value.trim());
      if (!inner) continue;
      const clauses: string[] = [];
      for (const part of inner[1].split(",").map((s) => s.trim()).filter(Boolean)) {
        const m = /^(\w+)\.(eq|neq)\.(.*)$/i.exec(part);
        if (!m || !isAllowedColumn(m[1])) continue;
        const op = m[2].toLowerCase() === "eq" ? "=" : "<>";
        clauses.push(`${m[1]} ${op} $${paramIdx}`);
        whereParams.push(m[3]);
        paramIdx++;
      }
      if (clauses.length > 0) whereClauses.push(`(${clauses.join(" OR ")})`);
      continue;
    }

    // 过滤条件
    const filter = parseFilter(key, value, paramIdx);
    if (filter) {
      whereClauses.push(filter.clause);
      whereParams.push(...filter.params);
      paramIdx += filter.params.length;
    }
  }

  if (whereClauses.length > 0) {
    result.where = { clause: whereClauses.join(" AND "), params: whereParams };
  }

  return result;
}

// 构建 SELECT 列子句
export function buildSelectClause(select: string[] | null): string {
  if (!select || select.length === 0) return "*";
  return select.filter(isAllowedSelectColumn).join(", ");
}