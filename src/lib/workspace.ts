/**
 * 워크스페이스: 책마다 사람이 열어 볼 수 있는 폴더를 만든다 (git 제외).
 *
 *   workspace/<제목>__<id>/
 *     00-설정집.md · 00-목차.md · 01-장제목.md … · assets/ · book.html(뷰어) · 내보내기/
 *
 * 원본은 DB다. 이 폴더는 DB가 바뀔 때마다 다시 쓰는 거울이지만,
 * 사람이 손으로 고친 md는 덮어쓰지 않고 00-동기화-알림.md에 적는다.
 * 고친 md는 집필 탭의 "워크스페이스에서 다시 읽기"로 DB에 넣는다.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Book, Chapter } from "./db/schema";
import { getBook, getChapters } from "./books";
import { mdToXhtml, escapeXml } from "./export/markdown";
import { DEMO, ROOT, bookDir } from "./paths";
import { bookStructure, parseVolumes } from "./structure";
import { planToMd } from "./outlineMd";
import { parseSections } from "./sections";

export const WORKSPACE_ROOT = process.env.MAKEEBOOK_WORKSPACE_DIR ?? path.join(ROOT, "workspace");
const ENABLED = process.env.APP_MODE !== "hosted" && !DEMO && process.env.NEXT_PHASE !== "phase-production-build";

const safe = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50) || "제목없음";
const sha = (s: string | Buffer) => crypto.createHash("sha1").update(s).digest("hex");

/** 장 하나 = md 파일 하나 ("01-제목.md", 맨 위 # 제목, 필요하면 part·volume·role 머리글) */
export function chapterFiles(book: Book, chs: Chapter[]) {
  const s = bookStructure(book);
  const pad = chs.length >= 100 ? 3 : 2;
  return chs.map((c) => {
    const meta = [c.part ? `part: ${c.part}` : "", s.volumes > 1 ? `volume: ${c.volume}` : "", c.role !== "body" ? `role: ${c.role}` : ""].filter(Boolean);
    const head = meta.length ? `---\n${meta.join("\n")}\n---\n` : "";
    return { name: `${String(c.idx + 1).padStart(pad, "0")}-${safe(c.title)}.md`, content: `${head}# ${c.title}\n\n${c.contentMd}\n` };
  });
}

export function usedAssets(chs: Chapter[]) {
  const used = new Set<string>();
  for (const c of chs) for (const m of c.contentMd.matchAll(/\]\(assets\/([^)\s]+)\)/g)) used.add(decodeURIComponent(m[1]));
  return used;
}

/** 책 폴더 (제목이 바뀌면 폴더 이름도 바꾼다) */
export function workspaceDir(book: Pick<Book, "id" | "title" | "topic">) {
  const want = path.join(WORKSPACE_ROOT, `${safe(book.title || book.topic)}__${book.id}`);
  if (fs.existsSync(WORKSPACE_ROOT) && !fs.existsSync(want)) {
    const old = fs.readdirSync(WORKSPACE_ROOT).find((n) => n.endsWith(`__${book.id}`));
    if (old) {
      try {
        fs.renameSync(path.join(WORKSPACE_ROOT, old), want);
      } catch {
        return path.join(WORKSPACE_ROOT, old); // 폴더가 열려 있어 못 바꾸면 그대로 쓴다
      }
    }
  }
  return want;
}

type SyncState = Record<string, string>; // 파일 이름 → 마지막으로 앱이 쓴 내용의 해시

function readState(dir: string): SyncState {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, ".sync.json"), "utf8"));
  } catch {
    return {};
  }
}

const ROOT_README = `# makeebook 워크스페이스

책마다 폴더가 하나씩 있습니다. 앱이 원고(DB)를 바꿀 때마다 자동으로 다시 씁니다.

- \`01-장제목.md\` … 장(화)마다 md 파일 하나
- \`00-설정집.md\`, \`00-목차.md\` 뿌리
- \`assets/\` 그림
- \`book.html\` 모든 장을 모은 뷰어 (브라우저로 열기)
- \`내보내기/\` EPUB·PDF·표지 등 마지막으로 내보낸 파일

md를 직접 고쳤으면 앱의 집필 탭에서 **워크스페이스에서 다시 읽기**를 누르세요.
고친 파일은 앱이 덮어쓰지 않습니다(00-동기화-알림.md에 적어 둡니다).

이 폴더는 git에 올리지 않습니다.
`;

/** force: 손으로 고친 파일도 덮어쓴다 (방금 그 파일들을 DB로 넣은 뒤) */
export function syncWorkspace(bookId: string, opts: { force?: boolean } = {}): string | null {
  if (!ENABLED) return null;
  const book = getBook(bookId);
  if (!book) return null;
  const chs = getChapters(bookId);
  fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
  const rootReadme = path.join(WORKSPACE_ROOT, "README.md");
  if (!fs.existsSync(rootReadme)) fs.writeFileSync(rootReadme, ROOT_README);
  const dir = workspaceDir(book);
  fs.mkdirSync(dir, { recursive: true });
  const state = opts.force ? {} : readState(dir);
  const next: SyncState = {};
  const conflicts: string[] = [];

  const write = (name: string, content: string) => {
    const f = path.join(dir, name);
    const h = sha(content);
    if (fs.existsSync(f)) {
      const cur = sha(fs.readFileSync(f));
      if (cur === h) {
        next[name] = h;
        return;
      }
      // 앱이 쓴 뒤에 사람이 고쳤으면 덮어쓰지 않는다
      if (state[name] && cur !== state[name]) {
        conflicts.push(name);
        next[name] = state[name];
        return;
      }
    }
    fs.writeFileSync(f, content);
    next[name] = h;
  };

  const plan = planInput(book, chs);
  write("00-설정집.md", planToMd({ ...plan, only: "bible" }));
  write("00-목차.md", planToMd({ ...plan, only: "toc" }));
  const files = chapterFiles(book, chs);
  for (const f of files) write(f.name, f.content);

  // 없어진 장 파일 정리 (앱이 쓴 그대로일 때만)
  const keep = new Set(files.map((f) => f.name));
  for (const n of fs.readdirSync(dir)) {
    if (!/^\d{2,3}-.+\.md$/.test(n) || keep.has(n) || n.startsWith("00-")) continue;
    const f = path.join(dir, n);
    if (state[n] && sha(fs.readFileSync(f)) === state[n]) fs.rmSync(f);
    else if (state[n]) conflicts.push(`${n} (목차에서 빠졌지만 고친 흔적이 있어 남겨 둠)`);
  }

  // 그림
  const src = path.join(bookDir(bookId), "assets");
  const used = usedAssets(chs);
  if (used.size) {
    const adir = path.join(dir, "assets");
    fs.mkdirSync(adir, { recursive: true });
    for (const name of used) {
      const from = path.resolve(src, name);
      const to = path.join(adir, name);
      if (path.dirname(from) === path.resolve(src) && fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to);
    }
  }

  write("book.html", viewerHtml(book, chs));

  const note = path.join(dir, "00-동기화-알림.md");
  if (conflicts.length)
    fs.writeFileSync(
      note,
      `# 동기화 알림\n\n아래 파일은 손으로 고친 흔적이 있어 앱이 덮어쓰지 않았습니다. 앱의 집필 탭에서 "워크스페이스에서 다시 읽기"로 넣거나, 파일을 지우면 다시 만들어집니다.\n\n${conflicts.map((c) => `- ${c}`).join("\n")}\n`,
    );
  else if (fs.existsSync(note)) fs.rmSync(note);
  fs.writeFileSync(path.join(dir, ".sync.json"), JSON.stringify(next, null, 1));
  return dir;
}

/** 구성안 md(planToMd)에 넣을 값 */
export function planInput(book: Book, chs: Chapter[]) {
  const st = bookStructure(book);
  return {
    title: book.title,
    subtitle: book.subtitle,
    bible: book.bibleMd,
    volumes: parseVolumes(book.volumesJson),
    volumeCount: st.volumes,
    unitName: st.unitName,
    chapters: chs.map((c) => ({ title: c.title, summary: c.summary, volume: c.volume, sections: parseSections(c.sectionsJson).map((x) => ({ title: x.title, plan: x.plan })) })),
  };
}

/** 워크스페이스의 00-설정집.md + 00-목차.md를 구성안 md 하나로 */
export function readWorkspacePlan(bookId: string): string | null {
  const book = getBook(bookId);
  if (!book) return null;
  const dir = workspaceDir(book);
  const rd = (n: string) => (fs.existsSync(path.join(dir, n)) ? fs.readFileSync(path.join(dir, n), "utf8") : "");
  const bible = rd("00-설정집.md");
  const toc = rd("00-목차.md");
  if (!bible && !toc) return null;
  // 목차 파일의 머리(# 제목·부제)는 설정집 파일 것과 겹치므로 목차 표시부터만 붙인다
  const at = toc.indexOf("=== 목차 ===");
  return `${bible || toc.slice(0, Math.max(0, at))}
${at >= 0 ? toc.slice(at) : ""}`;
}

/** 원고가 바뀌면 잠시 뒤 한 번에 동기화한다 (절 단위로 쓰는 중에도 가볍게) */
const g = globalThis as unknown as { __makeebookWs?: Map<string, NodeJS.Timeout> };
const timers: Map<string, NodeJS.Timeout> = (g.__makeebookWs ??= new Map());

export function scheduleWorkspace(bookId: string, ms = 2500) {
  if (!ENABLED) return;
  const t = timers.get(bookId);
  if (t) clearTimeout(t);
  const nt = setTimeout(() => {
    timers.delete(bookId);
    try {
      syncWorkspace(bookId);
    } catch (e) {
      console.error("[workspace]", bookId, e);
    }
  }, ms);
  nt.unref?.();
  timers.set(bookId, nt);
}

/** 내보낸 파일을 워크스페이스/내보내기에 복사 */
export function copyExports(bookId: string, outDir: string, names: string[]) {
  if (!ENABLED) return;
  const book = getBook(bookId);
  if (!book) return;
  const dir = path.join(workspaceDir(book), "내보내기");
  fs.mkdirSync(dir, { recursive: true });
  for (const n of names) {
    const f = path.join(outDir, n);
    if (fs.existsSync(f)) fs.copyFileSync(f, path.join(dir, n));
  }
}

/** 워크스페이스의 장 md 파일들을 읽는다 (다시 넣기용) */
export function readWorkspaceChapters(bookId: string): { name: string; data: Buffer }[] {
  const book = getBook(bookId);
  if (!book) return [];
  const dir = workspaceDir(book);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => /^\d{2,3}-.+\.md$/.test(n) && !n.startsWith("00-"))
    .sort()
    .map((n) => ({ name: n, data: fs.readFileSync(path.join(dir, n)) }));
}

// ── 뷰어 (book.html) ─────────────────────────────────
function viewerHtml(book: Book, chs: Chapter[]) {
  const s = bookStructure(book);
  const u = s.unitName;
  const title = escapeXml(book.title || book.topic);
  const toc = chs
    .map((c) => `<li><a href="#c${c.idx + 1}"><span>${c.idx + 1}${u}</span> ${escapeXml(c.title)}</a></li>`)
    .join("\n");
  const body = chs
    .map(
      (c) => `<section class="chapter" id="c${c.idx + 1}">
<p class="no">${s.volumes > 1 ? `${c.volume}권 · ` : ""}${c.idx + 1}${u}</p>
<h1>${escapeXml(c.title)}</h1>
${c.contentMd.trim() ? mdToXhtml(c.contentMd) : `<p class="empty">아직 본문이 없습니다.</p>`}
</section>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
:root{--ink:#1b2430;--muted:#6b7280;--line:#e5e7eb;--accent:#1e3a5f;--bg:#f7f8fa}
*{box-sizing:border-box}body{margin:0;font-family:"Pretendard","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:var(--ink);background:#fff;line-height:1.85}
nav{position:fixed;inset:0 auto 0 0;width:280px;overflow:auto;border-right:1px solid var(--line);background:var(--bg);padding:24px 18px}
nav h2{font-size:17px;margin:0 0 4px}nav p{color:var(--muted);font-size:13px;margin:0 0 16px}
nav ol{list-style:none;margin:0;padding:0}nav a{display:block;padding:6px 8px;border-radius:6px;color:var(--ink);text-decoration:none;font-size:14px}nav a:hover{background:#e9eef5}nav a span{color:var(--accent);font-weight:700;margin-right:4px}
main{margin-left:280px;padding:40px 48px;max-width:860px}
.chapter{padding-bottom:48px;margin-bottom:48px;border-bottom:1px solid var(--line)}
.chapter .no{color:var(--accent);font-weight:800;letter-spacing:.1em;font-size:13px;margin:0}
h1{font-size:28px;margin:4px 0 24px}h2{font-size:21px;margin:36px 0 12px;padding-bottom:6px;border-bottom:1px solid var(--line)}h3{font-size:17px;margin:24px 0 8px}
img{max-width:100%}table{border-collapse:collapse;margin:16px 0}th,td{border:1px solid var(--line);padding:6px 10px}th{background:var(--bg)}
blockquote{margin:16px 0;padding:8px 16px;border-left:4px solid var(--line);color:#374151}
.box{border:1px solid var(--line);border-radius:10px;padding:12px 16px;margin:16px 0;background:var(--bg)}.box-title{font-weight:800;color:var(--accent)}
.empty{color:var(--muted)}
@media (max-width:860px){nav{position:static;width:auto;border-right:0;border-bottom:1px solid var(--line)}main{margin-left:0;padding:24px 18px}}
@media print{nav{display:none}main{margin:0}}
</style></head>
<body>
<nav><h2>${title}</h2>${book.subtitle ? `<p>${escapeXml(book.subtitle)}</p>` : "<p></p>"}<ol>
${toc}
</ol></nav>
<main>
${body}
</main>
</body></html>
`;
}
