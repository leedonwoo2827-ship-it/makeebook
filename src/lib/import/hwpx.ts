/**
 * HWPX(한글 OWPML) → HTML → MMD.
 * - 문단 스타일 "개요 1~4"·"제목" → 제목, 그 밖에는 글자 크기 순위로 제목을 추정
 * - 표(hp:tbl), 그림(hp:pic → BinData), 글상자(hp:drawText → 참고 박스)
 * 구형 HWP(바이너리)는 지원하지 않는다.
 */
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import { htmlToMmd } from "./html";
import type { AssetSink, ConvertedDoc } from "./types";

type XNode = Record<string, unknown> & { ":@"?: Record<string, string> };

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "",
  trimValues: false,
  processEntities: true,
  htmlEntities: true,
});

const tagOf = (n: XNode) => Object.keys(n).find((k) => k !== ":@") ?? "";
const kids = (n: XNode) => (n[tagOf(n)] as XNode[] | undefined) ?? [];
const attr = (n: XNode, k: string) => n[":@"]?.[k];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

interface Styles {
  styleName: Map<string, string>;
  charHeight: Map<string, number>;
  charBold: Map<string, boolean>;
}

function readStyles(headerXml: string): Styles {
  const st: Styles = { styleName: new Map(), charHeight: new Map(), charBold: new Map() };
  const walk = (nodes: XNode[]) => {
    for (const n of nodes) {
      const t = tagOf(n);
      if (t === "hh:style") st.styleName.set(attr(n, "id") ?? "", attr(n, "name") ?? "");
      else if (t === "hh:charPr") {
        const id = attr(n, "id") ?? "";
        st.charHeight.set(id, Number(attr(n, "height") ?? 1000) / 100);
        st.charBold.set(id, kids(n).some((c) => tagOf(c) === "hh:bold"));
      }
      if (t !== "#text") walk(kids(n));
    }
  };
  walk(parser.parse(headerXml) as XNode[]);
  return st;
}

interface Para {
  kind: "p";
  text: string; // HTML (인라인)
  plain: string;
  style: string;
  size: number;
  bold: boolean;
}
type Block = Para | { kind: "html"; html: string };

export async function hwpxToMmd(data: Buffer, sourceFile: string, sink: AssetSink): Promise<ConvertedDoc> {
  const warnings: string[] = [];
  const zip = await JSZip.loadAsync(data);
  const header = await zip.file("Contents/header.xml")?.async("string");
  if (!header) throw new Error(`${sourceFile}: HWPX 형식이 아닙니다 (구형 HWP라면 한글에서 'HWPX로 저장' 후 올려 주세요)`);
  const styles = readStyles(header);

  // 그림 목록 (content.hpf manifest: id → href)
  const binHref = new Map<string, string>();
  const hpf = await zip.file("Contents/content.hpf")?.async("string");
  if (hpf) for (const m of hpf.matchAll(/<opf:item\s+[^>]*id="([^"]+)"[^>]*href="([^"]+)"/g)) binHref.set(m[1], m[2]);

  const sectionFiles = Object.keys(zip.files)
    .filter((f) => /^Contents\/section\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));

  const blocks: Block[] = [];

  async function picHtml(n: XNode): Promise<string> {
    let ref = "";
    const find = (ns: XNode[]) => {
      for (const c of ns) {
        if (tagOf(c) === "hc:img") ref = attr(c, "binaryItemIDRef") ?? "";
        else if (tagOf(c) !== "#text") find(kids(c));
      }
    };
    find(kids(n));
    const href = binHref.get(ref) ?? `BinData/${ref}`;
    const f = zip.file(href) ?? zip.file(Object.keys(zip.files).find((k) => k.startsWith(`BinData/${ref}.`)) ?? "");
    if (!f) return "";
    const ext = (f.name.split(".").pop() ?? "png").toLowerCase();
    if (["bmp", "wmf", "emf"].includes(ext)) {
      warnings.push(`${ext.toUpperCase()} 그림은 변환하지 못했습니다 (PNG로 바꿔 넣어 주세요)`);
      return "";
    }
    return `<img src="${sink.add(await f.async("nodebuffer"), ext, "hwpx")}" alt=""/>`;
  }

  /** 문단 하나의 인라인 HTML + 안에 든 표·그림·글상자(블록) */
  async function paraParts(p: XNode): Promise<{ inline: string; plain: string; size: number; bold: boolean; extra: string[] }> {
    let inline = "";
    let plain = "";
    let size = 0;
    let boldChars = 0;
    let chars = 0;
    const extra: string[] = [];
    for (const run of kids(p)) {
      const rt = tagOf(run);
      if (rt !== "hp:run") continue;
      const cp = attr(run, "charPrIDRef") ?? "0";
      const h = styles.charHeight.get(cp) ?? 10;
      const b = styles.charBold.get(cp) ?? false;
      for (const c of kids(run)) {
        const t = tagOf(c);
        if (t === "hp:t") {
          let s = "";
          for (const tn of kids(c)) {
            const tt = tagOf(tn);
            if (tt === "#text") s += String(tn["#text"] ?? "");
            else if (tt === "hp:lineBreak") s += "\n";
            else if (tt === "hp:tab") s += " ";
          }
          if (!s) continue;
          const len = s.replace(/\s/g, "").length;
          chars += len;
          if (b) boldChars += len;
          if (len) size = Math.max(size, h);
          plain += s;
          const e = esc(s).replace(/\n/g, "<br/>");
          inline += b ? `<strong>${e}</strong>` : e;
        } else if (t === "hp:tbl") extra.push(await tableHtml(c));
        else if (t === "hp:pic") {
          const img = await picHtml(c);
          if (img) extra.push(`<p>${img}</p>`);
        } else if (t === "hp:rect" || t === "hp:container" || t === "hp:ellipse" || t === "hp:polygon") {
          const box = await drawTextHtml(c);
          if (box) extra.push(box);
        }
      }
    }
    return { inline: inline.replace(/<\/strong><strong>/g, ""), plain, size, bold: chars > 0 && boldChars / chars > 0.8, extra };
  }

  async function subListHtml(n: XNode): Promise<string> {
    const out: string[] = [];
    for (const c of kids(n)) {
      if (tagOf(c) === "hp:subList") for (const p of kids(c)) if (tagOf(p) === "hp:p") {
        const pp = await paraParts(p);
        if (pp.inline.trim()) out.push(`<p>${pp.inline}</p>`);
        out.push(...pp.extra);
      }
    }
    return out.join("");
  }

  async function drawTextHtml(n: XNode): Promise<string> {
    let html = "";
    const find = async (ns: XNode[]) => {
      for (const c of ns) {
        if (tagOf(c) === "hp:drawText") html += await subListHtml(c);
        else if (tagOf(c) !== "#text") await find(kids(c));
      }
    };
    await find(kids(n));
    return html.trim() ? `<aside class="note">${html}</aside>` : "";
  }

  async function tableHtml(tbl: XNode): Promise<string> {
    const rows: string[] = [];
    for (const tr of kids(tbl)) {
      if (tagOf(tr) !== "hp:tr") continue;
      const cells: string[] = [];
      for (const tc of kids(tr)) {
        if (tagOf(tc) !== "hp:tc") continue;
        const span = kids(tc).find((c) => tagOf(c) === "hp:cellSpan");
        const cs = Number(span ? attr(span, "colSpan") ?? 1 : 1);
        const inner = await subListHtml(tc);
        cells.push(`<td${cs > 1 ? ` colspan="${cs}"` : ""}>${inner}</td>`);
      }
      rows.push(`<tr>${cells.join("")}</tr>`);
    }
    return `<table>${rows.join("")}</table>`;
  }

  for (const sf of sectionFiles) {
    const xml = await zip.file(sf)!.async("string");
    const root = parser.parse(xml) as XNode[];
    const sec = root.find((n) => tagOf(n) === "hs:sec");
    for (const p of sec ? kids(sec) : []) {
      if (tagOf(p) !== "hp:p") continue;
      const pp = await paraParts(p);
      const style = styles.styleName.get(attr(p, "styleIDRef") ?? "0") ?? "";
      if (pp.plain.trim()) blocks.push({ kind: "p", text: pp.inline, plain: pp.plain.trim(), style, size: pp.size, bold: pp.bold });
      for (const x of pp.extra) blocks.push({ kind: "html", html: x });
    }
  }

  // 본문 글자 크기 = 글자 수 가중 최빈값
  const sizeCount = new Map<number, number>();
  for (const b of blocks) if (b.kind === "p") sizeCount.set(b.size, (sizeCount.get(b.size) ?? 0) + b.plain.length);
  const body = [...sizeCount].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  const headSizes = [...new Set(blocks.filter((b): b is Para => b.kind === "p" && b.size >= body * 1.3 && b.plain.length < 80).map((b) => b.size))]
    .sort((a, b) => b - a)
    .slice(0, 3);

  const html = blocks
    .map((b) => {
      if (b.kind === "html") return b.html;
      const outline = /^개요\s*(\d+)/.exec(b.style);
      let level = 0;
      if (/^(제목|Title)$/i.test(b.style)) level = 1;
      else if (outline && b.plain.length < 100) level = Math.min(4, Number(outline[1]));
      else if (headSizes.includes(b.size) && b.plain.length < 80) level = headSizes.indexOf(b.size) + 1;
      else if (b.bold && b.size >= body * 1.1 && b.plain.length < 50) level = Math.min(4, headSizes.length + 1);
      if (level) return `<h${level}>${esc(b.plain)}</h${level}>`;
      return `<p>${b.text}</p>`;
    })
    .join("\n");

  const r = htmlToMmd(html, sourceFile, sink);
  return { sourceFile, kind: "HWPX", md: r.md, warnings: [...warnings, ...r.warnings].slice(0, 20) };
}
