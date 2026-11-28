/**
 * MMD → XHTML 조각 렌더러. 미리보기·조판 PDF·EPUB이 모두 이 함수 하나를 쓴다.
 * 브라우저에서도 동작해야 하므로 node 모듈을 import 하지 않는다.
 */
import { Marked, type Tokens } from "marked";
import { CHOICE_MARKS, normalizeMmd } from "./normalize";

const NAMED: Record<string, string> = {
  nbsp: "&#160;", middot: "&#183;", hellip: "&#8230;", mdash: "&#8212;", ndash: "&#8211;",
  lsquo: "&#8216;", rsquo: "&#8217;", ldquo: "&#8220;", rdquo: "&#8221;", copy: "&#169;", times: "&#215;",
  rarr: "&#8594;", larr: "&#8592;", le: "&#8804;", ge: "&#8805;", ne: "&#8800;",
};

export function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export const BOX_TYPES: Record<string, string> = {
  tip: "핵심 정리",
  warn: "주의",
  note: "참고",
  example: "예시",
};

export interface Heading {
  id: string;
  depth: number;
  text: string;
}

export interface RenderedAnswer {
  n: string;
  html: string;
}

export interface RenderOptions {
  /** 같은 책 안에서 id가 겹치지 않게 붙이는 접두어 (장 번호 등) */
  idPrefix?: string;
  /** true면 정답 블록을 본문에서 빼서 answers로 돌려준다 (장 끝·책 뒤·별책 배치용) */
  collectAnswers?: boolean;
  /** 문제 → 정답 링크 주소 (없으면 링크 없음) */
  answerHref?: (n: string) => string | null;
  /** 정답 → 문제 링크 주소 */
  questionHref?: (n: string) => string | null;
  /** 문제·정답 자동 인식(normalizeMmd) — 기본 true */
  normalize?: boolean;
}

export interface RenderResult {
  html: string;
  headings: Heading[];
  answers: RenderedAnswer[];
}

type Seg =
  | { kind: "md"; text: string }
  | { kind: "block"; type: string; args: string; inner: Seg[] };

/** ::: 블록을 중첩까지 고려해 나눈다 */
function parseSegments(md: string): Seg[] {
  const lines = md.split("\n");
  const root: Seg[] = [];
  const stack: { seg: Extract<Seg, { kind: "block" }>; buf: string[] }[] = [];
  let buf: string[] = [];
  let fence = false;
  const flush = (target: Seg[], b: string[]) => {
    if (b.join("").trim()) target.push({ kind: "md", text: b.join("\n") });
  };
  const cur = () => (stack.length ? stack[stack.length - 1].seg.inner : root);
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const open = !fence && /^\s*:::\s*([a-z]+)\s*(.*)$/.exec(line);
    const close = !fence && /^\s*:::\s*$/.test(line);
    if (open) {
      flush(cur(), buf);
      buf = [];
      const seg = { kind: "block" as const, type: open[1], args: open[2].trim(), inner: [] as Seg[] };
      cur().push(seg);
      stack.push({ seg, buf: [] });
    } else if (close && stack.length) {
      flush(cur(), buf);
      buf = [];
      stack.pop();
    } else buf.push(line);
  }
  flush(cur(), buf);
  return root;
}

function xhtmlFix(html: string) {
  return html
    .replace(/<(br|hr|img|input|col|wbr)([^>]*?)\s*\/?>/g, "<$1$2/>")
    .replace(/\salign="(left|right|center)"/g, ' style="text-align:$1"')
    .replace(/<input[^>]*\/>/g, "")
    .replace(/&([a-z]+);/g, (m, name: string) => (["amp", "lt", "gt", "quot", "apos"].includes(name) ? m : NAMED[name] ?? ""));
}

/** 그림 주소는 책 안의 assets/ 만 허용한다 (외부 주소는 PDF·EPUB에서 깨지고 보안상 위험) */
function safeSrc(href: string) {
  const h = href.trim();
  if (/^assets\/[\w\-.가-힣 ()]+$/.test(h)) return h;
  return null;
}

export function renderMmd(md: string, opts: RenderOptions = {}): RenderResult {
  const prefix = opts.idPrefix ?? "x";
  const headings: Heading[] = [];
  const answers: RenderedAnswer[] = [];
  let hCount = 0;
  // 같은 장 안에 번호가 겹치는 문제·정답이 있어도 id가 겹치지 않게 (EPUB 검증)
  const usedIds = new Set<string>();
  const uniqueId = (id: string) => {
    let out = id;
    for (let k = 2; usedIds.has(out); k++) out = `${id}-${k}`;
    usedIds.add(out);
    return out;
  };

  const source = opts.normalize === false ? md : normalizeMmd(md);
  const shift = 2 - minHeadingDepth(source);
  const marked = new Marked({ gfm: true, breaks: true });
  marked.use({
    renderer: {
      heading(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, token: Tokens.Heading) {
        const inner = this.parser.parseInline(token.tokens);
        // 장 제목이 h1이므로 원고 안에서 가장 큰 제목을 h2로 맞춘다
        const depth = Math.min(6, Math.max(2, token.depth + shift));
        const id = `s-${prefix}-${++hCount}`;
        headings.push({ id, depth, text: token.text.replace(/\*\*/g, "") });
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      },
      link(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, token: Tokens.Link) {
        // 웹 주소만 링크로, 그 밖([#,##0](…) 같은 원고 글자)은 원문 그대로 보여 준다
        if (/^https?:\/\/[^\s"<>]+$/i.test(token.href)) {
          return `<a href="${escapeXml(token.href)}">${this.parser.parseInline(token.tokens)}</a>`;
        }
        return escapeXml(token.raw);
      },
      image(token: Tokens.Image) {
        const src = safeSrc(token.href);
        const alt = escapeXml(token.text || "");
        if (!src) return `<span class="img-missing">[그림: ${alt || escapeXml(token.href)}]</span>`;
        return `<img src="${escapeXml(src)}" alt="${alt}"/>`;
      },
      paragraph(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, token: Tokens.Paragraph) {
        const only = token.tokens.filter((t) => !(t.type === "text" && !t.raw.trim()));
        if (only.length === 1 && only[0].type === "image") {
          const img = only[0] as Tokens.Image;
          const inner = this.parser.parseInline(token.tokens);
          const cap = img.text && !/\.(png|jpe?g|svg|gif|webp)$/i.test(img.text) ? `<figcaption>${escapeXml(img.text)}</figcaption>` : "";
          return `<figure>${inner}${cap}</figure>\n`;
        }
        return `<p>${this.parser.parseInline(token.tokens)}</p>\n`;
      },
    },
  });

  const mdHtml = (text: string) => {
    // 원고에 섞인 원시 HTML 태그는 텍스트로 취급한다
    const safe = text.replace(/<(?=[a-zA-Z/!])/g, "&lt;");
    return marked.parse(safe, { async: false }) as string;
  };
  const inlineHtml = (text: string) => {
    const safe = text.replace(/<(?=[a-zA-Z/!])/g, "&lt;");
    return marked.parseInline(safe, { async: false }) as string;
  };

  const renderSegs = (segs: Seg[]): string => segs.map(renderSeg).join("\n");

  const renderQuestion = (args: string, inner: Seg[]) => {
    const n = (args.match(/^\S+/)?.[0] ?? "").replace(/[^\w가-힣-]/g, "");
    // 문제 안의 md 텍스트를 줄 단위로 보기/그 밖으로 나눈다
    const parts: string[] = [];
    const choices: string[] = [];
    let stemDone = false;
    const flushChoices = () => {
      if (choices.length) {
        parts.push(
          `<ol class="q-choices">${choices
            .map((c) => {
              const mark = c.trim()[0];
              return `<li><span class="c-no">${mark}</span><span class="c-text">${inlineHtml(c.trim().slice(1).trim())}</span></li>`;
            })
            .join("")}</ol>`,
        );
        choices.length = 0;
      }
    };
    for (const seg of inner) {
      if (seg.kind === "block") {
        flushChoices();
        parts.push(renderSeg(seg));
        continue;
      }
      let buf: string[] = [];
      const flushBuf = () => {
        if (buf.join("").trim()) {
          if (!stemDone) {
            const stemHtml = mdHtml(buf.join("\n"));
            const href = opts.answerHref?.(n);
            const no = href ? `<a class="q-no" href="${href}">${escapeXml(n)}.</a>` : `<span class="q-no">${escapeXml(n)}.</span>`;
            parts.push(`<div class="q-stem">${no}<div class="q-text">${stemHtml}</div></div>`);
            stemDone = true;
          } else parts.push(`<div class="q-extra">${mdHtml(buf.join("\n"))}</div>`);
        }
        buf = [];
      };
      for (const line of seg.text.split("\n")) {
        // 빈 줄은 보기가 아니다 ("①②".includes("")는 항상 true라 빈 줄이 'undefined' 보기로 찍혔다)
        const head = line.trim()[0];
        if (head && CHOICE_MARKS.includes(head)) {
          flushBuf();
          choices.push(line);
        } else {
          if (choices.length && line.trim()) flushChoices();
          if (!choices.length) buf.push(line);
        }
      }
      flushBuf();
    }
    flushChoices();
    return `<div class="q" id="${uniqueId(`q-${prefix}-${n}`)}">${parts.join("")}</div>`;
  };

  const renderAnswer = (args: string, inner: Seg[]) => {
    const [head, ...tagParts] = args.split("|");
    const [rawN = "", key = ""] = head.trim().split(/\s+/);
    const n = rawN.replace(/[^\w가-힣-]/g, "");
    const tags = tagParts.join("|").trim();
    const href = opts.questionHref?.(n);
    const no = href ? `<a class="ans-no" href="${href}">${escapeXml(n)}.</a>` : `<span class="ans-no">${escapeXml(n)}.</span>`;
    const html = `<div class="ans" id="${uniqueId(`a-${prefix}-${n}`)}"><div class="ans-head">${no}<span class="ans-key">정답 ${escapeXml(key)}</span>${
      tags ? `<span class="ans-tags">${escapeXml(tags)}</span>` : ""
    }</div><div class="ans-body">${renderSegs(inner)}</div></div>`;
    if (opts.collectAnswers) {
      answers.push({ n, html });
      return "";
    }
    return html;
  };

  function renderSeg(seg: Seg): string {
    if (seg.kind === "md") return mdHtml(seg.text);
    if (seg.type === "question") return renderQuestion(seg.args, seg.inner);
    if (seg.type === "answer") return renderAnswer(seg.args, seg.inner);
    const label = seg.args || BOX_TYPES[seg.type] || "";
    const cls = BOX_TYPES[seg.type] ? seg.type : "note";
    return `<aside class="box box-${cls}">${label ? `<p class="box-title">${inlineHtml(label)}</p>` : ""}${renderSegs(seg.inner)}</aside>`;
  }

  const html = xhtmlFix(renderSegs(parseSegments(source.replace(/\r\n?/g, "\n"))));
  return { html: html.trim(), headings, answers: answers.map((a) => ({ ...a, html: xhtmlFix(a.html) })) };
}

function minHeadingDepth(md: string) {
  let fence = false;
  let min = 6;
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+\S/.exec(line);
    if (m) min = Math.min(min, m[1].length);
  }
  return min;
}

/** v1 호환: 단순 변환 */
export function mdToXhtml(md: string): string {
  return renderMmd(md).html;
}
