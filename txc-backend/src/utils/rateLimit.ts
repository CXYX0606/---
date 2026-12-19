// utils/rateLimit.ts —— 进程内滑动窗口频控（按用户/接口维度）
// 说明：计数保存在单实例内存中，多实例部署时各实例独立计数；
// 这里只用于挡住单个用户对 DeepSeek 的恶意/误触高频调用，不追求跨实例精确。

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
  remaining: number;
}

const buckets = new Map<string, number[]>();
const MAX_KEYS = 5000;

export function hitRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  const hits = (buckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (hits.length >= limit) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000));
    buckets.set(key, hits);
    return { ok: false, retryAfterSec, remaining: 0 };
  }
  hits.push(now);
  buckets.set(key, hits);

  // 简单清理：key 过多时删掉窗口外已过期的桶，避免长期运行内存膨胀
  if (buckets.size > MAX_KEYS) {
    for (const [bucketKey, timestamps] of buckets) {
      if (timestamps.length === 0 || now - timestamps[timestamps.length - 1] >= windowMs) {
        buckets.delete(bucketKey);
      }
    }
  }
  return { ok: true, retryAfterSec: 0, remaining: limit - hits.length };
}
