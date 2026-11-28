import { bad } from "@/lib/api";
import { confirmImport, getImportJob, type ConfirmInput } from "@/lib/import";
import { currentOwnerId } from "@/lib/auth";

export const runtime = "nodejs";

/** 검토한 장 목록으로 책을 만든다 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  const owner = await currentOwnerId(req);
  const job = getImportJob(id);
  if (!job || job.status !== "done" || owner === null || (job.ownerId && job.ownerId !== owner)) return bad("가져오기 작업을 찾을 수 없습니다", 404);
  const body = (await req.json().catch(() => null)) as ConfirmInput | null;
  if (!body || !Array.isArray(body.chapters)) return bad("요청 형식이 올바르지 않습니다");
  if (!["practical", "exam", "essay", "story"].includes(body.type)) body.type = "practical";
  try {
    const bookId = confirmImport(id, { ...body, title: String(body.title ?? "").trim() || "제목 없음", ownerId: owner });
    return Response.json({ bookId });
  } catch (e) {
    return bad((e as Error).message);
  }
}
