import { guardBook } from "@/lib/guard";
import { getBook } from "@/lib/books";
import { coverHtml, COVER_TEMPLATES } from "@/lib/covers";
import { coverInputOf } from "@/lib/export";

export const runtime = "nodejs";

/** 표지 미리보기 HTML (iframe에 축소해서 보여 준다). ?template=&color= 로 저장 전 미리보기 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  { const deny = await guardBook(req, (await ctx.params).id); if (deny) return deny; }
  const book = getBook((await ctx.params).id);
  if (!book) return new Response("Not found", { status: 404 });
  const sp = new URL(req.url).searchParams;
  const template = COVER_TEMPLATES[sp.get("template") ?? ""] ? sp.get("template")! : book.coverTemplate;
  const color = sp.get("color");
  const input = { ...coverInputOf(book), ...(color !== null ? { color: /^#[0-9a-fA-F]{6}$/.test(color) ? color : "" } : {}) };
  return new Response(coverHtml(template, input), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
