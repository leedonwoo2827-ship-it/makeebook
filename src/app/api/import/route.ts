import { bad } from "@/lib/api";
import { IMPORT_LIMITS, startImport, type InputFile } from "@/lib/import";
import type { SplitMode } from "@/lib/import/split";
import { currentOwnerId } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 300;

/** 원고 파일 업로드 → 분석 시작 (결과는 GET /api/import/[id]로 확인) */
export async function POST(req: Request) {
  const owner = await currentOwnerId(req);
  if (owner === null) return bad("로그인이 필요합니다", 401);
  const form = await req.formData().catch(() => null);
  if (!form) return bad("업로드 형식이 올바르지 않습니다");
  const files: InputFile[] = [];
  let total = 0;
  for (const v of form.getAll("files")) {
    if (typeof v === "string") continue;
    if (v.size > IMPORT_LIMITS.maxFileBytes) return bad(`${v.name}: 파일이 너무 큽니다 (최대 ${IMPORT_LIMITS.maxFileBytes / 1024 / 1024}MB)`);
    total += v.size;
    if (total > IMPORT_LIMITS.maxTotalBytes) return bad("한 번에 올릴 수 있는 용량을 넘었습니다");
    // 폴더째 올린 경우 상대 경로(webkitRelativePath)를 이름으로 쓴다
    const rel = form.get(`path:${v.name}`);
    files.push({ name: (typeof rel === "string" && rel) || v.name, data: Buffer.from(await v.arrayBuffer()) });
  }
  if (!files.length) return bad("파일을 선택하세요");
  const split = String(form.get("split") ?? "auto") as SplitMode;
  const id = startImport(files, { split: ["auto", "h1", "h2", "file"].includes(split) ? split : "auto", ownerId: owner });
  return Response.json({ id });
}
