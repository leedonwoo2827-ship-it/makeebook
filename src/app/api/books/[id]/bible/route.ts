import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook } from "@/lib/books";
import { queueBible, queueInfo } from "@/lib/pipeline";

export const runtime = "nodejs";

/** 설정집을 AI로 (다시) 만든다 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = await guardBook(req, id, { ai: true }); if (deny) return deny; }
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  const q = queueInfo(id);
  if (q.running || q.pending.length) return bad("이미 작업이 진행 중입니다", 409);
  queueBible(id);
  return Response.json(bookPayload(id));
}
