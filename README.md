# makeebook — AI 전자책 제작 스튜디오 (로컬 버전)

주제 한 줄을 입력하면 AI가 목차와 본문을 쓰고, **교보문고 퍼플 · Apple Books · Google Play Books**에 바로 제출할 수 있는 파일 묶음을 만든다.

- 글쓰기 AI: 이 PC에 로그인된 **Claude Code**(`claude -p`) 또는 **Codex CLI**(`codex exec`). 구독 계정으로 동작하므로 API 키나 추가 비용이 없다.
- 결과물: `book.epub`(EPUB 3, EPUBCheck 검증) · `book.pdf`(A5) · `cover.jpg`(1600×2560) · `metadata.txt`(책 소개·키워드·분류·목차) → `store-package.zip`

> 로컬·내부용(펀딩 데모)이다. 구독 계정으로 다른 사람의 요청을 처리하는 것은 약관 위반이므로, 외부 서비스로 열 때는 Anthropic API로 바꾼다. 자세한 내용은 [docs/plan.md](docs/plan.md)에 있다.

## 실행

**더블클릭:** 처음 한 번 `setup.bat`(설치) → 이후 `run.bat`(실행, 브라우저 자동으로 열림). `run.bat`만 눌러도 설치가 안 되어 있으면 `setup.bat`부터 진행한다.

**명령어:**
```bash
npm install
npm run setup      # Chromium(표지·PDF 렌더링) + tools/ 에 포터블 JRE·EPUBCheck
npm run dev        # http://localhost:3210
```

필요한 것: Node.js 20 이상, 그리고 아래 중 하나 이상에 로그인되어 있을 것
- Claude Code: `claude` 실행 후 로그인 (Pro/Max 구독)
- Codex CLI: `codex login` (ChatGPT 구독)

첫 화면의 "AI 연결 상태"에서 둘 다 확인할 수 있다.

## 사용 흐름

1. **새 책 만들기**: 유형(실용·자기계발 / 수험·교재 요약 / 에세이·교양 / 동화·소설), 주제, 독자, 톤, 장 수·분량, AI 선택
2. **목차**: AI가 제목·부제·목차를 제안 → 제목·순서·장별 계획을 고치고 저장
3. **원고**: "본문 쓰기 시작" → 장마다 순서대로 생성(앞 장 요약을 다음 장에 넘겨 내용이 이어짐). 장별로 직접 수정하거나 AI로 다시 쓰기
4. **표지**: 템플릿 6종 + 대표 색. 제목은 이미지가 아니라 글자로 렌더링해서 한글이 깨지지 않음
5. **스토어 정보**: 본문이 끝나면 책 소개·키워드·분류·권장가가 자동 생성됨. 수정 가능
6. **내보내기**: 파일 생성 → EPUBCheck 검증 → 스토어별 체크리스트 → zip 다운로드
7. **생성 기록**: AI 호출별 토큰·시간·**API 환산 비용**. 호스팅 버전 원가 계산의 근거 데이터

## 구조

```
src/
  lib/
    llm/            LLM 어댑터 — claude-cli.ts, codex-cli.ts (2단계: API 어댑터 추가)
    prompts.ts      책 유형별 지시문, 목차·본문·소개글 프롬프트와 출력 스키마
    pipeline.ts     프로세스 내부 작업 큐(한 번에 1개) + 진행 이벤트(SSE)
    books.ts        DB 접근 (SQLite + Drizzle)
    covers.ts       표지 템플릿 (HTML → Playwright로 JPG 캡처)
    export/         epub.ts · render.ts(PDF·표지) · epubcheck.ts · index.ts(패키지)
  app/
    api/            REST API (books, outline, generate, chapters, metadata, export, files, cover, events)
    page.tsx        내 책 / new: 새 책 / books/[id]: 작업 화면 / guide: 출간 가이드
data/               로컬 DB와 책별 결과물 (git 제외)
tools/              포터블 JRE + EPUBCheck (git 제외, npm run setup:tools)
```

## 검증

```bash
npm run typecheck
npm run lint
npm run smoke:export   # AI 호출 없이 더미 원고로 EPUB/PDF/표지/EPUBCheck 확인
```

## 알려진 한계 (로컬 MVP)

- 작업 큐는 서버 프로세스 안에 있다. 생성 중에 서버를 끄면 다음 실행 때 그 책이 "오류(중단됨)"로 표시되고, 이미 쓴 장은 남는다. "남은 장 이어 쓰기"로 다시 시작한다.
- 표지는 AI 이미지 없이 템플릿만 쓴다. CLI 구독으로는 이미지 생성이 어렵기 때문이다.
- Codex는 토큰 수만 기록되고 API 환산 비용은 제공되지 않는다.
- PDF 목차에는 쪽 번호가 없다(본문 하단에는 있음).
