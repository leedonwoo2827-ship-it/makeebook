import { spawn } from "node:child_process";
import { guardBook, lockedDeny } from "@/lib/guard";
import { HOSTED } from "@/lib/auth";
import { bad, bookPayload } from "@/lib/api";
import { getBook } from "@/lib/books";
import { reimportIntoBook } from "@/lib/import";
import { readWorkspaceChapters, syncWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";

/**
 * 워크스페이스 폴더. body: { action: "sync" | "open" | "pull", preview?: boolean }
 * - sync: 지금 다시 쓰기
 * - open: 이 PC의 파일 탐색기로 열기
 * - pull: 폴더의 장 md 파일을 원고로 다시 넣기 (preview면 바뀌는 것만 보여 줌)
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = await guardBook(req, id); if (deny) return deny; }
  if (HOSTED) return bad("워크스페이스 폴더는 로컬 버전에서만 씁니다", 403);
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  const body = await req.json().catch(() => ({}));
  if (body.action === "pull") {
    const deny = lockedDeny(id);
    if (deny) return deny;
    const files = readWorkspaceChapters(id);
    if (!files.length) return bad("워크스페이스 폴더에 장 md 파일이 없습니다");
    try {
      const result = await reimportIntoBook(id, files, { dryRun: !!body.preview });
      if (!body.preview) syncWorkspace(id, { force: true }); // 넣은 내용을 기준으로 동기화 기록을 새로 쓴다
      return Response.json({ ...bookPayload(id), reimport: result });
    } catch (e) {
      return bad((e as Error).message);
    }
  }
  const dir = syncWorkspace(id);
  if (!dir) return bad("워크스페이스를 만들 수 없습니다");
  if (body.action === "open") {
    const cmd = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
    spawn(cmd, [dir], { detached: true, stdio: "ignore" }).unref();
  }
  return Response.json(bookPayload(id));
}
