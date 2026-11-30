import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ROOT = process.cwd();
/** 샘플(보기 전용) 사이트: DEMO_MODE=1 이거나 Vercel에 올렸을 때. 고치기·AI·내보내기를 막고 demo/ 샘플 책을 보여 준다 */
export const DEMO = process.env.DEMO_MODE === "1" || process.env.VERCEL === "1";
/** 샘플 사이트는 쓰기 가능한 임시 폴더에 샘플 책을 깐다 (Vercel은 /tmp만 쓸 수 있다) */
export const DATA_DIR = process.env.MAKEEBOOK_DATA_DIR ?? (DEMO ? path.join(os.tmpdir(), "makeebook-demo") : path.join(ROOT, "data"));
export const TOOLS_DIR = path.join(ROOT, "tools");

export function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function bookDir(bookId: string) {
  return ensureDir(path.join(DATA_DIR, "books", bookId));
}

export function bookOutDir(bookId: string) {
  return ensureDir(path.join(bookDir(bookId), "out"));
}

/** CLI를 실행할 빈 작업 폴더. 프로젝트의 CLAUDE.md 등이 섞여 들어가지 않게 한다. */
export function llmCwd() {
  return ensureDir(path.join(DATA_DIR, ".llm-cwd"));
}

export function nodeModule(...parts: string[]) {
  return path.join(ROOT, "node_modules", ...parts);
}

export function fileUrl(p: string) {
  return "file:///" + p.replace(/\\/g, "/").replace(/^\/+/, "");
}
