import fs from "node:fs";
import path from "node:path";
import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook, getChapters, replacePendingEdits } from "@/lib/books";
import { checkBook } from "@/lib/check/shape";
import { bookDir } from "@/lib/paths";

export const runtime = "nodejs";

/** 모양 교정 점검 (규칙 기반, AI 없음) */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = await guardBook(req, id); if (deny) return deny; }
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  const dir = path.join(bookDir(id), "assets");
  const names = new Set(fs.existsSync(dir) ? fs.readdirSync(dir) : []);
  const chs = getChapters(id);
  const res = checkBook(chs, names);
  let total = 0;
  for (const c of chs) {
    const issues = res.get(c.idx) ?? [];
    total += issues.length;
    replacePendingEdits(id, c.id, "shape", issues);
  }
  return Response.json({ ...bookPayload(id), result: { total } });
}
