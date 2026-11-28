import fs from "node:fs";
import { PDFDocument } from "pdf-lib";
import path from "node:path";
import { COVER_H, COVER_W, coverHtml, type CoverInput } from "../covers";
import type { Book, Chapter } from "../db/schema";
import { fileUrl, nodeModule } from "../paths";
import { getBrowser } from "./browser";
import { escapeXml as x, mdToXhtml } from "./markdown";

/** 표지 HTML을 1600×2560 JPG로 캡처 */
export async function renderCoverJpg(template: string, input: CoverInput, workDir: string): Promise<Buffer> {
  const htmlPath = path.join(workDir, "cover.html");
  fs.writeFileSync(htmlPath, coverHtml(template, input, { forFile: true }));
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: COVER_W, height: COVER_H } });
  try {
    await page.goto(fileUrl(htmlPath), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    return await page.screenshot({ type: "jpeg", quality: 92, clip: { x: 0, y: 0, width: COVER_W, height: COVER_H } });
  } finally {
    await page.close();
  }
}

/** A5 조판 PDF. 본문은 Noto Serif KR(OFL) — Chromium이 쓰인 글자만 서브셋으로 내장한다. */
export async function renderPdf(book: Book, chapters: Chapter[], coverJpgPath: string, workDir: string): Promise<Buffer> {
  const serif = fileUrl(nodeModule("@fontsource", "noto-serif-kr"));
  const sans = fileUrl(nodeModule("pretendard", "dist", "web", "static"));
  const title = book.title || "제목 없음";
  const author = book.author || "저자 미상";
  const date = new Date().toISOString().slice(0, 10);
  const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"/>
<link rel="stylesheet" href="${serif}/400.css"/><link rel="stylesheet" href="${serif}/700.css"/>
<link rel="stylesheet" href="${sans}/pretendard.css"/>
<style>
@page { size: A5; margin: 20mm 17mm 22mm; }
html { font-family: 'Noto Serif KR', serif; font-size: 10.2pt; line-height: 1.8; color: #1a1a1a; }
body { margin: 0; word-break: keep-all; overflow-wrap: break-word; }
.title-page { break-after: page; text-align: center; padding-top: 45mm; }
.title-page .t { font-size: 22pt; font-weight: 700; line-height: 1.35; margin-bottom: 5mm; }
.title-page .s { font-size: 11pt; color: #555; margin-bottom: 40mm; }
.title-page .a { font-family: Pretendard, sans-serif; font-size: 11pt; }
.toc { break-after: page; }
.toc h2 { font-family: Pretendard, sans-serif; font-size: 15pt; border: 0; margin: 0 0 8mm; }
.toc ol { list-style: none; padding: 0; margin: 0; }
.toc li { padding: 2.2mm 0; border-bottom: 0.3pt solid #ddd; font-size: 10.5pt; }
.toc li span { color: #8a6a23; font-family: Pretendard, sans-serif; margin-right: 3mm; }
section.chapter { break-before: page; }
h1 { font-family: Pretendard, sans-serif; font-size: 17pt; line-height: 1.4; margin: 12mm 0 10mm; }
h1 .no { display: block; font-size: 9.5pt; font-weight: 600; color: #8a6a23; letter-spacing: .12em; margin-bottom: 2mm; }
h2 { font-family: Pretendard, sans-serif; font-size: 12.5pt; margin: 8mm 0 3mm; padding-bottom: 1.5mm; border-bottom: 0.6pt solid #c9a55c; break-after: avoid; }
h3 { font-family: Pretendard, sans-serif; font-size: 11pt; margin: 6mm 0 2mm; break-after: avoid; }
p { margin: 0 0 3.2mm; orphans: 2; widows: 2; }
ul, ol { margin: 0 0 3.2mm; padding-left: 5mm; }
li { margin-bottom: 1mm; }
blockquote { margin: 4mm 0; padding: 2.5mm 4mm; border-left: 1.2mm solid #c9a55c; background: #f7f3ea; }
table { border-collapse: collapse; width: 100%; margin: 3mm 0 5mm; font-size: 8.8pt; line-height: 1.55; break-inside: avoid; }
th, td { border: 0.4pt solid #aaa; padding: 1.4mm 2mm; vertical-align: top; }
th { background: #eef1f6; font-family: Pretendard, sans-serif; }
pre { white-space: pre-wrap; background: #f4f4f4; padding: 3mm; font-size: 8.5pt; }
.colophon { break-before: page; padding-top: 110mm; font-size: 8.5pt; line-height: 1.9; color: #333; }
.colophon .t { font-weight: 700; font-size: 10pt; }
</style></head><body>
<div class="title-page"><div class="t">${x(title)}</div>${book.subtitle ? `<div class="s">${x(book.subtitle)}</div>` : ""}<div class="a">${x(author)} 지음</div></div>
<div class="toc"><h2>차례</h2><ol>${chapters.map((c, i) => `<li><span>${i + 1}장</span>${x(c.title)}</li>`).join("")}</ol></div>
${chapters
  .map(
    (c, i) => `<section class="chapter"><h1><span class="no">${i + 1}장</span>${x(c.title)}</h1>${mdToXhtml(c.contentMd || "(본문이 아직 없습니다)")}</section>`,
  )
  .join("\n")}
<div class="colophon"><p class="t">${x(title)}</p><p>발행일 ${date}<br/>지은이 ${x(author)}<br/>펴낸곳 ${x(book.publisher || author)}</p>
<p>이 책의 저작권은 지은이에게 있습니다. 저작권자의 허락 없이 내용의 전부 또는 일부를 복제·전재할 수 없습니다.<br/>이 책은 AI 글쓰기 도구의 도움을 받아 제작되었습니다.</p></div>
</body></html>`;
  const htmlPath = path.join(workDir, "book.html");
  fs.writeFileSync(htmlPath, html);
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.goto(fileUrl(htmlPath), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const body = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: `<div style="width:100%;text-align:center;font-size:7pt;color:#888;font-family:sans-serif"><span class="pageNumber"></span></div>`,
    });
    // 표지는 쪽 번호 없이 따로 만들어 맨 앞에 붙인다
    const coverPdf = await renderCoverPage(coverJpgPath, workDir);
    const merged = await PDFDocument.create();
    for (const src of [coverPdf, body]) {
      const doc = await PDFDocument.load(src);
      const pages = await merged.copyPages(doc, doc.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }
    merged.setTitle(title);
    merged.setAuthor(author);
    merged.setLanguage("ko-KR");
    merged.setCreator("makeebook");
    return Buffer.from(await merged.save());
  } finally {
    await page.close();
  }
}

async function renderCoverPage(coverJpgPath: string, workDir: string): Promise<Buffer> {
  const htmlPath = path.join(workDir, "cover-page.html");
  fs.writeFileSync(
    htmlPath,
    `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>@page{size:A5;margin:0}html,body{margin:0}img{width:148mm;height:210mm;object-fit:cover;display:block}</style></head><body><img src="${fileUrl(coverJpgPath)}"/></body></html>`,
  );
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.goto(fileUrl(htmlPath), { waitUntil: "load" });
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await page.close();
  }
}
