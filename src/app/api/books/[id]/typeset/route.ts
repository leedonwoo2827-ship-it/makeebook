import { guardBook } from "@/lib/guard";
import { getBook, getChapters } from "@/lib/books";
import { HOSTED } from "@/lib/auth";
import { parseLayout, sanitizeLayout } from "@/lib/typeset/layout";
import { buildPagedDoc } from "@/lib/typeset/paged";

export const runtime = "nodejs";

/**
 * 조판 미리보기 HTML (iframe). Paged.js가 브라우저에서 쪽을 나눈다.
 * ?layout=<JSON> 저장 전 설정으로 보기 · ?ch=0,1 일부 장만 · ?target=print|ebook
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  { const deny = await guardBook(req, (await ctx.params).id); if (deny) return deny; }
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
  let only = ch && ch !== "all" ? ch.split(",").map(Number).filter((n) => Number.isInteger(n)) : undefined;
  const chapters = getChapters(id);
  // 호스팅 무료 미리보기: 이용권을 쓰기 전에는 앞 2개 장만 보내고 8쪽 이후는 흐리게 (본문 전체가 브라우저로 가지 않게)
  const locked = HOSTED && book.unlocked !== 1;
  if (locked) {
    const free = chapters.slice(0, 2).map((c) => c.idx);
    only = (only ?? free).filter((n) => free.includes(n));
    if (!only.length) only = free;
  }
  const { html } = buildPagedDoc({
    book,
    chapters,
    layout,
    target: q.get("target") === "ebook" ? "ebook" : "print",
    mode: "web",
    baseHref: `/api/books/${id}/`,
    only,
    screen: true,
    blurAfter: locked ? 8 : undefined,
  });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
