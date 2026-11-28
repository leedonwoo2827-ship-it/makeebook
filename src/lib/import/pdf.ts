/**
 * PDF(글자 PDF) → MMD (베타).
 * pdf.js(Apache-2.0)를 Chromium 안에서 돌려 글자 조각의 위치·크기·굵기와 그림 위치를 얻고,
 * 여기(node)에서 줄 → 문단 → 제목·목록·박스·그림을 복원한다. 문제·정답은 normalizeMmd가 인식한다.
 * 스캔 PDF(글자 없음)는 OCR이 필요해 지원하지 않는다.
 */
import fs from "node:fs";
import path from "node:path";
import { getBrowser } from "../export/browser";
import { nodeModule } from "../paths";
import { splitDoc } from "./split";
import type { AssetSink, ConvertedDoc } from "./types";

interface RawItem { s: string; x: number; y: number; w: number; size: number; bold: boolean }
interface RawImg { x: number; y: number; w: number; h: number; data?: string }
interface RawPage { w: number; h: number; items: RawItem[]; imgs: RawImg[] }
interface OutlineItem { title: string; page: number; level: number }

const ORIGIN = "http://mk.local";

const PAGE_SCRIPT = `
import * as pdfjs from '/pdf.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';
const doc = await pdfjs.getDocument({ url: '/doc.pdf', cMapUrl: '/cmaps/', cMapPacked: true, standardFontDataUrl: '/standard_fonts/', wasmUrl: '/wasm/', iccUrl: '/iccs/', isEvalSupported: false }).promise;
const meta = await doc.getMetadata().catch(() => null);
const outline = [];
async function walk(items, level) {
  for (const it of items || []) {
    let page = -1;
    try {
      let dest = it.dest;
      if (typeof dest === 'string') dest = await doc.getDestination(dest);
      if (dest && dest[0]) page = typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0]);
    } catch (e) {}
    outline.push({ title: it.title, page, level });
    await walk(it.items, level + 1);
  }
}
await walk(await doc.getOutline(), 1);
window.__pdf = { pages: doc.numPages, outline, title: (meta && meta.info && meta.info.Title) || '' };

const mul = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];

window.extractPage = async (n) => {
  const page = await doc.getPage(n + 1);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const ops = await page.getOperatorList();
  const fonts = {};
  for (const it of tc.items) {
    if (!it.fontName || it.fontName in fonts) continue;
    let bold = false;
    try {
      const f = page.commonObjs.get(it.fontName);
      const name = (f && f.name) || '';
      bold = !!(f && (f.bold || f.black)) || /bold|black|heavy|semibold|extrabold|-B$|Bd/i.test(name);
    } catch (e) {}
    const st = tc.styles && tc.styles[it.fontName];
    if (!bold && st && /bold|black|heavy/i.test(st.fontFamily || '')) bold = true;
    fonts[it.fontName] = bold;
  }
  const items = [];
  for (const it of tc.items) {
    if (!('str' in it) || !it.str) continue;
    const t = it.transform;
    const size = Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]);
    const p = vp.convertToViewportPoint(t[4], t[5]);
    items.push({ s: it.str, x: p[0], y: p[1], w: it.width, size: Math.round(size * 10) / 10, bold: !!fonts[it.fontName] });
  }
  const O = pdfjs.OPS;
  const imgs = [];
  let m = [1, 0, 0, 1, 0, 0];
  const stack = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], args = ops.argsArray[i];
    if (fn === O.save) stack.push(m.slice());
    else if (fn === O.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === O.transform) m = mul(m, args);
    else if (fn === O.paintFormXObjectBegin) { stack.push(m.slice()); if (args && args[0] && args[0].length === 6) m = mul(m, args[0]); }
    else if (fn === O.paintFormXObjectEnd) m = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintImageXObjectRepeat || fn === O.paintImageMaskXObject) {
      const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => vp.convertToViewportPoint(m[0]*u + m[2]*v + m[4], m[1]*u + m[3]*v + m[5]));
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const r = { x: Math.max(0, Math.min(...xs)), y: Math.max(0, Math.min(...ys)), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      if (r.w > 24 && r.h > 18 && r.w * r.h < vp.width * vp.height * 0.9) imgs.push(r);
    }
  }
  if (imgs.length) {
    const scale = 2.2;
    const v2 = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(v2.width); canvas.height = Math.ceil(v2.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: v2, canvas }).promise;
    for (const r of imgs) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(r.w * scale)); c.height = Math.max(1, Math.round(r.h * scale));
      c.getContext('2d').drawImage(canvas, r.x * scale, r.y * scale, r.w * scale, r.h * scale, 0, 0, c.width, c.height);
      r.data = c.toDataURL('image/png');
    }
  }
  page.cleanup();
  return { w: vp.width, h: vp.height, items, imgs };
};
window.__ready = true;
`;

const MIME: Record<string, string> = { ".mjs": "text/javascript", ".bcmap": "application/octet-stream", ".pfb": "application/octet-stream", ".ttf": "font/ttf", ".wasm": "application/wasm", ".icc": "application/octet-stream" };

async function extract(data: Buffer, onProgress?: (done: number, total: number) => void) {
  const browser = await getBrowser();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const base = nodeModule("pdfjs-dist");
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    const p = url.pathname;
    if (p === "/" || p === "/index.html")
      return route.fulfill({ contentType: "text/html", body: `<!DOCTYPE html><html><body><script type="module" src="/extract.mjs"></script></body></html>` });
    if (p === "/extract.mjs") return route.fulfill({ contentType: "text/javascript", body: PAGE_SCRIPT });
    if (p === "/doc.pdf") return route.fulfill({ contentType: "application/pdf", body: data });
    const map: Record<string, string> = { "/pdf.mjs": "build/pdf.mjs", "/pdf.worker.mjs": "build/pdf.worker.mjs" };
    const rel = map[p] ?? p.replace(/^\//, "");
    if (!/^(build|cmaps|standard_fonts|wasm|iccs)\//.test(rel)) return route.abort();
    const file = path.resolve(base, rel);
    if (!file.startsWith(base) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: MIME[path.extname(file)] ?? "application/octet-stream", body: fs.readFileSync(file) });
  });
  try {
    await page.goto(`${ORIGIN}/index.html`);
    await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true, null, { timeout: 120_000 });
    const info = await page.evaluate(() => (window as unknown as { __pdf: { pages: number; outline: OutlineItem[]; title: string } }).__pdf);
    const pages: RawPage[] = [];
    for (let i = 0; i < info.pages; i++) {
      pages.push(await page.evaluate((n) => (window as unknown as { extractPage: (n: number) => Promise<RawPage> }).extractPage(n), i));
      onProgress?.(i + 1, info.pages);
    }
    return { ...info, pages };
  } finally {
    await ctx.close();
  }
}

// ───────────────────────── 복원 ─────────────────────────

interface Line { text: string; x: number; xEnd: number; y: number; size: number; bold: boolean; page: number; endSpace: boolean }
type Block = { kind: "line"; line: Line } | { kind: "img"; src: string; y: number; page: number };

const MARKER = /^(\s*)([①②③④⑤⑥⑦⑧⑨⑩]|[•·▪■□●○◆◇▶▷※✓✔-]\s|\d{1,3}[.)]\s|\(\d{1,2}\)\s|[가-하][.)]\s|정답\s|해설\s|STEP\s*\d)/;
const BOX_HEAD = /^(핵심\s*정리|핵심\s*요약|핵심\s*포인트|이\s*장의\s*핵심|한눈에\s*정리|포인트|암기\s*포인트|TIP|Tip|주의|참고|보충|예시|예제|NOTE|Note)(\s|$)/;
const boxType = (t: string) => (/^(주의|경고)/.test(t) ? "warn" : /^(참고|보충|NOTE|Note)/.test(t) ? "note" : /^(예시|예제)/.test(t) ? "example" : "tip");

function toLines(p: RawPage, pageNo: number): Line[] {
  // 그림 안에 겹친 글자(그림 속 라벨)는 그림과 함께 잘려 나오므로 뺀다
  const inImg = (it: RawItem) => p.imgs.some((r) => it.x >= r.x - 1 && it.x <= r.x + r.w && it.y >= r.y && it.y <= r.y + r.h + 2);
  const items = p.items.filter((it) => it.s.trim() || it.s === " ").filter((it) => !inImg(it)).sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: { items: RawItem[]; y: number; size: number }[] = [];
  for (const it of items) {
    const ln = lines.find((l) => Math.abs(l.y - it.y) < Math.max(2, Math.min(l.size, it.size) * 0.45));
    if (ln) {
      ln.items.push(it);
      ln.size = Math.max(ln.size, it.size);
    } else lines.push({ items: [it], y: it.y, size: it.size });
  }
  return lines
    .map((l) => {
      const its = l.items.sort((a, b) => a.x - b.x);
      let text = "";
      let prevEnd = -Infinity;
      let boldChars = 0;
      let chars = 0;
      const sizeChars = new Map<number, number>();
      for (const it of its) {
        if (text && it.x - prevEnd > it.size * 0.22 && !text.endsWith(" ") && !it.s.startsWith(" ")) text += " ";
        text += it.s;
        prevEnd = Math.max(prevEnd, it.x + it.w);
        const n = it.s.replace(/\s/g, "").length;
        chars += n;
        if (it.bold) boldChars += n;
        sizeChars.set(it.size, (sizeChars.get(it.size) ?? 0) + n);
      }
      const size = [...sizeChars].sort((a, b) => b[1] - a[1])[0]?.[0] ?? l.size;
      return { text: text.replace(/\s+/g, " ").trim(), x: its[0].x, xEnd: prevEnd, y: l.y, size, bold: chars > 0 && boldChars / chars > 0.6, page: pageNo, endSpace: /\s$/.test(text) };
    })
    .filter((l) => l.text);
}

export interface PdfConvertOptions {
  onProgress?: (done: number, total: number) => void;
}

export { extract as extractPdfRaw, toLines as pdfLines };

export async function pdfToMmd(data: Buffer, sourceFile: string, sink: AssetSink, opts: PdfConvertOptions = {}): Promise<ConvertedDoc> {
  const warnings: string[] = [];
  const raw = await extract(data, opts.onProgress);
  const totalChars = raw.pages.reduce((s, p) => s + p.items.reduce((t, i) => t + i.s.trim().length, 0), 0);
  if (totalChars < raw.pages.length * 20) {
    warnings.push("글자가 거의 없는 PDF입니다. 스캔본이라면 OCR을 거친 PDF나 원본(HWPX·DOCX·HTML)을 올려 주세요.");
  }

  const pageLines = raw.pages.map((p, i) => toLines(p, i));

  // 머리말·꼬리말(쪽 위아래에서 반복되는 줄, 쪽 번호) 제거
  const norm = (t: string) => t.replace(/\d+/g, "#").replace(/\s/g, "");
  const edgeCount = new Map<string, number>();
  pageLines.forEach((ls, i) => {
    const h = raw.pages[i].h;
    for (const l of ls) if (l.y < h * 0.075 || l.y > h * 0.93) edgeCount.set(norm(l.text), (edgeCount.get(norm(l.text)) ?? 0) + 1);
  });
  const minRepeat = Math.max(3, Math.floor(raw.pages.length * 0.25));
  pageLines.forEach((ls, i) => {
    const h = raw.pages[i].h;
    pageLines[i] = ls.filter((l) => {
      const edge = l.y < h * 0.075 || l.y > h * 0.93;
      if (!edge) return true;
      if (/^[-–—\s]*\d{1,4}[-–—\s]*$/.test(l.text) || /^\d+\s*\/\s*\d+$/.test(l.text)) return false;
      return (edgeCount.get(norm(l.text)) ?? 0) < minRepeat;
    });
  });

  // 본문 글자 크기(글자 수 가중 최빈값)와 제목 크기
  const sizeChars = new Map<number, number>();
  for (const ls of pageLines) for (const l of ls) {
    const k = Math.round(l.size * 2) / 2;
    sizeChars.set(k, (sizeChars.get(k) ?? 0) + l.text.length);
  }
  const body = [...sizeChars].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  const headSizes = [...sizeChars.keys()]
    .filter((s) => s >= body * 1.1 && (sizeChars.get(s) ?? 0) > 1)
    .sort((a, b) => b - a)
    .slice(0, 4);
  const headingLevel = (l: Line) => {
    if (l.text.length > 70 || l.text.length < 2) return 0;
    // 표·시트 그림 속 글자(A B C D 1 …)나 숫자 위주의 줄은 제목이 아니다
    if (/^[A-Z](\s+[A-Z]){1,}\s/.test(l.text) || /^[\d\s.,:%+-]+$/.test(l.text) || /^\d+\s+[^\s.장절편회]/.test(l.text)) return 0;
    const words = l.text.split(" ");
    if (words.length >= 5 && words.filter((w) => w.length <= 1).length / words.length > 0.35) return 0;
    if (words.length >= 4 && words.filter((w) => /\d/.test(w)).length / words.length >= 0.5) return 0;
    // 같은 크기 줄이 3줄 이상 붙어 있으면 표·그림 속 글자다
    if (inRun.has(l)) return 0;
    const k = Math.round(l.size * 2) / 2;
    const i = headSizes.indexOf(k);
    return i >= 0 ? i + 1 : 0;
  };

  const inRun = new Set<Line>();
  for (const ls of pageLines) {
    let start = 0;
    for (let k = 1; k <= ls.length; k++) {
      const a = ls[k - 1];
      const b = ls[k];
      const cont = b && Math.abs(a.size - b.size) < 0.3 && b.y - a.y < a.size * 2.3 && a.size >= body * 1.08;
      if (!cont) {
        if (k - start >= 3) for (let j = start; j < k; j++) inRun.add(ls[j]);
        start = k;
      }
    }
  }

  // 쪽별 본문 왼쪽 기준선·오른쪽 끝
  // 왼쪽 기준선은 홀수·짝수 쪽별로 책 전체에서 구한다 (박스가 많은 쪽에서 박스 안쪽을 기준선으로 오해하지 않게)
  const parityLeft = [0, 1].map((par) => {
    const c = new Map<number, number>();
    pageLines.forEach((ls, i) => {
      if (i % 2 !== par) return;
      for (const l of ls) if (Math.abs(l.size - body) < 0.6) c.set(Math.round(l.x), (c.get(Math.round(l.x)) ?? 0) + 1);
    });
    return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  });
  const pageLeft = pageLines.map((_, i) => parityLeft[i % 2]);
  const pageRight = pageLines.map((ls) => {
    const xe = ls.filter((l) => Math.abs(l.size - body) < 0.6).map((l) => l.xEnd).sort((a, b) => a - b);
    return xe[Math.floor(xe.length * 0.9)] ?? 0;
  });

  // 그림 저장 + 줄과 그림을 y 순서로 합친다
  const blocks: Block[] = [];
  raw.pages.forEach((p, i) => {
    const imgs: Block[] = p.imgs
      .filter((r) => r.data)
      .map((r) => {
        const b64 = r.data!.split(",")[1] ?? "";
        return { kind: "img" as const, src: sink.add(Buffer.from(b64, "base64"), "png", `p${i + 1}`), y: r.y, page: i };
      });
    const ls: Block[] = pageLines[i].map((line) => ({ kind: "line" as const, line }));
    blocks.push(...[...ls, ...imgs].sort((a, b) => (a.kind === "line" ? a.line.y : a.y) - (b.kind === "line" ? b.line.y : b.y)));
  });

  // 줄 끝에서 끊긴 한글 단어를 이을 때 띄어 쓸지: 책 안의 어휘 빈도로 판단한다.
  // (Chromium 기본 줄바꿈은 한글을 음절 단위로 끊고, PDF에는 줄 끝 공백이 남지 않는다)
  const freq = new Map<string, number>();
  const tok = (s: string) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  for (const ls of pageLines)
    for (const l of ls) {
      const ws = l.text.split(" ");
      for (let k = 1; k < ws.length - 1; k++) {
        const w = tok(ws[k]);
        if (w) freq.set(w, (freq.get(w) ?? 0) + 1);
      }
    }
  const PARTICLE_START = /^(은|는|을|를|의|에|와|과|로|도|만|가|께|서|이다|이며|이고|이므로|이나|으로|에서|에게|하는|하여|하고|한다|된다|되어|해야|할|함|됨)/;
  const joinLines = (last: string, next: string) => {
    if (/[-]$/.test(last) && /[a-zA-Z]-$/.test(last)) return last.slice(0, -1) + next;
    const a = last.slice(-1);
    const b = next[0] ?? "";
    if (!/[가-힣]/.test(a) || !/[가-힣]/.test(b)) return `${last} ${next}`;
    const ta = tok(last.split(" ").pop() ?? "");
    const tb = tok(next.split(" ")[0] ?? "");
    const joined = freq.get(ta + tb) ?? 0;
    const split = Math.min(freq.get(ta) ?? 0, freq.get(tb) ?? 0);
    if (joined > 0 && joined >= split * 0.5) return last + next;
    if (split > 0) return `${last} ${next}`;
    if (PARTICLE_START.test(tb)) return last + next;
    // 앞 어절이 흔한 어미·조사로 끝나고 뒤 어절이 두 글자 이상이면 띄어 쓴 자리일 가능성이 높다
    if (tb.length >= 2 && /(게|는|은|을|를|의|에|서|고|며|면|로|와|과|도|만|지|다|요|한|된|할|인|적|것|들|및|등|때|중|후|전|씩)$/.test(ta)) return `${last} ${next}`;
    // 정보가 없으면 음절 단위 줄바꿈(단어 중간)일 가능성이 더 높다
    return (freq.get(ta) ?? 0) > 1 && (freq.get(tb) ?? 0) > 1 ? `${last} ${next}` : last + next;
  };

  // 줄 → 마크다운
  const out: string[] = []; // 블록(빈 줄로 구분)
  const pageOfBlock: number[] = [];
  let cur: string[] = []; // 현재 블록의 줄
  let curPage = 0;
  let prev: Line | null = null;
  let box: { type: string; x: number } | null = null;

  const flush = () => {
    if (cur.length) {
      out.push(cur.join("\n"));
      pageOfBlock.push(curPage);
    }
    cur = [];
  };
  const closeBox = () => {
    if (box) {
      flush();
      out.push(":::");
      pageOfBlock.push(curPage);
      box = null;
    }
  };

  for (const b of blocks) {
    if (b.kind === "img") {
      closeBox();
      flush();
      curPage = b.page;
      out.push(`![](${b.src})`);
      pageOfBlock.push(b.page);
      prev = null;
      continue;
    }
    const l = b.line;
    const left = pageLeft[l.page];
    const right = pageRight[l.page];
    const level = headingLevel(l);
    const newPage = prev && prev.page !== l.page;

    if (box && (l.x < box.x - 3 || level || (prev && !newPage && l.y - prev.y > l.size * 3.2))) closeBox();

    if (level) {
      closeBox();
      flush();
      curPage = l.page;
      // 바로 앞 블록도 같은 크기 제목이면 두 줄 제목으로 합친다
      const last = out[out.length - 1];
      const hashes = "#".repeat(level);
      if (prev && !newPage && last?.startsWith(hashes + " ") && Math.abs(prev.size - l.size) < 0.3 && l.y - prev.y < l.size * 2) {
        out[out.length - 1] = `${last} ${l.text}`;
      } else {
        out.push(`${hashes} ${l.text}`);
        pageOfBlock.push(l.page);
      }
      prev = l;
      continue;
    }

    // 박스 시작: "핵심 정리"·"주의 …" 줄이 본문보다 들여 있거나 굵을 때
    const bh = BOX_HEAD.exec(l.text);
    if (bh && (l.x > left + 3 || l.bold) && (!box || Math.abs(l.x - 1 - box.x) < 4)) {
      closeBox();
      flush();
      curPage = l.page;
      box = { type: boxType(bh[1]), x: l.x - 1 };
      const rest = l.text.slice(bh[0].length).trim();
      out.push(`:::${box.type}${rest ? "" : " " + bh[1]}`);
      pageOfBlock.push(l.page);
      if (rest) cur.push(rest);
      prev = l;
      continue;
    }

    let text = l.text;
    if (/^[•·▪●○◆◇▶▷✓✔]\s?/.test(text)) text = "- " + text.replace(/^[•·▪●○◆◇▶▷✓✔]\s?/, "");
    const isMarker = MARKER.test(l.text);
    const short = l.bold && text.length < 40 && !isMarker;

    if (!prev || !cur.length) {
      flush();
      curPage = l.page;
      cur.push(short ? `**${text}**` : text);
      prev = l;
      continue;
    }
    const gap = newPage ? 0 : l.y - prev.y;
    const prevFull = prev.xEnd >= right - prev.size * 2.5;
    const sameSize = Math.abs(prev.size - l.size) < 0.6;
    const bigGap = !newPage && gap > Math.max(prev.size, l.size) * 2.05;
    const prevSentenceEnd = /[.!?:]$|다\.?$|요\.?$|음\.?$/.test(prev.text);

    if (bigGap || !sameSize || short || (prev.bold && !l.bold && prev.text.length < 40) || (newPage && !prevFull)) {
      flush();
      curPage = l.page;
      cur.push(short ? `**${text}**` : text);
    } else if (isMarker) {
      cur.push(text); // 같은 블록 안 새 줄 (보기·목록·문제 번호)
    } else if (!prevFull && prevSentenceEnd && Math.abs(l.x - left) < 3) {
      flush(); // 짧게 끝난 줄 다음은 새 문단
      curPage = l.page;
      cur.push(text);
    } else {
      // 앞 줄에 이어 붙인다
      cur[cur.length - 1] = joinLines(cur[cur.length - 1], text);
    }
    prev = l;
  }
  closeBox();
  flush();

  const md = out.join("\n\n").replace(/\n{3,}/g, "\n\n");
  const title = raw.title && !/^(untitled|제목 없음|microsoft word)/i.test(raw.title) ? raw.title : undefined;

  // 책갈피(아웃라인)가 있으면 장 구분에 쓴다
  const ol = raw.outline.filter((o) => o.page >= 0 && o.title.trim());
  const top = ol.filter((o) => o.level === 1);
  if (top.length >= 2 || (top.length === 1 && ol.some((o) => o.level === 2))) {
    const blockText = (from: number, to: number) =>
      out
        .filter((_, i) => pageOfBlock[i] >= from && pageOfBlock[i] < to)
        .join("\n\n")
        .trim();
    const pagesPerTop = raw.pages.length / top.length;
    const asParts = pagesPerTop > 40 && top.length <= 8;
    const sections: { title: string; md: string; part?: string }[] = [];
    top.forEach((t, i) => {
      const end = i + 1 < top.length ? top[i + 1].page : raw.pages.length;
      const children = ol.filter((o) => o.level === 2 && o.page >= t.page && o.page < end);
      if (asParts) {
        if (children.length >= 2) {
          children.forEach((c, j) => {
            const ce = j + 1 < children.length ? children[j + 1].page : end;
            sections.push({ title: c.title.trim(), md: stripTitle(blockText(c.page, ce), c.title), part: t.title.trim() });
          });
        } else {
          const sub = splitDoc({ sourceFile, kind: "PDF", md: stripTitle(blockText(t.page, end), t.title), warnings: [] }, "auto");
          for (const s of sub) sections.push({ title: sub.length === 1 ? t.title.trim() : s.title, md: s.contentMd, part: sub.length === 1 ? "" : t.title.trim() });
        }
      } else {
        let md2 = "";
        if (children.length) {
          const first = blockText(t.page, children[0].page);
          md2 = first ? first + "\n\n" : "";
          children.forEach((c, j) => {
            const ce = j + 1 < children.length ? children[j + 1].page : end;
            md2 += `## ${c.title.trim()}\n\n${stripTitle(blockText(c.page, ce), c.title)}\n\n`;
          });
        } else md2 = blockText(t.page, end);
        sections.push({ title: t.title.trim(), md: stripTitle(md2.trim(), t.title) });
      }
    });
    return { sourceFile, kind: "PDF", md, sections, title, warnings };
  }
  return { sourceFile, kind: "PDF", md, title, warnings };
}

/** 장 첫머리에 장 제목과 같은 제목 줄이 있으면 뺀다 (제목이 두 번 나오지 않게) */
function stripTitle(md: string, title: string) {
  const t = title.replace(/\s/g, "");
  const lines = md.split("\n");
  for (let i = 0; i < Math.min(lines.length, 4); i++) {
    const l = lines[i].replace(/^#+\s*/, "").replace(/\*\*/g, "").replace(/\s/g, "");
    if (l && (l === t || (t.length > 4 && l.includes(t)))) {
      lines.splice(i, 1);
      break;
    }
  }
  return lines.join("\n").trim();
}
