import type { Book, Chapter } from "./db/schema";
import { bookStructure, charRange, describe, fmtPages, parseVolumes, sizing } from "./structure";

export type BookType = "practical" | "exam" | "essay" | "story";

export const BOOK_TYPES: Record<BookType, { label: string; hint: string; example: string; coverTemplate: string }> = {
  practical: {
    label: "실용·자기계발서",
    hint: "노하우를 단계별로 알려주는 책. 사례·체크리스트·실천 과제 포함",
    example: "30대 직장인을 위한 퇴근 후 2시간 시간관리",
    coverTemplate: "bold",
  },
  exam: {
    label: "수험·교재 요약서",
    hint: "시험 범위를 핵심 개념·표·암기 포인트·확인 문제로 정리한 요약노트",
    example: "SQLD 1과목 데이터 모델링 핵심 요약",
    coverTemplate: "exam",
  },
  essay: {
    label: "에세이·교양",
    hint: "생각과 경험, 지식을 부드러운 문장으로 풀어내는 책",
    example: "도시의 새벽을 걷는 사람들",
    coverTemplate: "essay",
  },
  story: {
    label: "동화·소설",
    hint: "등장인물과 사건이 있는 이야기. 장마다 장면이 이어짐",
    example: "구름을 모으는 고양이 미루",
    coverTemplate: "story",
  },
};

export const CHAPTER_LENGTHS: Record<string, { label: string; chars: string }> = {
  short: { label: "짧게 (장당 약 2,000자)", chars: "1,800~2,300자" },
  medium: { label: "보통 (장당 약 4,000자)", chars: "3,500~4,500자" },
  long: { label: "길게 (장당 약 6,000자)", chars: "5,500~6,500자" },
};

const COMMON_RULES = `
- 모든 글은 자연스러운 한국어로 쓴다. 번역투, 과장된 수식어, 이모지를 쓰지 않는다.
- 문장은 '~다.' 체(평서형)로 끝낸다. 단, 동화는 '~어요/~했답니다'처럼 아이에게 읽어 주는 말투를 써도 된다.
- 사실이 불확실한 수치·통계·인명·출처를 지어내지 않는다. 필요하면 "예를 들어"처럼 가상의 예시임을 드러낸다.
- 본문은 Markdown으로 쓴다. 장 제목(# 제목)은 쓰지 않는다(시스템이 붙인다). 소제목은 ##, ### 만 쓴다. HTML 태그는 쓰지 않는다.
- 강조할 핵심은 ":::tip 핵심 정리" … ":::", 주의할 점은 ":::warn 주의" … ":::" 박스로 쓸 수 있다(::: 줄은 단독으로).
- 이 책은 전자책 스토어(교보문고 퍼플, 애플북스, 구글 플레이북)에 판매될 원고다. 그대로 출간할 수 있는 완성 원고를 쓴다.
`.trim();

const TYPE_RULES: Record<BookType, string> = {
  practical: `
- 장마다 ① 문제 제기(독자의 상황) ② 핵심 원리 ③ 구체적인 방법(번호 목록) ④ 짧은 사례 ⑤ "오늘의 실천" 체크리스트로 구성한다.
- 체크리스트는 "- [ ]" 대신 일반 목록(-)으로 쓴다.`,
  exam: `
- 장마다 ① 학습 목표 ② 핵심 개념 설명(정의→예시) ③ 비교·정리 표(Markdown 표) ④ 핵심 정리 박스 ⑤ "확인 문제" 3개(4지선다)와 정답·해설로 구성한다.
- 핵심 정리는 박스로 쓴다: 한 줄에 ":::tip 핵심 정리", 다음 줄부터 목록 3~5줄, 마지막 줄에 ":::". 함정은 ":::warn 주의" … ":::" 박스로 쓴다.
- 확인 문제는 "1. 질문" 한 줄 다음에 보기 ①②③④를 각각 새 줄에 하나씩 쓴다. 문제와 문제 사이는 빈 줄로 띄운다.
- 정답과 해설은 장 끝의 "## 정답과 해설" 아래에 "1. 정답 ③ | 핵심어" 한 줄과 해설 문단으로 쓴다.
- 기출 문제를 그대로 옮기지 않는다. 개념을 바탕으로 새로 쓴다.`,
  essay: `
- 장마다 하나의 장면이나 경험으로 시작해 생각을 넓혀 가고, 여운이 남는 문장으로 끝낸다.
- 소제목은 꼭 필요할 때만 1~2개 쓴다. 목록보다 문단 중심으로 쓴다.`,
  story: `
- 장마다 하나의 사건(장면)을 다룬다. 앞 장의 사건과 인물 설정을 그대로 이어 간다.
- 대화문은 큰따옴표("")로 쓴다. 소제목은 쓰지 않는다.
- 대상 독자의 나이에 맞는 어휘를 쓴다.`,
};

export function systemPrompt(type: BookType) {
  return `너는 한국 전자책 시장에서 일하는 전문 작가 겸 편집자다. 장르: ${BOOK_TYPES[type].label}.

# 공통 규칙
${COMMON_RULES}

# 장르 규칙
${TYPE_RULES[type].trim()}`;
}

/** 교정·교열·다듬기용 시스템 프롬프트 */
export function editorSystemPrompt(type: BookType) {
  return `너는 한국 출판사의 베테랑 편집자다. 장르: ${BOOK_TYPES[type].label}.
원고를 새로 쓰지 않는다. 고쳐야 할 곳만 정확히 짚고, 고친 문구를 제안한다.
- "before"는 원고에 있는 글자 그대로(띄어쓰기·문장부호 포함) 복사한다. 원고에 없는 문구를 만들면 적용되지 않는다.
- "before"는 고칠 곳이 들어 있는 가장 짧은 구절(보통 한 문장 이내)로 잡는다. 같은 문구가 여러 번 나오면 앞뒤 글자를 붙여 하나로 특정한다.
- Markdown 기호(##, -, **, :::, |)는 그대로 둔다.`;
}

const unitOf = (b: Book) => bookStructure(b).unitName;
const label = (b: Book, idx: number) => `${idx + 1}${unitOf(b)}`;

function briefBlock(b: Book) {
  const s = bookStructure(b);
  return `- 장르: ${BOOK_TYPES[b.type as BookType].label}
- 주제: ${b.topic}
- 대상 독자: ${b.audience || "일반 독자"}
- 문체·톤: ${b.tone || "친절하고 명료하게"}
- 구조: ${describe(s)}
${b.notes ? `- 추가 요청: ${b.notes}` : ""}`.trim();
}

/** 이번 호출에서 쓸 분량 */
function lengthText(b: Book) {
  const z = sizing(bookStructure(b));
  return charRange(bookStructure(b).sectionsPerUnit > 0 ? z.perSection : z.perUnit);
}

const BIBLE_MAX = 6000;
function bibleBlock(b: Book) {
  if (!b.bibleMd.trim()) return "";
  const t = b.bibleMd.trim();
  return `# 설정집 (반드시 지킬 것)
${t.length > BIBLE_MAX ? t.slice(0, BIBLE_MAX) + "\n…(이하 생략)" : t}
`;
}

function volumeBlock(b: Book, target: Chapter) {
  const vols = parseVolumes(b.volumesJson);
  if (vols.length < 2) return "";
  const v = vols[target.volume - 1];
  return v ? `# ${target.volume}권 「${v.title}」의 줄기\n${v.arc}\n` : "";
}

function storyStateBlock(all: Chapter[], target: Chapter) {
  const prev = all.filter((c) => c.idx < target.idx && c.storyState).at(-1);
  return prev ? `# 직전까지의 이야기 상태 (${prev.idx + 1}화 끝 시점, 이어 갈 것)\n${prev.storyState}\n` : "";
}

function tocBlock(b: Book, all: Chapter[], withSummary: boolean, around?: number) {
  // 화가 아주 많으면 앞뒤 일부만 자세히
  return all
    .filter((c) => around === undefined || all.length <= 40 || Math.abs(c.idx - around) <= 12)
    .map((c) => `${label(b, c.idx)}. ${c.title}${withSummary && c.summary ? ` — ${c.summary}` : ""}`)
    .join(NL);
}

const NL = String.fromCharCode(10);

const BIBLE_FIELD = {
  type: "string",
  description: "설정집 (Markdown). ## 소제목으로 나눠 쓴다. 집필 내내 지켜야 할 기준이 된다",
};

function bibleGuide(type: BookType) {
  return type === "story"
    ? "설정집에는 ## 작품 개요(주제·장르·시점·문체), ## 주요 인물(이름·나이·성격·목표·말투·관계), ## 세계관·배경(장소·시대·규칙), ## 전체 줄거리 흐름(발단→전개→위기→절정→결말), ## 지켜야 할 설정·금지 사항을 쓴다."
    : "설정집에는 ## 기획 의도·핵심 메시지, ## 독자(지금 상황·원하는 것), ## 문체·표기 규칙(용어 통일, 존칭, 숫자 표기), ## 책 전체 흐름(장들이 어떻게 이어지는지), ## 피할 것을 쓴다.";
}

// ── 목차 ───────────────────────────────────────────────
export const OUTLINE_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "책 제목 (스토어에서 눈에 띄는 20자 이내)" },
    subtitle: { type: "string", description: "부제 (30자 이내)" },
    bible_md: BIBLE_FIELD,
    chapters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "장 제목 ('1장' 같은 번호 없이)" },
          summary: { type: "string", description: "이 장에서 다룰 내용 2~3문장" },
        },
        required: ["title", "summary"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "subtitle", "bible_md", "chapters"],
  additionalProperties: false,
};

export interface OutlineOut {
  title: string;
  subtitle: string;
  bible_md: string;
  chapters: { title: string; summary: string }[];
}

const SECTIONS_FIELD = {
  type: "array",
  items: {
    type: "object",
    properties: {
      title: { type: "string", description: "절 제목 (번호 없이)" },
      plan: { type: "string", description: "이 절에서 다룰 내용 1~2문장" },
    },
    required: ["title", "plan"],
    additionalProperties: false,
  },
};

// ── 단행본(장 → 절) 목차 ─────────────────────────────────
export const OUTLINE_LONG_SCHEMA = {
  type: "object",
  properties: {
    title: OUTLINE_SCHEMA.properties.title,
    subtitle: OUTLINE_SCHEMA.properties.subtitle,
    bible_md: BIBLE_FIELD,
    chapters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "장 제목 ('1장' 같은 번호 없이)" },
          summary: { type: "string", description: "이 장의 목적 1~2문장" },
          sections: SECTIONS_FIELD,
        },
        required: ["title", "summary", "sections"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "subtitle", "bible_md", "chapters"],
  additionalProperties: false,
};

export interface OutlineLongOut {
  title: string;
  subtitle: string;
  bible_md: string;
  chapters: { title: string; summary: string; sections: { title: string; plan: string }[] }[];
}

export const SECTION_PLAN_SCHEMA = {
  type: "object",
  properties: { sections: SECTIONS_FIELD },
  required: ["sections"],
  additionalProperties: false,
};

/** 예상 쪽수 (4×6배판·신국판 10~10.5pt 기준 1쪽 ≈ 1,000자) */
export function estimatePages(b: Pick<Book, "chapterCount" | "chapterLength" | "sectionCount" | "structureJson">) {
  const s = bookStructure(b);
  return { chars: s.targetPages * s.charsPerPage, pages: s.targetPages };
}

export function outlineLongPrompt(b: Book) {
  const s = bookStructure(b);
  return `다음 기획으로 책(약 ${s.targetPages}쪽)의 제목, 부제, 설정집, 2단 목차(장 → 절)를 만들어라.

# 기획
${briefBlock(b)}
- 절 수: 장마다 ${s.sectionsPerUnit}개
- 절당 분량: ${lengthText(b)}

# 요구사항
- 정확히 ${s.units}개 장, 장마다 정확히 ${s.sectionsPerUnit}개 절로 구성한다.
- 장과 절은 처음부터 끝까지 읽었을 때 겹치지 않고 자연스럽게 이어지게 배치한다.
- 제목에 "1장", "1.1" 같은 번호를 넣지 않는다.
- ${bibleGuide(b.type as BookType)}`;
}

export function outlinePrompt(b: Book) {
  const s = bookStructure(b);
  return `다음 기획으로 전자책의 제목, 부제, 설정집, 목차를 만들어라.

# 기획
${briefBlock(b)}

# 요구사항
- 정확히 ${s.units}개 장으로 구성한다. 장당 분량은 ${lengthText(b)}이다.
- 장 순서는 독자가 처음부터 끝까지 읽었을 때 자연스럽게 이어지도록 한다.
- 장 제목에는 "1장", "Chapter" 같은 번호를 넣지 않는다.
- ${bibleGuide(b.type as BookType)}`;
}

// ── 연재·여러 권 ───────────────────────────────────────
const EPISODES_FIELD = {
  type: "array",
  items: {
    type: "object",
    properties: {
      title: { type: "string", description: "화 제목 (번호 없이)" },
      summary: { type: "string", description: "이 화에서 일어나는 일 2~3문장 (사건·전환점·끝맺음)" },
    },
    required: ["title", "summary"],
    additionalProperties: false,
  },
};

export const SERIAL_OUTLINE_SCHEMA = {
  type: "object",
  properties: {
    title: OUTLINE_SCHEMA.properties.title,
    subtitle: OUTLINE_SCHEMA.properties.subtitle,
    bible_md: BIBLE_FIELD,
    volumes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "권 제목" },
          arc: { type: "string", description: "이 권의 큰 줄기: 시작 상황, 핵심 사건, 끝나는 지점 3~5문장" },
        },
        required: ["title", "arc"],
        additionalProperties: false,
      },
    },
    chapters: { ...EPISODES_FIELD, description: "1권의 화 목록" },
  },
  required: ["title", "subtitle", "bible_md", "volumes", "chapters"],
  additionalProperties: false,
};

export interface SerialOutlineOut {
  title: string;
  subtitle: string;
  bible_md: string;
  volumes: { title: string; arc: string }[];
  chapters: { title: string; summary: string }[];
}

export function serialOutlinePrompt(b: Book) {
  const s = bookStructure(b);
  const z = sizing(s);
  const firstVol = Math.min(z.unitsPerVolume, s.units);
  return `다음 기획으로 ${s.volumes}권짜리 연재물의 제목, 부제, 설정집, 권별 줄기, 1권의 화 목록을 만들어라.

# 기획
${briefBlock(b)}

# 요구사항
- 권은 정확히 ${s.volumes}개. 권마다 하나의 큰 사건이 시작되고 매듭지어지되, 마지막 권까지 이어지는 큰 줄기가 있게 한다.
- 1권은 정확히 ${firstVol}화. 화 하나는 약 ${fmtPages(z.unitPages)}쪽(${charRange(z.perUnit)})이다.
- 화마다 사건이 하나 이상 일어나고, 다음 화가 궁금해지는 지점에서 끝나게 계획한다.
- 2권부터의 화 목록은 지금 만들지 않는다(앞 권을 쓴 뒤 만든다).
- 제목에 "1화", "1권" 같은 번호를 넣지 않는다.
- ${bibleGuide(b.type as BookType)}`;
}

export const VOLUME_OUTLINE_SCHEMA = {
  type: "object",
  properties: { chapters: EPISODES_FIELD },
  required: ["chapters"],
  additionalProperties: false,
};

export function volumeOutlinePrompt(b: Book, all: Chapter[], vol: number, count: number) {
  const vols = parseVolumes(b.volumesJson);
  const v = vols[vol - 1];
  const last = all.filter((c) => c.storyState).at(-1);
  const recaps = all
    .filter((c) => c.recap)
    .slice(-8)
    .map((c) => `[${label(b, c.idx)}] ${c.recap}`)
    .join(NL);
  return `연재물 「${b.title}」의 ${vol}권 화 목록을 만들어라.

# 기획
${briefBlock(b)}

${bibleBlock(b)}
# 권별 줄기
${vols.map((x, i) => `${i + 1}권 「${x.title}」: ${x.arc}${i + 1 === vol ? "  ← 이번 권" : ""}`).join(NL)}

# 지금까지의 화 목록
${tocBlock(b, all, false)}

${recaps ? `# 최근 화 요약\n${recaps}\n` : ""}${last ? `# 현재 이야기 상태 (${last.idx + 1}화 끝)\n${last.storyState}\n` : ""}
# 요구사항
- ${vol}권은 정확히 ${count}화. 앞 화에서 이어지게 시작하고, ${v ? `「${v.title}」의 줄기를` : "이 권의 줄기를"} 따라 이 권의 끝 지점까지 간다.
- 이미 일어난 사건을 되풀이하지 않는다.
- 제목에 번호를 넣지 않는다.`;
}

// ── 설정집 다시 만들기 ──────────────────────────────────
export const BIBLE_SCHEMA = {
  type: "object",
  properties: { bible_md: BIBLE_FIELD },
  required: ["bible_md"],
  additionalProperties: false,
};

export function biblePrompt(b: Book, all: Chapter[]) {
  return `책 「${b.title || b.topic}」의 설정집을 만들어라.

# 기획
${briefBlock(b)}

${all.length ? `# 목차\n${tocBlock(b, all, true)}\n` : ""}${b.bibleMd ? `# 지금 설정집 (보완·정리할 것)\n${b.bibleMd}\n` : ""}
# 요구사항
- ${bibleGuide(b.type as BookType)}
- 이미 쓴 본문과 목차에 어긋나지 않게 쓴다.`;
}

// ── 연재: 다음 화 전개 고르기 ───────────────────────────
export const BRANCH_SCHEMA = {
  type: "object",
  properties: {
    options: {
      type: "array",
      description: "다음 화 전개 후보 3개",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "다음 화 제목 (번호 없이)" },
          plan: { type: "string", description: "이 전개로 가면 다음 화에서 일어나는 일 2~3문장과 그 결과" },
        },
        required: ["title", "plan"],
        additionalProperties: false,
      },
    },
  },
  required: ["options"],
  additionalProperties: false,
};

export function branchPrompt(b: Book, all: Chapter[], next: Chapter) {
  const later = all
    .filter((c) => c.idx > next.idx)
    .slice(0, 4)
    .map((c) => `${label(b, c.idx)}. ${c.title} — ${c.summary}`)
    .join(NL);
  return `연재물 「${b.title}」에서 ${label(b, next.idx)}의 전개 후보 3개를 제안하라. 작가가 하나를 골라 이어 쓴다.

${bibleBlock(b)}
${volumeBlock(b, next)}
# 최근 화 요약
${all
  .filter((c) => c.idx < next.idx && c.recap)
  .slice(-5)
  .map((c) => `[${label(b, c.idx)}] ${c.recap}`)
  .join(NL)}

${storyStateBlock(all, next)}
# 원래 계획한 ${label(b, next.idx)}
${next.title} — ${next.summary}

${later ? `# 그 뒤 계획\n${later}\n` : ""}
# 요구사항
- 1안은 원래 계획을 살리되 더 구체적으로 다듬은 전개다.
- 2안·3안은 원래 계획과 분명히 다른 방향(예: 갈등을 키우기, 숨겨진 인물·비밀을 드러내기, 예상을 뒤집기)이되 설정집과 권 줄기를 깨지 않는다.
- 세 안 모두 이야기 상태에서 자연스럽게 이어져야 한다.`;
}

// ── 본문 ───────────────────────────────────────────────
export function sectionPlanPrompt(b: Book, all: Chapter[], target: Chapter) {
  const s = bookStructure(b);
  return `책 「${b.title}」의 ${label(b, target.idx)} "${target.title}"을 ${s.sectionsPerUnit}개 절로 나눠 절 제목과 계획을 만들어라.

# 기획
${briefBlock(b)}

${bibleBlock(b)}
${volumeBlock(b, target)}
# 전체 목차
${tocBlock(b, all, true, target.idx)}

${storyStateBlock(all, target)}
# 이 ${unitOf(b)}의 계획
${target.summary}

# 요구사항
- 절 하나는 ${lengthText(b)} 분량이다.${unitOf(b) === "화" ? NL + "- 소설의 절은 장면 단위로 나누고, 절 제목은 장면을 드러내는 짧은 말로 쓴다." : ""}`;
}

export const CHAPTER_SCHEMA = {
  type: "object",
  properties: {
    content_md: { type: "string", description: "본문 (Markdown, 장·절 제목 제외)" },
    recap: { type: "string", description: "이 부분의 핵심 내용과 다음에 이어질 설정을 3~4문장으로 요약" },
  },
  required: ["content_md", "recap"],
  additionalProperties: false,
};

/** 장(화)의 마지막 부분: 이야기 상태도 함께 갱신한다 */
export const CHAPTER_STATE_SCHEMA = {
  type: "object",
  properties: {
    ...CHAPTER_SCHEMA.properties,
    story_state: {
      type: "string",
      description: "이 장(화)이 끝난 시점의 이야기 상태: 인물별 위치·상태·관계 변화, 풀린/남은 떡밥, 시간·장소. 목록 10줄 이내",
    },
  },
  required: ["content_md", "recap", "story_state"],
  additionalProperties: false,
};

export interface ChapterOut {
  content_md: string;
  recap: string;
  story_state?: string;
}

/** 이야기 상태를 추적할 책인지 (소설·연재) */
export function tracksStory(b: Book) {
  return b.type === "story" || bookStructure(b).unitName === "화";
}

export function sectionPrompt(
  b: Book,
  all: Chapter[],
  target: Chapter,
  sections: { title: string; plan: string; md?: string; recap?: string }[],
  si: number,
  instruction = "",
) {
  const prevChapters = all
    .filter((c) => c.idx < target.idx && c.recap)
    .slice(-6)
    .map((c) => `[${label(b, c.idx)}] ${c.recap}`)
    .join(NL);
  const plan = sections.map((s, i) => `${i + 1}) ${s.title}${s.plan ? ` — ${s.plan}` : ""}${i === si ? "  ← 이번에 쓸 절" : ""}`).join(NL);
  const prevSecs = sections
    .slice(0, si)
    .map((s, i) => `(${i + 1}) ${s.title}: ${s.recap ?? ""}`)
    .join(NL);
  const tail = si > 0 ? (sections[si - 1].md ?? "").slice(-700) : "";
  const isLastSection = si === sections.length - 1;
  const u = unitOf(b);
  return `책 「${b.title}」${b.subtitle ? ` — ${b.subtitle}` : ""}의 ${label(b, target.idx)} ${si + 1}절 본문을 써라.

# 기획
${briefBlock(b)}

${bibleBlock(b)}
${volumeBlock(b, target)}
# 전체 목차
${tocBlock(b, all, false, target.idx)}

${prevChapters ? `# 앞 ${u} 요약 (반복하지 말고 이어 갈 것)
${prevChapters}
` : ""}${storyStateBlock(all, target)}
# ${label(b, target.idx)} "${target.title}" 절 계획
${target.summary ? `(${u} 계획: ${target.summary})${NL}` : ""}${plan}

${prevSecs ? `# 이 ${u}에서 이미 쓴 절
${prevSecs}
` : ""}${tail ? `# 바로 앞 절의 끝부분 (여기서 자연스럽게 이어 쓴다)
…${tail}
` : ""}${instruction ? `# 작가의 요청 (이번에 꼭 반영)
${instruction}
` : ""}
# 요구사항
- 절 제목(## 제목)은 쓰지 않는다(시스템이 붙인다). 필요하면 ### 소제목만 쓴다.
- 분량: ${lengthText(b)} (공백 포함)
- 앞 절·앞 ${u}에서 설명한 내용을 반복하지 않는다.
- ${isLastSection ? `이 ${u}의 마지막 절이므로 ${u === "화" ? "다음 화가 궁금해지는 지점에서 끝낸다." : "장 전체를 짧게 정리하며 끝낸다."}` : "다음 절로 자연스럽게 이어지게 끝낸다."}${
    isLastSection && tracksStory(b) ? NL + "- story_state에는 이 화가 끝난 시점의 이야기 상태를 직전 상태에 이어서 갱신해 쓴다." : ""
  }`;
}

export function chapterPrompt(b: Book, all: Chapter[], target: Chapter, instruction = "") {
  const prev = all
    .filter((c) => c.idx < target.idx && c.recap)
    .slice(-8)
    .map((c) => `[${label(b, c.idx)} 요약] ${c.recap}`)
    .join(NL);
  const u = unitOf(b);
  return `전자책 「${b.title}」${b.subtitle ? ` — ${b.subtitle}` : ""}의 ${label(b, target.idx)} 본문을 써라.

# 기획
${briefBlock(b)}

${bibleBlock(b)}
# 전체 목차
${tocBlock(b, all, true, target.idx)}

${prev ? `# 앞 ${u} 요약 (내용·설정을 이어 갈 것)${NL}${prev}${NL}` : ""}${storyStateBlock(all, target)}
# 이번에 쓸 ${u}
${label(b, target.idx)}. ${target.title}
계획: ${target.summary}

${instruction ? `# 작가의 요청 (이번에 꼭 반영)${NL}${instruction}${NL}${NL}` : ""}# 요구사항
- 분량: ${lengthText(b)} (공백 포함)
- 앞에서 이미 설명한 내용을 반복하지 않는다.
- ${target.idx === all.length - 1 ? "마지막이므로 책 전체를 정리하며 마무리한다." : `다음 ${u}으로 자연스럽게 이어지게 끝낸다.`}${
    tracksStory(b) ? NL + "- story_state에는 이 장이 끝난 시점의 이야기 상태를 직전 상태에 이어서 갱신해 쓴다." : ""
  }`;
}

// ── 다듬기 · 교정 · 교열 ────────────────────────────────
export const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", description: "지적 종류 (짧은 말)" },
          before: { type: "string", description: "원고의 문구를 글자 그대로 복사 (고칠 곳이 들어간 가장 짧은 구절)" },
          after: { type: "string", description: "고친 문구. 고칠 문구 없이 작가가 확인만 하면 되는 지적이면 빈 문자열" },
          note: { type: "string", description: "왜 고치는지 한 문장" },
        },
        required: ["kind", "before", "after", "note"],
        additionalProperties: false,
      },
    },
  },
  required: ["issues"],
  additionalProperties: false,
};

export interface ReviewOut {
  issues: { kind: string; before: string; after: string; note: string }[];
}

export type ReviewStage = "polish" | "proof" | "copyedit";

const REVIEW_RULES: Record<ReviewStage, { title: string; rules: string; kinds: string; max: number }> = {
  polish: {
    title: "다듬기 (탈고 전 점검)",
    kinds: "모순 · 반복 · 흐름 · 분량 · 떡밥",
    max: 15,
    rules: `- 설정집·앞 내용과 어긋나는 곳(인물 이름·나이·관계·사실·용어)을 찾는다.
- 앞에서 한 말을 되풀이하거나 같은 표현이 겹치는 곳을 찾는다.
- 흐름이 끊기거나 갑자기 튀는 곳, 설명이 지나치게 길거나 모자란 곳을 찾는다.
- 문장 단위로 고칠 수 있으면 after에 고친 문구를, 장면·구성 차원이라 작가가 판단해야 하면 after를 비우고 note에 무엇이 문제인지 쓴다.`,
  },
  proof: {
    title: "교정 (맞춤법·표기)",
    kinds: "맞춤법 · 띄어쓰기 · 문장부호 · 표기 통일 · 종결",
    max: 40,
    rules: `- 맞춤법, 띄어쓰기, 문장부호, 외래어·숫자·단위 표기를 국립국어원 기준으로 고친다.
- 같은 낱말을 다르게 적은 곳(예: 데이터/데이타)은 설정집·첫 등장 표기로 통일한다.
- 엠대시(—)가 문장 안에 하나만 있으면 쉼표·괄호·문장 나누기로 정리한다.
- 목록·표·제목이 아닌 본문 문장이 명사로 끝나면 '~다.' 서술형으로 끝낸다.
- 뜻이나 문체는 바꾸지 않는다. 확실히 틀린 것만 고친다.`,
  },
  copyedit: {
    title: "교열 (뜻·문맥)",
    kinds: "비문 · 어색함 · 중복 · 모호함 · 사실 확인",
    max: 25,
    rules: `- 주어·서술어가 맞지 않는 비문, 번역투, 어색하거나 지나치게 긴 문장을 고친다.
- 뜻이 모호하거나 두 가지로 읽히는 문장을 분명하게 고친다.
- 같은 말을 겹쳐 쓴 곳을 줄인다.
- 사실·수치·인명이 의심스러우면 after를 비우고 note에 확인할 점을 쓴다.
- 작가의 문체와 목소리는 살린다.`,
  },
};

export function reviewTitle(stage: ReviewStage) {
  return REVIEW_RULES[stage].title;
}

export function reviewPrompt(stage: ReviewStage, b: Book, all: Chapter[], target: Chapter, chunk: string, part: string) {
  const r = REVIEW_RULES[stage];
  const ctx =
    stage === "polish"
      ? `${bibleBlock(b)}
# 앞뒤 ${unitOf(b)} 요약
${all
  .filter((c) => Math.abs(c.idx - target.idx) <= 2 && c.idx !== target.idx && (c.recap || c.summary))
  .map((c) => `[${label(b, c.idx)}] ${c.recap || c.summary}`)
  .join(NL)}
${storyStateBlock(all, target)}`
      : b.bibleMd
        ? `# 표기 기준 (설정집 일부)\n${b.bibleMd.slice(0, 1500)}\n`
        : "";
  return `「${b.title}」 ${label(b, target.idx)} "${target.title}"${part}을 ${r.title} 관점에서 검토하라.

${ctx}
# 검토 기준
${r.rules}
- kind는 다음 중 하나로 쓴다: ${r.kinds}
- 지적은 중요한 것부터 최대 ${r.max}개. 고칠 곳이 없으면 빈 배열.

# 원고
<<<원고 시작>>>
${chunk}
<<<원고 끝>>>`;
}

// ── 스토어 메타데이터 ───────────────────────────────────
export const METADATA_SCHEMA = {
  type: "object",
  properties: {
    description_short: { type: "string", description: "스토어 목록에 보이는 한 줄 소개 (80자 이내)" },
    description_long: { type: "string", description: "책 소개 본문 (600~900자, 문단 구분은 빈 줄)" },
    author_bio: { type: "string", description: "저자 소개 초안 (150자 이내, 저자 이름 자리는 '저자'로)" },
    keywords: { type: "array", items: { type: "string" }, description: "검색 키워드 7~10개" },
    category: { type: "string", description: "교보문고 기준 추천 분류 (예: 자기계발 > 시간관리)" },
    target_reader: { type: "string", description: "이런 분께 추천합니다 (3줄, 줄바꿈 구분)" },
    price_krw: { type: "integer", description: "권장 판매가(원). 분량을 고려해 1,000~15,000 사이" },
  },
  required: ["description_short", "description_long", "author_bio", "keywords", "category", "target_reader", "price_krw"],
  additionalProperties: false,
};

export interface MetadataOut {
  description_short: string;
  description_long: string;
  author_bio: string;
  keywords: string[];
  category: string;
  target_reader: string;
  price_krw: number;
}

export function metadataPrompt(b: Book, all: Chapter[]) {
  // 가져온 원고는 장 요약이 없으므로 본문 앞부분을 대신 넣는다
  const toc = all
    .filter((c) => c.role !== "answers")
    .slice(0, 40)
    .map((c) => `${label(b, c.idx)}. ${c.title}\n   ${c.recap || c.summary || c.contentMd.replace(/[#*>:|`-]/g, " ").replace(/\s+/g, " ").slice(0, 220)}`)
    .join("\n");
  return `완성된 전자책 「${b.title}」${b.subtitle ? ` — ${b.subtitle}` : ""}을 전자책 스토어에 등록할 소개 정보를 써라.

# 기획
${briefBlock(b)}

# 장별 내용
${toc}

# 요구사항
- 실제 내용에 없는 것을 약속하지 않는다.
- 판매 페이지에 그대로 붙여 넣을 수 있게 쓴다.`;
}

// ── 그림 계획 (장마다 그림 자리·설명) ────────────────────
export const FIGURE_PLAN_SCHEMA = {
  type: "object",
  properties: {
    figures: {
      type: "array",
      items: {
        type: "object",
        properties: {
          after: { type: "string", description: "그림을 넣을 소제목(목록에 있는 것을 글자 그대로). 장 첫머리면 빈 문자열" },
          caption: { type: "string", description: "그림 아래에 붙을 한국어 캡션 (25자 이내)" },
          prompt: {
            type: "string",
            description: "그림 생성용 영어 장면 묘사 2~3문장. 무엇이 어디에 있는지 구체적으로. 글자·숫자·로고는 넣지 않는다",
          },
        },
        required: ["after", "caption", "prompt"],
        additionalProperties: false,
      },
    },
  },
  required: ["figures"],
  additionalProperties: false,
};

export interface FigurePlanOut {
  figures: { after: string; caption: string; prompt: string }[];
}

export function figurePlanPrompt(b: Book, target: Chapter, count: number, headings: string[]) {
  const body = target.contentMd.length > 9000 ? target.contentMd.slice(0, 9000) + "\n…" : target.contentMd;
  return `「${b.title}」 ${label(b, target.idx)} "${target.title}"에 넣을 그림 ${count}장을 계획하라.

${bibleBlock(b)}
# 소제목 목록 (after에는 이 중 하나를 글자 그대로, 장 첫머리는 빈 문자열)
${headings.length ? headings.map((h) => `- ${h}`).join(NL) : "(소제목 없음 — after는 빈 문자열)"}

# 본문
<<<본문 시작>>>
${body}
<<<본문 끝>>>

# 요구사항
- 독자가 내용을 이해하거나 기억하는 데 도움이 되는 장면·상황·개념을 고른다. 같은 소제목에 두 장을 넣지 않는다.
- 그림 안에는 글자·숫자·로고·말풍선 글을 넣지 않는다 (한글이 깨진다). 설명이 필요한 내용은 캡션으로 쓴다.
- 등장인물이 있으면 설정집의 인물 묘사와 맞춘다. 화풍은 따로 정해져 있으니 prompt에 화풍을 쓰지 않는다.
- 정확히 ${count}장.`;
}
