/**
 * makeebook 마크다운(MMD) 정규화: 일반 원고에서 문제·정답 패턴을 찾아 명시적 블록으로 바꾼다.
 *
 *   8. 다음 중 …?          →   :::question 8
 *   ① 보기 ② 보기 …              다음 중 …?
 *                                 ① 보기
 *                                 ② 보기
 *                               :::
 *   8. 정답 ④ 태그 · 태그   →   :::answer 8 ④ | 태그 · 태그
 *   해설 …                        해설 …
 *                               :::
 *
 * 이미 ::: 블록 안에 있거나 코드 블록 안의 줄은 건드리지 않는다(여러 번 실행해도 같은 결과).
 * 브라우저에서도 쓰므로 node 모듈을 import 하지 않는다.
 */

export const CHOICE_MARKS = "①②③④⑤⑥⑦⑧⑨⑩";
const CHOICE_START = /^\s*([①②③④⑤⑥⑦⑧⑨⑩])\s*/;
// 숫자 뒤 마침표는 turndown이 "1\." 로 이스케이프하기도 한다
const QUESTION_START = /^\s*(?:\*\*)?\s*(?:문제\s*)?(\d{1,3})\s*\\?[.)]\s*(?:\*\*)?\s*(\S.*)?$/;
const ANSWER_INLINE = /^\s*(?:\*\*)?\s*(\d{1,3})\s*\\?[.)]?\s*(?:\*\*)?\s*(?:\*\*)?\s*정답\s*[:：]?\s*(?:\*\*)?\s*([①②③④⑤⑥⑦⑧⑨⑩]|\d{1,2}|[OX○×])\s*(?:\*\*)?\s*(.*)$/;
const ANSWER_KEY_ONLY = /^\s*(?:\*\*)?\s*정답\s*[:：]?\s*(?:\*\*)?\s*([①②③④⑤⑥⑦⑧⑨⑩]|\d{1,2}|[OX○×])\s*(?:\*\*)?\s*(.*)$/;
const NUMBER_ONLY = /^\s*(?:\*\*)?\s*(\d{1,3})\s*\\?[.)]\s*(?:\*\*)?\s*$/;

/** "① 가 ② 나 ③ 다" 처럼 한 줄에 붙은 보기를 줄마다 나눈다 */
export function splitInlineChoices(line: string): string[] {
  const marks = [...line.matchAll(/[①②③④⑤⑥⑦⑧⑨⑩]/g)];
  if (marks.length < 2 || !CHOICE_START.test(line)) return [line];
  const out: string[] = [];
  for (let i = 0; i < marks.length; i++) {
    const s = marks[i].index!;
    const e = i + 1 < marks.length ? marks[i + 1].index! : line.length;
    // 보기 안에 다른 보기 번호를 언급하는 경우(예: "②의 기능")는 문장 중간이라 앞이 공백이 아님 → 나누지 않음
    if (i > 0 && !/\s$/.test(line.slice(0, s))) return [line];
    out.push(line.slice(s, e).trim());
  }
  return out;
}

function stripTags(tags: string) {
  return tags.replace(/^\s*[|·:-]\s*/, "").replace(/\*\*/g, "").trim();
}

export function normalizeMmd(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let depth = 0; // ::: 블록 깊이
  let fence = false;

  const isBoundary = (l: string) => /^\s*#{1,6}\s/.test(l) || /^\s*(-{3,}|\*{3,})\s*$/.test(l) || /^\s*:::/.test(l);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) {
      out.push(line);
      continue;
    }
    if (/^\s*:::\s*\S/.test(line)) {
      depth++;
      out.push(line);
      continue;
    }
    if (/^\s*:::\s*$/.test(line)) {
      depth = Math.max(0, depth - 1);
      out.push(line);
      continue;
    }
    if (depth > 0) {
      out.push(line);
      continue;
    }

    // ── 정답 블록 ──
    let ans: { n: string; key: string; tags: string } | null = null;
    let consumed = 1;
    const ai = ANSWER_INLINE.exec(line);
    if (ai) ans = { n: ai[1], key: ai[2], tags: stripTags(ai[3]) };
    else {
      const no = NUMBER_ONLY.exec(line);
      const nextIdx = nextNonEmpty(lines, i + 1);
      const ko = no && nextIdx >= 0 ? ANSWER_KEY_ONLY.exec(lines[nextIdx]) : null;
      if (no && ko) {
        ans = { n: no[1], key: ko[1], tags: stripTags(ko[2]) };
        consumed = nextIdx - i + 1;
      }
    }
    if (ans) {
      const body: string[] = [];
      let j = i + consumed;
      for (; j < lines.length; j++) {
        const l = lines[j];
        if (isBoundary(l) || ANSWER_INLINE.test(l)) break;
        if (NUMBER_ONLY.test(l)) {
          const k = nextNonEmpty(lines, j + 1);
          if (k >= 0 && ANSWER_KEY_ONLY.test(lines[k])) break;
        }
        body.push(l);
      }
      while (body.length && !body[body.length - 1].trim()) body.pop();
      out.push(`:::answer ${ans.n} ${ans.key}${ans.tags ? ` | ${ans.tags}` : ""}`, ...body, ":::", "");
      i = j - 1;
      continue;
    }

    // ── 문제 블록: 번호 줄 뒤 (빈 줄 빼고) 24줄 안에 ①로 시작하는 보기가 있어야 한다 ──
    // 지문 안의 번호 목록(1. 2. 3.)은 문제로 보지 않는다: 다음 문제 번호(n+1)가 나올 때만 끊는다
    const qm = QUESTION_START.exec(line);
    if (qm && !/^\s*정답/.test(qm[2] ?? "")) {
      let firstChoice = -1;
      let seen = 0;
      const nextNo = Number(qm[1]) + 1;
      let inner = 0; // 지문 안 번호 목록이 1부터 다시 시작하면 그 번호를 따라간다
      for (let k = i + 1; k < lines.length && seen < 24; k++) {
        const l = lines[k];
        if (!l.trim()) continue;
        seen++;
        if (CHOICE_START.test(l)) {
          firstChoice = k;
          break;
        }
        if (isBoundary(l) || ANSWER_INLINE.test(l)) break;
        const other = QUESTION_START.exec(l);
        if (other) {
          const no = Number(other[1]);
          if (no === 1 && nextNo > 2) inner = 1;
          else if (inner && no === inner + 1) inner = no;
          else if (no === nextNo) break;
        }
      }
      if (firstChoice > 0) {
        const stem = [qm[2] ?? "", ...lines.slice(i + 1, firstChoice)];
        const choices: string[] = [];
        let j = firstChoice;
        for (; j < lines.length; j++) {
          const l = lines[j];
          if (CHOICE_START.test(l)) choices.push(...splitInlineChoices(l.trim()));
          else if (!l.trim()) {
            // 보기 사이 빈 줄은 건너뛰되, 다음 줄이 보기가 아니면 끝
            const k = nextNonEmpty(lines, j + 1);
            if (k < 0 || !CHOICE_START.test(lines[k])) break;
          } else if (choices.length && /^\s{2,}\S/.test(l)) {
            // 들여쓴 줄은 앞 보기의 이어지는 줄
            choices[choices.length - 1] += " " + l.trim();
          } else break;
        }
        while (stem.length && !stem[stem.length - 1].trim()) stem.pop();
        out.push(`:::question ${qm[1]}`, ...stem.map((s) => s.replace(/^\s*\*\*\s*$/, "")), ...choices, ":::", "");
        i = j - 1;
        continue;
      }
    }
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

function nextNonEmpty(lines: string[], from: number) {
  for (let k = from; k < lines.length; k++) if (lines[k].trim()) return k;
  return -1;
}

/** 원고 통계 (가져오기 미리보기용) */
export function mmdStats(md: string) {
  return {
    chars: md.replace(/\s/g, "").length,
    images: (md.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length,
    questions: (md.match(/^\s*:::question\b/gm) ?? []).length,
    answers: (md.match(/^\s*:::answer\b/gm) ?? []).length,
    boxes: (md.match(/^\s*:::(tip|warn|note|example)\b/gm) ?? []).length,
    tables: (md.match(/^\s*\|.*\|\s*\n\s*\|\s*:?-{2,}/gm) ?? []).length,
  };
}
