/**
 * Paged.js 조판 문서 생성 + Playwright로 PDF 출력 (서버 전용).
 */
import fs from "node:fs";
import path from "node:path";
import type { Book } from "../db/schema";
import { escapeXml as x } from "../mmd/render";
import { bookDir, fileUrl, nodeModule } from "../paths";
import { getBrowser } from "../export/browser";
import { assembleBook, tocHtml, unitHtml, type ChapterLike, type Unit } from "./assemble";
import { pagedCss, SCREEN_SCRIPT, type Target } from "./css";
import type { Layout } from "./layout";

/** 글꼴 파일 위치: file = 로컬 PDF 렌더링, web = 브라우저 미리보기(/fonts 경로) */
export type AssetMode = "file" | "web";

const FONT_SOURCES: { key: string; dir: string[]; css: string[] }[] = [
  { key: "pretendard", dir: ["pretendard", "dist", "web", "static"], css: ["pretendard.css"] },
  { key: "noto-serif-kr", dir: ["@fontsource", "noto-serif-kr"], css: ["400.css", "700.css"] },
  { key: "nanum-myeongjo", dir: ["@fontsource", "nanum-myeongjo"], css: ["400.css", "700.css", "800.css"] },
];

const fontCache = new Map<AssetMode, string>();

/**
 * @font-face 묶음. Paged.js는 <link> 대신 인라인 <style>을 안정적으로 처리하므로
 * CSS를 읽어 상대 주소를 절대 주소로 바꿔 넣는다.
 */
export function fontCss(mode: AssetMode): string {
  const hit = fontCache.get(mode);
  if (hit) return hit;
  const parts: string[] = [];
  for (const f of FONT_SOURCES) {
    const dir = nodeModule(...f.dir);
    const base = mode === "file" ? fileUrl(dir) : `/fonts/${f.key}`;
    for (const c of f.css) {
      const p = path.join(dir, c);
      if (!fs.existsSync(p)) continue;
      parts.push(
        fs
          .readFileSync(p, "utf8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/url\((['"]?)\.\/([^)'"]+)\1\)/g, (_m, _q, rel: string) => `url("${base}/${rel}")`),
      );
    }
  }
  const css = parts.join("\n");
  fontCache.set(mode, css);
  return css;
}

export function pagedScriptSrc(mode: AssetMode) {
  return mode === "file" ? fileUrl(nodeModule("pagedjs", "dist", "paged.polyfill.js")) : "/fonts/pagedjs/paged.polyfill.js";
}

export interface PagedDocInput {
  book: Pick<Book, "id" | "title" | "subtitle" | "author" | "publisher" | "source">;
  chapters: ChapterLike[];
  layout: Layout;
  target: Target;
  mode: AssetMode;
  /** 그림(assets/…) 기준 주소 — 끝에 / 포함 */
  baseHref: string;
  chapterNumbers?: boolean;
  /** 미리보기에서 일부 장만 */
  only?: number[];
  /** 별책(정답) 문서를 만들 때 */
  answersOnly?: boolean;
  /** 호스팅 무료 미리보기: 이 쪽 이후는 흐리게 */
  blurAfter?: number;
  /** 화면 미리보기용 (회색 바탕·펼침면) */
  screen?: boolean;
}

export function buildPagedDoc(input: PagedDocInput): { html: string; hasAnswersDoc: boolean } {
  const { book, target, mode } = input;
  // 전자책은 별책이 없으므로 '별책' 정답·해설은 책 뒤에 넣는다 (EPUB과 같게)
  const layout: typeof input.layout =
    target === "ebook" && !input.answersOnly && input.layout.answerMode === "separate" ? { ...input.layout, answerMode: "bookEnd" } : input.layout;
  const a = assembleBook(input.chapters, { layout, chapterNumbers: input.chapterNumbers ?? layout.chapterNumbers, only: input.only });
  const title = book.title || "제목 없음";
  const author = book.author || "저자 미상";
  const publisher = book.publisher || author;
  const date = new Date().toISOString().slice(0, 10);
  const partial = !!input.only;

  const titlePage = (sub?: string) => `<section class="title-page front">
<p class="t">${x(title)}</p>
${sub ? `<p class="s">${x(sub)}</p>` : book.subtitle ? `<p class="s">${x(book.subtitle)}</p>` : ""}
<p class="a">${x(author)} 지음</p>
<p class="p">${x(publisher)}</p>
</section>`;
  const colophon = `<section class="colophon">
<p class="t">${x(title)}</p>
<p>발행일 ${date}<br/>지은이 ${x(author)}<br/>펴낸곳 ${x(publisher)}</p>
<p>이 책의 저작권은 지은이에게 있습니다. 저작권자의 허락 없이 내용의 전부 또는 일부를 복제·전재할 수 없습니다.${
    book.source === "ai" ? "<br/>이 책은 AI 글쓰기 도구의 도움을 받아 제작되었습니다." : ""
  }</p>
</section>`;

  let bodyHtml: string;
  if (input.answersOnly) {
    const units: Unit[] = a.answersDoc;
    bodyHtml = [titlePage("정답 및 해설"), tocHtml(units, 1), ...units.map(unitHtml)].join("\n");
  } else if (partial) {
    bodyHtml = [...a.front, ...a.body].map(unitHtml).join("\n");
  } else {
    bodyHtml = [titlePage(), ...a.front.map(unitHtml), tocHtml(a.body, layout.tocDepth), ...a.body.map(unitHtml), colophon].join("\n");
  }

  const blur =
    input.blurAfter && input.blurAfter > 0
      ? `.pagedjs_page:nth-of-type(n+${input.blurAfter + 1}) .pagedjs_area { filter: blur(4px); opacity: .55; }`
      : "";

  const html = `<!DOCTYPE html>
<html lang="ko" class="mode-${target}">
<head>
<meta charset="utf-8"/>
<base href="${x(input.baseHref)}"/>
<title>${x(title)}</title>
<style>${fontCss(mode)}</style>
<style>${pagedCss(layout, target)}${blur}</style>
<script>
window.__paged = { pages: 0, done: false };
window.PagedConfig = { auto: true, after: function (flow) {
  window.__paged.done = true; window.__paged.total = flow ? flow.total : 0;
  if (window.__fitPreview) window.__fitPreview();
} };
${input.screen ? SCREEN_SCRIPT : ""}
</script>
<script src="${pagedScriptSrc(mode)}"></script>
<script>
(function () {
  if (!window.Paged) return;
  class Counter extends window.Paged.Handler {
    afterPageLayout() { window.__paged.pages++; }
  }
  window.Paged.registerHandlers(Counter);
})();
</script>
</head>
<body>
${bodyHtml}
</body>
</html>`;
  return { html, hasAnswersDoc: a.answersDoc.length > 0 };
}

export interface RenderProgress {
  (pages: number): void;
}

/** Paged.js로 조판을 끝낸 뒤 PDF로 인쇄한다 */
export async function renderPagedPdf(
  html: string,
  workDir: string,
  name: string,
  opts: { timeoutMs?: number; onProgress?: RenderProgress } = {},
): Promise<{ pdf: Buffer; pages: number; ms: number }> {
  const started = Date.now();
  const htmlPath = path.join(workDir, `${name}.html`);
  fs.writeFileSync(htmlPath, html);
  const browser = await getBrowser();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  // 외부 네트워크 요청 차단 (로컬 파일·data URI만 허용)
  await page.route("**/*", (route) => {
    const u = route.request().url();
    return u.startsWith("file:") || u.startsWith("data:") ? route.continue() : route.abort();
  });
  const timeoutMs = opts.timeoutMs ?? 15 * 60_000;
  let timer: NodeJS.Timeout | null = null;
  try {
    await page.goto(fileUrl(htmlPath), { waitUntil: "load", timeout: 120_000 });
    if (opts.onProgress) {
      timer = setInterval(async () => {
        try {
          const n = await page.evaluate(() => (window as unknown as { __paged: { pages: number } }).__paged.pages);
          opts.onProgress!(n);
        } catch {
          /* 페이지 이동 중 */
        }
      }, 1500);
    }
    await page.waitForFunction(() => (window as unknown as { __paged?: { done: boolean } }).__paged?.done === true, null, {
      timeout: timeoutMs,
      polling: 500,
    });
    const pages = await page.evaluate(() => document.querySelectorAll(".pagedjs_page").length);
    page.setDefaultTimeout(timeoutMs);
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    return { pdf, pages, ms: Date.now() - started };
  } finally {
    if (timer) clearInterval(timer);
    await ctx.close();
  }
}

export function bookFileBase(bookId: string) {
  return fileUrl(bookDir(bookId)) + "/";
}
