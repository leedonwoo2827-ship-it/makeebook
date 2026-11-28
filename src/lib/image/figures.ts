/**
 * AI 그림(figure) 관리: 그림 파일은 data/books/{id}/assets/fig-*.jpg,
 * 그린 지시문·캡션은 data/books/{id}/figures.json 에 둔다 (다시 그리기용).
 * 본문에는 일반 그림 문법 ![캡션](assets/fig-….jpg) 으로 들어간다.
 */
import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { bookDir } from "../paths";

export interface FigureMeta {
  chapterId: string;
  caption: string;
  prompt: string;
  style: string;
  createdAt: number;
}

const file = (bookId: string) => path.join(bookDir(bookId), "figures.json");
export const assetsDir = (bookId: string) => {
  const d = path.join(bookDir(bookId), "assets");
  fs.mkdirSync(d, { recursive: true });
  return d;
};

export function readFigures(bookId: string): Record<string, FigureMeta> {
  try {
    return JSON.parse(fs.readFileSync(file(bookId), "utf8"));
  } catch {
    return {};
  }
}

function writeFigures(bookId: string, figs: Record<string, FigureMeta>) {
  fs.writeFileSync(file(bookId), JSON.stringify(figs, null, 1));
}

export function saveFigure(bookId: string, data: Buffer, meta: FigureMeta, ext = "jpg"): string {
  const name = `fig-${meta.chapterId}-${nanoid(6)}.${ext}`;
  fs.writeFileSync(path.join(assetsDir(bookId), name), data);
  const figs = readFigures(bookId);
  figs[name] = meta;
  writeFigures(bookId, figs);
  return name;
}

export function dropFigure(bookId: string, name: string) {
  const figs = readFigures(bookId);
  delete figs[name];
  writeFigures(bookId, figs);
  const f = path.join(assetsDir(bookId), name);
  if (/^fig-[\w-]+\.(jpg|png)$/.test(name) && fs.existsSync(f)) fs.rmSync(f);
}

/** 본문에 든 AI 그림 이름들 */
export function figuresIn(md: string): string[] {
  return [...md.matchAll(/!\[[^\]]*\]\(assets\/(fig-[\w-]+\.(?:jpg|png))\)/g)].map((m) => m[1]);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** ## / ### 소제목 목록 */
export function headingsOf(md: string): string[] {
  const out: string[] = [];
  let fence = false;
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^#{2,3}\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.push(m[1].trim());
  }
  return out;
}

/**
 * 소제목 다음 첫 문단 뒤에 그림을 넣는다. 소제목이 없거나 못 찾으면 장 첫 문단 뒤.
 */
export function insertFigure(md: string, after: string, name: string, caption: string): string {
  const block = `![${caption.replace(/[[\]]/g, "")}](assets/${name})`;
  const lines = md.split("\n");
  let start = -1;
  if (after.trim()) {
    const re = new RegExp(`^#{2,3}\\s+${esc(after.trim())}\\s*#*\\s*$`);
    start = lines.findIndex((l) => re.test(l.trim()));
    if (start < 0) {
      // 글자가 조금 다르면 공백을 빼고 비교
      const key = after.replace(/\s/g, "");
      start = lines.findIndex((l) => /^#{2,3}\s/.test(l) && l.replace(/^#+/, "").replace(/\s/g, "") === key);
    }
  }
  // start 다음에서 첫 문단(내용 있는 줄들)의 끝을 찾는다
  let i = start + 1;
  while (i < lines.length && !lines[i].trim()) i++;
  // 첫 내용이 상자·표·목록이면 그 덩어리 끝까지
  let inBox = /^:::\s*\S/.test(lines[i]?.trim() ?? "");
  for (; i < lines.length; i++) {
    const t = lines[i].trim();
    if (inBox) {
      if (t === ":::") {
        i++;
        break;
      }
      continue;
    }
    if (!t) break;
    if (/^#{1,6}\s/.test(t) && i > start + 1) break;
  }
  if (i > lines.length) i = lines.length;
  inBox = false;
  return [...lines.slice(0, i), "", block, "", ...lines.slice(i)].join("\n").replace(/\n{3,}/g, "\n\n");
}

/** 그림 줄을 새 그림(또는 새 캡션)으로 바꾼다 */
export function replaceFigure(md: string, oldName: string, newName: string, caption?: string): string {
  return md.replace(new RegExp(`!\\[([^\\]]*)\\]\\(assets/${esc(oldName)}\\)`), (_m, alt: string) => `![${(caption ?? alt).replace(/[[\]]/g, "")}](assets/${newName})`);
}

export function removeFigure(md: string, name: string): string {
  return md.replace(new RegExp(`\\n?!\\[[^\\]]*\\]\\(assets/${esc(name)}\\)\\n?`), "\n").replace(/\n{3,}/g, "\n\n");
}
