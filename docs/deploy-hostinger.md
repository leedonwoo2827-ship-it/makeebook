# makeebook 호스팅 배포 (Hostinger VPS)

호스팅 버전은 **원고 조판 서비스**다. 집필(AI 본문 생성)은 하지 않고, 회원이 올린 원고를 조판해 EPUB·PDF·표지·등록 정보를 만든다.
소개글 자동 작성만 선택적으로 OpenAI 호환 API(DeepSeek·Qwen 등)를 쓴다.

> 이 저장소의 Docker 파일은 아직 실제 서버에서 빌드해 보지 않았다(개발 PC에 Docker 없음). 첫 배포 때 아래 순서대로 확인한다.

## 1. 서버 고르기
| 항목 | 권장 | 이유 |
|---|---|---|
| 상품 | **Hostinger VPS KVM 2** (2 vCPU · 8GB RAM · 100GB NVMe) | Chromium 조판(400쪽 ≈ 16초, 메모리 1~2GB)과 동시 이용을 감안 |
| 최소 | KVM 1 (1 vCPU · 4GB) | 혼자·소수 시험용. 동시 내보내기는 1건씩 줄을 선다 |
| OS 템플릿 | **Ubuntu 24.04 with Docker** | Docker·Compose가 깔린 상태로 시작 |
| 위치 | 아시아(가능하면 가까운 곳) | 업로드·다운로드 속도 |

웹호스팅(공유) 상품은 안 된다. Node 상시 실행, Chromium, Java를 돌릴 수 없다.

## 2. 첫 설정 (SSH 접속 후)
```bash
# 방화벽: SSH·HTTP·HTTPS만
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable

# 코드 받기 (비공개 저장소면 배포 키 또는 토큰 사용)
git clone https://github.com/<계정>/makeebook.git /opt/makeebook
cd /opt/makeebook
cp .env.example .env && nano .env      # DOMAIN, SIGNUP, LLM_* 채우기
mkdir -p data && sudo chown 1000:1000 data   # 컨테이너 안 node 사용자(1000)가 쓸 수 있게
```

도메인 DNS에서 **A 레코드 → 서버 IP**를 먼저 연결해 둔다. 그래야 Caddy가 HTTPS 인증서를 자동으로 받는다.

## 3. 실행
```bash
docker compose up -d --build     # 첫 빌드 5~10분 (Chromium·Java·글꼴 설치)
docker compose logs -f app       # "Ready" 가 보이면 정상
```
브라우저로 `https://도메인` 접속 → **맨 처음 가입한 계정이 관리자**가 된다. 서비스를 열기 전에 먼저 가입해 둘 것.

## 4. 운영
| 할 일 | 명령 / 위치 |
|---|---|
| 이용권 지급 (입금 확인 후) | 관리자 계정으로 로그인 → 상단 "관리자" |
| 업데이트 | `git pull && docker compose up -d --build` |
| 매일 백업 | `crontab -e` → `0 4 * * * cd /opt/makeebook && ./scripts/backup.sh >> backup.log 2>&1` |
| 외부 백업 | `rclone config`로 `remote` 등록(Cloudflare R2·Google Drive) → backup.sh가 자동 업로드 |
| 로그 | `docker compose logs --tail 200 app` |
| 디스크 | `du -sh data/books` — 결과 파일(out/)은 다시 만들 수 있어 백업에서 뺀다 |
| 비공개 운영 | `.env`에 `SIGNUP=closed` → 재시작 |

## 5. 비용 (월, 대략)
| 항목 | 금액 |
|---|---|
| VPS KVM 2 | 약 1.5~3만 원 (약정 기간에 따라 다름, 갱신가 확인) |
| 도메인 | 연 1.5~2만 원 |
| AI API (소개글만, DeepSeek 기준) | 책 1권당 1원 미만 — 사실상 0 |
| 외부 백업 (R2 10GB) | 무료 구간 |

조판 자체는 서버 CPU로 하므로 책이 늘어도 API 비용이 거의 늘지 않는다. 늘어나는 것은 디스크(책당 원본+그림 수~수십 MB)뿐이다.

## 6. 정식 오픈 전 체크리스트
- [ ] 이용약관·개인정보 처리방침(/terms, /privacy)의 [ ] 칸 채우기, 검토
- [ ] 사업자등록, 통신판매업 신고
- [ ] 결제: 지금은 관리자 수동 지급. 토스페이먼츠 연동은 가맹 심사 후 3단계에서
- [ ] 백업 복구 연습 1회 (backup tar.gz → data/ 에 풀고 앱 재시작)
- [ ] `docker compose up -d --build` 후 가입 → 원고 가져오기 → 조판 → 내보내기 → 관리자 이용권 지급 → 다운로드까지 한 바퀴
