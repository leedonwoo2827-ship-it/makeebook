# makeebook — 원고를 출판 수준 전자책으로 (로컬 v2 + 호스팅 준비)

**회사 사람 누구나 글을 쓰고 책으로 출판하도록 돕는 도구.** 한 줄 아이디어에서 AI와 함께 원고를 쓰고(뿌리 → 집필 → 다듬기·탈고 → 교정·교열), 완성 원고를 조판해 전자책·인쇄용 파일로 만든다.

원고(MD·TXT·HTML·DOCX·HWPX·PDF)를 넣으면 **자동 조판**해서 **교보문고 퍼플 · Apple Books · Google Play Books**에 올릴 파일 묶음을 만든다. 로컬 버전에서는 Claude Code·Codex CLI(구독)로 **앱 안에서 직접 집필**할 수도 있다(짧은 책 ~ 300~400쪽 단행본).

결과물 (store-package.zip):
- `book.epub`: EPUB 3, EPUBCheck 검증, 그림·3단 목차·문제↔정답 링크 포함
- `ebook.pdf`: 전자책 PDF (표지 포함, 쪽번호 목차, 머리말)
- `print-interior.pdf`: 인쇄용 본문 (재단 여백 3mm·재단선·좌우 쪽 여백·장은 오른쪽 쪽 시작)
- `print-cover.pdf`: 인쇄용 표지 전개도 (뒤표지 + 책등 + 앞표지, 책등 폭 자동 계산)
- `answers.pdf`: 정답 및 해설 별책 (선택)
- `cover.jpg` (1600×2560), `mockup-3d.png` (상세페이지용 3D 목업), `metadata.txt` (책 소개·키워드·분류·목차)

## 실행 (로컬)

**준비물:** [Node.js](https://nodejs.org) 20 이상 (LTS 설치 파일 더블클릭). [GitHub](https://github.com/leedonwoo2827-ship-it/makeebook)에서 초록색 **Code → Download ZIP**으로 받아 압축을 푼다.

**더블클릭:** 처음 한 번 `setup.bat`(설치) → 이후 `run.bat`(실행, 브라우저 자동으로 열림). `run.bat`만 눌러도 설치가 안 되어 있으면 `setup.bat`부터 진행한다.

**명령어:**
```bash
npm install
npm run setup      # Chromium(조판·표지·PDF 읽기) + tools/ 에 포터블 JRE·EPUBCheck
npm run dev        # http://localhost:3210
```

**회사 사람들과 같이 보기:** `lan-run.bat` → 창에 뜬 주소(예: `http://192.168.x.x:3300`)를 같은 네트워크의 동료에게 알려 준다.
- run.bat(3210)과 따로 포트 3300에서 돈다. 처음 한 번은 빌드에 1분쯤 걸리고, 방화벽 허용을 묻는 관리자 창이 뜬다
- 다른 PC에서는 보기·가져오기·조판·내보내기만 된다. AI 집필·책 삭제는 이 PC에서만 (구독 계정은 개인용)
- 비밀번호를 걸려면 `lan-run.bat`의 `set LAN_PASSWORD=` 뒤에 값을 넣는다 (아이디 칸은 아무거나)
- 코드를 고친 뒤에는 `lan-run.bat rebuild`

AI 집필을 쓰려면 아래 중 하나 이상에 로그인되어 있어야 한다 (가져오기·조판만 쓸 때는 필요 없음)
- Claude Code: `claude` 실행 후 로그인 (Pro/Max 구독)
- Codex CLI: `codex login` (ChatGPT 구독)

## 사용 흐름

첫 화면에서 세 가지로 시작한다.

| 시작 방법 | 이럴 때 | 흐름 |
|---|---|---|
| **한 줄로 바로** (맨 위 입력창) | 아이디어만 있을 때 | 주제 한 줄 + 책 종류 + 짧은 책/단행본 → AI가 설정집·목차를 짜고 본문까지 끝까지 쓴다. 다 되면 다듬기부터 이어 간다 |
| **원고 가져오기** | 이미 쓴 원고가 있을 때 | 아래 A |
| **AI로 새 책 (직접 설계)** | 구조·문체를 직접 잡고 싶을 때 | 아래 B·C (뿌리를 확인·수정한 뒤 쓴다) |

### A. 원고 가져오기
1. **원고 가져오기**: 파일을 끌어다 놓기 (여러 개 가능, 파일 이름 순서 = 장 순서, ZIP으로 원고+그림 폴더도 가능)
   - MD·HTML·DOCX·HWPX: 제목 수준·표·그림·박스를 그대로 옮긴다
   - PDF(글자 PDF, 베타): 글자 크기·위치로 제목·문단·박스·그림을 복원, 책갈피가 있으면 장 구분에 쓴다. 스캔 PDF는 안 된다
   - 문제(번호 + ①~④)와 정답(“8. 정답 ④ | 핵심어”)을 자동으로 찾는다
2. **검토**: 장 제목·부(과목)·역할(앞부분/본문/정답·해설/부록) 고치기, 순서 바꾸기, 합치기, 빼기 → 책 만들기
3. **조판**: 테마 4종(실용서·에세이·수험서·강의교안) · 판형 5종(A5·신국판·크라운판·4×6배판·A4) · 글꼴·크기·행간 · 정답 배치(그대로/장 끝/책 뒤/별책) · 인쇄 옵션 → 실시간 펼침면 미리보기
4. **표지 → 스토어 정보 → 내보내기**

외부 AI(Claude·Codex 데스크톱)로 쓸 때는 가져오기 화면의 **작성 규칙 프롬프트**나 뿌리 탭의 **집필 프롬프트 복사**(장 하나만이면 집필 탭의 **프롬프트 복사**)를 쓰면 설정집·목차·분량·형식 규칙이 함께 들어가 문제·정답·박스가 정확히 인식된다. 써 온 장은 집필 탭의 **원고 파일로 바꾸기**로 번호가 맞는 장에 넣는다.

### B. AI로 새 책 (로컬 전용)
책 구조를 프리셋으로 고르고 숫자를 조절한다 (총 쪽수 · 권 수 · 장/화 수 · 장당 쪽수 · 절 수, 하나를 바꾸면 나머지를 맞춘다).
- **짧은 책**: 장 단위로 한 번에 쓴다
- **단행본**: 예) 300쪽 · 17장 · 장당 약 18쪽 · 장마다 4절. 장 → 절 단위로 쓴다
- **연재 · 여러 권**: 예) 1,000쪽 · 5권 · 50화 · 화당 20쪽. 1권 목차부터 만들고 한 권을 다 쓰면 다음 권 목차를 만든다. 화마다 AI가 다음 전개 3안을 내고 작가가 골라(또는 고쳐) 이어 쓴다. 화가 끝날 때마다 인물·떡밥 상태를 기록해 다음 화에 넘긴다
- 구독 사용량 한도에 걸리면 자동으로 멈췄다가 15분 뒤 이어 쓰고, 서버를 다시 켜도 남은 절부터 이어 쓴다

### 그림 넣기 (Codex 로그인, 로컬 전용)
`codex login`(ChatGPT 구독)이 되어 있으면 API 키 없이 그림을 그려 본문에 넣는다. 그리는 방식은 backplate-studio(`imgstudio/services/codex_image.py`)에서 옮겨 왔다.
- **한 줄로 바로**: "그림 넣기"를 켜면 장마다 2장
- **직접 설계**: 책 구조의 "그림"에서 장마다 0~3장, 화풍(플랫 일러스트·도식·수채화·펜 선화·사진 느낌·직접 적기)
- 장을 다 쓰면 AI가 그림 자리(소제목)와 캡션·장면을 고르고 → Codex가 그려 → 그 소제목 첫 문단 뒤에 `![캡션](assets/fig-….jpg)`로 넣는다
- 집필 탭에서 그림마다 **캡션 고치기 · 지시문 고쳐 다시 그리기 · 빼기**, 장마다 **한 장 더**, 이미 쓴 책에는 **이 책에 그림 넣기**
- 그림 안에는 글자를 넣지 않는다 (한글이 깨진다). 설명은 캡션과 본문으로
- 한 장에 30초~1분, JPEG 한 장 약 100~300KB. 그림 지시문은 `data/books/{id}/figures.json`
- ⚠ Codex CLI가 쓰는 비공식 창구라 OpenAI가 바꾸면 갑자기 안 될 수 있다. 호스팅 모드에서는 꺼진다

### C. 원고 공정 (탭 순서)
**① 뿌리 → ② 집필 → ③ 다듬기·탈고 → ④ 교정 → ⑤ 모양 교정 → ⑥ 교열 → 원고 확정 → 조판**
- **뿌리**: 설정집(기획 의도·인물·세계관·문체·전체 흐름), 권별 줄기, 권 → 장/화 → 절 목차. AI는 모든 장을 쓸 때 설정집을 지킨다
- **집필**: 장 전체 또는 절 하나만 다시 쓰기(요청문 붙이기), 직접 수정, 외부 AI 프롬프트 복사
- **다듬기·탈고 / 교정 / 교열**: AI가 "기존문구 → 수정문구" 제안 → 적용·고쳐서 적용·넘기기. 탈고·원고 확정 때 동결본을 저장하고 되돌릴 수 있다
- **모양 교정**: AI 없이 판 깨짐 점검 (없는 그림·캡션, 글꼴에 없는 이모지, 숨은 문자, 닫히지 않은 상자, 제목 단계, 넓은 표, undefined 찌꺼기)
- **원고 확정** 뒤에는 본문을 고칠 수 없다 (교열 탭의 "확정 풀기"로 다시 연다)

## 워크스페이스 — 책마다 md 폴더

원고의 원본은 DB(`data/makeebook.db`)지만, 사람이 열어 볼 수 있게 책마다 폴더를 자동으로 만들어 둔다. 원고가 바뀔 때마다 몇 초 뒤 다시 쓴다.

```
workspace/
  README.md
  보고서 잘 쓰는 법__a1B2c3D4/      ← 제목__책id (제목을 바꾸면 폴더 이름도 바뀐다)
    00-설정집.md
    00-목차.md
    01-왜 보고서인가.md               ← 장(화)마다 md 하나, 맨 위 "# 장 제목", 절은 "## 절 제목"
    02-구조 잡기.md
    assets/                            ← 그림
    book.html                          ← 모든 장을 모은 뷰어 (브라우저로 열기)
    내보내기/                          ← 마지막으로 내보낸 EPUB·PDF·표지
    00-동기화-알림.md                  ← 손으로 고친 파일이 있을 때만
```

- 집필 탭의 **워크스페이스 폴더 열기**로 탐색기에서 바로 연다
- **`workspace/`는 git에 올리지 않는다** (`.gitignore`). 회사 원고가 저장소에 섞이지 않게
- 폴더 위치를 바꾸려면 환경 변수 `MAKEEBOOK_WORKSPACE_DIR`

#### 구성안(설정집·목차)도 주고받기
뿌리 탭의 **구성안 주고받기**:
- **구성안 복사**: 설정집·권 줄기·목차·절을 md 한 덩어리로 복사한다 (`=== 설정집 ===`, `=== 목차 ===`, 장은 `### 1. 장 제목`, 절은 `- 절 제목: 계획`)
- 외부 AI("이 구성안에서 3장을 둘로 나눠 줘")나 메모장으로 고친 뒤 **고친 구성안 붙여넣기** → 바뀌는 것(제목·새 장·빠지는 장·계획 변경)을 먼저 보여 주고 **반영**
- 워크스페이스의 `00-설정집.md`·`00-목차.md`도 같은 형식이라, 고친 뒤 **워크스페이스에서 읽기**로 넣는다
- 장 번호가 곧 그 장이다. 번호를 그대로 두면 이미 쓴 본문이 따라가고, 번호를 빼면 그 장(본문 포함)이 빠진다

연재의 **다음 전개 고르기**도 같다: **추천 프롬프트 복사**로 외부 AI에게 후보를 받아, "제목: … 계획: …"을 **직접 적기** 칸에 통째로 붙여 넣으면 된다.

#### n차 탈고는 여기서
1. 워크스페이스의 md를 VS Code·메모장·외부 AI(Claude·Codex 데스크톱)로 고친다. 파일 이름 앞 번호와 `## 절제목`은 그대로 둔다
2. 집필 탭의 **워크스페이스에서 다시 읽기** → 바뀌는 장과 글자 수를 먼저 보여 주고, 확인하면 원고에 넣는다 (절 구분도 맞춰진다)
3. 다듬기 탭에서 다시 점검 → 1~2 반복 → 만족하면 **탈고하기** (그 시점이 동결본으로 남는다)

손으로 고친 md는 앱이 덮어쓰지 않는다. 그 사이 앱에서도 같은 장을 바꿨다면 `00-동기화-알림.md`에 적어 두니, 다시 읽기로 넣을지 파일을 지워 앱 내용으로 되돌릴지 고른다.
다른 PC에서 고칠 때는 **원고 내려받기 (zip)** → 고치기 → **원고 파일로 바꾸기**로 같은 일을 한다 (zip에는 남은 지적 `점검목록.md`도 들어 있다).

## md를 모아 직접 HTML·뷰어 만들기

워크스페이스의 md만 있으면 makeebook 없이도 책을 HTML로 볼 수 있다. 쉬운 것부터:

**1) 그냥 열기** — `book.html`을 더블클릭. 왼쪽 목차, 오른쪽 본문인 한 장짜리 뷰어다. 인쇄(Ctrl+P)하면 목차 없이 본문만 나온다.

**2) VS Code 미리보기** — 폴더를 VS Code로 열고 md 파일에서 `Ctrl+Shift+V`. 고치면서 바로 본다.

**3) Pandoc으로 HTML·EPUB·Word** — [pandoc](https://pandoc.org) 설치 후 책 폴더에서:
```powershell
# 장 파일만 번호 순서대로 모아 목차 있는 HTML 한 장으로
pandoc (Get-ChildItem [0-9][0-9]-*.md | Where-Object Name -notlike "00-*" | Sort-Object Name) -s --toc --metadata title="내 책" -o 내책.html
# 같은 파일로 EPUB, Word도
pandoc (Get-ChildItem [0-9][0-9]-*.md | Where-Object Name -notlike "00-*" | Sort-Object Name) --toc --metadata title="내 책" -o 내책.epub
pandoc (Get-ChildItem [0-9][0-9]-*.md | Where-Object Name -notlike "00-*" | Sort-Object Name) -o 내책.docx
```
(:::tip 같은 makeebook 상자는 pandoc에서는 일반 문단으로 나온다)

**4) 웹 뷰어 사이트 (docsify)** — 장 파일을 왼쪽 메뉴로 넘겨 보는 문서 사이트. 책 폴더에 `index.html`을 만든다:
```html
<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>내 책</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/docsify@4/lib/themes/vue.css"></head>
<body><div id="app"></div>
<script>window.$docsify = { name: "내 책", loadSidebar: true, subMaxLevel: 2 };</script>
<script src="https://cdn.jsdelivr.net/npm/docsify@4"></script></body></html>
```
같은 폴더에 `README.md`(첫 화면)와 `_sidebar.md`(메뉴: `- [1장](01-장제목.md)` 줄을 장마다)를 두고 `npx serve` → 브라우저에서 연다. 사내 공유 폴더나 GitHub Pages에 올리면 그대로 사이트가 된다.

**5) 직접 짜기 (Node)** — 이 저장소에 있는 `marked`로 몇 줄이면 된다:
```js
// make-html.mjs — 책 폴더에서: node make-html.mjs
import fs from "node:fs";
import { marked } from "marked";
const files = fs.readdirSync(".").filter((f) => /^\d{2,3}-.+\.md$/.test(f) && !f.startsWith("00-")).sort();
const body = files.map((f) => `<section>${marked.parse(fs.readFileSync(f, "utf8"))}</section>`).join("\n");
fs.writeFileSync("my-book.html", `<!doctype html><meta charset="utf-8"><title>내 책</title><body style="max-width:720px;margin:auto;line-height:1.8">${body}</body>`);
```

## 샘플 사이트 (Vercel, 보기 전용)

설치 전에 "어떤 화면인지" 보여 주는 용도다. Vercel에서 이 GitHub 저장소를 **Import**만 하면 된다 (설정·환경 변수 없음).

- Vercel 위에서는 자동으로 **샘플 모드**가 된다 (`VERCEL=1`, 로컬에서 보려면 `DEMO_MODE=1`)
- `demo/`의 샘플 책을 서버 임시 폴더에 깔아 보여 준다. 고치기·AI 집필·그림·내보내기 요청은 모두 막고, 화면 위에 "GitHub에서 받아 설치하세요" 안내를 띄운다
- 샘플 책 바꾸기: 로컬에서 책을 만든 뒤 `npx tsx scripts/demo-export.mts`(모든 책) 또는 `… demo-export.mts 책id 책id` → `demo/`가 바뀐다 → 커밋·푸시하면 Vercel이 다시 배포한다. **`demo/`는 공개되니 올려도 되는 책만 고른다**

## makeebook 원고 형식 (MMD)
일반 마크다운 + 아래 확장. 자세한 규칙은 `src/lib/mmd/guide.ts`.
```
:::tip 핵심 정리        :::warn 주의          8. 다음 중 옳은 것은?      8. 정답 ④ | 작업 표시줄
- 내용                  함정 설명             ① 보기                     해설 문단
:::                     :::                   ② 보기 …
```

## 호스팅 버전 (Hostinger VPS)
`APP_MODE=hosted`로 실행하면 회원 가입·로그인, 책 소유권 분리, AI 집필 차단(조판 전용), 무료 미리보기(앞 2장) + 이용권으로 다운로드, 관리자 이용권 지급이 켜진다. 소개글 자동 작성은 OpenAI 호환 API(DeepSeek·Qwen 등)를 `.env`에 넣으면 쓴다.
배포 방법: [docs/deploy-hostinger.md](docs/deploy-hostinger.md) (Docker Compose + Caddy 자동 HTTPS + 백업 스크립트)

## 구조
```
src/lib/
  mmd/          원고 형식: normalize.ts(문제·정답 자동 인식) · render.ts(MMD → XHTML) · guide.ts(작성 규칙)
  import/       가져오기: md·html·docx·hwpx·pdf 변환기 · split.ts(장 나누기) · index.ts(초안·확정·다시 넣기)
  typeset/      조판: layout.ts(테마·판형) · css.ts · assemble.ts(부·장·정답 조립) · paged.ts(Paged.js → PDF)
  export/       epub.ts · render.ts(표지·전개도·목업) · epubcheck.ts · index.ts(패키지)
  llm/          claude-cli · codex-cli (로컬 구독) · openai-compat (호스팅 API)
  structure.ts  책 구조(프리셋·쪽수·권·장/화·절 계산)
  check/        모양 교정 점검기 (규칙 기반)
  pipeline.ts   작업 큐: 뿌리·장·절 생성, 연재 전개 후보, 다듬기·교정·교열 제안, 사용량 한도 일시정지·재개
  auth.ts guard.ts   호스팅 회원·권한
src/app/        화면(import·books/[id]·login·admin…) + api/
data/           로컬 DB와 책별 원본·그림·결과물 (git 제외)
tools/          포터블 JRE + EPUBCheck (git 제외)
```

## 검증
```bash
npm run typecheck && npm run lint
npm run smoke:export   # AI 없이 박스·문제·정답·그림·부가 든 원고로 전체 내보내기 + EPUBCheck
MAKEEBOOK_DATA_DIR=임시폴더 npm run smoke:structure   # 구조 계산·목차 재정렬·절 동기화·제안 적용·동결본·모양 점검
```

## 실측 (이 PC)
- 429쪽 조판(인쇄용) 16초, 4×6배판
- 참고 PDF 3권(이론·문제·정답) 가져오기 → 26장·문제 200·정답 200 인식 → 인쇄 237쪽 + 정답 별책 54쪽, 전체 내보내기 36초, EPUBCheck 오류 0

## 알려진 한계
- PDF 가져오기는 베타다. 벡터로 그린 표·도형은 글자로만 들어오고(그림 PDF는 그림으로 들어옴), 줄 끝에서 끊긴 단어의 띄어쓰기를 책 안 어휘로 추정한다. 검토 화면에서 확인할 것
- 구형 HWP(바이너리)는 지원하지 않는다 (한글에서 HWPX로 저장)
- 표의 셀 병합(rowspan/colspan)은 마크다운 표로 옮기면서 풀린다
- 결제(토스페이먼츠)는 아직 없다. 호스팅에서는 관리자가 이용권을 수동 지급
- Dockerfile은 실제 서버에서 아직 빌드해 보지 않았다
