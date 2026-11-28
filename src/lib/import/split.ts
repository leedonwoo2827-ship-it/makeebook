import type { ChapterRole, ConvertedDoc, DraftChapter } from "./types";

export type SplitMode = "auto" | "h1" | "h2" | "file";

export function guessRole(title: string): ChapterRole {
  const t = title.replace(/\s/g, "");
  if (/(정답|해설|모범답안|풀이)/.test(t) && !/(문제|이론)/.test(t.replace(/정답및해설|정답·해설/g, ""))) return "answers";
  if (/^(머리말|서문|들어가며|들어가는글|프롤로그|이책의구성|일러두기|추천사|저자의말|시작하며)/.test(t)) return "front";
  if (/^(부록|appendix|찾아보기|색인|참고문헌)/i.test(t)) return "appendix";
  return "body";
}

export function titleFromFile(name: string) {
  return (
    name
      .replace(/^.*[\\/]/, "")
      .replace(/\.[^.]+$/, "")
      .replace(/^\d+[\s._-]+/, "")
      .replace(/[_]+/g, " ")
      .trim() || name
  );
}

/** 맨 앞 YAML 비슷한 머리글(--- … ---)에서 part/title/role만 읽는다 */
function frontMatter(md: string): { meta: Record<string, string>; body: string } {
  const m = /^﻿?---\s*\n([\s\S]*?)\n---\s*\n/.exec(md);
  if (!m) return { meta: {}, body: md };
  const meta: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = /^\s*([a-zA-Z가-힣]+)\s*:\s*(.+?)\s*$/.exec(line);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, "");
  }
  return { meta, body: md.slice(m[0].length) };
}

function headingLines(md: string, level: number): number[] {
  const out: number[] = [];
  let fence = false;
  md.split("\n").forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence && new RegExp(`^#{${level}}\\s+\\S`).test(line)) out.push(i);
  });
  return out;
}

const cleanTitle = (s: string) => s.replace(/^#+\s+/, "").replace(/\*\*/g, "").replace(/\s+#+\s*$/, "").trim();

/** 문서 하나를 장 목록으로 나눈다 */
export function splitDoc(doc: ConvertedDoc, mode: SplitMode = "auto"): DraftChapter[] {
  // 원본이 장 구분을 준 경우(PDF 책갈피 등)
  if (doc.sections?.length && mode === "auto") {
    return doc.sections
      .filter((s) => s.md.trim() || s.title)
      .map((s) => ({ title: s.title, contentMd: s.md.trim(), part: s.part ?? "", role: guessRole(s.title), sourceFile: doc.sourceFile }));
  }

  const { meta, body } = frontMatter(doc.md);
  const lines = body.split("\n");
  const h1 = headingLines(body, 1);
  const h2 = headingLines(body, 2);
  let level: 1 | 2 | 0 = 0;
  if (mode === "h1") level = 1;
  else if (mode === "h2") level = 2;
  else if (mode === "auto") level = h1.length >= 2 ? 1 : h2.length >= 2 && h1.length <= 1 ? 2 : 0;

  const fileTitle = meta.title || doc.title || titleFromFile(doc.sourceFile);
  const base = { part: meta.part ?? "", sourceFile: doc.sourceFile };
  if (level === 0) {
    // 맨 앞 # 제목이 하나뿐이면 장 제목으로 쓴다
    let md = body;
    let title = fileTitle;
    if (h1.length === 1 && lines.slice(0, h1[0]).join("").trim() === "") {
      title = cleanTitle(lines[h1[0]]);
      md = lines.slice(h1[0] + 1).join("\n");
    }
    return [{ ...base, title, contentMd: md.trim(), role: (meta.role as ChapterRole) || guessRole(title) }];
  }

  const cuts = level === 1 ? h1 : h2;
  const out: DraftChapter[] = [];
  const pre = lines.slice(0, cuts[0]).join("\n").trim();
  let part = base.part;
  if (pre && !(level === 2 && h1.length === 1 && h1[0] < cuts[0] && lines.slice(0, cuts[0]).filter((l) => l.trim()).length === 1)) {
    out.push({ ...base, title: level === 2 && h1.length ? cleanTitle(lines[h1[0]]) : "들어가며", contentMd: pre.replace(/^#\s+.*\n?/, "").trim(), role: "front" });
  }
  cuts.forEach((start, i) => {
    const end = i + 1 < cuts.length ? cuts[i + 1] : lines.length;
    let chunk = lines.slice(start + 1, end);
    // h2로 나눌 때 사이에 낀 # 제목은 부(part) 이름이 된다
    if (level === 2) {
      const h1Idx = chunk.findIndex((l) => /^#\s+\S/.test(l));
      if (h1Idx >= 0 && h1.length > 1) {
        const nextPart = cleanTitle(chunk[h1Idx]);
        chunk = chunk.slice(0, h1Idx);
        out.push({ ...base, part, title: cleanTitle(lines[start]), contentMd: chunk.join("\n").trim(), role: guessRole(cleanTitle(lines[start])) });
        part = nextPart;
        return;
      }
      if (i === 0 && h1.length > 1 && h1[0] < start) part = cleanTitle(lines[h1[0]]);
    }
    const title = cleanTitle(lines[start]);
    out.push({ ...base, part, title, contentMd: chunk.join("\n").trim(), role: guessRole(title) });
  });
  return out.filter((c) => c.contentMd || c.role !== "front");
}
