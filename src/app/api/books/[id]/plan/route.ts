import { guardBook, lockedDeny } from "@/lib/guard";
import { bad, bookPayload } from "@/lib/api";
import { getBook, getChapters, replaceOutline, updateBook, type OutlineItem } from "@/lib/books";
import { queueInfo } from "@/lib/pipeline";
import { parsePlanMd } from "@/lib/outlineMd";
import { parseSections } from "@/lib/sections";
import { LIMITS, bookStructure, parseVolumes } from "@/lib/structure";
import { readWorkspacePlan, syncWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";

/**
 * 구성안(설정집·권 줄기·목차) 받아들이기.
 * body: { md } 또는 { source: "workspace" }, preview?: boolean
 * 장 번호가 같으면 같은 장으로 보고 본문·절 본문을 유지한다.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  { const deny = (await guardBook(req, id)) ?? lockedDeny(id); if (deny) return deny; }
  const book = getBook(id);
  if (!book) return bad("책을 찾을 수 없습니다", 404);
  if (queueInfo(id).running) return bad("작업이 진행 중입니다. 끝난 뒤 하세요", 409);
  const body = await req.json().catch(() => ({}));
  const md = body.source === "workspace" ? readWorkspacePlan(id) : typeof body.md === "string" ? body.md : null;
  if (!md?.trim()) return bad(body.source === "workspace" ? "워크스페이스에 00-설정집.md·00-목차.md가 없습니다" : "구성안을 붙여 넣으세요");
  const doc = parsePlanMd(md.slice(0, 400_000));
  if (doc.bible === null && !doc.hasToc) return bad('"=== 설정집 ===" 또는 "=== 목차 ===" 줄을 찾지 못했습니다. 복사한 형식 그대로 고쳐 주세요');
  if (doc.hasToc && !doc.chapters.length) return bad('목차에 "### 1. 장 제목" 형식의 장이 없습니다');
  if (doc.chapters.length > LIMITS.units) return bad(`장은 ${LIMITS.units}개까지입니다`);

  const chs = getChapters(id);
  const s = bookStructure(book);
  // 번호 순으로 정렬, 같은 번호가 두 번이면 뒤의 것을 버린다
  const seen = new Set<number>();
  const items = doc.chapters
    .sort((a, b) => a.no - b.no)
    .filter((c) => (seen.has(c.no) ? false : (seen.add(c.no), true)));

  const renamed: { no: number; from: string; to: string }[] = [];
  const added: { no: number; title: string }[] = [];
  const removed: { no: number; title: string; chars: number }[] = [];
  let planChanged = 0;
  if (doc.hasToc) {
    for (const c of items) {
      const old = chs[c.no - 1];
      if (!old) added.push({ no: c.no, title: c.title });
      else {
        if (old.title !== c.title) renamed.push({ no: c.no, from: old.title, to: c.title });
        const oldSecs = parseSections(old.sectionsJson).map((x) => `${x.title}:${x.plan}`).join("|");
        if (old.summary !== c.summary || oldSecs !== c.sections.map((x) => `${x.title}:${x.plan}`).join("|") || old.volume !== c.volume) planChanged++;
      }
    }
    for (const old of chs) if (!seen.has(old.idx + 1)) removed.push({ no: old.idx + 1, title: old.title, chars: old.contentMd.length });
  }
  const volumes = doc.volumes.length ? doc.volumes : null;
  const summary = {
    title: doc.title && doc.title !== book.title ? doc.title : null,
    subtitle: doc.subtitle !== book.subtitle ? doc.subtitle : null,
    bibleChanged: doc.bible !== null && doc.bible.trim() !== book.bibleMd.trim(),
    volumesChanged: !!volumes && JSON.stringify(volumes) !== JSON.stringify(parseVolumes(book.volumesJson)),
    chapters: doc.hasToc ? items.length : chs.length,
    renamed,
    added,
    removed,
    planChanged,
  };
  if (body.preview) return Response.json({ ...bookPayload(id), plan: summary });

  if (doc.hasToc) {
    const out: OutlineItem[] = items.map((c) => {
      const old = chs[c.no - 1];
      return {
        id: old?.id,
        title: c.title.slice(0, 120),
        summary: c.summary.slice(0, 1000),
        volume: Math.max(1, Math.min(s.volumes, c.volume)),
        sections: c.sections.slice(0, 20).map((x) => ({ title: x.title.slice(0, 120), plan: x.plan.slice(0, 600) })),
      };
    });
    replaceOutline(id, out);
  }
  const patch: Parameters<typeof updateBook>[1] = {};
  if (doc.title) patch.title = doc.title.slice(0, 120);
  patch.subtitle = doc.subtitle.slice(0, 200);
  if (doc.bible !== null) patch.bibleMd = doc.bible.slice(0, 40_000);
  if (volumes) patch.volumesJson = JSON.stringify(volumes.slice(0, LIMITS.volumes));
  if (book.status === "draft" || book.status === "error") patch.status = "outline_ready";
  updateBook(id, patch);
  syncWorkspace(id, { force: true });
  return Response.json({ ...bookPayload(id), plan: summary });
}
