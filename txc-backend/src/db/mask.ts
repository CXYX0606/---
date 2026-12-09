// db/mask.ts —— DTO 脱敏模块
// mask_phone（138****5678）、mask_sid、列级白名单脱敏、坐标脱敏到楼栋级

// 手机号脱敏：13800001111 -> 138****1111
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  if (phone.length < 7) return phone;
  return phone.slice(0, 3) + "****" + phone.slice(6);
}

// 学号脱敏：20210001 -> 20****01
export function maskSid(sid: string | null): string | null {
  if (!sid) return null;
  if (sid.length < 4) return sid;
  return sid.slice(0, 2) + "****" + sid.slice(-2);
}

// 坐标脱敏到楼栋级（保留前 6 位小数，模糊楼栋内精确位置）
export function maskLocation(location: string | null): string | null {
  if (!location) return null;
  // 如果是经纬度字符串 "lat,lng"，截断到 4 位小数（约 11 米精度，楼栋级）
  const coordMatch = /^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/.exec(location);
  if (coordMatch) {
    const lat = parseFloat(coordMatch[1]).toFixed(4);
    const lng = parseFloat(coordMatch[2]).toFixed(4);
    return `${lat},${lng}`;
  }
  return location;
}

// 列级脱敏：根据字段名和访问权限脱敏
export function maskFields(
  row: Record<string, unknown>,
  options: {
    isOwner: boolean;
    isAdmin: boolean;
    isTradeParty?: boolean;
  },
): Record<string, unknown> {
  const masked: Record<string, unknown> = { ...row };

  // 手机号：非本人/非管理员脱敏
  if (!options.isOwner && !options.isAdmin) {
    masked.phone = maskPhone(row.phone as string | null);
    masked.sid = maskSid(row.sid as string | null);
  }

  // 身份证信息：仅本人可读；管理员请走 /api/admin/realname-detail，普通 CRUD 不返回
  if (!options.isOwner) {
    masked.id_card_no = null;
    masked.id_card_type = null;
  }

  // 闲置商品联系方式：仅交易双方/管理员可读
  if (masked.contact !== undefined && !options.isTradeParty && !options.isAdmin && !options.isOwner) {
    masked.contact = null;
  }

  // 坐标脱敏
  if (masked.location) {
    masked.location = maskLocation(row.location as string | null);
  }

  return masked;
}

// snake_case → camelCase DTO 映射
export function toCamelCase(row: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const camelKey = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    result[camelKey] = value;
  }
  return result;
}

// camelCase → snake_case DTO 映射
export function toSnakeCase(row: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const snakeKey = key.replace(/([A-Z])/g, "_$1").toLowerCase();
    result[snakeKey] = value;
  }
  return result;
}