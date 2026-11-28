import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook, replaceOutline, updateBook, type OutlineItem } from "@/lib/books";
import { LIMITS } from "@/lib/structure";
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
  if (!items || items.length < 1 || items.length > LIMITS.units) return bad(`장은 1~${LIMITS.units}개여야 합니다`);
  type In = { id?: unknown; title?: unknown; summary?: unknown; volume?: unknown; part?: unknown; sections?: unknown };
  const clean: OutlineItem[] = (items as In[])
    .map((c) => ({
      id: typeof c.id === "string" ? c.id : undefined,
      title: String(c.title ?? "").trim().slice(0, 120),
      summary: String(c.summary ?? "").trim().slice(0, 1000),
      volume: Math.max(1, Math.min(LIMITS.volumes, Math.round(Number(c.volume) || 1))),
      ...(typeof c.part === "string" ? { part: c.part.trim().slice(0, 80) } : {}),
      ...(Array.isArray(c.sections)
        ? {
            sections: (c.sections as { title?: unknown; plan?: unknown }[])
              .slice(0, 20)
              .map((x) => ({ title: String(x?.title ?? "").trim().slice(0, 120), plan: String(x?.plan ?? "").trim().slice(0, 600) }))
              .filter((x) => x.title),
          }
        : {}),
    }))
    .filter((c) => c.title);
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
