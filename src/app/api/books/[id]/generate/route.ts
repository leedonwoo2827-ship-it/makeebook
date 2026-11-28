import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook, getChapters } from "@/lib/books";
import { queueInfo, queueWriteAll } from "@/lib/pipeline";

export const runtime = "nodejs";

/** 아직 안 쓴 장을 모두 쓰기 시작 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  { const deny = await guardBook(req, (await ctx.params).id, { ai: true }); if (deny) return deny; }
  const id = (await ctx.params).id;
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  if (!getChapters(id).length) return bad("먼저 목차를 만드세요");
  const q = queueInfo(id);
  if (q.running || q.pending.length) return bad("이미 작업이 진행 중입니다", 409);
  queueWriteAll(id);
  return Response.json(bookPayload(id));
}
