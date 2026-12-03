// middlewares/gray.ts —— 灰度分流中间件
// 读取 feature_flags.gray_ratio，hash(user_id) % 100 < gray_ratio 走腾讯云

import { query } from "../db/pool.js";
import { loadConfig } from "../config/loader.js";

// 简单哈希函数（用于用户分流）
function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

// 查询灰度比例
async function getGrayRatio(): Promise<number> {
  try {
    const result = await query<{ value: { ratio?: number } }>(
      "SELECT value FROM feature_flags WHERE key = 'gray_ratio'",
    );
    if (result.rows.length === 0) return loadConfig().grayRatio;
    const ratio = result.rows[0].value?.ratio;
    return typeof ratio === "number" ? Math.min(100, Math.max(0, ratio)) : loadConfig().grayRatio;
  } catch {
    return loadConfig().grayRatio;
  }
}

// 判断用户是否走腾讯云
export async function shouldUseTxc(userId: string | null, ip: string): Promise<boolean> {
  const ratio = await getGrayRatio();
  if (ratio === 0) return false;
  if (ratio === 100) return true;
  // 已登录用户按 user_id 哈希，未登录按 IP 哈希
  const key = userId ?? ip;
  return hashString(key) % 100 < ratio;
}