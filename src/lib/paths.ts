import fs from "node:fs";
import path from "node:path";

export const ROOT = process.cwd();
export const DATA_DIR = process.env.MAKEEBOOK_DATA_DIR ?? path.join(ROOT, "data");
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
