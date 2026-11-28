import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getChapter } from "@/lib/books";
import { chooseBranch, queueInfo } from "@/lib/pipeline";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string; idx: string }> };

/** 연재: 다음 화 전개 고르기. body: { pick: number } 또는 { custom: {title, plan} }, continue?: boolean */
export async function POST(req: Request, ctx: Ctx) {
  const { id, idx } = await ctx.params;
  { const deny = await guardBook(req, id, { ai: true }); if (deny) return deny; }
  const i = Number(idx);
  if (!getChapter(id, i)) return bad("화를 찾을 수 없습니다", 404);
  const q = queueInfo(id);
  if (q.running || q.pending.length) return bad("작업이 진행 중입니다. 끝난 뒤 고르세요", 409);
  const body = await req.json().catch(() => ({}));
  const pick =
    typeof body.pick === "number"
      ? body.pick
      : body.custom && typeof body.custom.title === "string" && body.custom.title.trim()
        ? { title: body.custom.title.trim().slice(0, 120), plan: String(body.custom.plan ?? "").trim().slice(0, 1000) }
        : null;
  if (pick === null) return bad("전개를 고르거나 직접 적어 주세요");
  if (!chooseBranch(id, i, pick, body.continue !== false)) return bad("고를 수 없는 전개입니다");
  return Response.json(bookPayload(id));
}
