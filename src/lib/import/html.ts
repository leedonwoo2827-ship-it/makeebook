/**
 * HTML → MMD. exambook-forge 요약원고, 워드(mammoth) 변환 결과, HWPX 변환 결과가 모두 이 길을 지난다.
 */
import { parseHTML } from "linkedom";
import TurndownService from "turndown";
// @ts-expect-error 타입 선언 없음
import { gfm } from "turndown-plugin-gfm";
import type { AssetSink } from "./types";

const BOX_RULES: [RegExp, string][] = [
  [/(warn|caution|alert|danger|attention|주의|경고)/i, "warn"],
  [/(tip|key|summary|point|core|important|highlight|핵심|요약|정리)/i, "tip"],
  [/(example|sample|예시|예제)/i, "example"],
  [/(note|info|memo|aside|callout|참고|보충)/i, "note"],
];

const BOX_TITLE = /^(핵심\s*정리|핵심\s*요약|핵심\s*포인트|포인트|주의|참고|예시|예제|TIP|NOTE|보충|암기\s*포인트|기억할\s*것)\s*[:：]?$/i;

function boxTypeOf(el: Element): string | null {
  const cls = `${el.getAttribute("class") ?? ""} ${el.getAttribute("data-type") ?? ""} ${el.getAttribute("role") ?? ""}`;
  if (!cls.trim()) return null;
  for (const [re, t] of BOX_RULES) if (re.test(cls)) return t;
  return null;
}

const DATA_URI = /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,(.+)$/i;

export function htmlToMmd(html: string, sourceFile: string, sink: AssetSink): { md: string; title?: string; warnings: string[] } {
  const warnings: string[] = [];
  const { document } = parseHTML(html.includes("<html") ? html : `<!DOCTYPE html><html><body>${html}</body></html>`);
  const title = document.querySelector("title")?.textContent?.trim() || undefined;

  for (const el of [...document.querySelectorAll("script, style, noscript, iframe, object, embed, link, meta, nav, header.site, footer.site, button, form")]) el.remove();

  // 인라인 SVG → 그림 파일
  for (const svg of [...document.querySelectorAll("svg")]) {
    if (svg.parentElement?.closest("svg")) continue;
    if (!svg.getAttribute("xmlns")) svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const src = sink.add(Buffer.from(svg.outerHTML, "utf8"), "svg", "fig");
    const img = document.createElement("img");
    img.setAttribute("src", src);
    img.setAttribute("alt", svg.getAttribute("aria-label") || svg.querySelector("title")?.textContent || "");
    svg.replaceWith(img);
  }

  // <img> → assets/ (data URI, 묶음 안 상대 경로)
  for (const img of [...document.querySelectorAll("img")]) {
    const src = img.getAttribute("src") ?? "";
    if (src.startsWith("assets/") && !src.includes("..")) continue;
    const m = DATA_URI.exec(src);
    let data: Buffer | undefined;
    let ext = "png";
    if (m) {
      data = Buffer.from(m[2], "base64");
      ext = m[1].toLowerCase().replace("jpeg", "jpg").replace("svg+xml", "svg");
    } else if (src && !/^(https?:)?\/\//.test(src)) {
      data = sink.resolve(sourceFile, decodeURIComponent(src.split(/[?#]/)[0]));
      ext = (src.split(/[?#]/)[0].split(".").pop() ?? "png").toLowerCase();
    }
    if (data) img.setAttribute("src", sink.add(data, ext, "img"));
    else {
      warnings.push(`그림을 찾지 못했습니다: ${src.slice(0, 80)}`);
      img.replaceWith(document.createTextNode(`[그림: ${img.getAttribute("alt") || src.slice(0, 60)}]`));
    }
  }

  // 표의 rowspan/colspan은 마크다운 표로 못 옮기므로 펼친다 (내용은 첫 칸에)
  for (const cell of [...document.querySelectorAll("td[rowspan], td[colspan], th[rowspan], th[colspan]")]) {
    cell.removeAttribute("rowspan");
    const span = Number(cell.getAttribute("colspan") ?? 1);
    cell.removeAttribute("colspan");
    for (let i = 1; i < Math.min(span, 20); i++) cell.after(document.createElement(cell.tagName.toLowerCase()));
  }
  // 한 열짜리 표(한글 문서의 꾸밈용 상자)는 표를 풀어 문단으로
  for (const table of [...document.querySelectorAll("table")].reverse()) {
    const rows = [...table.querySelectorAll("tr")];
    if (rows.length && rows.every((r) => r.querySelectorAll("td, th").length <= 1)) {
      const frag = document.createElement("div");
      for (const r of rows) for (const c of [...r.querySelectorAll("td, th")]) {
        const d = document.createElement("div");
        d.innerHTML = c.innerHTML;
        frag.appendChild(d);
      }
      table.replaceWith(frag);
    }
  }
  // 표 안 문단·줄바꿈은 한 칸 안에서 공백으로 잇는다 (마크다운 표는 칸 안 줄바꿈 불가)
  for (const cell of [...document.querySelectorAll("td, th")]) {
    for (const el of [...cell.querySelectorAll("br")]) el.replaceWith(document.createTextNode(" "));
    for (const el of [...cell.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6")].reverse()) {
      el.replaceWith(...[...el.childNodes], document.createTextNode(" "));
    }
    for (const el of [...cell.querySelectorAll("ul, ol")]) el.replaceWith(...[...el.childNodes]);
  }
  // 머리행이 없는 표는 첫 행을 머리행으로 (GFM 표 조건)
  for (const table of [...document.querySelectorAll("table")]) {
    if (!table.querySelector("th") && table.querySelector("tr")) {
      const first = table.querySelector("tr")!;
      for (const td of [...first.querySelectorAll("td")]) {
        const th = document.createElement("th");
        th.innerHTML = td.innerHTML;
        td.replaceWith(th);
      }
    }
  }

  const td = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*" });
  td.use(gfm);
  td.addRule("box", {
    filter: (node) => ["DIV", "ASIDE", "SECTION", "BLOCKQUOTE", "FIGURE"].includes(node.nodeName) && !!boxTypeOf(node as unknown as Element),
    replacement: (content, node) => {
      const el = node as unknown as Element;
      const type = boxTypeOf(el)!;
      // 첫 줄이 "핵심 정리" 같은 제목이면 박스 제목으로
      const lines = content.trim().split("\n");
      let label = "";
      const first = lines[0]?.replace(/[*#>]/g, "").trim() ?? "";
      if (first && (BOX_TITLE.test(first) || (first.length <= 16 && lines.length > 1 && /^(\*\*|#)/.test(lines[0].trim())))) {
        label = first;
        lines.shift();
      }
      return `\n\n:::${type}${label ? " " + label : ""}\n${lines.join("\n").trim()}\n:::\n\n`;
    },
  });
  // 제목 줄 앞뒤 #·번호 정리는 그대로, <mark>·<u>는 굵게
  td.addRule("mark", { filter: ["mark", "u"], replacement: (c) => (c.trim() ? `**${c}**` : c) });
  td.addRule("figure", {
    filter: "figure",
    replacement: (content) => `\n\n${content.trim()}\n\n`,
  });
  td.addRule("figcaption", { filter: "figcaption", replacement: () => "" });

  const body = document.querySelector("main, article") ?? document.body ?? document.documentElement;
  let md = td.turndown(body.innerHTML ?? "");
  md = md
    .replace(/ /g, " ")
    // turndown이 "①"를 목록으로 오해하지 않게 한 줄 보기 앞 이스케이프 정리
    .replace(/^\\([-+])\s/gm, "$1 ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { md, title, warnings };
}
