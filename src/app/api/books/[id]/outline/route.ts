import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook, replaceOutline, updateBook } from "@/lib/books";
import { queueInfo, queueOutline } from "@/lib/pipeline";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

/** 목차 편집 저장 */
export async function PUT(req: Request, ctx: Ctx) {
  { const deny = await guardBook(req, (await ctx.params).id); if (deny) return deny; }
  const id = (await ctx.params).id;
  const book = getBook(id);
  if (!book) return bad("책을 찾을 수 없습니다", 404);
  if (queueInfo(id).running) return bad("생성 중에는 목차를 바꿀 수 없습니다", 409);
  const body = await req.json().catch(() => null);
  const items = Array.isArray(body?.chapters) ? body.chapters : null;
  if (!items || items.length < 1 || items.length > 30) return bad("장은 1~30개여야 합니다");
  const clean = items
    .map((c: { title?: unknown; summary?: unknown }) => ({
      title: String(c.title ?? "").trim().slice(0, 120),
      summary: String(c.summary ?? "").trim().slice(0, 600),
    }))
    .filter((c: { title: string }) => c.title);
  if (!clean.length) return bad("장 제목을 입력하세요");
  replaceOutline(id, clean);
  const patch: Record<string, string> = {};
  if (typeof body.title === "string") patch.title = body.title.trim().slice(0, 120);
  if (typeof body.subtitle === "string") patch.subtitle = body.subtitle.trim().slice(0, 200);
  if (book.status === "error" || book.status === "draft") patch.status = "outline_ready";
  updateBook(id, patch);
  return Response.json(bookPayload(id));
}

/** 목차 다시 만들기 */
export async function POST(req: Request, ctx: Ctx) {
  { const deny = await guardBook(req, (await ctx.params).id, { ai: true }); if (deny) return deny; }
  const id = (await ctx.params).id;
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  const q = queueInfo(id);
  if (q.running || q.pending.length) return bad("이미 작업이 진행 중입니다", 409);
  queueOutline(id);
  return Response.json(bookPayload(id));
}
