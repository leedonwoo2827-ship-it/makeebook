import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { getBook, getChapters, updateBook } from "../books";
import { COVER_W, COVER_H } from "../covers";
import type { Book } from "../db/schema";
import { bookOutDir } from "../paths";
import { BOOK_TYPES, type BookType, type MetadataOut } from "../prompts";
import { buildEpub } from "./epub";
import { epubCheck, type EpubCheckResult } from "./epubcheck";
import { renderCoverJpg, renderPdf } from "./render";

export interface ExportResult {
  at: number;
  files: { name: string; size: number }[];
  epubcheck: EpubCheckResult;
  checklist: { store: string; items: { label: string; ok: boolean | null; note?: string }[] }[];
}

export const PACKAGE_NAME = "store-package.zip";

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
    ...chapterTitles.map((t, i) => `${i + 1}장. ${t}`),
    line,
    "※ AI 생성 콘텐츠 고지: 이 책은 AI 글쓰기 도구의 도움을 받아 제작되었습니다.",
    "   스토어가 AI 사용 여부를 묻는 경우 사실대로 표시하세요.",
  ].join("\n");
}

/** EPUB·PDF·표지·메타데이터를 만들고 스토어 패키지(zip)로 묶는다 */
export async function exportBook(bookId: string): Promise<ExportResult> {
  const book = getBook(bookId);
  if (!book) throw new Error("책을 찾을 수 없습니다");
  const chapters = getChapters(bookId);
  const out = bookOutDir(bookId);
  const meta: MetadataOut | null = book.metadataJson ? JSON.parse(book.metadataJson) : null;

  const coverJpg = await renderCoverJpg(book.coverTemplate, coverInputOf(book), out);
  const coverPath = path.join(out, "cover.jpg");
  fs.writeFileSync(coverPath, coverJpg);

  const epub = await buildEpub({ book, chapters, coverJpg, identifier: `urn:uuid:${uuidFromId(book.id)}` });
  const epubPath = path.join(out, "book.epub");
  fs.writeFileSync(epubPath, epub);

  const pdf = await renderPdf(book, chapters, coverPath, out);
  fs.writeFileSync(path.join(out, "book.pdf"), pdf);

  const metaTxt = metadataText(book, chapters.map((c) => c.title), meta);
  fs.writeFileSync(path.join(out, "metadata.txt"), "﻿" + metaTxt.replace(/\n/g, "\r\n"));

  const check = await epubCheck(epubPath);
  const checkTxt = [
    `EPUBCheck ${check.version ?? ""}`,
    `치명적 오류 ${check.fatal} / 오류 ${check.errors} / 경고 ${check.warnings}`,
    ...check.messages.map((m) => `[${m.severity}] ${m.id} ${m.location ?? ""} ${m.message}`),
    check.note ?? "",
  ].join("\n");
  fs.writeFileSync(path.join(out, "epubcheck-report.txt"), "﻿" + checkTxt.replace(/\n/g, "\r\n"));

  const zip = new JSZip();
  for (const f of ["book.epub", "book.pdf", "cover.jpg", "metadata.txt", "epubcheck-report.txt"]) {
    zip.file(f, fs.readFileSync(path.join(out, f)));
  }
  fs.writeFileSync(path.join(out, PACKAGE_NAME), await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));

  const allWritten = chapters.length > 0 && chapters.every((c) => c.status === "done" && c.contentMd);
  const epubOk = check.available ? check.fatal + check.errors === 0 : null;
  const hasMeta = !!meta;
  const result: ExportResult = {
    at: Date.now(),
    files: ["book.epub", "book.pdf", "cover.jpg", "metadata.txt", PACKAGE_NAME].map((name) => ({
      name,
      size: fs.statSync(path.join(out, name)).size,
    })),
    epubcheck: check,
    checklist: [
      {
        store: "교보문고 퍼플 (PubPle)",
        items: [
          { label: "본문 전체 작성 완료", ok: allWritten },
          { label: "EPUB 파일", ok: true },
          { label: "PDF 파일 (A5)", ok: true },
          { label: "표지 이미지", ok: true, note: `${COVER_W}×${COVER_H} JPG` },
          { label: "책 소개·키워드·분류", ok: hasMeta },
          { label: "ISBN", ok: null, note: "퍼플 등록 시 발급 신청 (직접 확인)" },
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
  return result;
}

/** 책 id로 항상 같은 UUID 형식 식별자를 만든다 (재출력해도 식별자가 바뀌지 않게) */
function uuidFromId(id: string) {
  const hex = Buffer.from(id.padEnd(16, "0")).toString("hex").slice(0, 32).padEnd(32, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
