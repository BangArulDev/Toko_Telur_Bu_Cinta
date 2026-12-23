type Bucket = { count: number; resetAtMs: number };

const MAX_KEYS = 5000;
const buckets = new Map<string, Bucket>();

/**
 * Pembatas sederhana per instance server. Cukup untuk memperlambat percobaan
 * beruntun, bukan jaminan mutlak bila aplikasi berjalan di banyak instance.
 */
export function isRateLimited(
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now(),
): boolean {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAtMs <= nowMs) {
    if (buckets.size >= MAX_KEYS) buckets.clear();
    buckets.set(key, { count: 1, resetAtMs: nowMs + windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
  );
}
