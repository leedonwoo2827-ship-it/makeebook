/**
 * 샘플 사이트(Vercel)용 샘플 책 만들기: 로컬 DB의 책을 demo/로 내보낸다.
 *   npx tsx scripts/demo-export.mts            → 원고가 있는 모든 책
 *   npx tsx scripts/demo-export.mts id1 id2    → 고른 책만
 * demo/seed.json (책·장·제안·작업 기록) + demo/books/<id>/(assets/, figures.json)
 * 로컬 DB는 읽기만 한다. demo/는 공개 저장소에 올라가니 올려도 되는 책만 고른다.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DATA = process.env.MAKEEBOOK_DATA_DIR ?? path.join(ROOT, "data");
const OUT = path.join(ROOT, "demo");
const db = new Database(path.join(DATA, "makeebook.db"), { readonly: true, fileMustExist: true });

const want = process.argv.slice(2);
type Row = Record<string, unknown>;
const books = (db.prepare("SELECT * FROM books ORDER BY updated_at DESC").all() as Row[]).filter((b) =>
  want.length ? want.includes(String(b.id)) : (db.prepare("SELECT COUNT(*) AS n FROM chapters WHERE book_id=? AND content_md<>''").get(b.id) as { n: number }).n > 0,
);
if (!books.length) throw new Error("내보낼 책이 없습니다");
const ids = books.map((b) => String(b.id));
const q = (sql: string) => ids.flatMap((id) => db.prepare(sql).all(id) as Row[]);

const seed = {
  books: books.map((b) => ({
    ...b,
    owner_id: "",
    last_export_json: null,
    error: null,
    status: ["writing", "outlining", "paused", "error", "awaiting_choice"].includes(String(b.status)) ? "written" : b.status,
  })),
  chapters: q("SELECT * FROM chapters WHERE book_id=? ORDER BY idx").map((c) => ({ ...c, status: c.content_md ? "done" : "pending", error: null })),
  edits: q("SELECT * FROM edits WHERE book_id=?"),
  jobs: q("SELECT * FROM jobs WHERE book_id=? AND status='done'"),
};

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "books"), { recursive: true });
fs.writeFileSync(path.join(OUT, "seed.json"), JSON.stringify(seed));
let files = 0;
for (const id of ids) {
  const src = path.join(DATA, "books", id);
  const dst = path.join(OUT, "books", id);
  // 본문에 실제로 쓰인 그림만
  const used = new Set(seed.chapters.filter((c) => c.book_id === id).flatMap((c) => [...String(c.content_md).matchAll(/\]\(assets\/([^)\s]+)\)/g)].map((m) => decodeURIComponent(m[1]))));
  for (const name of used) {
    const f = path.join(src, "assets", name);
    if (!fs.existsSync(f)) continue;
    fs.mkdirSync(path.join(dst, "assets"), { recursive: true });
    fs.copyFileSync(f, path.join(dst, "assets", name));
    files++;
  }
  if (fs.existsSync(path.join(src, "figures.json"))) {
    fs.mkdirSync(dst, { recursive: true });
    fs.copyFileSync(path.join(src, "figures.json"), path.join(dst, "figures.json"));
  }
}
console.log(`샘플 책 ${books.length}권 · 장 ${seed.chapters.length}개 · 제안 ${seed.edits.length}건 · 그림 ${files}장 → demo/`);
for (const b of books) console.log(` - ${b.id} ${b.title}`);
