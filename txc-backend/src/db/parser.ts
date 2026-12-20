// db/parser.ts —— PostgREST 过滤语法解析器
// 解析 ?{col}=eq.{val}/neq.{val}/in.(a,b)/order={col}.desc/limit={n}/select={col1,col2}
// limit 强制 ≤50，防 SQL 注入（参数化绑定）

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

// 解析单个过滤条件
function parseFilter(col: string, value: string, paramIdx: number): { clause: string; param: unknown } | null {
  if (!isAllowedColumn(col)) return null;

  const match = /^(eq|neq|gt|gte|lt|lte|in|not\.in|like|ilike)\.(.+)$/i.exec(value);
  if (!match) {
    // 简写：直接 eq
    return { clause: `${col} = $${paramIdx}`, param: value };
  }

  const [, op, val] = match;
  switch (op.toLowerCase()) {
    case "eq": return { clause: `${col} = $${paramIdx}`, param: val };
    case "neq": return { clause: `${col} <> $${paramIdx}`, param: val };
    case "gt": return { clause: `${col} > $${paramIdx}`, param: val };
    case "gte": return { clause: `${col} >= $${paramIdx}`, param: val };
    case "lt": return { clause: `${col} < $${paramIdx}`, param: val };
    case "lte": return { clause: `${col} <= $${paramIdx}`, param: val };
    case "in": {
      const items = val.split(",").map((s) => s.trim()).filter(Boolean);
      return { clause: `${col} = ANY($${paramIdx})`, param: items };
    }
    case "not.in": {
      const items = val.split(",").map((s) => s.trim()).filter(Boolean);
      return { clause: `${col} <> ALL($${paramIdx})`, param: items };
    }
    case "like": return { clause: `${col} LIKE $${paramIdx}`, param: val };
    case "ilike": return { clause: `${col} ILIKE $${paramIdx}`, param: val };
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
      whereParams.push(filter.param);
      paramIdx++;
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