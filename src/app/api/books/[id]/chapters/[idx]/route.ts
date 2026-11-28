import { guardBook, lockedDeny } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getChapter, parseSections, setChapterContent, updateChapter } from "@/lib/books";
import { queueInfo, queueRewriteChapter, queueRewriteSection } from "@/lib/pipeline";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string; idx: string }> };

/** 장 본문·제목·계획 직접 수정 (절 데이터도 맞춘다) */
export async function PATCH(req: Request, ctx: Ctx) {
  const { id, idx } = await ctx.params;
  { const deny = (await guardBook(req, id)) ?? lockedDeny(id); if (deny) return deny; }
  const i = Number(idx);
  const ch = getChapter(id, i);
  if (!ch) return bad("장을 찾을 수 없습니다", 404);
  if (ch.status === "writing") return bad("이 장은 지금 생성 중입니다", 409);
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, string> = {};
  if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 120);
  if (typeof body.summary === "string") patch.summary = body.summary.trim().slice(0, 1000);
  if (typeof body.contentMd === "string") setChapterContent(id, i, body.contentMd, patch);
  else if (Object.keys(patch).length) updateChapter(id, i, patch);
  return Response.json(bookPayload(id));
}

/** 장(또는 절 하나) 다시 쓰기. body: { instruction?, section? } */
export async function POST(req: Request, ctx: Ctx) {
  const { id, idx } = await ctx.params;
  { const deny = (await guardBook(req, id, { ai: true })) ?? lockedDeny(id); if (deny) return deny; }
  const i = Number(idx);
  const ch = getChapter(id, i);
  if (!ch) return bad("장을 찾을 수 없습니다", 404);
  if (queueInfo(id).pending.length > 5) return bad("대기 중인 작업이 너무 많습니다", 409);
  const body = await req.json().catch(() => ({}));
  const instruction = typeof body.instruction === "string" ? body.instruction.trim().slice(0, 1000) : "";
  if (typeof body.section === "number") {
    if (!parseSections(ch.sectionsJson)[body.section]) return bad("절을 찾을 수 없습니다", 404);
    queueRewriteSection(id, i, body.section, instruction);
  } else queueRewriteChapter(id, i, instruction);
  return Response.json(bookPayload(id));
}
