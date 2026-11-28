import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { getBook, getChapters, updateBook } from "../books";
import { COVER_TEMPLATES, COVER_W, COVER_H } from "../covers";
import type { Book } from "../db/schema";
import { bookDir, bookOutDir } from "../paths";
import { copyExports } from "../workspace";
import { BOOK_TYPES, type BookType, type MetadataOut } from "../prompts";
import { parseLayout, spineWidth, TRIMS } from "../typeset/layout";
import { bookFileBase, buildPagedDoc, renderPagedPdf } from "../typeset/paged";
import { buildEpub } from "./epub";
import { epubCheck, type EpubCheckResult } from "./epubcheck";
import { coverPagePdf, mergePdfs, printCoverPdf, renderCoverJpg, renderMockup } from "./render";

export interface ExportResult {
  at: number;
  files: { name: string; size: number }[];
  epubcheck: EpubCheckResult;
  checklist: { store: string; items: { label: string; ok: boolean | null; note?: string }[] }[];
  print?: { pages: number; ebookPages: number; answersPages: number; spineMm: number; trim: string; timings: Record<string, number> };
}

export const PACKAGE_NAME = "store-package.zip";

export const FILE_ORDER = [
  PACKAGE_NAME,
  "book.epub",
  "ebook.pdf",
  "print-interior.pdf",
  "print-cover.pdf",
  "answers.pdf",
  "cover.jpg",
  "mockup-3d.png",
  "metadata.txt",
] as const;

export function coverInputOf(book: Book) {
  return {
    title: book.title || "제목 없음",
    subtitle: book.subtitle,
    author: book.author || "저자",
    publisher: book.publisher,
    typeLabel: BOOK_TYPES[book.type as BookType]?.label ?? "",
    color: book.coverColor,
  };
}

function metadataText(book: Book, chapterTitles: string[], meta: MetadataOut | null) {
  const line = "─".repeat(40);
  return [
    `■ 스토어 등록 정보 — ${book.title}`,
    "각 항목을 스토어 등록 화면에 복사해 붙여 넣으세요.",
    line,
    `제목: ${book.title}`,
    `부제: ${book.subtitle}`,
    `저자: ${book.author}`,
    `출판사(펴낸곳): ${book.publisher || book.author}`,
    `언어: 한국어`,
    `분류(추천): ${meta?.category ?? ""}`,
    `권장 판매가: ${meta?.price_krw ? meta.price_krw.toLocaleString("ko-KR") + "원" : ""}`,
    `검색 키워드: ${meta?.keywords?.join(", ") ?? ""}`,
    line,
    "[한 줄 소개]",
    meta?.description_short ?? "",
    "",
    "[책 소개]",
    meta?.description_long ?? "",
    "",
    "[이런 분께 추천합니다]",
    meta?.target_reader ?? "",
    "",
    "[저자 소개]",
    meta?.author_bio ?? "",
    "",
    "[목차]",
    ...chapterTitles.map((t, i) => `${i + 1}. ${t}`),
    line,
    ...(book.source === "ai"
      ? ["※ AI 생성 콘텐츠 고지: 이 책은 AI 글쓰기 도구의 도움을 받아 제작되었습니다.", "   스토어가 AI 사용 여부를 묻는 경우 사실대로 표시하세요."]
      : ["※ 원고에 AI 도구를 사용했다면 스토어가 묻는 AI 사용 여부를 사실대로 표시하세요."]),
  ].join("\n");
}

const g = globalThis as unknown as { __makeebookRenderLock?: Promise<unknown>; __makeebookExportStep?: Map<string, string> };
/** 진행 단계 (화면 표시용) */
export const exportSteps: Map<string, string> = (g.__makeebookExportStep ??= new Map());

/** Chromium 조판은 한 번에 하나씩 (메모리 보호) */
function withRenderLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = g.__makeebookRenderLock ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  g.__makeebookRenderLock = next.catch(() => undefined);
  return next;
}

/** EPUB·전자책 PDF·인쇄용 PDF·표지·목업·메타데이터를 만들고 스토어 패키지(zip)로 묶는다 */
export function exportBook(bookId: string): Promise<ExportResult> {
  exportSteps.set(bookId, "차례를 기다리는 중");
  return withRenderLock(() => doExport(bookId)).finally(() => exportSteps.delete(bookId));
}

async function doExport(bookId: string): Promise<ExportResult> {
  const book = getBook(bookId);
  if (!book) throw new Error("책을 찾을 수 없습니다");
  const chapters = getChapters(bookId);
  const out = bookOutDir(bookId);
  const root = bookDir(bookId);
  const meta: MetadataOut | null = book.metadataJson ? JSON.parse(book.metadataJson) : null;
  const layout = parseLayout(book.layoutJson, book.type);
  const trim = TRIMS[layout.trim];
  const step = (s: string) => exportSteps.set(bookId, s);
  const timings: Record<string, number> = {};
  async function time<T>(k: string, fn: () => Promise<T>): Promise<T> {
    const t = Date.now();
    const r = await fn();
    timings[k] = Date.now() - t;
    return r;
  }

  // 지난 결과 정리 (이번에 안 만드는 파일이 남지 않게)
  for (const f of [...FILE_ORDER, "book.pdf"]) fs.rmSync(path.join(out, f), { force: true });

  step("표지 만드는 중");
  const coverJpg = await renderCoverJpg(book.coverTemplate, coverInputOf(book), out);
  const coverPath = path.join(out, "cover.jpg");
  fs.writeFileSync(coverPath, coverJpg);

  step("EPUB 만드는 중");
  const epub = await time("epub", () =>
    buildEpub({ book, chapters, layout, coverJpg, bookRoot: root, identifier: `urn:uuid:${uuidFromId(book.id)}` }),
  );
  const epubPath = path.join(out, "book.epub");
  fs.writeFileSync(epubPath, epub);

  const docBase = { book, chapters, layout, mode: "file" as const, baseHref: bookFileBase(bookId) };
  const title = book.title || "제목 없음";
  const author = book.author || "저자 미상";

  step("전자책 PDF 조판 중");
  const ebookDoc = buildPagedDoc({ ...docBase, target: "ebook" });
  const ebook = await time("ebookPdf", () =>
    renderPagedPdf(ebookDoc.html, out, "ebook", { onProgress: (n) => step(`전자책 PDF 조판 중 · ${n}쪽`) }),
  );
  // 판형 비율에 맞춘 표지 (전자책 PDF 첫 쪽·인쇄 표지 전개도용)
  const trimCoverPath = path.join(out, "cover-trim.jpg");
  fs.writeFileSync(trimCoverPath, await renderCoverJpg(book.coverTemplate, coverInputOf(book), out, Math.round((COVER_W * trim.h) / trim.w)));
  const coverPage = await coverPagePdf(trimCoverPath, trim.w, trim.h, out);
  fs.writeFileSync(path.join(out, "ebook.pdf"), await mergePdfs([coverPage, ebook.pdf], { title, author }));

  step("인쇄용 PDF 조판 중");
  const printDoc = buildPagedDoc({ ...docBase, target: "print" });
  const print = await time("printPdf", () =>
    renderPagedPdf(printDoc.html, out, "print", { onProgress: (n) => step(`인쇄용 PDF 조판 중 · ${n}쪽`) }),
  );
  fs.writeFileSync(path.join(out, "print-interior.pdf"), await mergePdfs([print.pdf], { title, author }));

  let answersPages = 0;
  if (layout.answerMode === "separate" && printDoc.hasAnswersDoc) {
    step("정답 별책 조판 중");
    const ansDoc = buildPagedDoc({ ...docBase, target: "print", answersOnly: true });
    const ans = await time("answersPdf", () => renderPagedPdf(ansDoc.html, out, "answers"));
    answersPages = ans.pages;
    fs.writeFileSync(path.join(out, "answers.pdf"), await mergePdfs([ans.pdf], { title: `${title} — 정답 및 해설`, author }));
  }

  step("인쇄 표지·목업 만드는 중");
  const spine = spineWidth(print.pages, layout);
  const color = book.coverColor || COVER_TEMPLATES[book.coverTemplate]?.defaultColor || "#1e3a5f";
  fs.writeFileSync(
    path.join(out, "print-cover.pdf"),
    await printCoverPdf(
      {
        coverJpgPath: trimCoverPath,
        template: book.coverTemplate,
        color,
        title,
        author,
        publisher: book.publisher || author,
        blurb: meta?.description_long || meta?.description_short || book.subtitle || "",
        trimW: trim.w,
        trimH: trim.h,
        spineMm: spine,
      },
      out,
    ),
  );
  fs.writeFileSync(path.join(out, "mockup-3d.png"), await renderMockup(coverPath, color, out));

  const metaTxt = metadataText(book, chapters.filter((c) => c.role !== "answers").map((c) => c.title), meta);
  fs.writeFileSync(path.join(out, "metadata.txt"), "﻿" + metaTxt.replace(/\n/g, "\r\n"));

  step("EPUBCheck 검증 중");
  const check = await epubCheck(epubPath);
  const checkTxt = [
    `EPUBCheck ${check.version ?? ""}`,
    `치명적 오류 ${check.fatal} / 오류 ${check.errors} / 경고 ${check.warnings}`,
    ...check.messages.map((m) => `[${m.severity}] ${m.id} ${m.location ?? ""} ${m.message}`),
    check.note ?? "",
  ].join("\n");
  fs.writeFileSync(path.join(out, "epubcheck-report.txt"), "﻿" + checkTxt.replace(/\n/g, "\r\n"));

  step("패키지 묶는 중");
  const zip = new JSZip();
  for (const f of [...FILE_ORDER.filter((f) => f !== PACKAGE_NAME), "epubcheck-report.txt"]) {
    const p = path.join(out, f);
    if (fs.existsSync(p)) zip.file(f, fs.readFileSync(p));
  }
  fs.writeFileSync(path.join(out, PACKAGE_NAME), await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));

  const allWritten = chapters.length > 0 && chapters.every((c) => c.contentMd.trim());
  const epubOk = check.available ? check.fatal + check.errors === 0 : null;
  const hasMeta = !!meta;
  const result: ExportResult = {
    at: Date.now(),
    files: FILE_ORDER.filter((name) => fs.existsSync(path.join(out, name))).map((name) => ({
      name,
      size: fs.statSync(path.join(out, name)).size,
    })),
    epubcheck: check,
    print: { pages: print.pages, ebookPages: ebook.pages + 1, answersPages, spineMm: spine, trim: trim.label, timings },
    checklist: [
      {
        store: "교보문고 퍼플 (전자책)",
        items: [
          { label: "본문 전체 작성 완료", ok: allWritten },
          { label: "EPUB 3 (EPUBCheck 통과)", ok: epubOk },
          { label: "전자책 PDF", ok: true, note: `${trim.label} · ${ebook.pages + 1}쪽` },
          { label: "표지 이미지", ok: true, note: `${COVER_W}×${COVER_H} JPG` },
          { label: "책 소개·키워드·분류", ok: hasMeta },
          { label: "ISBN", ok: null, note: "퍼플 등록 시 발급 신청 (직접 확인)" },
        ],
      },
      {
        store: "교보문고 퍼플 (종이책 POD)",
        items: [
          { label: "인쇄용 본문 PDF", ok: true, note: `${trim.label} · ${print.pages}쪽` },
          { label: "재단 여백 3mm", ok: layout.print.bleed, note: layout.print.bleed ? undefined : "조판 탭에서 켜세요" },
          { label: "표지 전개도 (책등 포함)", ok: true, note: `책등 ${spine}mm — 업체가 안내하는 종이 두께로 조정` },
          { label: "쪽수 짝수", ok: print.pages % 2 === 0 },
          { label: "인쇄 사양·가격 설정", ok: null, note: "퍼플 POD 화면에서 직접" },
        ],
      },
      {
        store: "Apple Books",
        items: [
          { label: "EPUB 3 형식", ok: true },
          { label: "EPUBCheck 오류 0개", ok: epubOk, note: check.available ? undefined : "EPUBCheck 미설치" },
          { label: "표지 가로 1400px 이상", ok: COVER_W >= 1400, note: `${COVER_W}px` },
          { label: "책 소개", ok: hasMeta },
          { label: "Apple Books for Authors 계정·세금 정보", ok: null, note: "직접 준비" },
        ],
      },
      {
        store: "Google Play Books",
        items: [
          { label: "EPUB (권장) 또는 PDF", ok: true },
          { label: "EPUBCheck 오류 0개", ok: epubOk },
          { label: "표지 이미지", ok: true },
          { label: "책 소개·저자 소개", ok: hasMeta },
          { label: "Play Books 파트너 센터 계정·정산 정보", ok: null, note: "직접 준비" },
        ],
      },
    ],
  };
  updateBook(bookId, { lastExportJson: JSON.stringify(result) });
  try {
    copyExports(bookId, out, result.files.map((f) => f.name));
  } catch (e) {
    console.error("[workspace] 내보낸 파일 복사 실패", e);
  }
  return result;
}

/** 책 id로 항상 같은 UUID 형식 식별자를 만든다 (재출력해도 식별자가 바뀌지 않게) */
function uuidFromId(id: string) {
  const hex = Buffer.from(id.padEnd(16, "0")).toString("hex").slice(0, 32).padEnd(32, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
