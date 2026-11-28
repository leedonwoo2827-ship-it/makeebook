import { and, asc, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "./db";
import type { Book, Chapter, Edit, Job, Snapshot } from "./db/schema";
import { syncSectionsFromMd, parseSections as parseSectionsView, assembleSections } from "./sections";

const { books, chapters, jobs, edits, snapshots } = schema;

/** 워크스페이스 폴더를 잠시 뒤 다시 쓴다 (workspace.ts가 books.ts를 불러오므로 늦게 불러온다) */
function touch(bookId: string) {
  void import("./workspace").then((m) => m.scheduleWorkspace(bookId)).catch(() => undefined);
}

export function now() {
  return Date.now();
}

export function listBooks(): Book[] {
  return db.select().from(books).orderBy(desc(books.updatedAt)).all();
}

export function getBook(id: string): Book | undefined {
  return db.select().from(books).where(eq(books.id, id)).get();
}

export function getChapters(bookId: string): Chapter[] {
  return db.select().from(chapters).where(eq(chapters.bookId, bookId)).orderBy(asc(chapters.idx)).all();
}

export function getChapter(bookId: string, idx: number): Chapter | undefined {
  return db.select().from(chapters).where(and(eq(chapters.bookId, bookId), eq(chapters.idx, idx))).get();
}

export function getJobs(bookId: string): Job[] {
  return db.select().from(jobs).where(eq(jobs.bookId, bookId)).orderBy(asc(jobs.startedAt)).all();
}

export type NewBookInput = Pick<
  Book,
  "type" | "topic" | "audience" | "tone" | "notes" | "chapterCount" | "chapterLength" | "provider" | "model" | "author" | "publisher" | "coverTemplate"
> & { sectionCount?: number; structureJson?: string };

export function createBook(input: NewBookInput): Book {
  const t = now();
  const row = {
    id: nanoid(10),
    ...input,
    status: "draft",
    createdAt: t,
    updatedAt: t,
  };
  db.insert(books).values(row).run();
  return getBook(row.id)!;
}

export function updateBook(id: string, patch: Partial<Omit<Book, "id" | "createdAt">>) {
  db.update(books).set({ ...patch, updatedAt: now() }).where(eq(books.id, id)).run();
  touch(id);
}

export function deleteBook(id: string) {
  db.delete(edits).where(eq(edits.bookId, id)).run();
  db.delete(snapshots).where(eq(snapshots.bookId, id)).run();
  db.delete(chapters).where(eq(chapters.bookId, id)).run();
  db.delete(jobs).where(eq(jobs.bookId, id)).run();
  db.delete(books).where(eq(books.id, id)).run();
}

export interface SectionPlan {
  title: string;
  plan: string;
  md?: string;
  recap?: string;
  status?: "pending" | "done" | "error";
}

export function parseSections(json: string): SectionPlan[] {
  return parseSectionsView(json);
}

export interface OutlineItem {
  /** 기존 장 id (목차 편집 저장 시). 같은 장이면 순서·제목이 바뀌어도 본문·절 계획을 유지한다 */
  id?: string;
  title: string;
  summary: string;
  sections?: { title: string; plan: string }[];
  part?: string;
  role?: string;
  volume?: number;
}

/** 목차를 통째로 교체한다 (목차 편집 저장·새로 만들기). */
export function replaceOutline(bookId: string, items: OutlineItem[]) {
  const existing = getChapters(bookId);
  const byId = new Map(existing.map((c) => [c.id, c]));
  db.transaction((tx) => {
    tx.delete(chapters).where(eq(chapters.bookId, bookId)).run();
    items.forEach((it, idx) => {
      // id가 있으면 그 장, 없으면(새로 만든 목차) 같은 위치·같은 제목일 때만 이어받는다
      const old = it.id ? byId.get(it.id) : existing[idx]?.title === it.title ? existing[idx] : undefined;
      tx.insert(chapters)
        .values({
          id: old?.id ?? nanoid(10),
          bookId,
          idx,
          title: it.title,
          summary: it.summary,
          contentMd: old?.contentMd ?? "",
          recap: old?.recap ?? "",
          status: old?.contentMd ? old.status : "pending",
          sectionsJson: it.sections
            ? JSON.stringify(
                it.sections.map((x, k) => {
                  const prev = old ? parseSections(old.sectionsJson)[k] : undefined;
                  // 같은 절(제목 같음)의 본문은 유지
                  return prev && prev.title === x.title && prev.md ? { ...prev, plan: x.plan } : { title: x.title, plan: x.plan, status: "pending" };
                }),
              )
            : (old?.sectionsJson ?? ""),
          part: it.part ?? old?.part ?? "",
          role: it.role ?? old?.role ?? "body",
          sourceFile: old?.sourceFile ?? "",
          volume: it.volume ?? old?.volume ?? 1,
          storyState: old?.storyState ?? "",
          branchJson: old?.branchJson ?? "",
          updatedAt: now(),
        })
        .run();
    });
  });
  // 없어진 장에 달린 제안은 지운다
  const keep = new Set(getChapters(bookId).map((c) => c.id));
  for (const c of existing) if (!keep.has(c.id)) db.delete(edits).where(eq(edits.chapterId, c.id)).run();
  updateBook(bookId, { chapterCount: items.length });
}

/** 목차 끝에 장(화)을 더한다 (다음 권 목차) */
export function appendChapters(bookId: string, items: OutlineItem[]) {
  const start = getChapters(bookId).length;
  items.forEach((it, k) => {
    db.insert(chapters)
      .values({
        id: nanoid(10),
        bookId,
        idx: start + k,
        title: it.title,
        summary: it.summary,
        sectionsJson: it.sections?.length ? JSON.stringify(it.sections.map((x) => ({ title: x.title, plan: x.plan, status: "pending" }))) : "",
        part: it.part ?? "",
        role: it.role ?? "body",
        volume: it.volume ?? 1,
        updatedAt: now(),
      })
      .run();
  });
  updateBook(bookId, { chapterCount: start + items.length });
}

/** 장 본문을 바꾸고 절 데이터도 맞춘다 */
export function setChapterContent(bookId: string, idx: number, contentMd: string, extra: Partial<Omit<Chapter, "id" | "bookId" | "idx">> = {}) {
  const ch = getChapter(bookId, idx);
  if (!ch) return;
  const secs = parseSections(ch.sectionsJson);
  const synced = syncSectionsFromMd(contentMd, secs);
  updateChapter(bookId, idx, {
    contentMd,
    status: contentMd.trim() ? "done" : "pending",
    error: null,
    ...(secs.length ? { sectionsJson: JSON.stringify(synced) } : {}),
    ...extra,
  });
}

export { assembleSections };

export function updateChapter(bookId: string, idx: number, patch: Partial<Omit<Chapter, "id" | "bookId" | "idx">>) {
  db.update(chapters)
    .set({ ...patch, updatedAt: now() })
    .where(and(eq(chapters.bookId, bookId), eq(chapters.idx, idx)))
    .run();
  touch(bookId);
}

export function startJob(j: Pick<Job, "bookId" | "type" | "chapterIdx" | "provider" | "model">): string {
  const id = nanoid(10);
  db.insert(jobs).values({ id, ...j, status: "running", startedAt: now() }).run();
  return id;
}

export function finishJob(id: string, patch: Partial<Job>) {
  db.update(jobs).set({ ...patch, endedAt: now() }).where(eq(jobs.id, id)).run();
}

export interface BookStats {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  chars: number;
}

export function bookStats(bookId: string): BookStats {
  const js = getJobs(bookId).filter((j) => j.status === "done");
  const chs = getChapters(bookId);
  return {
    calls: js.length,
    inputTokens: js.reduce((s, j) => s + (j.inputTokens ?? 0), 0),
    outputTokens: js.reduce((s, j) => s + (j.outputTokens ?? 0), 0),
    costUsd: js.reduce((s, j) => s + (j.costUsd ?? 0), 0),
    durationMs: js.reduce((s, j) => s + (j.durationMs ?? 0), 0),
    chars: chs.reduce((s, c) => s + c.contentMd.length, 0),
  };
}

// ── 제안 (다듬기·교정·모양 교정·교열) ─────────────────────
export function listEdits(bookId: string, stage?: string): Edit[] {
  const w = stage ? and(eq(edits.bookId, bookId), eq(edits.stage, stage)) : eq(edits.bookId, bookId);
  return db.select().from(edits).where(w).orderBy(asc(edits.createdAt)).all();
}

/** 한 장의 아직 처리 안 한 제안을 새 것으로 바꾼다 */
export function replacePendingEdits(bookId: string, chapterId: string, stage: string, items: Pick<Edit, "kind" | "before" | "after" | "note">[]) {
  db.delete(edits)
    .where(and(eq(edits.bookId, bookId), eq(edits.chapterId, chapterId), eq(edits.stage, stage), eq(edits.status, "pending")))
    .run();
  const t = now();
  items.forEach((it, k) =>
    db.insert(edits).values({ id: nanoid(10), bookId, chapterId, stage, ...it, status: "pending", createdAt: t + k }).run(),
  );
}

export function getEdit(id: string): Edit | undefined {
  return db.select().from(edits).where(eq(edits.id, id)).get();
}

export function setEditStatus(id: string, status: Edit["status"]) {
  db.update(edits).set({ status }).where(eq(edits.id, id)).run();
}

/** 제안을 본문에 적용한다. 기존문구를 찾지 못하면 stale */
export function applyEdit(e: Edit, after?: string): boolean {
  const ch = db.select().from(chapters).where(eq(chapters.id, e.chapterId)).get();
  const repl = after ?? e.after;
  if (!ch || repl == null || !e.before) return false;
  const at = ch.contentMd.indexOf(e.before);
  if (at < 0) {
    setEditStatus(e.id, "stale");
    return false;
  }
  const md = ch.contentMd.slice(0, at) + repl + ch.contentMd.slice(at + e.before.length);
  setChapterContent(ch.bookId, ch.idx, md);
  db.update(edits).set({ status: "accepted", after: repl }).where(eq(edits.id, e.id)).run();
  return true;
}

// ── 동결본 ─────────────────────────────────────────────
export function takeSnapshot(bookId: string, label: string) {
  const json = JSON.stringify(getChapters(bookId).map((c) => ({ id: c.id, idx: c.idx, title: c.title, contentMd: c.contentMd, sectionsJson: c.sectionsJson })));
  db.insert(snapshots).values({ id: nanoid(10), bookId, label, json, createdAt: now() }).run();
}

export function listSnapshots(bookId: string): Omit<Snapshot, "json">[] {
  return db
    .select({ id: snapshots.id, bookId: snapshots.bookId, label: snapshots.label, createdAt: snapshots.createdAt })
    .from(snapshots)
    .where(eq(snapshots.bookId, bookId))
    .orderBy(desc(snapshots.createdAt))
    .all();
}

/** 동결본의 본문으로 되돌린다 (장 id로 맞춘다) */
export function restoreSnapshot(bookId: string, snapId: string): number {
  const s = db.select().from(snapshots).where(and(eq(snapshots.id, snapId), eq(snapshots.bookId, bookId))).get();
  if (!s) return 0;
  const rows = JSON.parse(s.json) as { id: string; contentMd: string; sectionsJson: string }[];
  let n = 0;
  for (const r of rows) {
    const res = db
      .update(chapters)
      .set({ contentMd: r.contentMd, sectionsJson: r.sectionsJson, status: r.contentMd.trim() ? "done" : "pending", updatedAt: now() })
      .where(and(eq(chapters.id, r.id), eq(chapters.bookId, bookId)))
      .run();
    n += res.changes;
  }
  touch(bookId);
  return n;
}
