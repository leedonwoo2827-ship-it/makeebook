import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import path from "node:path";
import { DATA_DIR, ensureDir } from "../paths";
import * as schema from "./schema";

// 로컬 MVP는 마이그레이션 도구 대신 시작할 때 테이블을 만든다.
// 2단계(Postgres)로 옮길 때 drizzle-kit 마이그레이션으로 전환한다.
const DDL = `
CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  publisher TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  topic TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT '',
  tone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  chapter_count INTEGER NOT NULL DEFAULT 4,
  chapter_length TEXT NOT NULL DEFAULT 'short',
  provider TEXT NOT NULL DEFAULT 'claude',
  model TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  error TEXT,
  cover_template TEXT NOT NULL DEFAULT 'classic',
  cover_color TEXT NOT NULL DEFAULT '',
  metadata_json TEXT,
  last_export_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  content_md TEXT NOT NULL DEFAULT '',
  recap TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chapters_book ON chapters(book_id, idx);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  type TEXT NOT NULL,
  chapter_idx INTEGER,
  provider TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  error TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cost_usd REAL,
  duration_ms INTEGER,
  started_at INTEGER NOT NULL,
  ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS jobs_book ON jobs(book_id);
`;

type DB = BetterSQLite3Database<typeof schema>;
const g = globalThis as unknown as { __makeebookDb?: DB };

function open(): DB {
  ensureDir(DATA_DIR);
  const sqlite = new Database(path.join(DATA_DIR, "makeebook.db"));
  sqlite.pragma("journal_mode = WAL");
  sqlite.exec(DDL);
  // 서버가 생성 도중 꺼졌다면 "진행 중"으로 남은 작업을 정리한다 (작업 큐는 메모리에 있으므로 재시작 시 사라진다)
  if (process.env.NEXT_PHASE === "phase-production-build") return drizzle(sqlite, { schema });
  const t = Date.now();
  sqlite.prepare("UPDATE chapters SET status='pending', updated_at=? WHERE status='writing'").run(t);
  sqlite.prepare("UPDATE jobs SET status='error', error='서버 재시작으로 중단됨', ended_at=? WHERE status='running'").run(t);
  sqlite
    .prepare("UPDATE books SET status='error', error='서버가 재시작되어 생성이 중단되었습니다. 다시 시작하세요.', updated_at=? WHERE status IN ('outlining','writing')")
    .run(t);
  return drizzle(sqlite, { schema });
}

export const db: DB = g.__makeebookDb ?? (g.__makeebookDb = open());
export { schema };
