/** 아주 단순한 메모리 기반 시도 제한 (로그인·가입 무차별 대입 방지) */
const g = globalThis as unknown as { __mkRate?: Map<string, { n: number; reset: number }> };
const hits = (g.__mkRate ??= new Map());

export function tooMany(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    return false;
  }
  h.n++;
  return h.n > limit;
}

export function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}
