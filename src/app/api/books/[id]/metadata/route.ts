import { bad, bookPayload } from "@/lib/api";
import { getBook, updateBook } from "@/lib/books";
import { queueMetadata } from "@/lib/pipeline";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

/** 스토어 소개글 직접 수정 */
export async function PUT(req: Request, ctx: Ctx) {
  const id = (await ctx.params).id;
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  const m = await req.json().catch(() => null);
  if (!m || typeof m !== "object") return bad("형식이 잘못되었습니다");
  const clean = {
    description_short: String(m.description_short ?? ""),
    description_long: String(m.description_long ?? ""),
    author_bio: String(m.author_bio ?? ""),
    keywords: Array.isArray(m.keywords) ? m.keywords.map(String).filter(Boolean) : String(m.keywords ?? "").split(",").map((s: string) => s.trim()).filter(Boolean),
    category: String(m.category ?? ""),
    target_reader: String(m.target_reader ?? ""),
    price_krw: Math.max(0, Math.round(Number(m.price_krw) || 0)),
  };
  updateBook(id, { metadataJson: JSON.stringify(clean) });
  return Response.json(bookPayload(id));
}

/** 스토어 소개글 다시 생성 */
export async function POST(_req: Request, ctx: Ctx) {
  const id = (await ctx.params).id;
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  queueMetadata(id);
  return Response.json(bookPayload(id));
}
