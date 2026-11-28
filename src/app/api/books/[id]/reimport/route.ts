import { guardBook } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { canAccessBook } from "@/lib/auth";
import { getBook } from "@/lib/books";
import { IMPORT_LIMITS, reimportIntoBook, type InputFile } from "@/lib/import";

export const runtime = "nodejs";
export const maxDuration = 300;

/** 외부에서 써 온 장 원고 파일로 본문을 바꾼다 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  { const deny = await guardBook(req, (await ctx.params).id); if (deny) return deny; }
  const id = (await ctx.params).id;
  if (!(await canAccessBook(req, getBook(id)))) return bad("책을 찾을 수 없습니다", 404);
  const form = await req.formData().catch(() => null);
  if (!form) return bad("업로드 형식이 올바르지 않습니다");
  const files: InputFile[] = [];
  for (const v of form.getAll("files")) {
    if (typeof v === "string") continue;
    if (v.size > IMPORT_LIMITS.maxFileBytes) return bad(`${v.name}: 파일이 너무 큽니다`);
    files.push({ name: v.name, data: Buffer.from(await v.arrayBuffer()) });
  }
  if (!files.length) return bad("파일을 선택하세요");
  try {
    const result = await reimportIntoBook(id, files);
    return Response.json({ ...bookPayload(id), reimport: result });
  } catch (e) {
    return bad((e as Error).message);
  }
}
