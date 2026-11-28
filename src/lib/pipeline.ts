import { EventEmitter } from "node:events";
import {
  finishJob,
  getBook,
  getChapter,
  getChapters,
  listBooks,
  parseSections,
  replaceOutline,
  startJob,
  updateBook,
  updateChapter,
  type SectionPlan,
} from "./books";
import { markPipelineOwner } from "./db";
import { getProvider } from "./llm";
import {
  CHAPTER_SCHEMA,
  METADATA_SCHEMA,
  OUTLINE_LONG_SCHEMA,
  OUTLINE_SCHEMA,
  SECTION_PLAN_SCHEMA,
  chapterPrompt,
  metadataPrompt,
  outlineLongPrompt,
  outlinePrompt,
  sectionPlanPrompt,
  sectionPrompt,
  systemPrompt,
  type BookType,
  type ChapterOut,
  type MetadataOut,
  type OutlineLongOut,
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
  resumeTimers: Map<string, NodeJS.Timeout>;
  booted?: boolean;
}

const g = globalThis as unknown as { __makeebookPipeline?: PipelineState };
const state: PipelineState =
  g.__makeebookPipeline ??
  (g.__makeebookPipeline = { queue: [], running: null, events: new EventEmitter().setMaxListeners(100), resumeTimers: new Map() });
state.resumeTimers ??= new Map();

export const pipelineEvents = state.events;

/** 구독 사용량 한도로 멈췄을 때 다시 시도하기까지 기다리는 시간 */
const RESUME_AFTER_MS = 15 * 60_000;

function emit(bookId: string, message: string) {
  state.events.emit("change", { bookId, message, at: Date.now() });
}

function enqueue(task: Task) {
  markPipelineOwner();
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
  const timer = bookId ? state.resumeTimers.has(bookId) : false;
  return {
    running: state.running && (!bookId || state.running.bookId === bookId) ? state.running.label : null,
    pending: state.queue.filter((t) => !bookId || t.bookId === bookId).map((t) => t.label),
    paused: timer,
  };
}

function errText(e: unknown) {
  const err = e as Error & { detail?: string };
  return err.detail ? `${err.message}\n${err.detail}` : String(err?.message ?? e);
}

/** CLI가 돌려준 오류가 구독 사용량 한도 때문인지 */
export function isUsageLimit(text: string) {
  return /(usage limit|rate.?limit|limit (reached|exceeded)|5-hour|weekly limit|too many requests|\b429\b|quota|try again (at|in)|사용량 한도|한도에 도달)/i.test(text);
}

class UsageLimitError extends Error {}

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
        if (book.sectionCount > 0) {
          const r = await provider.generateJson<OutlineLongOut>({
            system: systemPrompt(book.type as BookType),
            prompt: outlineLongPrompt(book),
            schema: OUTLINE_LONG_SCHEMA,
            model: book.model,
            timeoutMs: 15 * 60_000,
          });
          replaceOutline(bookId, r.json.chapters);
          updateBook(bookId, { title: r.json.title, subtitle: r.json.subtitle, status: "outline_ready" });
          finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
        } else {
          const r = await provider.generateJson<OutlineOut>({
            system: systemPrompt(book.type as BookType),
            prompt: outlinePrompt(book),
            schema: OUTLINE_SCHEMA,
            model: book.model,
          });
          replaceOutline(bookId, r.json.chapters);
          updateBook(bookId, { title: r.json.title, subtitle: r.json.subtitle, status: "outline_ready" });
          finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
        }
      } catch (e) {
        updateBook(bookId, { status: "error", error: errText(e) });
        finishJob(jobId, { status: "error", error: errText(e) });
      }
    },
  });
}

// ── 장 단위 쓰기 (짧은 책) ──────────────────────────────
async function writeChapterWhole(bookId: string, idx: number): Promise<boolean> {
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
    const msg = errText(e);
    finishJob(jobId, { status: "error", error: msg });
    if (isUsageLimit(msg)) {
      updateChapter(bookId, idx, { status: "pending", error: null });
      throw new UsageLimitError(msg);
    }
    updateChapter(bookId, idx, { status: "error", error: msg });
    return false;
  }
}

// ── 절 단위 쓰기 (단행본) ──────────────────────────────
const assemble = (secs: SectionPlan[]) =>
  secs
    .filter((s) => s.md)
    .map((s) => `## ${s.title}\n\n${s.md}`)
    .join("\n\n");

async function writeChapterBySections(bookId: string, idx: number): Promise<boolean> {
  const book = getBook(bookId);
  let target = getChapter(bookId, idx);
  if (!book || !target) return false;
  const provider = getProvider(book.provider);
  const system = systemPrompt(book.type as BookType);
  updateChapter(bookId, idx, { status: "writing", error: null });
  let secs = parseSections(target.sectionsJson);

  const fail = (jobId: string, e: unknown): false => {
    const msg = errText(e);
    finishJob(jobId, { status: "error", error: msg });
    if (isUsageLimit(msg)) {
      updateChapter(bookId, idx, { status: "pending", error: null, sectionsJson: JSON.stringify(secs) });
      throw new UsageLimitError(msg);
    }
    updateChapter(bookId, idx, { status: "error", error: msg, sectionsJson: JSON.stringify(secs) });
    return false;
  };

  // 절 계획이 없으면(목차를 손으로 고친 경우 등) 먼저 만든다
  if (!secs.length) {
    emit(bookId, `${idx + 1}장 절 나누는 중`);
    const jobId = startJob({ bookId, type: "outline", chapterIdx: idx, provider: provider.id, model: book.model });
    try {
      const r = await provider.generateJson<{ sections: { title: string; plan: string }[] }>({
        system,
        prompt: sectionPlanPrompt(book, getChapters(bookId), target),
        schema: SECTION_PLAN_SCHEMA,
        model: book.model,
      });
      secs = r.json.sections.map((s) => ({ ...s, status: "pending" as const }));
      updateChapter(bookId, idx, { sectionsJson: JSON.stringify(secs) });
      finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
    } catch (e) {
      return fail(jobId, e);
    }
  }

  for (let si = 0; si < secs.length; si++) {
    if (secs[si].status === "done" && secs[si].md) continue;
    emit(bookId, `${idx + 1}장 ${si + 1}/${secs.length}절 쓰는 중`);
    target = getChapter(bookId, idx)!;
    const jobId = startJob({ bookId, type: "section", chapterIdx: idx, provider: provider.id, model: book.model });
    try {
      const r = await provider.generateJson<ChapterOut>({
        system,
        prompt: sectionPrompt(book, getChapters(bookId), target, secs, si),
        schema: CHAPTER_SCHEMA,
        model: book.model,
      });
      const md = r.json.content_md.replace(/^#{1,2}\s+.+\n+/, "").trim();
      secs[si] = { ...secs[si], md, recap: r.json.recap, status: "done" };
      // 쓰는 대로 원고 탭에서 보이도록 장 본문을 갱신한다
      updateChapter(bookId, idx, { sectionsJson: JSON.stringify(secs), contentMd: assemble(secs) });
      finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
    } catch (e) {
      secs[si] = { ...secs[si], status: "error" };
      return fail(jobId, e);
    }
  }
  const recap = secs
    .map((s) => s.recap ?? "")
    .filter(Boolean)
    .slice(-3)
    .join(" ")
    .slice(0, 800);
  updateChapter(bookId, idx, { contentMd: assemble(secs), recap, status: "done", sectionsJson: JSON.stringify(secs) });
  return true;
}

function writeChapter(bookId: string, idx: number) {
  const book = getBook(bookId);
  return book && book.sectionCount > 0 ? writeChapterBySections(bookId, idx) : writeChapterWhole(bookId, idx);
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

/** 사용량 한도로 멈춘 책을 일정 시간 뒤 이어 쓰도록 예약한다 */
function scheduleResume(bookId: string, afterMs = RESUME_AFTER_MS) {
  const old = state.resumeTimers.get(bookId);
  if (old) clearTimeout(old);
  const at = new Date(Date.now() + afterMs);
  const hhmm = at.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  updateBook(bookId, {
    status: "paused",
    error: `구독 사용량 한도에 걸려 잠시 멈췄습니다. ${hhmm}쯤 자동으로 남은 부분부터 이어 씁니다. (지금 바로 이어 쓰려면 "남은 장 이어 쓰기")`,
  });
  state.resumeTimers.set(
    bookId,
    setTimeout(() => {
      state.resumeTimers.delete(bookId);
      const b = getBook(bookId);
      if (b && b.status === "paused") queueWriteAll(bookId);
    }, afterMs),
  );
  emit(bookId, `사용량 한도 — ${hhmm}에 다시 시도`);
}

/** 아직 안 쓴(또는 실패한) 장을 순서대로 쓰고, 끝나면 스토어 소개글을 만든다. */
export function queueWriteAll(bookId: string) {
  const t = state.resumeTimers.get(bookId);
  if (t) {
    clearTimeout(t);
    state.resumeTimers.delete(bookId);
  }
  updateBook(bookId, { status: "writing", error: null });
  getChapters(bookId)
    .filter((c) => c.status !== "done")
    .forEach((c) => updateChapter(bookId, c.idx, { status: "pending" }));
  enqueue({
    bookId,
    label: "본문 전체 쓰기",
    run: async () => {
      let failed = 0;
      try {
        for (const c of getChapters(bookId)) {
          if (c.status === "done") continue;
          const ok = await writeChapter(bookId, c.idx);
          if (!ok) failed++;
        }
      } catch (e) {
        if (e instanceof UsageLimitError) {
          scheduleResume(bookId);
          return;
        }
        throw e;
      }
      if (failed === 0) await writeMetadata(bookId);
      updateBook(bookId, failed ? { status: "error", error: `${failed}개 장 생성 실패 — 다시 시도하세요` } : { status: "written" });
    },
  });
}

export function queueRewriteChapter(bookId: string, idx: number) {
  // 다시 쓰기는 절 진행 상태도 처음부터
  const ch = getChapter(bookId, idx);
  const secs = ch ? parseSections(ch.sectionsJson).map((s) => ({ title: s.title, plan: s.plan, status: "pending" as const })) : [];
  updateChapter(bookId, idx, { status: "pending", sectionsJson: secs.length ? JSON.stringify(secs) : ch?.sectionsJson ?? "" });
  enqueue({
    bookId,
    label: `${idx + 1}장 다시 쓰기`,
    run: async () => {
      try {
        await writeChapter(bookId, idx);
      } catch (e) {
        if (e instanceof UsageLimitError) updateChapter(bookId, idx, { status: "error", error: "구독 사용량 한도 — 잠시 뒤 다시 시도하세요" });
        else throw e;
      }
    },
  });
}

export function queueMetadata(bookId: string) {
  enqueue({ bookId, label: "스토어 소개글 다시 쓰기", run: () => writeMetadata(bookId) });
}

// 서버가 다시 켜졌을 때 사용량 한도로 멈춰 있던 책은 1분 뒤 이어 쓴다
if (!state.booted && process.env.NEXT_PHASE !== "phase-production-build") {
  state.booted = true;
  setTimeout(() => {
    try {
      for (const b of listBooks()) if (b.status === "paused" && !state.resumeTimers.has(b.id)) scheduleResume(b.id, 60_000);
    } catch {
      /* DB가 아직 준비되지 않았으면 무시 */
    }
  }, 5_000);
}
