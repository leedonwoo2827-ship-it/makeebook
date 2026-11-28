/**
 * 조판 CSS. Paged.js(@page 규칙·여백 상자·target-counter)를 쓰는 인쇄형 CSS와
 * EPUB용 가벼운 CSS를 같은 테마 변수에서 만든다.
 */
import { TRIMS, type Layout, type ThemeId } from "./layout";

export type Target = "ebook" | "print";

interface ThemeVars {
  head: string; // 제목 글꼴
  accent: string;
  accentSoft: string;
  ink: string;
  tipBg: string;
  tipLine: string;
  warnBg: string;
  warnLine: string;
  h1Size: number; // pt
  h2Size: number;
  h2Style: string; // h2 추가 스타일
  chapterTop: number; // mm, 장 첫 쪽 위 여백
}

const SANS = "'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
const SERIF = "'Noto Serif KR', 'Nanum Myeongjo', serif";
const MYEONGJO = "'Nanum Myeongjo', 'Noto Serif KR', serif";

const THEME_VARS: Record<ThemeId, ThemeVars> = {
  practical: {
    head: SANS, accent: "#1e3a8a", accentSoft: "#eef2fb", ink: "#1f2430",
    tipBg: "#f5f8fd", tipLine: "#2563eb", warnBg: "#fff7ed", warnLine: "#ea580c",
    h1Size: 19, h2Size: 13.5, h2Style: "padding-bottom:1.5mm;border-bottom:0.6pt solid var(--accent);", chapterTop: 22,
  },
  essay: {
    head: MYEONGJO, accent: "#7a5c2e", accentSoft: "#f7f2ea", ink: "#262320",
    tipBg: "#f8f5ef", tipLine: "#b08a4f", warnBg: "#f8f5ef", warnLine: "#9a3412",
    h1Size: 18, h2Size: 12.5, h2Style: "text-align:left;", chapterTop: 45,
  },
  exam: {
    head: SANS, accent: "#1d4ed8", accentSoft: "#eff4ff", ink: "#16181d",
    tipBg: "#f3f4f6", tipLine: "#6b7280", warnBg: "#f9fafb", warnLine: "#111827",
    h1Size: 17, h2Size: 12.5, h2Style: "padding:1.2mm 2.5mm;background:var(--accent-soft);border-left:1.2mm solid var(--accent);", chapterTop: 8,
  },
  lecture: {
    head: SANS, accent: "#0f766e", accentSoft: "#ecfdf8", ink: "#172026",
    tipBg: "#ecfdf8", tipLine: "#0f766e", warnBg: "#fef2f2", warnLine: "#b91c1c",
    h1Size: 21, h2Size: 14, h2Style: "color:var(--accent);", chapterTop: 18,
  },
};

const bodyFamily = (l: Layout) => (l.bodyFont === "sans" ? SANS : l.bodyFont === "myeongjo" ? MYEONGJO : SERIF);

/** 본문 요소 공통 스타일 (PDF·미리보기·EPUB이 같은 모양이 되도록) */
function contentCss(l: Layout, unit: "print" | "epub") {
  const v = THEME_VARS[l.theme];
  const mm = (n: number) => (unit === "print" ? `${n}mm` : `${(n / 4.2).toFixed(2)}em`);
  return `
:root { --accent:${v.accent}; --accent-soft:${v.accentSoft}; --ink:${v.ink}; }
body { color: var(--ink); word-break: keep-all; overflow-wrap: break-word; }
h1, h2, h3, h4, .box-title, .q-no, .ans-head, th, .toc { font-family: ${v.head}; }
h2 { font-size: ${unit === "print" ? v.h2Size + "pt" : "1.25em"}; line-height: 1.45; margin: ${mm(8)} 0 ${mm(3)}; ${v.h2Style} break-after: avoid; }
h3 { font-size: ${unit === "print" ? (v.h2Size - 1.5).toFixed(1) + "pt" : "1.1em"}; line-height: 1.45; margin: ${mm(6)} 0 ${mm(2)}; break-after: avoid; }
h4, h5, h6 { font-size: 1em; margin: ${mm(4)} 0 ${mm(1.5)}; break-after: avoid; }
p { margin: 0 0 ${mm(l.theme === "essay" ? 0 : 2.6)}; ${l.theme === "essay" ? "text-indent: 1em;" : ""} orphans: 3; widows: 3; }
${l.theme === "essay" ? `h2 + p, h3 + p, .box p, figure + p, blockquote p, li p { text-indent: 0; }` : ""}
ul, ol { margin: 0 0 ${mm(2.6)}; padding-left: ${mm(5)}; }
li { margin-bottom: ${mm(0.8)}; }
li > p { margin: 0; }
strong { font-weight: 700; }
blockquote { margin: ${mm(4)} 0; padding: ${mm(2.5)} ${mm(4)}; border-left: ${mm(1)} solid var(--accent); background: var(--accent-soft); break-inside: avoid; }
blockquote p:last-child { margin-bottom: 0; }
table { border-collapse: collapse; width: 100%; margin: ${mm(3)} 0 ${mm(4)}; font-size: 0.86em; line-height: 1.5; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border: 0.5pt solid #9ca3af; padding: ${mm(1.3)} ${mm(2)}; vertical-align: top; text-align: left; }
th { background: #eef1f6; font-weight: 700; }
code { font-family: 'D2Coding', Consolas, monospace; font-size: 0.9em; background: #f3f4f6; padding: 0 0.2em; border-radius: 2px; }
pre { white-space: pre-wrap; background: #f4f4f5; padding: ${mm(3)}; font-size: 0.85em; line-height: 1.5; break-inside: avoid; }
pre code { background: none; padding: 0; }
hr { border: 0; border-top: 0.5pt solid #d1d5db; margin: ${mm(6)} 0; }
figure { margin: ${mm(4)} 0; text-align: center; break-inside: avoid; }
figure img, p img { max-width: 100%; max-height: ${unit === "print" ? "150mm" : "80vh"}; }
figcaption { font-size: 0.82em; color: #6b7280; margin-top: ${mm(1.5)}; }
.img-missing { color: #b91c1c; font-size: 0.85em; }

/* 강조 박스 */
.box { margin: ${mm(4)} 0; padding: ${mm(3)} ${mm(4)}; border-radius: ${mm(1)}; break-inside: avoid; }
.box > :last-child { margin-bottom: 0; }
.box-title { font-weight: 800; margin: 0 0 ${mm(1.5)}; text-indent: 0; }
.box-tip { background: ${v.tipBg}; border: 0.6pt solid ${v.tipLine}; }
.box-tip .box-title { color: ${v.tipLine}; }
.box-warn { background: ${v.warnBg}; border-left: ${mm(1.2)} solid ${v.warnLine}; }
.box-warn .box-title { color: ${v.warnLine}; display: inline; margin-right: 0.5em; }
.box-warn .box-title + p { display: inline; }
.box-note { background: #f9fafb; border: 0.5pt dashed #9ca3af; }
.box-example { background: #fff; border: 0.6pt solid var(--accent); }
.box-example .box-title { color: var(--accent); }

/* 문제 */
.q { margin: 0 0 ${mm(5)}; break-inside: avoid; }
.q-stem { display: flex; gap: ${mm(1.5)}; }
.q-no { flex: none; min-width: ${mm(6)}; font-weight: 800; color: var(--ink); text-decoration: none; }
.q-text { flex: 1; }
.q-text p { margin: 0 0 ${mm(1.5)}; text-indent: 0; }
.q-extra { margin: ${mm(1)} 0 ${mm(1.5)} ${mm(7.5)}; }
.q-choices { list-style: none; margin: ${mm(1)} 0 0 ${mm(7.5)}; padding: 0; }
.q-choices li { display: flex; gap: ${mm(1.5)}; margin-bottom: ${mm(0.6)}; }
.c-no { flex: none; }

/* 정답·해설 */
.ans { margin: 0 0 ${mm(4.5)}; break-inside: avoid; }
.ans-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: ${mm(2)}; margin-bottom: ${mm(1)}; }
.ans-no { font-weight: 800; min-width: ${mm(6)}; color: var(--ink); text-decoration: none; }
.ans-key { font-weight: 800; color: var(--accent); }
.ans-tags { font-size: 0.78em; color: #6b7280; }
.ans-body { margin-left: ${mm(7.5)}; }
.ans-body p { margin-bottom: ${mm(1.2)}; text-indent: 0; }
.answers-block > h2 { margin-top: ${mm(10)}; }
`;
}

/** Paged.js 조판용 전체 CSS (전자책 PDF / 인쇄용 PDF / 화면 미리보기) */
export function pagedCss(l: Layout, target: Target): string {
  const t = TRIMS[l.trim];
  const v = THEME_VARS[l.theme];
  const print = target === "print";
  const [top, bottom, inner, outer] = t.margin;
  const side = (inner + outer) / 2;
  const head = l.runningHead;
  const folio = `font-family: ${SANS}; font-size: 7.5pt; color: #6b7280;`;
  const pageRules = print
    ? `
@page { size: ${t.w}mm ${t.h}mm; margin: ${top}mm ${outer}mm ${bottom}mm ${inner}mm; ${l.print.bleed ? "bleed: 3mm;" : ""} ${l.print.cropMarks ? "marks: crop;" : ""} }
@page :left { margin-left: ${outer}mm; margin-right: ${inner}mm;
  @bottom-left { content: counter(page); ${folio} }
  ${head ? `@top-left { content: string(booktitle); ${folio} }` : ""} }
@page :right { margin-left: ${inner}mm; margin-right: ${outer}mm;
  @bottom-right { content: counter(page); ${folio} }
  ${head ? `@top-right { content: string(chaptitle); ${folio} }` : ""} }`
    : `
@page { size: ${t.w}mm ${t.h}mm; margin: ${top}mm ${side}mm ${bottom}mm ${side}mm;
  @bottom-center { content: counter(page); ${folio} }
  ${head ? `@top-center { content: string(chaptitle); ${folio} }` : ""} }`;

  return `
${pageRules}
@page front { @top-left { content: none; } @top-right { content: none; } @top-center { content: none; }
  @bottom-left { content: none; } @bottom-right { content: none; } @bottom-center { content: none; } }
@page chapter:first { @top-left { content: none; } @top-right { content: none; } @top-center { content: none; } }
@page :blank { @top-left { content: none; } @top-right { content: none; } @top-center { content: none; }
  @bottom-left { content: none; } @bottom-right { content: none; } @bottom-center { content: none; } }

html { font-family: ${bodyFamily(l)}; font-size: ${l.fontSize}pt; line-height: ${l.lineHeight}; }
body { margin: 0; text-align: justify; letter-spacing: -0.01em; }
/* Paged.js는 쪽에서 잘린 요소에 text-align-last: justify를 주는데, 안쪽 요소로 상속되면 모든 줄이 벌어진다 */
* { text-align-last: auto; }
p[data-split-to] { text-align-last: justify; }
h1, h2, h3, h4, th, td, .q-stem, .ans-head, figcaption { text-align: left; }
${contentCss(l, "print")}

.front { page: front; }
.title-page { break-after: page; text-align: center; padding-top: 30%; }
.title-page .t { font-family: ${v.head}; font-size: 22pt; font-weight: 800; line-height: 1.35; margin: 0 0 5mm; text-indent: 0; string-set: booktitle content(text); }
.title-page .s { font-size: 11pt; color: #4b5563; margin: 0 0 40mm; text-indent: 0; }
.title-page .a { font-family: ${SANS}; font-size: 11pt; text-indent: 0; }
.title-page .p { font-family: ${SANS}; font-size: 9pt; color: #6b7280; margin-top: 3mm; text-indent: 0; }
.toc { break-before: ${print && l.print.rectoChapters ? "right" : "page"}; }
.toc h1 { font-size: 15pt; margin: 0 0 8mm; }
.toc ol { list-style: none; margin: 0; padding: 0; }
.toc li { margin: 0; }
.toc a { display: flex; align-items: baseline; color: inherit; text-decoration: none; padding: 1.6mm 0; font-size: 10pt; }
.toc a .tt { flex: 0 1 auto; }
.toc a::after { content: target-counter(attr(href), page); flex: none; margin-left: 2mm; font-family: ${SANS}; font-size: 9pt; color: #4b5563; }
.toc a .dots { flex: 1 1 auto; border-bottom: 0.6pt dotted #9ca3af; margin: 0 2mm; transform: translateY(-1mm); min-width: 6mm; }
.toc .toc-part > a { font-weight: 800; color: var(--accent); margin-top: 3mm; }
.toc .toc-ch > a { font-weight: 600; }
.toc .toc-sec > a { padding-left: 5mm; font-size: 9pt; padding-top: 0.8mm; padding-bottom: 0.8mm; color: #374151; }
.toc .no { color: var(--accent); margin-right: 2mm; font-family: ${SANS}; }

section.part { page: front; break-before: ${print && l.print.rectoChapters ? "right" : "page"}; text-align: center; padding-top: 35%; }
section.part h1 { font-size: 22pt; color: var(--accent); margin: 0; text-align: center; }
section.part .part-no { font-family: ${SANS}; font-size: 10pt; letter-spacing: .3em; color: #6b7280; margin-bottom: 4mm; text-indent: 0; }
section.chapter { page: chapter; break-before: ${print && l.print.rectoChapters ? "right" : "page"}; }
h1.ch-title { font-size: ${v.h1Size}pt; line-height: 1.35; margin: ${v.chapterTop}mm 0 9mm; text-align: left; ${l.theme === "practical" || l.theme === "lecture" ? "padding-bottom: 4mm; border-bottom: 1.2pt solid var(--accent);" : ""} }
h1.ch-title .ch-no { display: block; font-size: 9.5pt; font-weight: 700; color: var(--accent); letter-spacing: .12em; margin-bottom: 2mm; }
h1.ch-title .ch-name { string-set: chaptitle content(text); }
section.answers-section { page: chapter; break-before: ${print && l.print.rectoChapters ? "right" : "page"}; }
.colophon { page: front; break-before: page; padding-top: 55%; font-size: 8.5pt; line-height: 1.9; color: #374151; }
.colophon p { text-indent: 0; text-align: left; }
.colophon .t { font-weight: 700; font-size: 10pt; }

`;
}

/**
 * 화면 미리보기: 회색 바탕 + (인쇄용이면) 두 쪽 펼침, 창 너비에 맞춰 축소.
 * Paged.js가 스타일시트를 다시 처리하며 화면용 규칙을 버리므로 조판이 끝난 뒤 스크립트로 넣는다.
 */
export const SCREEN_SCRIPT = `
window.__fitPreview = function () {
  if (!document.getElementById('mk-screen')) {
    var st = document.createElement('style');
    st.id = 'mk-screen';
    st.textContent = 'html,body{background:#e5e7eb!important;margin:0}' +
      '.pagedjs_pages{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;margin:0 auto!important;padding:16px 0;row-gap:16px;align-items:flex-start}' +
      '.pagedjs_page{flex:none;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.18);margin-top:0!important;margin-bottom:0!important}';
    document.head.appendChild(st);
  }
  var pages = document.querySelector('.pagedjs_pages');
  var first = document.querySelector('.pagedjs_page');
  if (!pages || !first) return;
  var w = first.offsetWidth;
  var spread = document.documentElement.classList.contains('mode-print') && window.innerWidth > 700;
  var total = spread ? w * 2 : w;
  pages.style.width = (total + 4) + 'px';
  first.style.marginLeft = spread && first.classList.contains('pagedjs_right_page') ? w + 'px' : '0';
  pages.style.zoom = Math.min(1, (window.innerWidth - 28) / total);
};
window.addEventListener('resize', function () { window.__fitPreview && window.__fitPreview(); });
`;

/** EPUB용 CSS — 글꼴은 리더 앱 기본값을 따르고 모양만 맞춘다 */
export function epubCss(l: Layout): string {
  const v = THEME_VARS[l.theme];
  return `@charset "utf-8";
html { line-height: ${Math.min(l.lineHeight, 1.8)}; }
body { margin: 0 4%; }
${contentCss(l, "epub")}
h1 { font-size: 1.5em; line-height: 1.4; margin: 2.2em 0 1.4em; text-align: left; }
h1 .ch-no { display: block; font-size: .6em; font-weight: normal; color: ${v.accent}; letter-spacing: .1em; margin-bottom: .4em; }
section.part { text-align: center; margin-top: 35%; }
section.part h1 { text-align: center; color: ${v.accent}; }
.part-no { font-size: .8em; letter-spacing: .3em; color: #6b7280; }
.title-page { text-align: center; margin-top: 30%; }
.title-page .t { font-size: 2em; font-weight: bold; line-height: 1.35; margin-bottom: .6em; text-indent: 0; }
.title-page .s { font-size: 1.1em; color: #555; margin-bottom: 4em; text-indent: 0; }
.title-page .a { font-size: 1.1em; text-indent: 0; }
.title-page .p { font-size: .9em; color: #777; margin-top: .6em; text-indent: 0; }
.colophon { margin-top: 40%; font-size: .85em; line-height: 1.9; }
.colophon p { text-indent: 0; }
.colophon .t { font-weight: bold; font-size: 1.1em; }
.cover { margin: 0; padding: 0; text-align: center; }
.cover img { max-width: 100%; max-height: 100%; }
nav ol { list-style: none; padding-left: 1em; }
`;
}
