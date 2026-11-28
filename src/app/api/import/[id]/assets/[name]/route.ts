import fs from "node:fs";
import path from "node:path";
import { getImportJob, importDir } from "@/lib/import";
import { currentOwnerId } from "@/lib/auth";

export const runtime = "nodejs";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp" };

/** 가져오기 검토 화면의 그림 미리보기 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await ctx.params;
  if (!/^[\w-]+$/.test(id)) return new Response("Not found", { status: 404 });
  const owner = await currentOwnerId(req);
  const job = getImportJob(id);
  if (!job || owner === null || (job.ownerId && job.ownerId !== owner)) return new Response("Not found", { status: 404 });
  const dir = path.join(importDir(id), "assets");
  const file = path.resolve(dir, decodeURIComponent(name));
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(dir + path.sep) || !type || !fs.existsSync(file)) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(file), { headers: { "Content-Type": type, "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } });
}
