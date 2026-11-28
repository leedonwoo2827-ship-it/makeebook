import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { guardBook } from "@/lib/guard";
import { bad } from "@/lib/api";
import { getBook, getChapters, listEdits } from "@/lib/books";
import { bookDir } from "@/lib/paths";
import { bookStructure } from "@/lib/structure";

export const runtime = "nodejs";

const safe = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50) || "제목없음";
const STAGE: Record<string, string> = { polish: "다듬기", proof: "교정", shape: "모양 교정", copyedit: "교열" };

/**
 * 원고 내보내기 (zip): 장마다 "01-제목.md" + assets/ 그림 + 점검목록.md.
 * 밖에서 고친 뒤 집필 탭의 "원고 파일로 바꾸기"로 다시 넣는다.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = await guardBook(req, id); if (deny) return deny; }
  const book = getBook(id);
  if (!book) return bad("책을 찾을 수 없습니다", 404);
  const s = bookStructure(book);
  const chs = getChapters(id);
  const zip = new JSZip();
  const pad = chs.length >= 100 ? 3 : 2;
  const used = new Set<string>();
  for (const c of chs) {
    const meta = [c.part ? `part: ${c.part}` : "", s.volumes > 1 ? `volume: ${c.volume}` : "", c.role !== "body" ? `role: ${c.role}` : ""].filter(Boolean);
    const head = meta.length ? `---\n${meta.join("\n")}\n---\n` : "";
    zip.file(`${String(c.idx + 1).padStart(pad, "0")}-${safe(c.title)}.md`, `${head}# ${c.title}\n\n${c.contentMd}\n`);
    for (const m of c.contentMd.matchAll(/\]\(assets\/([^)\s]+)\)/g)) used.add(decodeURIComponent(m[1]));
  }
  const dir = path.resolve(bookDir(id), "assets");
  for (const name of used) {
    const f = path.resolve(dir, name);
    if (path.dirname(f) === dir && fs.existsSync(f)) zip.file(`assets/${name}`, fs.readFileSync(f));
  }
  const pending = listEdits(id).filter((e) => e.status === "pending" || e.status === "stale");
  if (pending.length) {
    const byCh = new Map(chs.map((c) => [c.id, c]));
    const lines = pending.map((e) => {
      const c = byCh.get(e.chapterId);
      const where = c ? `${c.idx + 1}${s.unitName} ${c.title}` : "";
      const after = e.after != null ? `\n  - 수정: ${e.after.replace(/\n/g, " ").slice(0, 200)}` : "";
      return `- [${STAGE[e.stage] ?? e.stage} · ${e.kind}] ${where}\n  - 기존: ${e.before.replace(/\n/g, " ").slice(0, 200)}${after}\n  - ${e.note}`;
    });
    zip.file(
      "점검목록.md",
      `# 점검 목록 — ${book.title}\n\n남은 지적 ${pending.length}건. 고친 뒤 md 파일들(그림은 assets 폴더째)을 zip으로 묶어 "원고 파일로 바꾸기"로 넣으세요. 이 파일은 넣지 않아도 됩니다.\n\n${lines.join("\n")}\n`,
    );
  }
  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  const name = `${safe(book.title || "원고")}-원고.zip`;
  const star = "UTF-8" + "''" + encodeURIComponent(name);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="manuscript.zip"; filename*=${star}`,
    },
  });
}
