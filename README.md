# makeebook — 원고를 출판 수준 전자책으로 (로컬 v2 + 호스팅 준비)

원고(MD·TXT·HTML·DOCX·HWPX·PDF)를 넣으면 **자동 조판**해서 **교보문고 퍼플 · Apple Books · Google Play Books**에 올릴 파일 묶음을 만든다. 로컬 버전에서는 Claude Code·Codex CLI(구독)로 **앱 안에서 직접 집필**할 수도 있다(짧은 책 ~ 300~400쪽 단행본).

결과물 (store-package.zip):
- `book.epub`: EPUB 3, EPUBCheck 검증, 그림·3단 목차·문제↔정답 링크 포함
- `ebook.pdf`: 전자책 PDF (표지 포함, 쪽번호 목차, 머리말)
- `print-interior.pdf`: 인쇄용 본문 (재단 여백 3mm·재단선·좌우 쪽 여백·장은 오른쪽 쪽 시작)
- `print-cover.pdf`: 인쇄용 표지 전개도 (뒤표지 + 책등 + 앞표지, 책등 폭 자동 계산)
- `answers.pdf`: 정답 및 해설 별책 (선택)
- `cover.jpg` (1600×2560), `mockup-3d.png` (상세페이지용 3D 목업), `metadata.txt` (책 소개·키워드·분류·목차)

## 실행 (로컬)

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

### A. 원고 가져오기 (주 사용법)
1. **원고 가져오기**: 파일을 끌어다 놓기 (여러 개 가능, 파일 이름 순서 = 장 순서, ZIP으로 원고+그림 폴더도 가능)
   - MD·HTML·DOCX·HWPX: 제목 수준·표·그림·박스를 그대로 옮긴다
   - PDF(글자 PDF, 베타): 글자 크기·위치로 제목·문단·박스·그림을 복원, 책갈피가 있으면 장 구분에 쓴다. 스캔 PDF는 안 된다
   - 문제(번호 + ①~④)와 정답(“8. 정답 ④ | 핵심어”)을 자동으로 찾는다
2. **검토**: 장 제목·부(과목)·역할(앞부분/본문/정답·해설/부록) 고치기, 순서 바꾸기, 합치기, 빼기 → 책 만들기
3. **조판**: 테마 4종(실용서·에세이·수험서·강의교안) · 판형 5종(A5·신국판·크라운판·4×6배판·A4) · 글꼴·크기·행간 · 정답 배치(그대로/장 끝/책 뒤/별책) · 인쇄 옵션 → 실시간 펼침면 미리보기
4. **표지 → 스토어 정보 → 내보내기**

외부 AI(Claude·Codex 데스크톱)로 쓸 때는 가져오기 화면의 **작성 규칙 프롬프트**나 목차 탭의 **집필 프롬프트 복사**를 쓰면 문제·정답·박스가 정확히 인식된다. 써 온 장은 원고 탭의 **원고 파일로 바꾸기**로 번호가 맞는 장에 넣는다.

### B. AI로 새 책 (로컬 전용)
- 짧은 책: 장 단위로 한 번에 쓴다
- **단행본 300~400쪽**: 장 → 절 2단 목차, 절 단위로 쓴다 (예: 16장 × 5절 × 4,000자 ≈ 320쪽). 구독 사용량 한도에 걸리면 자동으로 멈췄다가 15분 뒤 이어 쓰고, 서버를 다시 켜도 남은 절부터 이어 쓴다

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
  pipeline.ts   작업 큐: 목차·장·절 생성, 사용량 한도 일시정지·재개
  auth.ts guard.ts   호스팅 회원·권한
src/app/        화면(import·books/[id]·login·admin…) + api/
data/           로컬 DB와 책별 원본·그림·결과물 (git 제외)
tools/          포터블 JRE + EPUBCheck (git 제외)
```

## 검증
```bash
npm run typecheck && npm run lint
npm run smoke:export   # AI 없이 박스·문제·정답·그림·부가 든 원고로 전체 내보내기 + EPUBCheck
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
