import fs from "node:fs";
import path from "node:path";
import { nodeModule } from "@/lib/paths";

export const runtime = "nodejs";

// 표지 미리보기(iframe)용 폰트를 node_modules에서 그대로 서빙한다 (오프라인에서도 동작)
const ROOTS: Record<string, string> = {
  pretendard: nodeModule("pretendard", "dist", "web", "static"),
  "noto-serif-kr": nodeModule("@fontsource", "noto-serif-kr"),
};
const TYPES: Record<string, string> = { ".css": "text/css", ".woff2": "font/woff2", ".woff": "font/woff" };

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const [root, ...rest] = (await ctx.params).path;
  const base = ROOTS[root];
  if (!base) return new Response("Not found", { status: 404 });
  const file = path.resolve(base, ...rest);
  const ext = path.extname(file);
  if (!file.startsWith(base) || !TYPES[ext] || !fs.existsSync(file)) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(file), {
    headers: { "Content-Type": TYPES[ext], "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
