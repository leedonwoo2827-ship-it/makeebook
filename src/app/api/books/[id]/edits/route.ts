import { guardBook, lockedDeny } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { applyEdit, getEdit, setEditStatus } from "@/lib/books";
import { queueInfo } from "@/lib/pipeline";

export const runtime = "nodejs";

/**
 * 제안 처리. body: { ids: string[], action: accept|reject|reopen, after?: string }
 * accept는 본문을 바꾼다 (제안 하나일 때 after를 주면 그 문구로).
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = await guardBook(req, id); if (deny) return deny; }
  const body = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === "string").slice(0, 500) : [];
  if (!ids.length) return bad("제안을 고르세요");
  const action = body.action;
  if (!["accept", "reject", "reopen"].includes(action)) return bad("처리 방법을 고르세요");
  if (action === "accept") {
    const deny = lockedDeny(id);
    if (deny) return deny;
    if (queueInfo(id).running) return bad("작업이 진행 중입니다. 끝난 뒤 적용하세요", 409);
  }
  let ok = 0;
  let stale = 0;
  for (const eid of ids) {
    const e = getEdit(eid);
    if (!e || e.bookId !== id) continue;
    if (action === "accept") {
      if (e.status !== "pending" && e.status !== "stale") continue;
      if (applyEdit(e, typeof body.after === "string" && ids.length === 1 ? body.after : undefined)) ok++;
      else stale++;
    } else {
      setEditStatus(eid, action === "reject" ? "rejected" : "pending");
      ok++;
    }
  }
  return Response.json({ ...bookPayload(id), result: { ok, stale } });
}
