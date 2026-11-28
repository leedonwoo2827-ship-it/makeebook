// 더미 원고로 내보내기(EPUB/PDF/표지/EPUBCheck)를 검증한다. AI 호출 없음.
import { createBook, replaceOutline, updateBook, updateChapter, deleteBook } from "../src/lib/books.ts";
import { exportBook } from "../src/lib/export/index.ts";

const md = `독자가 처음 마주하는 문제를 짚는다. "따옴표"와 'apostrophe', & 기호, <꺾쇠>도 들어간다.

## 핵심 원리

1. 첫째 원칙 — 작게 시작한다.
2. 둘째 원칙 … 꾸준히 한다.

| 구분 | 설명 | 예시 |
|:---|:---:|---:|
| 정규화 | 중복 제거 | 1NF |
| 반정규화 | 성능 개선 | 집계 테이블 |

> 인용문입니다.

### 오늘의 실천
- 할 일 하나
- 할 일 둘

---

마지막 문단.

:::tip 핵심 정리
- 정규화는 **중복 제거**
- 반정규화는 성능
:::

:::warn
1NF를 2NF와 헷갈리지 않는다.
:::

![정규화 흐름도](assets/fig1.png)

1. 다음 중 정규화의 목적으로 옳은 것은?
① 중복 제거
② 성능 저하
③ 저장 공간 증가
④ 이상 현상 유발

2. 반정규화를 하는 이유는? ① 조회 성능 ② 무결성 ③ 정규화 ④ 백업

1. 정답 ① 정규화 · 목적
정규화는 중복을 줄여 이상 현상을 막는다.

2. 정답 ① 반정규화
조회 성능을 위해 중복을 허용한다.`;

const b = createBook({ type: "exam", topic: "테스트", audience: "", tone: "", notes: "", chapterCount: 2, chapterLength: "short",
  provider: "claude", model: "", author: "홍길동", publisher: "메이크이북", coverTemplate: process.argv[2] ?? "exam" });
replaceOutline(b.id, [{ title: "데이터 모델링의 이해", summary: "" }, { title: "정규화와 반정규화", summary: "" }]);
updateBook(b.id, { title: "SQLD 핵심 요약 노트", subtitle: "한 권으로 끝내는 데이터 모델링", metadataJson: JSON.stringify({ description_short: "요약", description_long: "소개", author_bio: "저자", keywords: ["SQLD"], category: "수험서", target_reader: "수험생", price_krw: 5000 }) });
updateChapter(b.id, 0, { contentMd: md, status: "done" });
updateChapter(b.id, 1, { contentMd: md, status: "done", part: "2과목 · SQL" });
updateChapter(b.id, 0, { part: "1과목 · 데이터 모델링" });
updateBook(b.id, { layoutJson: JSON.stringify({ answerMode: process.argv[4] ?? "separate", tocDepth: 2 }) });
const fs = await import("node:fs");
const { bookDir } = await import("../src/lib/paths.ts");
fs.mkdirSync(bookDir(b.id) + "/assets", { recursive: true });
fs.writeFileSync(bookDir(b.id) + "/assets/fig1.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const r = await exportBook(b.id);
console.log(JSON.stringify({ id: b.id, print: r.print, files: r.files, check: { f: r.epubcheck.fatal, e: r.epubcheck.errors, w: r.epubcheck.warnings, msgs: r.epubcheck.messages, note: r.epubcheck.note } }, null, 1));
if (process.argv[3] !== "keep") deleteBook(b.id);
process.exit(0);
