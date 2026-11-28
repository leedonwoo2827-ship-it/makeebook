import { and, asc, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "./db";
import type { Book, Chapter, Job } from "./db/schema";

const { books, chapters, jobs } = schema;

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
> & { sectionCount?: number };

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
}

export function deleteBook(id: string) {
  db.delete(chapters).where(eq(chapters.bookId, id)).run();
  db.delete(jobs).where(eq(jobs.bookId, id)).run();
  db.delete(books).where(eq(books.id, id)).run();
}

/** 목차를 통째로 교체한다 (목차 편집 저장). 본문이 있는 장은 같은 위치면 유지한다. */
export interface SectionPlan {
  title: string;
  plan: string;
  md?: string;
  recap?: string;
  status?: "pending" | "done" | "error";
}

export function parseSections(json: string): SectionPlan[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function replaceOutline(
  bookId: string,
  items: { title: string; summary: string; sections?: { title: string; plan: string }[]; part?: string; role?: string }[],
) {
  const existing = getChapters(bookId);
  db.transaction((tx) => {
    tx.delete(chapters).where(eq(chapters.bookId, bookId)).run();
    items.forEach((it, idx) => {
      const old = existing[idx];
      const keep = old && old.title === it.title && old.contentMd;
      tx.insert(chapters)
        .values({
          id: nanoid(10),
          bookId,
          idx,
          title: it.title,
          summary: it.summary,
          contentMd: keep ? old.contentMd : "",
          recap: keep ? old.recap : "",
          status: keep ? old.status : "pending",
          // 절 계획: 새로 받은 것이 있으면 그것, 없으면 같은 제목일 때 기존 것을 유지
          sectionsJson: it.sections?.length
            ? JSON.stringify(it.sections.map((x) => ({ title: x.title, plan: x.plan, status: "pending" })))
            : old && old.title === it.title
              ? old.sectionsJson
              : "",
          part: it.part ?? old?.part ?? "",
          role: it.role ?? old?.role ?? "body",
          sourceFile: old?.sourceFile ?? "",
          updatedAt: now(),
        })
        .run();
    });
  });
  updateBook(bookId, { chapterCount: items.length });
}

export function updateChapter(bookId: string, idx: number, patch: Partial<Omit<Chapter, "id" | "bookId" | "idx">>) {
  db.update(chapters)
    .set({ ...patch, updatedAt: now() })
    .where(and(eq(chapters.bookId, bookId), eq(chapters.idx, idx)))
    .run();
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
