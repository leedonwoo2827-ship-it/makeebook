import { EventEmitter } from "node:events";
import {
  appendChapters,
  assembleSections,
  finishJob,
  getBook,
  getChapter,
  getChapters,
  listBooks,
  parseSections,
  replaceOutline,
  replacePendingEdits,
  setChapterContent,
  startJob,
  updateBook,
  updateChapter,
  type SectionPlan,
} from "./books";
import { markPipelineOwner } from "./db";
import { getProvider } from "./llm";
import {
  BIBLE_SCHEMA,
  BRANCH_SCHEMA,
  CHAPTER_SCHEMA,
  CHAPTER_STATE_SCHEMA,
  METADATA_SCHEMA,
  OUTLINE_LONG_SCHEMA,
  OUTLINE_SCHEMA,
  REVIEW_SCHEMA,
  SECTION_PLAN_SCHEMA,
  SERIAL_OUTLINE_SCHEMA,
  VOLUME_OUTLINE_SCHEMA,
  biblePrompt,
  branchPrompt,
  chapterPrompt,
  editorSystemPrompt,
  metadataPrompt,
  outlineLongPrompt,
  outlinePrompt,
  reviewPrompt,
  reviewTitle,
  sectionPlanPrompt,
  sectionPrompt,
  serialOutlinePrompt,
  systemPrompt,
  tracksStory,
  volumeOutlinePrompt,
  type BookType,
  type ChapterOut,
  type MetadataOut,
  type OutlineLongOut,
  type OutlineOut,
  type ReviewOut,
  type ReviewStage,
  type SerialOutlineOut,
} from "./prompts";
import { bookStructure, parseBranch, sizing, volumeOf, type BranchOption } from "./structure";
import { FIGURE_PLAN_SCHEMA, figurePlanPrompt, type FigurePlanOut } from "./prompts";
import { ImageError, codexImageStatus, generateImage, isImageLimit } from "./image/codex";
import { dropFigure, figuresIn, headingsOf, insertFigure, readFigures, removeFigure, replaceFigure, saveFigure } from "./image/figures";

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
/** thenWrite: 목차가 나오면 곧바로 본문까지 쓴다 (첫 화면 "한 줄로 시작") */
export function queueOutline(bookId: string, opts: { thenWrite?: boolean } = {}) {
  updateBook(bookId, { status: "outlining", error: null });
  enqueue({
    bookId,
    label: "목차 생성",
    run: async () => {
      const book = getBook(bookId);
      if (!book) return;
      const provider = getProvider(book.provider);
      const s = bookStructure(book);
      const jobId = startJob({ bookId, type: "outline", chapterIdx: null, provider: provider.id, model: book.model });
      emit(bookId, "목차를 만드는 중");
      const system = systemPrompt(book.type as BookType);
      try {
        if (s.preset === "serial") {
          const r = await provider.generateJson<SerialOutlineOut>({ system, prompt: serialOutlinePrompt(book), schema: SERIAL_OUTLINE_SCHEMA, model: book.model, timeoutMs: 15 * 60_000 });
          replaceOutline(bookId, r.json.chapters.map((c) => ({ ...c, volume: 1 })));
          updateBook(bookId, {
            title: r.json.title,
            subtitle: r.json.subtitle,
            bibleMd: r.json.bible_md ?? "",
            volumesJson: JSON.stringify(r.json.volumes ?? []),
            status: "outline_ready",
          });
          finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
        } else if (s.sectionsPerUnit > 0) {
          const r = await provider.generateJson<OutlineLongOut>({ system, prompt: outlineLongPrompt(book), schema: OUTLINE_LONG_SCHEMA, model: book.model, timeoutMs: 15 * 60_000 });
          replaceOutline(bookId, r.json.chapters.map((c, i) => ({ ...c, volume: volumeOf(s, i) })));
          updateBook(bookId, { title: r.json.title, subtitle: r.json.subtitle, bibleMd: r.json.bible_md ?? "", status: "outline_ready" });
          finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
        } else {
          const r = await provider.generateJson<OutlineOut>({ system, prompt: outlinePrompt(book), schema: OUTLINE_SCHEMA, model: book.model });
          replaceOutline(bookId, r.json.chapters.map((c, i) => ({ ...c, volume: volumeOf(s, i) })));
          updateBook(bookId, { title: r.json.title, subtitle: r.json.subtitle, bibleMd: r.json.bible_md ?? "", status: "outline_ready" });
          finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
        }
      } catch (e) {
        updateBook(bookId, { status: "error", error: errText(e) });
        finishJob(jobId, { status: "error", error: errText(e) });
        return;
      }
      if (opts.thenWrite) queueWriteAll(bookId);
    },
  });
}

/** 연재: 다음 권의 화 목록을 만든다 */
export function queueVolumeOutline(bookId: string, vol: number) {
  enqueue({
    bookId,
    label: `${vol}권 목차 만들기`,
    run: async () => {
      const book = getBook(bookId);
      if (!book) return;
      const s = bookStructure(book);
      const all = getChapters(bookId);
      const left = s.units - all.length;
      const count = Math.max(1, Math.min(sizing(s).unitsPerVolume, left > 0 ? left : sizing(s).unitsPerVolume));
      const provider = getProvider(book.provider);
      const jobId = startJob({ bookId, type: "outline", chapterIdx: null, provider: provider.id, model: book.model });
      emit(bookId, `${vol}권 화 목록을 만드는 중`);
      try {
        const r = await provider.generateJson<{ chapters: { title: string; summary: string }[] }>({
          system: systemPrompt(book.type as BookType),
          prompt: volumeOutlinePrompt(book, all, vol, count),
          schema: VOLUME_OUTLINE_SCHEMA,
          model: book.model,
          timeoutMs: 10 * 60_000,
        });
        appendChapters(bookId, r.json.chapters.map((c) => ({ ...c, volume: vol })));
        updateBook(bookId, { status: "outline_ready", error: null });
        finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
      } catch (e) {
        updateBook(bookId, { error: `${vol}권 목차 만들기 실패: ${errText(e)}` });
        finishJob(jobId, { status: "error", error: errText(e) });
      }
    },
  });
}

/** 설정집을 AI로 (다시) 만든다 */
export function queueBible(bookId: string) {
  enqueue({
    bookId,
    label: "설정집 만들기",
    run: async () => {
      const book = getBook(bookId);
      if (!book) return;
      const provider = getProvider(book.provider);
      const jobId = startJob({ bookId, type: "outline", chapterIdx: null, provider: provider.id, model: book.model });
      emit(bookId, "설정집을 만드는 중");
      try {
        const r = await provider.generateJson<{ bible_md: string }>({
          system: systemPrompt(book.type as BookType),
          prompt: biblePrompt(book, getChapters(bookId)),
          schema: BIBLE_SCHEMA,
          model: book.model,
        });
        updateBook(bookId, { bibleMd: r.json.bible_md });
        finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
      } catch (e) {
        finishJob(jobId, { status: "error", error: errText(e) });
        updateBook(bookId, { error: `설정집 만들기 실패: ${errText(e)}` });
      }
    },
  });
}

// ── 장 단위 쓰기 (짧은 책) ──────────────────────────────
async function writeChapterWhole(bookId: string, idx: number, instruction = ""): Promise<boolean> {
  const book = getBook(bookId);
  const target = getChapter(bookId, idx);
  if (!book || !target) return false;
  const provider = getProvider(book.provider);
  const u = bookStructure(book).unitName;
  updateChapter(bookId, idx, { status: "writing", error: null });
  emit(bookId, `${idx + 1}${u} 쓰는 중`);
  const jobId = startJob({ bookId, type: "chapter", chapterIdx: idx, provider: provider.id, model: book.model });
  try {
    const story = tracksStory(book);
    const r = await provider.generateJson<ChapterOut>({
      system: systemPrompt(book.type as BookType),
      prompt: chapterPrompt(book, getChapters(bookId), target, instruction),
      schema: story ? CHAPTER_STATE_SCHEMA : CHAPTER_SCHEMA,
      model: book.model,
    });
    if (typeof r.json.content_md !== "string") throw new Error("AI 응답에 본문(content_md)이 없습니다");
    const content = r.json.content_md.replace(/^#\s+.+\n+/, "").trim(); // 혹시 붙은 장 제목 제거
    updateChapter(bookId, idx, { contentMd: content, recap: r.json.recap ?? "", status: "done", ...(story && r.json.story_state ? { storyState: r.json.story_state } : {}) });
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

// ── 절 단위 쓰기 (단행본·연재) ─────────────────────────
/** 절 하나를 쓴다. 성공하면 secs[si]를 채운다. 실패하면 예외 */
async function writeSection(bookId: string, idx: number, secs: SectionPlan[], si: number, instruction = "") {
  const book = getBook(bookId)!;
  const provider = getProvider(book.provider);
  const u = bookStructure(book).unitName;
  emit(bookId, `${idx + 1}${u} ${si + 1}/${secs.length}절 쓰는 중`);
  const target = getChapter(bookId, idx)!;
  const last = si === secs.length - 1;
  const story = last && tracksStory(book);
  const jobId = startJob({ bookId, type: "section", chapterIdx: idx, provider: provider.id, model: book.model });
  try {
    const r = await provider.generateJson<ChapterOut>({
      system: systemPrompt(book.type as BookType),
      prompt: sectionPrompt(book, getChapters(bookId), target, secs, si, instruction),
      schema: story ? CHAPTER_STATE_SCHEMA : CHAPTER_SCHEMA,
      model: book.model,
    });
    if (typeof r.json.content_md !== "string") throw new Error("AI 응답에 본문(content_md)이 없습니다");
    const md = r.json.content_md.replace(/^#{1,2}\s+.+\n+/, "").trim();
    secs[si] = { ...secs[si], md, recap: r.json.recap ?? "", status: "done" };
    updateChapter(bookId, idx, {
      sectionsJson: JSON.stringify(secs),
      contentMd: assembleSections(secs),
      ...(story && r.json.story_state ? { storyState: r.json.story_state } : {}),
    });
    finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
  } catch (e) {
    finishJob(jobId, { status: "error", error: errText(e) });
    secs[si] = { ...secs[si], status: "error" };
    throw e;
  }
}

function chapterRecap(secs: SectionPlan[]) {
  return secs
    .map((s) => s.recap ?? "")
    .filter(Boolean)
    .slice(-3)
    .join(" ")
    .slice(0, 800);
}

async function writeChapterBySections(bookId: string, idx: number, instruction = ""): Promise<boolean> {
  const book = getBook(bookId);
  const target = getChapter(bookId, idx);
  if (!book || !target) return false;
  const provider = getProvider(book.provider);
  const system = systemPrompt(book.type as BookType);
  const u = bookStructure(book).unitName;
  updateChapter(bookId, idx, { status: "writing", error: null });
  let secs = parseSections(target.sectionsJson);

  const fail = (e: unknown): false => {
    const msg = errText(e);
    if (isUsageLimit(msg)) {
      updateChapter(bookId, idx, { status: "pending", error: null, sectionsJson: JSON.stringify(secs) });
      throw new UsageLimitError(msg);
    }
    updateChapter(bookId, idx, { status: "error", error: msg, sectionsJson: JSON.stringify(secs) });
    return false;
  };

  // 절 계획이 없으면(목차를 손으로 고친 경우·연재의 새 화) 먼저 만든다
  if (!secs.length) {
    emit(bookId, `${idx + 1}${u} 절 나누는 중`);
    const jobId = startJob({ bookId, type: "outline", chapterIdx: idx, provider: provider.id, model: book.model });
    try {
      const r = await provider.generateJson<{ sections: { title: string; plan: string }[] }>({
        system,
        prompt: sectionPlanPrompt(book, getChapters(bookId), target),
        schema: SECTION_PLAN_SCHEMA,
        model: book.model,
      });
      secs = r.json.sections.map((s) => ({ title: s.title, plan: s.plan ?? "", status: "pending" as const }));
      updateChapter(bookId, idx, { sectionsJson: JSON.stringify(secs) });
      finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
    } catch (e) {
      finishJob(jobId, { status: "error", error: errText(e) });
      return fail(e);
    }
  }

  for (let si = 0; si < secs.length; si++) {
    if (secs[si].status === "done" && secs[si].md) continue;
    try {
      await writeSection(bookId, idx, secs, si, instruction);
    } catch (e) {
      return fail(e);
    }
  }
  updateChapter(bookId, idx, { contentMd: assembleSections(secs), recap: chapterRecap(secs), status: "done", sectionsJson: JSON.stringify(secs) });
  return true;
}

function writeChapter(bookId: string, idx: number, instruction = "") {
  const book = getBook(bookId);
  return book && bookStructure(book).sectionsPerUnit > 0 ? writeChapterBySections(bookId, idx, instruction) : writeChapterWhole(bookId, idx, instruction);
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

/**
 * 연재에서 이 화를 쓰기 전에 작가가 전개를 골라야 하는지.
 * 고를 차례면 후보를 만들어 두고 true (쓰기를 멈춘다)
 */
async function needsChoice(bookId: string, idx: number): Promise<boolean> {
  const book = getBook(bookId);
  const ch = getChapter(bookId, idx);
  if (!book || !ch || idx === 0 || ch.contentMd) return false;
  if (!bookStructure(book).branching) return false;
  const br = parseBranch(ch.branchJson);
  if (br && br.chosen !== null) return false;
  if (!br) {
    const provider = getProvider(book.provider);
    emit(bookId, `${idx + 1}화 전개 후보 만드는 중`);
    const jobId = startJob({ bookId, type: "branch", chapterIdx: idx, provider: provider.id, model: book.model });
    try {
      const r = await provider.generateJson<{ options: BranchOption[] }>({
        system: systemPrompt(book.type as BookType),
        prompt: branchPrompt(book, getChapters(bookId), ch),
        schema: BRANCH_SCHEMA,
        model: book.model,
      });
      updateChapter(bookId, idx, { branchJson: JSON.stringify({ options: r.json.options.slice(0, 4), chosen: null }) });
      finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
    } catch (e) {
      const msg = errText(e);
      finishJob(jobId, { status: "error", error: msg });
      if (isUsageLimit(msg)) throw new UsageLimitError(msg);
      // 후보를 못 만들면 원래 계획대로 쓴다
      updateChapter(bookId, idx, { branchJson: JSON.stringify({ options: [{ title: ch.title, plan: ch.summary }], chosen: 0 }) });
      return false;
    }
  }
  updateBook(bookId, { status: "awaiting_choice", error: null });
  emit(bookId, `${idx + 1}화 전개를 골라 주세요`);
  return true;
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
      const st = bookStructure(getBook(bookId)!);
      let imagesOn = st.images > 0 && codexImageStatus().ok;
      try {
        for (const c of getChapters(bookId)) {
          if (c.status === "done") continue;
          if (await needsChoice(bookId, c.idx)) return;
          const ok = await writeChapter(bookId, c.idx);
          if (!ok) failed++;
          // 장을 다 쓰면 바로 그림을 넣는다 (그림이 실패해도 글쓰기는 계속)
          if (ok && imagesOn) {
            try {
              await illustrateChapter(bookId, c.idx, st.images, true);
            } catch (e) {
              if (e instanceof ImageStop) imagesOn = false;
              else throw e;
            }
          }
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

/**
 * 연재: 작가가 다음 화 전개를 골랐다.
 * pick: 후보 번호, 또는 직접 쓴 {title, plan}
 */
export function chooseBranch(bookId: string, idx: number, pick: number | BranchOption, continueWriting: boolean) {
  const ch = getChapter(bookId, idx);
  if (!ch) return false;
  const br = parseBranch(ch.branchJson) ?? { options: [], chosen: null };
  let chosen: BranchOption;
  if (typeof pick === "number") {
    if (!br.options[pick]) return false;
    chosen = br.options[pick];
    br.chosen = pick;
  } else {
    br.options.push(pick);
    br.chosen = br.options.length - 1;
    chosen = pick;
  }
  // 전개가 바뀌면 절 계획을 새로 세운다
  const changed = chosen.title !== ch.title || chosen.plan !== ch.summary;
  updateChapter(bookId, idx, {
    title: chosen.title,
    summary: chosen.plan,
    branchJson: JSON.stringify(br),
    ...(changed && !ch.contentMd ? { sectionsJson: "" } : {}),
  });
  if (continueWriting) queueWriteAll(bookId);
  else updateBook(bookId, { status: "outline_ready" });
  return true;
}

export function queueRewriteChapter(bookId: string, idx: number, instruction = "") {
  // 다시 쓰기는 절 진행 상태도 처음부터
  const ch = getChapter(bookId, idx);
  const secs = ch ? parseSections(ch.sectionsJson).map((s) => ({ title: s.title, plan: s.plan, status: "pending" as const })) : [];
  updateChapter(bookId, idx, { status: "pending", sectionsJson: secs.length ? JSON.stringify(secs) : ch?.sectionsJson ?? "" });
  enqueue({
    bookId,
    label: `${idx + 1}장 다시 쓰기`,
    run: async () => {
      try {
        await writeChapter(bookId, idx, instruction);
      } catch (e) {
        if (e instanceof UsageLimitError) updateChapter(bookId, idx, { status: "error", error: "구독 사용량 한도 — 잠시 뒤 다시 시도하세요" });
        else throw e;
      }
    },
  });
}

/** 절 하나만 다시 쓴다 (나머지 절은 그대로) */
export function queueRewriteSection(bookId: string, idx: number, si: number, instruction = "") {
  enqueue({
    bookId,
    label: `${idx + 1}장 ${si + 1}절 다시 쓰기`,
    run: async () => {
      const ch = getChapter(bookId, idx);
      if (!ch) return;
      const secs = parseSections(ch.sectionsJson);
      if (!secs[si]) return;
      const prevStatus = ch.status;
      updateChapter(bookId, idx, { status: "writing", error: null });
      try {
        await writeSection(bookId, idx, secs, si, instruction);
        updateChapter(bookId, idx, { status: secs.every((s) => s.status === "done") ? "done" : prevStatus === "done" ? "done" : "pending", recap: chapterRecap(secs) });
      } catch (e) {
        const msg = errText(e);
        updateChapter(bookId, idx, {
          status: "error",
          error: isUsageLimit(msg) ? "구독 사용량 한도 — 잠시 뒤 다시 시도하세요" : msg,
          sectionsJson: JSON.stringify(secs),
        });
      }
    },
  });
}

// ── 다듬기 · 교정 · 교열 ────────────────────────────────
const CHUNK = 6000;

/** 문단 경계에서 나눈다 */
function chunks(md: string): string[] {
  if (md.length <= CHUNK) return [md];
  const out: string[] = [];
  let cur = "";
  for (const p of md.split(/\n{2,}/)) {
    if (cur && cur.length + p.length + 2 > CHUNK) {
      out.push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur) out.push(cur);
  return out;
}

/** 장마다 AI 검토 제안을 만든다. idxs가 없으면 본문이 있는 모든 장 */
export function queueReview(bookId: string, stage: ReviewStage, idxs?: number[]) {
  const title = reviewTitle(stage);
  enqueue({
    bookId,
    label: `${title}`,
    run: async () => {
      const book = getBook(bookId);
      if (!book) return;
      const provider = getProvider(book.provider);
      const all = getChapters(bookId);
      const targets = all.filter((c) => c.contentMd.trim() && (!idxs || idxs.includes(c.idx)));
      for (const [n, ch] of targets.entries()) {
        const parts = chunks(ch.contentMd);
        const issues: ReviewOut["issues"] = [];
        let failed = false;
        for (const [k, part] of parts.entries()) {
          emit(bookId, `${title}: ${ch.idx + 1}장 (${n + 1}/${targets.length})${parts.length > 1 ? ` ${k + 1}/${parts.length}` : ""}`);
          const jobId = startJob({ bookId, type: stage, chapterIdx: ch.idx, provider: provider.id, model: book.model });
          try {
            const r = await provider.generateJson<ReviewOut>({
              system: editorSystemPrompt(book.type as BookType),
              prompt: reviewPrompt(stage, book, all, ch, part, parts.length > 1 ? ` (${k + 1}/${parts.length}부분)` : ""),
              schema: REVIEW_SCHEMA,
              model: book.model,
            });
            issues.push(...(Array.isArray(r.json.issues) ? r.json.issues : []));
            finishJob(jobId, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
          } catch (e) {
            const msg = errText(e);
            finishJob(jobId, { status: "error", error: msg });
            failed = true;
            if (isUsageLimit(msg)) {
              updateBook(bookId, { error: `${title}: 구독 사용량 한도로 ${ch.idx + 1}장에서 멈췄습니다. 잠시 뒤 남은 장만 다시 검토하세요.` });
              return;
            }
          }
        }
        if (failed && !issues.length) continue;
        const md = ch.contentMd;
        const clean = issues
          .filter((x) => x && typeof x.before === "string" && x.before.trim())
          .map((x) => {
            const found = md.includes(x.before);
            const after = typeof x.after === "string" && x.after !== x.before && x.after.trim() !== "" ? x.after : null;
            // 원고에서 찾지 못한 문구는 확인용 지적으로만 남긴다
            return { kind: String(x.kind ?? "").slice(0, 30), before: x.before, after: found ? after : null, note: String(x.note ?? "") + (found ? "" : " (원고에서 문구를 정확히 찾지 못함)") };
          });
        // 같은 문구 중복 제거
        const seen = new Set<string>();
        replacePendingEdits(
          bookId,
          ch.id,
          stage,
          clean.filter((x) => (seen.has(x.before) ? false : (seen.add(x.before), true))),
        );
        emit(bookId, `${title}: ${ch.idx + 1}장 완료`);
      }
    },
  });
}

// ── 그림 (Codex 로그인) ────────────────────────────────
const NO_TEXT = "No text, letters, numbers, captions, signs or logos anywhere in the image.";
const figPrompt = (style: string, prompt: string) => `${style}. ${prompt} ${NO_TEXT}`;

/** 로그인 끊김·사용량 한도 — 남은 그림을 멈춘다 */
class ImageStop extends Error {}

/** 장 하나에 그림 count장을 넣는다. onlyIfNone이면 이미 AI 그림이 있는 장은 건너뛴다 */
async function illustrateChapter(bookId: string, idx: number, count: number, onlyIfNone: boolean): Promise<number> {
  const book = getBook(bookId);
  const ch = getChapter(bookId, idx);
  if (!book || !ch || !ch.contentMd.trim() || count <= 0) return 0;
  if (onlyIfNone && figuresIn(ch.contentMd).length) return 0;
  const s = bookStructure(book);
  const provider = getProvider(book.provider);
  emit(bookId, `${idx + 1}${s.unitName} 그림 자리 고르는 중`);
  const planJob = startJob({ bookId, type: "figure-plan", chapterIdx: idx, provider: provider.id, model: book.model });
  let plan: FigurePlanOut["figures"];
  try {
    const r = await provider.generateJson<FigurePlanOut>({
      system: systemPrompt(book.type as BookType),
      prompt: figurePlanPrompt(book, ch, count, headingsOf(ch.contentMd)),
      schema: FIGURE_PLAN_SCHEMA,
      model: book.model,
    });
    plan = (Array.isArray(r.json.figures) ? r.json.figures : []).filter((f) => f && typeof f.prompt === "string" && f.prompt.trim()).slice(0, count);
    finishJob(planJob, { status: "done", model: r.model, durationMs: r.durationMs, ...r.usage });
  } catch (e) {
    const msg = errText(e);
    finishJob(planJob, { status: "error", error: msg });
    if (isUsageLimit(msg)) throw new UsageLimitError(msg);
    return 0;
  }
  let n = 0;
  for (const [k, f] of plan.entries()) {
    emit(bookId, `${idx + 1}${s.unitName} 그림 ${k + 1}/${plan.length} 그리는 중`);
    const jid = startJob({ bookId, type: "image", chapterIdx: idx, provider: "codex-image", model: "" });
    const t = Date.now();
    try {
      const buf = await generateImage(figPrompt(s.imageStyle, f.prompt), { format: "jpeg" });
      const caption = String(f.caption ?? "").slice(0, 60);
      const name = saveFigure(bookId, buf, { chapterId: ch.id, caption, prompt: f.prompt, style: s.imageStyle, createdAt: Date.now() });
      const cur = getChapter(bookId, idx)!;
      setChapterContent(bookId, idx, insertFigure(cur.contentMd, String(f.after ?? ""), name, caption));
      finishJob(jid, { status: "done", durationMs: Date.now() - t });
      n++;
    } catch (e) {
      const msg = errText(e);
      finishJob(jid, { status: "error", error: msg, durationMs: Date.now() - t });
      if ((e instanceof ImageError && e.auth) || isImageLimit(msg)) throw new ImageStop(msg);
    }
  }
  return n;
}

/** 이미 쓴 장들에 그림 넣기. force면 그림이 있는 장에도 더 넣는다 */
export function queueIllustrate(bookId: string, opts: { idxs?: number[]; count?: number; force?: boolean } = {}) {
  enqueue({
    bookId,
    label: "그림 넣기",
    run: async () => {
      const book = getBook(bookId);
      if (!book) return;
      const count = Math.max(1, Math.min(3, opts.count ?? (bookStructure(book).images || 2)));
      for (const c of getChapters(bookId)) {
        if (opts.idxs && !opts.idxs.includes(c.idx)) continue;
        if (!c.contentMd.trim() || c.role === "answers") continue;
        try {
          await illustrateChapter(bookId, c.idx, count, !opts.force);
        } catch (e) {
          if (e instanceof ImageStop || e instanceof UsageLimitError) {
            emit(bookId, `그림 넣기를 멈췄습니다: ${(e as Error).message}`);
            return;
          }
          throw e;
        }
      }
    },
  });
}

function chapterWith(bookId: string, name: string) {
  return getChapters(bookId).find((c) => c.contentMd.includes(`assets/${name})`));
}

/** 그림 한 장 다시 그리기 (지시문·캡션을 바꿀 수 있다) */
export function queueRedrawFigure(bookId: string, name: string, prompt?: string, caption?: string) {
  enqueue({
    bookId,
    label: "그림 다시 그리기",
    run: async () => {
      const book = getBook(bookId);
      const ch = chapterWith(bookId, name);
      if (!book || !ch) return;
      const meta = readFigures(bookId)[name];
      const s = bookStructure(book);
      const p = prompt?.trim() || meta?.prompt || caption || ch.title;
      const cap = caption ?? meta?.caption ?? "";
      emit(bookId, `${ch.idx + 1}${s.unitName} 그림 다시 그리는 중`);
      const jid = startJob({ bookId, type: "image", chapterIdx: ch.idx, provider: "codex-image", model: "" });
      const t = Date.now();
      try {
        const buf = await generateImage(figPrompt(s.imageStyle, p), { format: "jpeg" });
        const next = saveFigure(bookId, buf, { chapterId: ch.id, caption: cap, prompt: p, style: s.imageStyle, createdAt: Date.now() });
        const cur = getChapter(bookId, ch.idx)!;
        setChapterContent(bookId, ch.idx, replaceFigure(cur.contentMd, name, next, cap));
        dropFigure(bookId, name);
        finishJob(jid, { status: "done", durationMs: Date.now() - t });
      } catch (e) {
        finishJob(jid, { status: "error", error: errText(e), durationMs: Date.now() - t });
      }
    },
  });
}

/** 그림 빼기 (바로) */
export function removeFigureNow(bookId: string, name: string): boolean {
  const ch = chapterWith(bookId, name);
  if (!ch) return false;
  setChapterContent(bookId, ch.idx, removeFigure(ch.contentMd, name));
  dropFigure(bookId, name);
  return true;
}

/** 캡션만 바꾸기 (바로) */
export function setFigureCaption(bookId: string, name: string, caption: string): boolean {
  const ch = chapterWith(bookId, name);
  if (!ch) return false;
  setChapterContent(bookId, ch.idx, replaceFigure(ch.contentMd, name, name, caption));
  return true;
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
