import { guardBook, lockedDeny } from "@/lib/guard";
import { HOSTED } from "@/lib/auth";
import { bad, bookPayload } from "@/lib/api";
import { getBook } from "@/lib/books";
import { codexImageStatus } from "@/lib/image/codex";
import { queueIllustrate, queueInfo, queueRedrawFigure, removeFigureNow, setFigureCaption } from "@/lib/pipeline";

export const runtime = "nodejs";

/**
 * AI 그림 (Codex 로그인).
 * body.action:
 *   illustrate { idxs?, count?, force? }  — 장에 그림 넣기
 *   redraw     { name, prompt?, caption? } — 다시 그리기
 *   caption    { name, caption }           — 캡션만 바꾸기
 *   remove     { name }                    — 빼기
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = (await guardBook(req, id)) ?? lockedDeny(id); if (deny) return deny; }
  if (HOSTED) return bad("호스팅에서는 그림 생성을 쓰지 않습니다", 403);
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" && /^fig-[\w-]+\.(jpg|png)$/.test(body.name) ? body.name : null;
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : undefined);

  if (body.action === "remove" || body.action === "caption") {
    if (!name) return bad("그림을 고르세요");
    const ok = body.action === "remove" ? removeFigureNow(id, name) : setFigureCaption(id, name, str(body.caption, 60) ?? "");
    if (!ok) return bad("본문에서 그 그림을 찾지 못했습니다");
    return Response.json(bookPayload(id));
  }

  const st = codexImageStatus();
  if (!st.ok) return bad(`그림을 그릴 수 없습니다: ${st.detail}`);
  if (queueInfo(id).pending.length > 5) return bad("대기 중인 작업이 너무 많습니다", 409);
  if (body.action === "redraw") {
    if (!name) return bad("그림을 고르세요");
    queueRedrawFigure(id, name, str(body.prompt, 1500), str(body.caption, 60));
  } else if (body.action === "illustrate") {
    const idxs = Array.isArray(body.idxs) ? body.idxs.map(Number).filter((n: number) => Number.isInteger(n)) : undefined;
    queueIllustrate(id, { idxs: idxs?.length ? idxs : undefined, count: Number(body.count) || undefined, force: !!body.force });
  } else return bad("할 일을 고르세요");
  return Response.json(bookPayload(id));
}
