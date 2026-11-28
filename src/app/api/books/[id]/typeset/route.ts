import { getBook, getChapters } from "@/lib/books";
import { parseLayout, sanitizeLayout } from "@/lib/typeset/layout";
import { buildPagedDoc } from "@/lib/typeset/paged";

export const runtime = "nodejs";

/**
 * 조판 미리보기 HTML (iframe). Paged.js가 브라우저에서 쪽을 나눈다.
 * ?layout=<JSON> 저장 전 설정으로 보기 · ?ch=0,1 일부 장만 · ?target=print|ebook
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  const book = getBook(id);
  if (!book) return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  let layout = parseLayout(book.layoutJson, book.type);
  const raw = q.get("layout");
  if (raw) {
    try {
      layout = sanitizeLayout(JSON.parse(raw), book.type);
    } catch {
      /* 잘못된 값이면 저장된 설정 */
    }
  }
  const ch = q.get("ch");
  const only = ch && ch !== "all" ? ch.split(",").map(Number).filter((n) => Number.isInteger(n)) : undefined;
  const { html } = buildPagedDoc({
    book,
    chapters: getChapters(id),
    layout,
    target: q.get("target") === "ebook" ? "ebook" : "print",
    mode: "web",
    baseHref: `/api/books/${id}/`,
    only,
    screen: true,
  });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
