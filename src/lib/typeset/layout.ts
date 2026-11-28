/** 조판 설정 — 테마·판형·인쇄 옵션·정답 배치. 브라우저에서도 쓰므로 node 모듈을 import 하지 않는다. */

export type ThemeId = "practical" | "essay" | "exam" | "lecture";
export type TrimId = "a5" | "shinguk" | "crown" | "46bae" | "a4";
export type BodyFont = "serif" | "sans" | "myeongjo";
export type AnswerMode = "asis" | "chapterEnd" | "bookEnd" | "separate";

export interface Layout {
  theme: ThemeId;
  trim: TrimId;
  bodyFont: BodyFont;
  /** 본문 글자 크기(pt) */
  fontSize: number;
  lineHeight: number;
  answerMode: AnswerMode;
  /** 목차 깊이: 1 = 장만, 2 = 장 + 절 */
  tocDepth: 1 | 2;
  runningHead: boolean;
  /** 장 제목 위에 "1장, 2장…"을 붙인다 (가져온 원고는 제목에 번호가 있는 경우가 많아 기본 끔) */
  chapterNumbers: boolean;
  print: {
    bleed: boolean; // 재단 여백 3mm
    cropMarks: boolean; // 재단선
    rectoChapters: boolean; // 장은 오른쪽 쪽에서 시작
    /** 종이 1장(2쪽) 두께가 아닌 1쪽당 두께(mm) — 책등 폭 계산용. 미색모조 80g ≈ 0.05 */
    paperMmPerPage: number;
  };
}

export const THEMES: Record<ThemeId, { label: string; desc: string; bodyFont: BodyFont }> = {
  practical: { label: "실용서", desc: "고딕 제목 + 네이비 강조 박스. 자기계발·노하우", bodyFont: "serif" },
  essay: { label: "에세이", desc: "명조 본문, 넉넉한 여백과 행간. 에세이·교양·소설", bodyFont: "myeongjo" },
  exam: { label: "수험서·교재", desc: "핵심 정리·주의 박스, 문제 내어쓰기, 정답 태그", bodyFont: "sans" },
  lecture: { label: "강의교안", desc: "큰 제목·번호 단계·넓은 여백. 강의 자료·워크북", bodyFont: "sans" },
};

export interface Trim {
  label: string;
  w: number; // mm
  h: number;
  /** 위, 아래, 안쪽(제본), 바깥쪽 */
  margin: [number, number, number, number];
  fontSize: number;
}

export const TRIMS: Record<TrimId, Trim> = {
  a5: { label: "A5 (148×210) — 전자책 기본", w: 148, h: 210, margin: [18, 20, 17, 15], fontSize: 10 },
  shinguk: { label: "신국판 (152×225) — 단행본", w: 152, h: 225, margin: [20, 22, 20, 16], fontSize: 10.2 },
  crown: { label: "크라운판 (176×248) — 교양·실용", w: 176, h: 248, margin: [20, 22, 20, 17], fontSize: 10.5 },
  "46bae": { label: "4×6배판 (188×257) — 수험서·문제집", w: 188, h: 257, margin: [20, 22, 20, 17], fontSize: 10.5 },
  a4: { label: "A4 (210×297) — 요약집·교재", w: 210, h: 297, margin: [22, 24, 22, 20], fontSize: 11 },
};

export const ANSWER_MODES: Record<AnswerMode, string> = {
  asis: "원고 그대로",
  chapterEnd: "각 장 끝에 모으기",
  bookEnd: "책 뒤 '정답 및 해설'",
  separate: "별책 PDF로 분리",
};

export const BODY_FONTS: Record<BodyFont, string> = {
  serif: "본명조 계열 (Noto Serif KR)",
  myeongjo: "나눔명조",
  sans: "고딕 (Pretendard)",
};

const TYPE_DEFAULT_THEME: Record<string, ThemeId> = { practical: "practical", exam: "exam", essay: "essay", story: "essay" };

export function defaultLayout(bookType = "practical"): Layout {
  const theme = TYPE_DEFAULT_THEME[bookType] ?? "practical";
  const trim: TrimId = theme === "exam" ? "46bae" : theme === "essay" ? "shinguk" : "a5";
  return {
    theme,
    trim,
    bodyFont: THEMES[theme].bodyFont,
    fontSize: TRIMS[trim].fontSize,
    lineHeight: theme === "essay" ? 1.85 : theme === "exam" ? 1.65 : 1.75,
    answerMode: theme === "exam" ? "bookEnd" : "asis",
    tocDepth: 1,
    runningHead: true,
    chapterNumbers: true,
    print: { bleed: true, cropMarks: true, rectoChapters: true, paperMmPerPage: 0.05 },
  };
}

export function parseLayout(json: string | null | undefined, bookType?: string): Layout {
  const base = defaultLayout(bookType);
  if (!json) return base;
  try {
    const v = JSON.parse(json) as Partial<Layout>;
    return { ...base, ...v, print: { ...base.print, ...(v.print ?? {}) } };
  } catch {
    return base;
  }
}

/** 책등 폭(mm) */
export function spineWidth(pages: number, layout: Layout) {
  return Math.max(3, Math.round(pages * layout.print.paperMmPerPage * 10) / 10);
}

/** 화면에서 받은 값 검증 (알 수 없는 값은 기본값으로) */
export function sanitizeLayout(v: unknown, bookType?: string): Layout {
  const base = defaultLayout(bookType);
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const p = (o.print && typeof o.print === "object" ? o.print : {}) as Record<string, unknown>;
  const pick = <T extends string>(val: unknown, allowed: readonly T[], d: T): T => (allowed.includes(val as T) ? (val as T) : d);
  const num = (val: unknown, min: number, max: number, d: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const bool = (val: unknown, d: boolean) => (typeof val === "boolean" ? val : d);
  return {
    theme: pick(o.theme, Object.keys(THEMES) as ThemeId[], base.theme),
    trim: pick(o.trim, Object.keys(TRIMS) as TrimId[], base.trim),
    bodyFont: pick(o.bodyFont, Object.keys(BODY_FONTS) as BodyFont[], base.bodyFont),
    fontSize: num(o.fontSize, 8, 14, base.fontSize),
    lineHeight: num(o.lineHeight, 1.3, 2.2, base.lineHeight),
    answerMode: pick(o.answerMode, Object.keys(ANSWER_MODES) as AnswerMode[], base.answerMode),
    tocDepth: o.tocDepth === 2 ? 2 : o.tocDepth === 1 ? 1 : base.tocDepth,
    runningHead: bool(o.runningHead, base.runningHead),
    chapterNumbers: bool(o.chapterNumbers, base.chapterNumbers),
    print: {
      bleed: bool(p.bleed, base.print.bleed),
      cropMarks: bool(p.cropMarks, base.print.cropMarks),
      rectoChapters: bool(p.rectoChapters, base.print.rectoChapters),
      paperMmPerPage: num(p.paperMmPerPage, 0.03, 0.15, base.print.paperMmPerPage),
    },
  };
}
