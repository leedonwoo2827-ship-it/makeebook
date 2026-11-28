#!/usr/bin/env bash
# makeebook 백업: DB(일관된 사본) + 원고·그림(data/books) 를 날짜별 압축 → (선택) rclone으로 외부 저장소에 복사
# 매일 새벽 4시 예: crontab -e →  0 4 * * * cd /opt/makeebook && ./scripts/backup.sh >> backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

STAMP=$(date +%Y%m%d-%H%M)
DEST=backups
KEEP_DAYS=${KEEP_DAYS:-14}
mkdir -p "$DEST"

# 1) 실행 중인 앱 안에서 SQLite 온라인 백업 (쓰는 중이어도 안전한 사본)
docker compose exec -T app node -e "require('better-sqlite3')('/app/data/makeebook.db').backup('/app/data/backup-tmp.db').then(()=>console.log('db ok'))"

# 2) DB 사본 + 원고·그림 (내보내기 결과 out/ 은 다시 만들 수 있으므로 제외)
tar --exclude='books/*/out' -czf "$DEST/makeebook-$STAMP.tar.gz" -C data backup-tmp.db books
rm -f data/backup-tmp.db
echo "backup: $DEST/makeebook-$STAMP.tar.gz ($(du -h "$DEST/makeebook-$STAMP.tar.gz" | cut -f1))"

# 3) 오래된 백업 정리
find "$DEST" -name 'makeebook-*.tar.gz' -mtime +"$KEEP_DAYS" -delete

# 4) 외부 저장소 (rclone config 로 'remote' 를 만들어 두었을 때만): Cloudflare R2, Google Drive 등
if command -v rclone >/dev/null && rclone listremotes | grep -q '^remote:'; then
  rclone copy "$DEST/makeebook-$STAMP.tar.gz" remote:makeebook-backup/
  echo "uploaded to remote:makeebook-backup/"
fi
