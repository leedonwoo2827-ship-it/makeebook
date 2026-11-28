/**
 * 책 조립: 장 목록 → (부 표제지 / 장 / 정답 모음) 단위 목록.
 * 조판 PDF·미리보기·EPUB이 같은 조립 결과를 쓴다. 브라우저에서도 동작한다.
 */
import { renderMmd, escapeXml as x, type Heading } from "../mmd/render";
import { normalizeMmd } from "../mmd/normalize";
import type { Layout } from "./layout";

export interface ChapterLike {
  idx: number;
  title: string;
  contentMd: string;
  part: string;
  role: string; // front | body | answers | appendix
}

export type Unit =
  | { kind: "part"; id: string; no: number; title: string }
  | { kind: "chapter"; id: string; ci: number; label: string; title: string; html: string; headings: Heading[]; role: string }
  | { kind: "answers"; id: string; title: string; groups: { title: string; html: string }[] };

export interface Assembled {
  front: Unit[]; // 목차 앞 (머리말 등)
  body: Unit[]; // 목차에 실리는 본문
  answersDoc: Unit[]; // 별책(정답) — answerMode=separate 일 때만
}

/** EPUB처럼 장마다 파일이 나뉘는 경우의 링크 주소 규칙 */
export type LinkStyle = "single" | "epub";
export const epubFileOf = (u: Unit) => (u.kind === "chapter" ? `c${String(u.ci + 1).padStart(3, "0")}.xhtml` : `${u.id}.xhtml`);

export interface AssembleOptions {
  layout: Layout;
  linkStyle?: LinkStyle;
  /** 장 번호(1장, 2장…)를 제목 위에 붙일지 */
  chapterNumbers?: boolean;
  /** 미리보기에서 일부 장만 그릴 때 (idx 목록) */
  only?: number[];
}

export function assembleBook(chapters: ChapterLike[], opts: AssembleOptions): Assembled {
  const { layout } = opts;
  const mode = layout.answerMode;
  const linkStyle = opts.linkStyle ?? "single";
  const front: Unit[] = [];
  const body: Unit[] = [];
  const answersDoc: Unit[] = [];
  const bookEndGroups: { title: string; html: string }[] = [];
  const collect = mode === "chapterEnd" || mode === "bookEnd" || mode === "separate";
  const answersUnitId = "answers";

  let partNo = 0;
  let lastPart = "";
  let chNo = 0;

  chapters.forEach((c, ci) => {
    const selected = !opts.only || opts.only.includes(c.idx);
    const role = c.role || "body";
    // 부 표제지
    if (role !== "front" && c.part && c.part !== lastPart) {
      partNo++;
      lastPart = c.part;
      if (selected && !(mode === "separate" && role === "answers")) body.push({ kind: "part", id: `p${partNo}`, no: partNo, title: c.part });
    }
    if (role === "body") chNo++;
    if (!selected) return;

    const prefix = `c${ci + 1}`;
    const md = normalizeMmd(c.contentMd || "");
    const qNums = new Set([...md.matchAll(/^\s*:::question\s+(\S+)/gm)].map((m) => m[1]));
    const aNums = new Set([...md.matchAll(/^\s*:::answer\s+(\S+)/gm)].map((m) => m[1]));
    const chFile = `c${String(ci + 1).padStart(3, "0")}.xhtml`;
    const collectHere = collect && role !== "answers";
    const answersFile = mode === "chapterEnd" ? (linkStyle === "epub" ? chFile : "") : `${answersUnitId}.xhtml`;
    const linkable = mode === "chapterEnd" || mode === "bookEnd" || mode === "asis";

    const r = renderMmd(md, {
      idPrefix: prefix,
      normalize: false,
      collectAnswers: collectHere,
      answerHref: (n) => {
        if (!linkable || !aNums.has(n)) return null;
        if (mode === "asis") return `#a-${prefix}-${n}`;
        return linkStyle === "epub" ? `${answersFile}#a-${prefix}-${n}` : `#a-${prefix}-${n}`;
      },
      questionHref: (n) => {
        if (!linkable || !qNums.has(n)) return null;
        if (mode === "asis") return `#q-${prefix}-${n}`;
        return linkStyle === "epub" ? `${chFile}#q-${prefix}-${n}` : `#q-${prefix}-${n}`;
      },
    });

    let html = r.html || `<p class="empty">(본문이 아직 없습니다)</p>`;
    const label = role === "body" && opts.chapterNumbers !== false ? `${chNo}장` : "";
    if (collectHere && r.answers.length) {
      const block = r.answers.map((a) => a.html).join("\n");
      if (mode === "chapterEnd") html += `\n<div class="answers-block"><h2>정답 및 해설</h2>${block}</div>`;
      else bookEndGroups.push({ title: [label, c.title].filter(Boolean).join(" "), html: block });
    }
    const unit: Unit = { kind: "chapter", id: `ch${ci + 1}`, ci, label, title: c.title, html, headings: r.headings, role };
    if (role === "front") front.push(unit);
    else if (role === "answers" && mode === "separate") answersDoc.push(unit);
    else body.push(unit);
  });

  if (bookEndGroups.length) {
    const unit: Unit = { kind: "answers", id: answersUnitId, title: "정답 및 해설", groups: bookEndGroups };
    if (mode === "separate") answersDoc.unshift(unit);
    else body.push(unit);
  }
  return { front, body, answersDoc };
}

/** 단위 하나 → HTML 섹션 */
export function unitHtml(u: Unit): string {
  if (u.kind === "part") {
    return `<section class="part" id="${u.id}"><p class="part-no">PART ${u.no}</p><h1>${x(u.title)}</h1></section>`;
  }
  if (u.kind === "answers") {
    return `<section class="answers-section" id="${u.id}"><h1 class="ch-title">${x(u.title)}</h1>${u.groups
      .map((g) => `<div class="answers-block"><h2>${x(g.title)}</h2>${g.html}</div>`)
      .join("\n")}</section>`;
  }
  return `<section class="chapter" id="${u.id}"><h1 class="ch-title">${u.label ? `<span class="ch-no">${x(u.label)}</span>` : ""}<span class="ch-name">${x(u.title)}</span></h1>
${u.html}
</section>`;
}

/** 목차 HTML (Paged.js가 target-counter로 쪽번호를 채운다) */
export function tocHtml(units: Unit[], depth: 1 | 2, hrefOf: (u: Unit, anchor?: string) => string = (u, a) => `#${a ?? u.id}`): string {
  const items: string[] = [];
  const entry = (cls: string, href: string, inner: string) =>
    `<li class="${cls}"><a href="${href}"><span class="tt">${inner}</span><span class="dots"></span></a></li>`;
  for (const u of units) {
    if (u.kind === "part") items.push(entry("toc-part", hrefOf(u), x(u.title)));
    else if (u.kind === "answers") items.push(entry("toc-ch", hrefOf(u), x(u.title)));
    else {
      items.push(entry("toc-ch", hrefOf(u), `${u.label ? `<span class="no">${x(u.label)}</span>` : ""}${x(u.title)}`));
      if (depth === 2) for (const h of u.headings.filter((h) => h.depth === 2)) items.push(entry("toc-sec", hrefOf(u, h.id), x(h.text)));
    }
  }
  return `<nav class="toc front"><h1>차례</h1><ol>${items.join("\n")}</ol></nav>`;
}
