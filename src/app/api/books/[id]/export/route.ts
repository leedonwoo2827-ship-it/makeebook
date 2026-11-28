import { bad, bookPayload } from "@/lib/api";
import { getBook } from "@/lib/books";
import { exportBook } from "@/lib/export";

export const runtime = "nodejs";
export const maxDuration = 300;

const g = globalThis as unknown as { __makeebookExporting?: Set<string> };
const exporting = (g.__makeebookExporting ??= new Set());

/** EPUB·PDF·표지·메타데이터 생성 + EPUBCheck + 스토어 패키지 zip */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  if (exporting.has(id)) return bad("이미 내보내는 중입니다", 409);
  exporting.add(id);
  try {
    await exportBook(id);
    return Response.json(bookPayload(id));
  } catch (e) {
    console.error("[export]", e);
    return bad(`내보내기 실패: ${(e as Error).message}`, 500);
  } finally {
    exporting.delete(id);
  }
}
