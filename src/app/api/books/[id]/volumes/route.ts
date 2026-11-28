import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook, getChapters } from "@/lib/books";
import { queueInfo, queueVolumeOutline } from "@/lib/pipeline";
import { bookStructure } from "@/lib/structure";

export const runtime = "nodejs";

/** 연재: 다음 권의 화 목록 만들기 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = await guardBook(req, id, { ai: true }); if (deny) return deny; }
  const book = getBook(id);
  if (!book) return bad("책을 찾을 수 없습니다", 404);
  const q = queueInfo(id);
  if (q.running || q.pending.length) return bad("이미 작업이 진행 중입니다", 409);
  const s = bookStructure(book);
  const next = Math.max(0, ...getChapters(id).map((c) => c.volume)) + 1;
  if (next > s.volumes) return bad(`이미 ${s.volumes}권까지 목차가 있습니다. 권 수를 늘리려면 구조를 바꾸세요`);
  queueVolumeOutline(id, next);
  return Response.json(bookPayload(id));
}
