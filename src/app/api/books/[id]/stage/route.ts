import { guardBook, lockedDeny } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook, restoreSnapshot, takeSnapshot, updateBook } from "@/lib/books";
import { queueInfo } from "@/lib/pipeline";
import { STAGES, type Stage } from "@/lib/structure";

export const runtime = "nodejs";

const SNAP_LABEL: Partial<Record<Stage, string>> = { proof: "탈고", locked: "원고 확정" };

/**
 * 원고 단계 바꾸기. body: { to: '' | proof | shape | copyedit | locked }
 * 또는 동결본으로 되돌리기: { restore: snapshotId }
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = await guardBook(req, id); if (deny) return deny; }
  const book = getBook(id);
  if (!book) return bad("책을 찾을 수 없습니다", 404);
  const q = queueInfo(id);
  if (q.running || q.pending.length) return bad("작업이 진행 중입니다. 끝난 뒤 하세요", 409);
  const body = await req.json().catch(() => ({}));
  if (typeof body.restore === "string") {
    const deny = lockedDeny(id);
    if (deny) return deny;
    if (!restoreSnapshot(id, body.restore)) return bad("되돌릴 동결본을 찾지 못했습니다");
    return Response.json(bookPayload(id));
  }
  const to = body.to as Stage;
  if (!STAGES.includes(to)) return bad("없는 단계입니다");
  const forward = STAGES.indexOf(to) > STAGES.indexOf((book.stage || "") as Stage);
  const label = SNAP_LABEL[to];
  if (forward && label) takeSnapshot(id, label);
  updateBook(id, { stage: to });
  return Response.json(bookPayload(id));
}
