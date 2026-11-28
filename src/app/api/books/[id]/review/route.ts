import { guardBook, lockedDeny } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook } from "@/lib/books";
import { queueInfo, queueReview } from "@/lib/pipeline";

export const runtime = "nodejs";

/** AI 검토 제안 만들기. body: { stage: polish|proof|copyedit, idxs?: number[] } */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = (await guardBook(req, id, { ai: true })) ?? lockedDeny(id); if (deny) return deny; }
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  const body = await req.json().catch(() => ({}));
  const stage = body.stage;
  if (!["polish", "proof", "copyedit"].includes(stage)) return bad("검토 단계를 고르세요");
  const q = queueInfo(id);
  if (q.running || q.pending.length) return bad("이미 작업이 진행 중입니다", 409);
  const idxs = Array.isArray(body.idxs) ? body.idxs.map(Number).filter((n: number) => Number.isInteger(n)) : undefined;
  queueReview(id, stage, idxs?.length ? idxs : undefined);
  return Response.json(bookPayload(id));
}
