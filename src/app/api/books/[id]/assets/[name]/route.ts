import { guardBook } from "@/lib/guard";
import fs from "node:fs";
import path from "node:path";
import { getBook } from "@/lib/books";
import { DATA_DIR } from "@/lib/paths";

export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp",
};

/** 원고 그림 (미리보기용) */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; name: string }> }) {
  { const deny = await guardBook(req, (await ctx.params).id); if (deny) return deny; }
  const { id, name } = await ctx.params;
  if (!getBook(id)) return new Response("Not found", { status: 404 });
  const dir = path.join(DATA_DIR, "books", id, "assets");
  const file = path.resolve(dir, decodeURIComponent(name));
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(dir + path.sep) || !type || !fs.existsSync(file)) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(file), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, max-age=3600",
      // SVG 안의 스크립트가 실행되지 않게
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
