import { EventEmitter } from "node:events";
import {
  finishJob,
  getBook,
  getChapter,
  getChapters,
  replaceOutline,
  startJob,
  updateBook,
  updateChapter,
} from "./books";
import { getProvider } from "./llm";
import {
  CHAPTER_SCHEMA,
  METADATA_SCHEMA,
  OUTLINE_SCHEMA,
  chapterPrompt,
  metadataPrompt,
  outlinePrompt,
  systemPrompt,
  type BookType,
  type ChapterOut,
  type MetadataOut,
  type OutlineOut,
} from "./prompts";

/**
 * 프로세스 내부 작업 큐. 구독 사용량을 아끼고 순서를 보장하기 위해 한 번에 하나씩 실행한다.
 * 2단계(호스팅)에서는 Inngest 등 외부 큐로 교체한다.
 */
type Task = { bookId: string; label: string; run: () => Promise<void> };

interface PipelineState {
  queue: Task[];
  running: Task | null;
  events: EventEmitter;
}

const g = globalThis as unknown as { __makeebookPipeline?: PipelineState };
const state: PipelineState =
  g.__makeebookPipeline ??
  (g.__makeebookPipeline = { queue: [], running: null, events: new EventEmitter().setMaxListeners(100) });

export const pipelineEvents = state.events;

function emit(bookId: string, message: string) {
  state.events.emit("change", { bookId, message, at: Date.now() });
}

function enqueue(task: Task) {
  state.queue.push(task);
  emit(task.bookId, `대기열에 추가: ${task.label}`);
  void pump();
}

async function pump() {
  if (state.running) return;
  const next = state.queue.shift();
  if (!next) return;
  state.running = next;
  try {
    await next.run();
  } catch (e) {
    console.error("[pipeline]", next.label, e);
  } finally {
    state.running = null;
    emit(next.bookId, `완료: ${next.label}`);
    void pump();
  }
}

export function queueInfo(bookId?: string) {
  return {
    running: state.running && (!bookId || state.running.bookId === bookId) ? state.running.label : null,
    pending: state.queue.filter((t) => !bookId || t.bookId === bookId).map((t) => t.label),
  };
}

function errText(e: unknown) {
  const err = e as Error & { detail?: string };
  return err.detail ? `${err.message}\n${err.detail}` : String(err?.message ?? e);
}

// ── 목차 생성 ──────────────────────────────────────────
export function queueOutline(bookId: string) {
  updateBook(bookId, { status: "outlining", error: null });
  enqueue({
    bookId,
    label: "목차 생성",
    run: async () => {
      const book = getBook(bookId);
      if (!book) return;
      const provider = getProvider(book.provider);
      const jobId = startJob({ bookId, type: "outline", chapterIdx: null, provider: provider.id, model: book.model });
      emit(bookId, "목차를 만드는 중");
      try {
        const r = await provider.generateJson<OutlineOut>({
          system: systemPrompt(book.type as BookType),
          prompt: outlinePrompt(book),
          schema: OUTLINE_SCHEMA,
          model: book.model,
        });
        replaceOutline(bookId, r.json.chapters);
        updateBook(bookId, { title: r.json.title, subtitle: r.json.subtitle, status: "outline_ready" });
        finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
      } catch (e) {
        updateBook(bookId, { status: "error", error: errText(e) });
        finishJob(jobId, { status: "error", error: errText(e) });
      }
    },
  });
}

// ── 챕터 생성 ──────────────────────────────────────────
async function writeChapter(bookId: string, idx: number) {
  const book = getBook(bookId);
  const target = getChapter(bookId, idx);
  if (!book || !target) return false;
  const provider = getProvider(book.provider);
  updateChapter(bookId, idx, { status: "writing", error: null });
  emit(bookId, `${idx + 1}장 쓰는 중`);
  const jobId = startJob({ bookId, type: "chapter", chapterIdx: idx, provider: provider.id, model: book.model });
  try {
    const r = await provider.generateJson<ChapterOut>({
      system: systemPrompt(book.type as BookType),
      prompt: chapterPrompt(book, getChapters(bookId), target),
      schema: CHAPTER_SCHEMA,
      model: book.model,
    });
    const content = r.json.content_md.replace(/^#\s+.+\n+/, "").trim(); // 혹시 붙은 장 제목 제거
    updateChapter(bookId, idx, { contentMd: content, recap: r.json.recap, status: "done" });
    finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
    return true;
  } catch (e) {
    updateChapter(bookId, idx, { status: "error", error: errText(e) });
    finishJob(jobId, { status: "error", error: errText(e) });
    return false;
  }
}

async function writeMetadata(bookId: string) {
  const book = getBook(bookId);
  if (!book) return;
  const provider = getProvider(book.provider);
  emit(bookId, "스토어 소개글 쓰는 중");
  // 소개글은 요약 작업이라 가벼운 모델로 충분하다 (실측: Sonnet으로 하면 책 전체 비용의 약 40%)
  const model = provider.id === "claude" ? "haiku" : book.model;
  const jobId = startJob({ bookId, type: "metadata", chapterIdx: null, provider: provider.id, model });
  try {
    const r = await provider.generateJson<MetadataOut>({
      system: systemPrompt(book.type as BookType),
      prompt: metadataPrompt(book, getChapters(bookId)),
      schema: METADATA_SCHEMA,
      model,
    });
    updateBook(bookId, { metadataJson: JSON.stringify(r.json) });
    finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
  } catch (e) {
    finishJob(jobId, { status: "error", error: errText(e) });
  }
}

/** 아직 안 쓴(또는 실패한) 장을 순서대로 쓰고, 끝나면 스토어 소개글을 만든다. */
export function queueWriteAll(bookId: string) {
  updateBook(bookId, { status: "writing", error: null });
  getChapters(bookId)
    .filter((c) => c.status !== "done")
    .forEach((c) => updateChapter(bookId, c.idx, { status: "pending" }));
  enqueue({
    bookId,
    label: "본문 전체 쓰기",
    run: async () => {
      let failed = 0;
      for (const c of getChapters(bookId)) {
        if (c.status === "done") continue;
        const ok = await writeChapter(bookId, c.idx);
        if (!ok) failed++;
      }
      if (failed === 0) await writeMetadata(bookId);
      updateBook(bookId, failed ? { status: "error", error: `${failed}개 장 생성 실패 — 다시 시도하세요` } : { status: "written" });
    },
  });
}

export function queueRewriteChapter(bookId: string, idx: number) {
  updateChapter(bookId, idx, { status: "pending" });
  enqueue({
    bookId,
    label: `${idx + 1}장 다시 쓰기`,
    run: async () => {
      await writeChapter(bookId, idx);
    },
  });
}

export function queueMetadata(bookId: string) {
  enqueue({ bookId, label: "스토어 소개글 다시 쓰기", run: () => writeMetadata(bookId) });
}
