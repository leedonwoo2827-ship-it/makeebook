import type { Book, Chapter } from "./db/schema";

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
- 본문은 Markdown으로 쓴다. 장 제목(# 제목)은 쓰지 않는다(시스템이 붙인다). 소제목은 ##, ### 만 쓴다.
- 이 책은 전자책 스토어(교보문고 퍼플, 애플북스, 구글 플레이북)에 판매될 원고다. 그대로 출간할 수 있는 완성 원고를 쓴다.
`.trim();

const TYPE_RULES: Record<BookType, string> = {
  practical: `
- 장마다 ① 문제 제기(독자의 상황) ② 핵심 원리 ③ 구체적인 방법(번호 목록) ④ 짧은 사례 ⑤ "오늘의 실천" 체크리스트로 구성한다.
- 체크리스트는 "- [ ]" 대신 일반 목록(-)으로 쓴다.`,
  exam: `
- 장마다 ① 학습 목표 ② 핵심 개념 설명(정의→예시) ③ 비교·정리 표(Markdown 표) ④ "암기 포인트" 목록 ⑤ "확인 문제" 3개(4지선다)와 정답·해설로 구성한다.
- 확인 문제는 문제마다 "**문제 1.** 질문" 한 줄을 쓰고, 보기 ①②③④는 각각 새 줄에 하나씩 쓴다. 문제와 문제 사이는 빈 줄로 띄운다.
- 확인 문제의 정답과 해설은 장 끝의 "### 정답과 해설" 아래에 모은다.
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

function briefBlock(b: Pick<Book, "type" | "topic" | "audience" | "tone" | "notes" | "chapterCount" | "chapterLength">) {
  return `- 장르: ${BOOK_TYPES[b.type as BookType].label}
- 주제: ${b.topic}
- 대상 독자: ${b.audience || "일반 독자"}
- 문체·톤: ${b.tone || "친절하고 명료하게"}
- 장 수: ${b.chapterCount}장
- 장당 분량: ${CHAPTER_LENGTHS[b.chapterLength]?.chars ?? "2,000자 내외"}
${b.notes ? `- 추가 요청: ${b.notes}` : ""}`.trim();
}

// ── 목차 ───────────────────────────────────────────────
export const OUTLINE_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "책 제목 (스토어에서 눈에 띄는 20자 이내)" },
    subtitle: { type: "string", description: "부제 (30자 이내)" },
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
  required: ["title", "subtitle", "chapters"],
  additionalProperties: false,
};

export interface OutlineOut {
  title: string;
  subtitle: string;
  chapters: { title: string; summary: string }[];
}

export function outlinePrompt(b: Book) {
  return `다음 기획으로 전자책의 제목, 부제, 목차를 만들어라.

# 기획
${briefBlock(b)}

# 요구사항
- 정확히 ${b.chapterCount}개 장으로 구성한다.
- 장 순서는 독자가 처음부터 끝까지 읽었을 때 자연스럽게 이어지도록 한다.
- 장 제목에는 "1장", "Chapter" 같은 번호를 넣지 않는다.`;
}

// ── 챕터 ───────────────────────────────────────────────
export const CHAPTER_SCHEMA = {
  type: "object",
  properties: {
    content_md: { type: "string", description: "장 본문 (Markdown, 장 제목 제외)" },
    recap: { type: "string", description: "이 장의 핵심 내용과 다음 장에 이어질 설정을 3~4문장으로 요약" },
  },
  required: ["content_md", "recap"],
  additionalProperties: false,
};

export interface ChapterOut {
  content_md: string;
  recap: string;
}

export function chapterPrompt(b: Book, all: Chapter[], target: Chapter) {
  const toc = all.map((c) => `${c.idx + 1}. ${c.title} — ${c.summary}`).join("\n");
  const prev = all
    .filter((c) => c.idx < target.idx && c.recap)
    .map((c) => `[${c.idx + 1}장 요약] ${c.recap}`)
    .join("\n");
  return `전자책 「${b.title}」${b.subtitle ? ` — ${b.subtitle}` : ""}의 ${target.idx + 1}장 본문을 써라.

# 기획
${briefBlock(b)}

# 전체 목차
${toc}

${prev ? `# 앞 장 요약 (내용·설정을 이어 갈 것)\n${prev}\n` : ""}
# 이번에 쓸 장
${target.idx + 1}장. ${target.title}
계획: ${target.summary}

# 요구사항
- 분량: ${CHAPTER_LENGTHS[b.chapterLength]?.chars ?? "2,000자 내외"} (공백 포함)
- 앞 장에서 이미 설명한 내용을 반복하지 않는다.
- ${target.idx === all.length - 1 ? "마지막 장이므로 책 전체를 정리하며 마무리한다." : "다음 장으로 자연스럽게 이어지게 끝낸다."}`;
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
  const toc = all.map((c) => `${c.idx + 1}. ${c.title}\n   ${c.recap || c.summary}`).join("\n");
  return `완성된 전자책 「${b.title}」${b.subtitle ? ` — ${b.subtitle}` : ""}을 전자책 스토어에 등록할 소개 정보를 써라.

# 기획
${briefBlock(b)}

# 장별 내용
${toc}

# 요구사항
- 실제 내용에 없는 것을 약속하지 않는다.
- 판매 페이지에 그대로 붙여 넣을 수 있게 쓴다.`;
}
