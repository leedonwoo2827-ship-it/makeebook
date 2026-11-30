import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import path from "node:path";
import fs from "node:fs";
import { DATA_DIR, DEMO, ROOT, ensureDir } from "../paths";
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
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS assets_book ON assets(book_id);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  credits INTEGER NOT NULL DEFAULT 0,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS edits (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT '',
  before TEXT NOT NULL DEFAULT '',
  after TEXT,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS edits_book ON edits(book_id, stage);
CREATE TABLE IF NOT EXISTS snapshots (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  label TEXT NOT NULL,
  json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS snapshots_book ON snapshots(book_id);
`;

/** v1 DB에 v2 열을 더한다 (없을 때만) */
const ADD_COLUMNS: [string, string, string][] = [
  ["books", "layout_json", "TEXT"],
  ["books", "source", "TEXT NOT NULL DEFAULT 'ai'"],
  ["books", "owner_id", "TEXT NOT NULL DEFAULT ''"],
  ["chapters", "part", "TEXT NOT NULL DEFAULT ''"],
  ["chapters", "role", "TEXT NOT NULL DEFAULT 'body'"],
  ["chapters", "source_file", "TEXT NOT NULL DEFAULT ''"],
  ["books", "section_count", "INTEGER NOT NULL DEFAULT 0"],
  ["books", "unlocked", "INTEGER NOT NULL DEFAULT 0"],
  ["chapters", "sections_json", "TEXT NOT NULL DEFAULT ''"],
  ["books", "structure_json", "TEXT NOT NULL DEFAULT ''"],
  ["books", "bible_md", "TEXT NOT NULL DEFAULT ''"],
  ["books", "volumes_json", "TEXT NOT NULL DEFAULT ''"],
  ["books", "stage", "TEXT NOT NULL DEFAULT ''"],
  ["chapters", "volume", "INTEGER NOT NULL DEFAULT 1"],
  ["chapters", "story_state", "TEXT NOT NULL DEFAULT ''"],
  ["chapters", "branch_json", "TEXT NOT NULL DEFAULT ''"],
];

function migrate(sqlite: Database.Database) {
  for (const [table, col, def] of ADD_COLUMNS) {
    const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === col)) sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  }
  sqlite.exec("CREATE INDEX IF NOT EXISTS books_owner ON books(owner_id)");
}

/** 샘플 사이트: 빈 DB면 demo/seed.json의 책·장·제안·작업 기록과 demo/books/의 그림을 깐다 */
function seedDemo(sqlite: Database.Database) {
  const n = (sqlite.prepare("SELECT COUNT(*) AS n FROM books").get() as { n: number }).n;
  const seed = path.join(ROOT, "demo", "seed.json");
  if (n > 0 || !fs.existsSync(seed)) return;
  const data = JSON.parse(fs.readFileSync(seed, "utf8")) as Record<string, Record<string, unknown>[]>;
  sqlite.transaction(() => {
    for (const table of ["books", "chapters", "edits", "jobs"]) {
      const cols = new Set((sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
      for (const row of data[table] ?? []) {
        const keys = Object.keys(row).filter((k) => cols.has(k));
        sqlite.prepare(`INSERT OR IGNORE INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...keys.map((k) => row[k] as never));
      }
    }
  })();
  const src = path.join(ROOT, "demo", "books");
  if (fs.existsSync(src)) fs.cpSync(src, path.join(DATA_DIR, "books"), { recursive: true });
}

type DB = BetterSQLite3Database<typeof schema>;
const g = globalThis as unknown as { __makeebookDb?: DB };

function open(): DB {
  ensureDir(DATA_DIR);
  const sqlite = new Database(path.join(DATA_DIR, "makeebook.db"));
  sqlite.pragma("journal_mode = WAL");
  sqlite.exec(DDL);
  migrate(sqlite);
  if (DEMO) seedDemo(sqlite);
  // 서버가 생성 도중 꺼졌다면 "진행 중"으로 남은 작업을 정리한다 (작업 큐는 메모리에 있으므로 재시작 시 사라진다)
  if (process.env.NEXT_PHASE === "phase-production-build") return drizzle(sqlite, { schema });
  // 작업 큐를 돌리는 프로세스(pipeline_pid)가 아직 살아 있으면 정리하지 않는다.
  // (개발 서버는 라우트 모듈을 별도 작업자 프로세스에서도 불러 이 함수가 여러 번 돈다)
  sqlite.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
  const row = sqlite.prepare("SELECT v FROM meta WHERE k='pipeline_pid'").get() as { v: string } | undefined;
  const pid = Number(row?.v ?? 0);
  if (pid && (pid === process.pid || isAlive(pid))) return drizzle(sqlite, { schema });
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

function isAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** 작업 큐를 실제로 돌리는 프로세스를 기록한다 (재시작 정리 판단용) */
export function markPipelineOwner() {
  const sqlite = (db as unknown as { $client: Database.Database }).$client;
  sqlite.prepare("INSERT INTO meta (k, v) VALUES ('pipeline_pid', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(String(process.pid));
}
