/**
 * 모양 교정: 조판에 들어가기 전에 판을 깨뜨릴 수 있는 것을 찾는다.
 * 규칙 기반이라 AI 없이 돈다. 결과는 edits(stage=shape)로 저장한다.
 */

export interface ShapeIssue {
  kind: string;
  /** 원고의 문구 그대로 (적용 시 찾을 문자열) */
  before: string;
  /** 자동으로 고칠 문구. null이면 확인만 */
  after: string | null;
  note: string;
}

interface ChapterLike {
  idx: number;
  title: string;
  contentMd: string;
}

// 본문 폰트(본명조·나눔명조·Pretendard)에 없는 그림 문자
const EMOJI = /\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic})*/gu;
// 자주 쓰지만 폰트에 없을 수 있는 기호 → 대체
const SYMBOL_FIX: Record<string, string> = {
  "✔": "✓",
  "✅": "✓",
  "❌": "×",
  "✖": "×",
  "➡": "→",
  "⬅": "←",
  "⭐": "★",
  "❗": "!",
  "❓": "?",
  "💡": "",
  "📌": "",
  "👉": "→",
};
const INVISIBLE = /[​‌‍⁠﻿­]/g;
const ODD_SPACE = /[  - 　]/g;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** 문구를 원고에서 유일하게 찾을 수 있게 앞뒤 글자를 붙인다 */
function context(md: string, at: number, len: number, minPad = 0) {
  let a = at;
  let b = at + len;
  const target = md.slice(at, at + len);
  for (let pad = minPad; pad < 40; pad += 4) {
    a = Math.max(0, at - pad);
    b = Math.min(md.length, at + len + pad);
    const s = md.slice(a, b);
    if (md.indexOf(s) === md.lastIndexOf(s) && !s.includes("\n\n")) break;
  }
  return { before: md.slice(a, b), pre: md.slice(a, at), post: md.slice(at + len, b), target };
}

function lineOf(md: string, at: number) {
  return md.slice(0, at).split("\n").length;
}

export function checkChapter(ch: ChapterLike, assetNames: Set<string>): ShapeIssue[] {
  const md = ch.contentMd;
  const out: ShapeIssue[] = [];
  const add = (x: ShapeIssue) => out.length < 200 && out.push(x);

  // 1) 그림
  for (const m of md.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const [all, alt, src] = m;
    const at = m.index ?? 0;
    if (/^(https?:)?\/\//.test(src)) add({ kind: "그림", before: all, after: null, note: `외부 주소 그림은 조판에 들어가지 않습니다 (${lineOf(md, at)}줄). 파일로 넣어 주세요.` });
    else if (src.startsWith("assets/") && !assetNames.has(decodeURIComponent(src.slice(7))))
      add({ kind: "그림", before: all, after: null, note: `그림 파일이 없습니다: ${src} (${lineOf(md, at)}줄). "원고 파일로 바꾸기"에 그림을 함께 넣어 주세요.` });
    else if (!src.startsWith("assets/")) add({ kind: "그림", before: all, after: null, note: `그림 경로를 알 수 없습니다: ${src}` });
    if (!alt.trim()) add({ kind: "그림", before: all, after: null, note: "그림 설명(캡션)이 없습니다. 전자책 접근성·캡션에 쓰입니다." });
  }
  for (const m of md.matchAll(/\[그림:\s*([^\]]+)\]/g)) add({ kind: "그림", before: m[0], after: null, note: "가져올 때 찾지 못한 그림 자리입니다. 그림을 넣거나 줄을 지우세요." });

  // 2) 이모지·폰트에 없는 기호
  const seen = new Set<string>();
  for (const m of md.matchAll(EMOJI)) {
    const at = m.index ?? 0;
    const c = context(md, at, m[0].length, 4);
    if (seen.has(c.before)) continue;
    seen.add(c.before);
    const repl = SYMBOL_FIX[m[0].replace(/️/g, "")];
    const after = repl !== undefined ? `${c.pre}${repl}${c.post}` : `${c.pre}${c.post}`;
    add({ kind: "이모지", before: c.before, after: after.replace(/ +([.,!?。])/g, "$1").replace(/  +/g, " "), note: `"${m[0]}"는 본문 글꼴에 없어 네모(□)로 깨질 수 있습니다.${repl ? ` "${repl}"로 바꿉니다.` : " 지웁니다."}` });
  }

  // 3) 보이지 않는 문자·특수 공백·제어 문자
  for (const [re, kind, fix, note] of [
    [INVISIBLE, "숨은 문자", "", "보이지 않는 문자(폭 없는 공백 등)가 있습니다. 줄바꿈·검색을 망칩니다."],
    [ODD_SPACE, "특수 공백", " ", "일반 공백이 아닌 공백 문자가 있습니다."],
    [CONTROL, "제어 문자", "", "제어 문자가 섞여 있습니다."],
  ] as const) {
    let n = 0;
    for (const m of md.matchAll(re)) {
      if (n++ >= 10) break;
      const c = context(md, m.index ?? 0, m[0].length);
      if (c.before.length > 1) add({ kind, before: c.before, after: `${c.pre}${fix}${c.post}`, note });
    }
  }

  // 4) 블록 짝 (::: 열고 닫기, ``` 코드)
  const lines = md.split("\n");
  let open: { line: number; text: string } | null = null;
  let fence = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) return;
    const t = line.trim();
    if (/^:::\s*\S/.test(t)) {
      if (open) add({ kind: "블록", before: open.text, after: null, note: `${open.line}줄의 "${open.text}" 상자가 닫히지 않은 채 새 상자가 열립니다.` });
      open = { line: i + 1, text: line };
    } else if (t === ":::") {
      if (!open) add({ kind: "블록", before: line, after: null, note: `${i + 1}줄: 여는 줄 없이 닫는 ":::"만 있습니다.` });
      open = null;
    }
  });
  if (open) add({ kind: "블록", before: (open as { text: string }).text, after: null, note: `${(open as { line: number }).line}줄의 상자가 끝까지 닫히지 않았습니다 (":::" 줄 필요).` });
  if (fence) add({ kind: "블록", before: "```", after: null, note: "코드 블록(```)이 닫히지 않았습니다." });

  // 5) 제목·구조
  fence = false;
  let prevLevel = 2;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) return;
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (!h) return;
    const lv = h[1].length;
    if (lv === 1) add({ kind: "제목", before: line, after: `## ${h[2]}`, note: `${i + 1}줄: 본문 안의 # 제목은 장 제목과 겹칩니다. ## 로 낮춥니다.` });
    else if (lv > prevLevel + 1) add({ kind: "제목", before: line, after: null, note: `${i + 1}줄: 제목 단계가 건너뜁니다 (${"#".repeat(prevLevel)} 다음에 ${h[1]}).` });
    if (lv >= 2) prevLevel = lv;
    // 바로 다음 내용 없는 제목
    const next = lines.slice(i + 1).find((x) => x.trim());
    if (lv >= 2 && (next === undefined || /^#{1,2}\s/.test(next))) add({ kind: "빈 절", before: line, after: null, note: `${i + 1}줄 "${h[2]}" 아래에 본문이 없습니다.` });
  });

  // 6) 표·코드 폭
  fence = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return;
    }
    if (fence && line.length > 90) add({ kind: "폭", before: line, after: null, note: `${i + 1}줄: 코드 한 줄이 ${line.length}자라 쪽 밖으로 넘칠 수 있습니다.` });
    if (!fence && /^\s*\|.*\|\s*$/.test(line)) {
      const cols = line.split("|").length - 2;
      if (cols > 7) add({ kind: "폭", before: line.slice(0, 120), after: null, note: `${i + 1}줄: 표가 ${cols}칸이라 판형에 비해 넓습니다.` });
    }
  });

  // 7) 남은 찌꺼기
  for (const m of md.matchAll(/\b(undefined|null|NaN|\[object Object\])\b/g)) {
    const c = context(md, m.index ?? 0, m[0].length);
    add({ kind: "찌꺼기", before: c.before, after: null, note: `"${m[0]}" 글자가 본문에 있습니다. 프로그램 오류로 들어간 글자일 수 있습니다.` });
  }
  for (const m of md.matchAll(/<\/?(div|span|p|br|font|table|img)\b[^>]*>/gi)) {
    add({ kind: "HTML", before: m[0], after: m[0].toLowerCase().startsWith("<br") ? "" : null, note: "HTML 태그는 조판에서 무시되거나 깨집니다. Markdown으로 바꾸세요." });
  }
  if (!md.trim()) add({ kind: "빈 장", before: "", after: null, note: "본문이 비어 있습니다." });

  return out;
}

export function checkBook(chs: ChapterLike[], assetNames: Set<string>) {
  const res = new Map<number, ShapeIssue[]>();
  const titles = new Map<string, number>();
  for (const c of chs) {
    const issues = checkChapter(c, assetNames);
    const key = c.title.replace(/\s/g, "");
    if (titles.has(key)) issues.unshift({ kind: "제목", before: "", after: null, note: `${(titles.get(key) ?? 0) + 1}번째 장과 제목이 같습니다.` });
    else titles.set(key, c.idx);
    res.set(c.idx, issues);
  }
  return res;
}
