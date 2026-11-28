/** 외부 AI(Claude Desktop·Codex Desktop 등)에 붙여 넣는 원고 작성 규칙 */

export const MMD_RULES = `[makeebook 원고 형식 규칙 — 반드시 지킬 것]
1. 순수 마크다운(Markdown)으로만 쓴다. HTML 태그는 쓰지 않는다.
2. 장(章) 하나 = 파일 하나. 파일 맨 위 첫 줄은 "# 장 제목" 한 줄이다.
   파일 이름은 "01-장제목.md", "02-장제목.md"처럼 번호로 시작한다. 번호 순서가 곧 책의 순서다.
3. 장 안의 소제목은 "## 1. 소제목", 그 아래는 "### 1.1 세부 제목"으로 쓴다.
4. 과목·부(part)로 묶으려면 파일 맨 위에 다음 머리글을 넣는다:
   ---
   part: 1과목 · 컴퓨터 일반
   ---
5. 강조 박스는 다음처럼 쓴다 (::: 로 열고 ::: 로 닫는다):
   :::tip 핵심 정리
   - 꼭 기억할 내용 3~5줄
   :::
   :::warn 주의
   자주 틀리는 함정
   :::
   :::note 참고
   보충 설명
   :::
6. 객관식 문제는 번호 줄 다음에 보기를 한 줄에 하나씩 쓴다:
   1. 다음 중 옳은 것은?
   ① 보기 하나
   ② 보기 둘
   ③ 보기 셋
   ④ 보기 넷
7. 정답·해설은 다음 형식으로 쓴다 (번호. 정답 ④ | 핵심어):
   1. 정답 ③ | 캐시 메모리 · 속도
   해설 문장들…
   정답·해설만 모은 장은 제목에 "정답 및 해설"을 넣는다 (예: "# 1회 정답 및 해설").
8. 표는 마크다운 표(| 칸 | 칸 |)로 쓴다. 칸 안에서 줄을 바꾸지 않는다.
9. 그림은 ![그림 설명](images/파일이름.png) 으로 쓰고, 그림 파일은 원고와 같은 폴더(images/)에 둔다.
   md 파일과 images 폴더를 함께 zip으로 묶어 올리면 그림까지 들어간다.
10. 머리말은 "# 머리말", 부록은 "# 부록 …"으로 제목을 붙이면 자동으로 앞부분/부록으로 분류된다.`;

const NL = String.fromCharCode(10);

export interface ExternalPromptOpts {
  topic?: string;
  type?: string;
  audience?: string;
  tone?: string;
  /** 장(화) 목록. volume이 있으면 권별로 묶는다 */
  chapters?: { title: string; summary?: string; volume?: number; sections?: { title: string; plan: string }[] }[];
  /** 설정집 */
  bible?: string;
  unitName?: string;
  /** 장(화)당 목표 분량 (예: "18,000~22,000자") */
  unitLength?: string;
  structure?: string;
  /** 이 장(화)들만 쓰게 한다 (0부터) */
  only?: number[];
}

export function externalWritingPrompt(opts: ExternalPromptOpts = {}) {
  const u = opts.unitName || "장";
  const chs = opts.chapters ?? [];
  const multiVol = new Set(chs.map((c) => c.volume ?? 1)).size > 1;
  const pad = chs.length >= 100 ? 3 : 2;
  const line = (c: NonNullable<ExternalPromptOpts["chapters"]>[number], i: number) =>
    `${String(i + 1).padStart(pad, "0")}. ${c.title}${c.summary ? ` — ${c.summary}` : ""}${(c.sections ?? []).map((s) => `
    · ${s.title}${s.plan ? `: ${s.plan}` : ""}`).join("")}`;
  const outline = chs.length
    ? `

[목차 — 이 순서와 제목을 그대로 따른다]
${chs
        .map((c, i) => (multiVol && (i === 0 || chs[i - 1].volume !== c.volume) ? `
[${c.volume ?? 1}권]
` : "") + line(c, i))
        .join(NL)}`
    : "";
  const only = opts.only?.length
    ? `

[이번에 쓸 것]
${opts.only.map((i) => `${i + 1}${u} "${chs[i]?.title ?? ""}"`).join(", ")}만 쓴다. 다른 ${u}은 쓰지 않는다.`
    : "";
  const bible = opts.bible?.trim() ? `

[설정집 — 반드시 지킬 것]
${opts.bible.trim()}` : "";
  return `당신은 한국 출판 시장의 베테랑 저자이자 편집자다. 아래 조건으로 책 원고를 쓴다.

[책 정보]
- 주제: ${opts.topic || "(여기에 주제)"}
- 유형: ${opts.type || "(실용서 / 수험서·교재 / 에세이 / 소설 중 하나)"}
- 독자: ${opts.audience || "(대상 독자)"}${opts.tone ? `
- 문체: ${opts.tone}` : ""}${opts.structure ? `
- 구조: ${opts.structure}` : ""}${opts.unitLength ? `
- ${u}당 분량: ${opts.unitLength} (공백 포함)` : ""}${bible}${outline}${only}

${MMD_RULES}${u === "화" ? NL + "11. 이 책은 \"화\" 단위다. 파일 하나 = 화 하나이고, 파일 이름 번호는 책 전체에서 이어지는 화 번호다(권이 바뀌어도 이어서)." : ""}

[작업 방식]
- 한 번에 ${u} 하나씩 쓴다. ${u}마다 파일 하나("${"0".repeat(pad - 1)}1-${u}제목.md")로 내보낸다. 목차에 절(·)이 있으면 절 제목을 "## 절제목"으로 쓴다.
- 앞 ${u}의 사건·설정·표현을 이어 가고 되풀이하지 않는다.
- 다 쓰면 모든 파일(그림 포함)을 zip 하나로 묶어 준다.
- 사실과 숫자는 확인된 것만 쓰고, 확실하지 않으면 쓰지 않는다.`;
}
