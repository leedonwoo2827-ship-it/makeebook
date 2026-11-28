import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getChapter, updateChapter } from "@/lib/books";
import { queueInfo, queueRewriteChapter } from "@/lib/pipeline";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string; idx: string }> };

/** 장 본문 직접 수정 */
export async function PATCH(req: Request, ctx: Ctx) {
  { const deny = await guardBook(req, (await ctx.params).id); if (deny) return deny; }
  const { id, idx } = await ctx.params;
  const i = Number(idx);
  const ch = getChapter(id, i);
  if (!ch) return bad("장을 찾을 수 없습니다", 404);
  if (ch.status === "writing") return bad("이 장은 지금 생성 중입니다", 409);
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, string> = {};
  if (typeof body.contentMd === "string") {
    patch.contentMd = body.contentMd;
    patch.status = body.contentMd.trim() ? "done" : "pending";
  }
  if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 120);
  updateChapter(id, i, patch);
  return Response.json(bookPayload(id));
}

/** 장 다시 쓰기 */
export async function POST(req: Request, ctx: Ctx) {
  { const deny = await guardBook(req, (await ctx.params).id, { ai: true }); if (deny) return deny; }
  const { id, idx } = await ctx.params;
  const i = Number(idx);
  if (!getChapter(id, i)) return bad("장을 찾을 수 없습니다", 404);
  if (queueInfo(id).pending.length > 5) return bad("대기 중인 작업이 너무 많습니다", 409);
  queueRewriteChapter(id, i);
  return Response.json(bookPayload(id));
}
