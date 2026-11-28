import fs from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { COVER_H, COVER_TEMPLATES, COVER_W, coverHtml, type CoverInput } from "../covers";
import { escapeXml as x } from "../mmd/render";
import { fileUrl, nodeModule } from "../paths";
import { getBrowser } from "./browser";

/** 표지 HTML을 1600×2560 JPG로 캡처 */
export async function renderCoverJpg(template: string, input: CoverInput, workDir: string, height = COVER_H): Promise<Buffer> {
  const htmlPath = path.join(workDir, height === COVER_H ? "cover.html" : "cover-trim.html");
  fs.writeFileSync(htmlPath, coverHtml(template, input, { forFile: true, height }));
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: COVER_W, height } });
  try {
    await page.goto(fileUrl(htmlPath), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    return await page.screenshot({ type: "jpeg", quality: 92, clip: { x: 0, y: 0, width: COVER_W, height } });
  } finally {
    await page.close();
  }
}

async function htmlToPdf(html: string, workDir: string, name: string): Promise<Buffer> {
  const htmlPath = path.join(workDir, `${name}.html`);
  fs.writeFileSync(htmlPath, html);
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.goto(fileUrl(htmlPath), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await page.close();
  }
}

/** 전자책 PDF 맨 앞에 붙일 표지 한 쪽 (본문과 같은 판형) */
export function coverPagePdf(coverJpgPath: string, wMm: number, hMm: number, workDir: string) {
  return htmlToPdf(
    `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>@page{size:${wMm}mm ${hMm}mm;margin:0}html,body{margin:0}img{width:${wMm}mm;height:${hMm}mm;object-fit:cover;display:block}</style></head><body><img src="${fileUrl(coverJpgPath)}"/></body></html>`,
    workDir,
    "cover-page",
  );
}

/** PDF 여러 개를 순서대로 합친다 */
export async function mergePdfs(parts: Buffer[], meta: { title: string; author: string }): Promise<Buffer> {
  const merged = await PDFDocument.create();
  for (const src of parts) {
    const doc = await PDFDocument.load(src);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
  }
  merged.setTitle(meta.title);
  merged.setAuthor(meta.author);
  merged.setLanguage("ko-KR");
  merged.setCreator("makeebook");
  return Buffer.from(await merged.save());
}

export interface PrintCoverInput {
  coverJpgPath: string;
  template: string;
  color: string;
  title: string;
  author: string;
  publisher: string;
  blurb: string;
  trimW: number;
  trimH: number;
  spineMm: number;
}

/**
 * 인쇄용 표지 전개도: [뒤표지 | 책등 | 앞표지] + 사방 재단 여백 3mm.
 * 앞표지는 전자책 표지 이미지를 그대로 쓰고, 뒤표지·책등은 표지 대표색으로 칠한다.
 */
export function printCoverPdf(c: PrintCoverInput, workDir: string) {
  const bleed = 3;
  const W = c.trimW * 2 + c.spineMm + bleed * 2;
  const H = c.trimH + bleed * 2;
  const color = c.color || COVER_TEMPLATES[c.template]?.defaultColor || "#1e3a5f";
  const sans = fileUrl(nodeModule("pretendard", "dist", "web", "static"));
  const spineFont = Math.max(6, Math.min(14, c.spineMm * 0.55));
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<link rel="stylesheet" href="${sans}/pretendard.css"/>
<style>
@page { size: ${W}mm ${H}mm; margin: 0; }
html, body { margin: 0; font-family: Pretendard, sans-serif; }
.sheet { position: relative; width: ${W}mm; height: ${H}mm; overflow: hidden; background: ${color}; }
.back { position: absolute; left: 0; top: 0; width: ${c.trimW + bleed}mm; height: ${H}mm; color: #fff; }
.back .in { position: absolute; left: ${bleed + 16}mm; right: 16mm; top: ${bleed + 30}mm; font-size: 10pt; line-height: 1.8; word-break: keep-all; }
.back .pub { position: absolute; left: ${bleed + 16}mm; bottom: ${bleed + 16}mm; font-size: 9pt; opacity: .85; }
.back .isbn { position: absolute; right: 16mm; bottom: ${bleed + 14}mm; width: 45mm; height: 25mm; background: #fff; color: #555; font-size: 7pt; display: flex; align-items: center; justify-content: center; }
.spine { position: absolute; left: ${c.trimW + bleed}mm; top: 0; width: ${c.spineMm}mm; height: ${H}mm; background: rgba(0,0,0,.18); color: #fff;
  writing-mode: vertical-rl; display: flex; align-items: center; justify-content: space-between; padding: ${bleed + 14}mm 0; box-sizing: border-box; font-size: ${spineFont}pt; font-weight: 700; }
.front { position: absolute; left: ${c.trimW + bleed + c.spineMm}mm; top: 0; width: ${c.trimW + bleed}mm; height: ${H}mm; }
.front img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style></head><body><div class="sheet">
<div class="back"><div class="in">${x(c.blurb).replace(/\n/g, "<br/>")}</div><div class="pub">${x(c.publisher)}</div><div class="isbn">ISBN · 바코드 자리</div></div>
<div class="spine">${c.spineMm >= 5 ? `<span>${x(c.title)}</span><span style="font-weight:500">${x(c.author)}</span>` : ""}</div>
<div class="front"><img src="${fileUrl(c.coverJpgPath)}"/></div>
</div></body></html>`;
  return htmlToPdf(html, workDir, "print-cover");
}

/** 상세페이지용 3D 책 목업 PNG (투명 배경) */
export async function renderMockup(coverJpgPath: string, spineColor: string, workDir: string): Promise<Buffer> {
  const htmlPath = path.join(workDir, "mockup.html");
  fs.writeFileSync(
    htmlPath,
    `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
html, body { margin: 0; background: transparent; }
.stage { width: 1600px; height: 1200px; display: flex; align-items: center; justify-content: center; perspective: 2400px; }
.book { position: relative; width: 600px; height: 960px; transform-style: preserve-3d; transform: rotateY(-28deg) rotateX(4deg); }
.book img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 2px 6px 6px 2px;
  box-shadow: inset 6px 0 10px rgba(255,255,255,.25), inset -2px 0 4px rgba(0,0,0,.2); }
.book::before { content: ''; position: absolute; top: 0; left: -56px; width: 56px; height: 100%; background: ${spineColor};
  transform: rotateY(-90deg); transform-origin: right; filter: brightness(.7); }
.book::after { content: ''; position: absolute; bottom: -70px; left: -40px; width: 700px; height: 80px;
  background: radial-gradient(ellipse at center, rgba(0,0,0,.42) 0%, rgba(0,0,0,0) 70%); transform: rotateX(80deg); }
.pages { position: absolute; top: 8px; right: -22px; width: 22px; height: calc(100% - 16px);
  background: repeating-linear-gradient(90deg, #fbfbf8 0 2px, #e9e6de 2px 3px); transform: rotateY(90deg); transform-origin: left; }
</style></head><body><div class="stage"><div class="book"><img src="${fileUrl(coverJpgPath)}"/><div class="pages"></div></div></div></body></html>`,
  );
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  try {
    await page.goto(fileUrl(htmlPath), { waitUntil: "load" });
    return await page.screenshot({ type: "png", omitBackground: true });
  } finally {
    await page.close();
  }
}
