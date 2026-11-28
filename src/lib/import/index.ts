/**
 * 원고 가져오기: 파일 여러 개(MD·TXT·HTML·DOCX·HWPX·PDF·ZIP) → 검토용 초안 → 책 만들기.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { nanoid } from "nanoid";
import { createBook, replaceOutline, setChapterContent, updateBook, updateChapter } from "../books";
import { normalizeMmd, mmdStats } from "../mmd/normalize";
import { DATA_DIR, bookDir, ensureDir } from "../paths";
import { defaultLayout } from "../typeset/layout";
import { docxToMmd } from "./docx";
import { htmlToMmd } from "./html";
import { hwpxToMmd } from "./hwpx";
import { pdfToMmd } from "./pdf";
import { splitDoc, titleFromFile, type SplitMode } from "./split";
import type { AssetSink, ConvertedDoc, DraftChapter, ImportDraft } from "./types";

export * from "./types";

export const IMPORT_LIMITS = {
  maxFileBytes: 200 * 1024 * 1024,
  maxTotalBytes: 400 * 1024 * 1024,
  maxZipEntries: 3000,
  maxZipUnpacked: 800 * 1024 * 1024,
};

const DOC_EXT = new Set([".md", ".markdown", ".txt", ".html", ".htm", ".docx", ".hwpx", ".pdf"]);
const IMG_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"]);

export interface InputFile {
  name: string;
  data: Buffer;
}

interface Job {
  id: string;
  status: "running" | "done" | "error";
  step: string;
  draft?: ImportDraft;
  error?: string;
  ownerId: string;
  startedAt: number;
}

const g = globalThis as unknown as { __makeebookImports?: Map<string, Job> };
const jobs: Map<string, Job> = (g.__makeebookImports ??= new Map());

export function importDir(id: string) {
  return path.join(DATA_DIR, "imports", id);
}

export function getImportJob(id: string): Job | undefined {
  const j = jobs.get(id);
  if (j) return j;
  // 서버 재시작 뒤에도 저장된 초안은 이어서 쓸 수 있게
  const f = path.join(importDir(id), "draft.json");
  if (fs.existsSync(f)) {
    const draft = JSON.parse(fs.readFileSync(f, "utf8")) as ImportDraft & { ownerId?: string };
    return { id, status: "done", step: "완료", draft, ownerId: draft.ownerId ?? "", startedAt: 0 };
  }
  return undefined;
}

/** 텍스트 파일 인코딩: UTF-8(BOM 포함) 우선, 깨지면 EUC-KR(CP949) */
function decodeText(buf: Buffer): string {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  if (!utf8.includes("�")) return utf8.replace(/^﻿/, "");
  try {
    return new TextDecoder("euc-kr").decode(buf);
  } catch {
    return utf8;
  }
}

function makeSink(dir: string, archive: Map<string, Buffer>, prefix = ""): AssetSink & { list: () => { name: string; size: number }[] } {
  ensureDir(dir);
  const byHash = new Map<string, string>();
  const names: { name: string; size: number }[] = [];
  let n = 0;
  return {
    add(data, ext, hint = "img") {
      const hash = crypto.createHash("sha1").update(data).digest("hex");
      const hit = byHash.get(hash);
      if (hit) return `assets/${hit}`;
      const safeExt = (ext || "png").toLowerCase().replace(/[^a-z0-9]/g, "").replace("jpeg", "jpg") || "png";
      const name = `${prefix}${hint.replace(/[^\w-]/g, "").slice(0, 16) || "img"}-${String(++n).padStart(4, "0")}.${safeExt}`;
      fs.writeFileSync(path.join(dir, name), data);
      byHash.set(hash, name);
      names.push({ name, size: data.length });
      return `assets/${name}`;
    },
    resolve(fromFile, rel) {
      const joined = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile.replace(/\\/g, "/")), rel.replace(/\\/g, "/")));
      return archive.get(joined) ?? archive.get(joined.replace(/^\.\//, ""));
    },
    list: () => names,
  };
}

/** md/txt 안의 그림 참조(상대 경로)를 assets/로 옮긴다 */
function mdImages(md: string, sourceFile: string, sink: AssetSink, warnings: string[]) {
  return md.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (m, alt: string, src: string) => {
    if (src.startsWith("assets/")) {
      const data = sink.resolve(sourceFile, src);
      return data ? `![${alt}](${sink.add(data, src.split(".").pop() ?? "png", "md")})` : m;
    }
    if (/^(https?:)?\/\//.test(src)) {
      warnings.push(`외부 그림 주소는 넣을 수 없습니다: ${src.slice(0, 60)}`);
      return `[그림: ${alt || src}]`;
    }
    const data = sink.resolve(sourceFile, decodeURIComponent(src));
    if (!data) {
      warnings.push(`그림 파일을 찾지 못했습니다: ${src}`);
      return `[그림: ${alt || src}]`;
    }
    return `![${alt}](${sink.add(data, src.split(".").pop() ?? "png", "md")})`;
  });
}

async function convertOne(name: string, data: Buffer, sink: AssetSink, step: (s: string) => void): Promise<ConvertedDoc> {
  const ext = path.extname(name).toLowerCase();
  if (ext === ".md" || ext === ".markdown" || ext === ".txt") {
    const warnings: string[] = [];
    const md = mdImages(decodeText(data), name, sink, warnings);
    return { sourceFile: name, kind: ext === ".txt" ? "TXT" : "MD", md, warnings };
  }
  if (ext === ".html" || ext === ".htm") {
    const r = htmlToMmd(decodeText(data), name, sink);
    return { sourceFile: name, kind: "HTML", md: r.md, title: r.title, warnings: r.warnings };
  }
  if (ext === ".docx") return docxToMmd(data, name, sink);
  if (ext === ".hwpx") return hwpxToMmd(data, name, sink);
  if (ext === ".pdf") return pdfToMmd(data, name, sink, { onProgress: (d, t) => step(`${name} 읽는 중 · ${d}/${t}쪽`) });
  throw new Error(`${name}: 지원하지 않는 형식입니다`);
}

/** 업로드 파일 목록 → zip은 풀고 문서/그림으로 나눈다 */
async function expand(files: InputFile[]) {
  const docs: InputFile[] = [];
  const archive = new Map<string, Buffer>();
  const warnings: string[] = [];
  for (const f of files) {
    const ext = path.extname(f.name).toLowerCase();
    if (ext === ".zip") {
      const zip = await JSZip.loadAsync(f.data);
      const entries = Object.values(zip.files).filter((e) => !e.dir && !/(^|\/)(__MACOSX|\.)/.test(e.name));
      if (entries.length > IMPORT_LIMITS.maxZipEntries) throw new Error(`${f.name}: 파일이 너무 많습니다 (${entries.length}개)`);
      let unpacked = 0;
      for (const e of entries) {
        const buf = await e.async("nodebuffer");
        unpacked += buf.length;
        if (unpacked > IMPORT_LIMITS.maxZipUnpacked) throw new Error(`${f.name}: 압축을 푼 크기가 너무 큽니다`);
        const name = e.name.replace(/\\/g, "/");
        archive.set(name, buf);
        const ex = path.extname(name).toLowerCase();
        if (DOC_EXT.has(ex)) docs.push({ name, data: buf });
      }
    } else if (DOC_EXT.has(ext)) {
      docs.push(f);
      archive.set(f.name, f.data);
    } else if (IMG_EXT.has(ext)) {
      archive.set(f.name, f.data);
    } else warnings.push(`${f.name}: 지원하지 않는 형식이라 건너뜁니다`);
  }
  // 파일 이름 순서 = 장 순서 (숫자는 자연 정렬)
  docs.sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));
  return { docs, archive, warnings };
}

export function startImport(files: InputFile[], opts: { split?: SplitMode; ownerId?: string } = {}): string {
  const id = nanoid(10);
  const job: Job = { id, status: "running", step: "파일 확인 중", ownerId: opts.ownerId ?? "", startedAt: Date.now() };
  jobs.set(id, job);
  void runImport(job, files, opts.split ?? "auto").catch((e) => {
    console.error("[import]", e);
    job.status = "error";
    job.error = (e as Error).message;
  });
  return id;
}

async function runImport(job: Job, files: InputFile[], split: SplitMode) {
  const dir = ensureDir(importDir(job.id));
  const { docs, archive, warnings } = await expand(files);
  if (!docs.length) throw new Error("원고 파일(MD·TXT·HTML·DOCX·HWPX·PDF)이 없습니다");
  const sink = makeSink(path.join(dir, "assets"), archive);
  const chapters: DraftChapter[] = [];
  const fileInfo: ImportDraft["files"] = [];
  let title = "";
  for (const [i, d] of docs.entries()) {
    job.step = `${d.name} 변환 중 (${i + 1}/${docs.length})`;
    const conv = await convertOne(d.name, d.data, sink, (s) => (job.step = s));
    warnings.push(...conv.warnings.map((w) => `${d.name}: ${w}`));
    if (!title && conv.title) title = conv.title;
    // 파일이 여러 개면 파일 하나 = 장 하나가 기본, 파일 안에 # 제목이 여럿이면 그걸로 나눈다
    const mode: SplitMode = split === "auto" && docs.length > 1 && !conv.sections ? "auto" : split;
    const chs = splitDoc(conv, mode);
    for (const c of chs) chapters.push({ ...c, contentMd: normalizeMmd(c.contentMd) });
    fileInfo.push({ name: d.name, kind: conv.kind, chars: conv.md.length });
  }
  const stats = chapters.map((c) => mmdStats(c.contentMd));
  const questions = stats.reduce((s, x) => s + x.questions + x.answers, 0);
  const draft: ImportDraft & { ownerId: string } = {
    id: job.id,
    title: title || (docs.length === 1 ? titleFromFile(docs[0].name) : ""),
    subtitle: "",
    chapters,
    assets: sink.list(),
    warnings: [...new Set(warnings)].slice(0, 60),
    files: fileInfo,
    suggestedType: questions >= 10 ? "exam" : "practical",
    ownerId: job.ownerId,
  };
  fs.writeFileSync(path.join(dir, "draft.json"), JSON.stringify(draft));
  job.draft = draft;
  job.status = "done";
  job.step = "완료";
}

/**
 * 이미 있는 책에 원고 파일을 다시 넣는다 (외부 AI로 장을 써 온 경우).
 * 파일 이름 앞 번호(01-…)가 있으면 그 번째 장, 없으면 제목이 같은 장을 바꾼다.
 */
export async function reimportIntoBook(bookId: string, files: InputFile[], opts: { dryRun?: boolean } = {}) {
  const { docs, archive, warnings } = await expand(files);
  if (!docs.length) throw new Error("원고 파일이 없습니다");
  const sink = makeSink(path.join(bookDir(bookId), "assets"), archive, `r${nanoid(4)}-`);
  const { getChapters } = await import("../books");
  const chapters = getChapters(bookId);
  const replaced: string[] = [];
  const skipped: string[] = [];
  const changes: { idx: number; title: string; beforeChars: number; afterChars: number; same: boolean }[] = [];
  for (const d of docs) {
    const base = d.name.replace(/^.*[\/]/, "");
    if (/^점검목록\.md$/i.test(base)) continue; // 원고 내보내기에 딸린 목록
    const conv = await convertOne(d.name, d.data, sink, () => undefined);
    warnings.push(...conv.warnings.map((w) => `${d.name}: ${w}`));
    const num = /^(\d{1,3})[\s._-]/.exec(base);
    // 번호 붙은 파일은 파일 하나 = 장 하나 (## 절 제목에서 나누지 않는다)
    const parts = splitDoc(conv, num ? "file" : "auto");
    parts.forEach((c, k) => {
      let target = num && parts.length === 1 ? chapters[Number(num[1]) - 1] : undefined;
      target ??= chapters.find((x) => x.title.replace(/\s/g, "") === c.title.replace(/\s/g, ""));
      if (!target) {
        skipped.push(`${d.name}${parts.length > 1 ? ` (${k + 1})` : ""}: "${c.title}"와 맞는 장이 없습니다`);
        return;
      }
      const md = normalizeMmd(c.contentMd);
      changes.push({ idx: target.idx, title: target.title, beforeChars: target.contentMd.length, afterChars: md.length, same: md.trim() === target.contentMd.trim() });
      if (!opts.dryRun) setChapterContent(bookId, target.idx, md);
      replaced.push(`${target.idx + 1}. ${target.title}`);
    });
  }
  if (opts.dryRun) return { replaced, skipped, changes, warnings: warnings.slice(0, 20) };
  const all = getChapters(bookId);
  if (all.length && all.every((c) => c.contentMd.trim())) updateBook(bookId, { status: "written", error: null });
  else updateBook(bookId, {});
  return { replaced, skipped, changes, warnings: warnings.slice(0, 20) };
}

export interface ConfirmInput {
  title: string;
  subtitle?: string;
  author?: string;
  publisher?: string;
  type: "practical" | "exam" | "essay" | "story";
  chapters: DraftChapter[];
  ownerId?: string;
}

/** 검토를 마친 초안으로 책을 만든다 */
export function confirmImport(importId: string, input: ConfirmInput) {
  const dir = importDir(importId);
  const chapters = input.chapters.filter((c) => c.title.trim() || c.contentMd.trim());
  if (!chapters.length) throw new Error("장이 하나도 없습니다");
  const coverTemplate = input.type === "exam" ? "exam" : input.type === "essay" ? "essay" : input.type === "story" ? "story" : "bold";
  const book = createBook({
    type: input.type,
    topic: input.title || "가져온 원고",
    audience: "",
    tone: "",
    notes: "",
    chapterCount: chapters.length,
    chapterLength: "medium",
    provider: "claude",
    model: "",
    author: (input.author ?? "").slice(0, 100),
    publisher: (input.publisher ?? "").slice(0, 100),
    coverTemplate,
  });
  replaceOutline(book.id, chapters.map((c) => ({ title: c.title.slice(0, 200) || "제목 없음", summary: "" })));
  chapters.forEach((c, i) =>
    updateChapter(book.id, i, {
      contentMd: c.contentMd,
      status: "done",
      part: (c.part ?? "").slice(0, 200),
      role: ["front", "body", "answers", "appendix"].includes(c.role) ? c.role : "body",
      sourceFile: (c.sourceFile ?? "").slice(0, 300),
    }),
  );
  const layout = { ...defaultLayout(input.type), chapterNumbers: false };
  updateBook(book.id, {
    title: input.title.slice(0, 200),
    subtitle: (input.subtitle ?? "").slice(0, 300),
    status: "written",
    source: "import",
    ownerId: input.ownerId ?? "",
    layoutJson: JSON.stringify(layout),
  });
  // 그림 옮기기
  const src = path.join(dir, "assets");
  if (fs.existsSync(src)) {
    const dst = ensureDir(path.join(bookDir(book.id), "assets"));
    for (const f of fs.readdirSync(src)) fs.renameSync(path.join(src, f), path.join(dst, f));
  }
  fs.rmSync(dir, { recursive: true, force: true });
  jobs.delete(importId);
  return book.id;
}
