import fs from "node:fs";
import path from "node:path";
import { getBook } from "@/lib/books";
import { PACKAGE_NAME } from "@/lib/export";
import { DATA_DIR } from "@/lib/paths";

export const runtime = "nodejs";

const FILES: Record<string, { type: string; ext: string; suffix?: string }> = {
  "book.epub": { type: "application/epub+zip", ext: "epub" },
  "ebook.pdf": { type: "application/pdf", ext: "pdf", suffix: "_전자책" },
  "print-interior.pdf": { type: "application/pdf", ext: "pdf", suffix: "_인쇄본문" },
  "print-cover.pdf": { type: "application/pdf", ext: "pdf", suffix: "_인쇄표지" },
  "answers.pdf": { type: "application/pdf", ext: "pdf", suffix: "_정답및해설" },
  "mockup-3d.png": { type: "image/png", ext: "png", suffix: "_목업" },
  "cover.jpg": { type: "image/jpeg", ext: "jpg" },
  "metadata.txt": { type: "text/plain; charset=utf-8", ext: "txt" },
  "epubcheck-report.txt": { type: "text/plain; charset=utf-8", ext: "txt" },
  [PACKAGE_NAME]: { type: "application/zip", ext: "zip" },
};

export async function GET(req: Request, ctx: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await ctx.params;
  const book = getBook(id);
  const spec = FILES[name];
  const file = path.join(DATA_DIR, "books", id, "out", name);
  if (!book || !spec || !fs.existsSync(file)) return new Response("Not found", { status: 404 });
  const inline = new URL(req.url).searchParams.has("inline");
  const base = (book.title || "makeebook").replace(/[\\/:*?"<>|]/g, "").trim() || "makeebook";
  const suffix = spec.suffix ?? (name === PACKAGE_NAME ? "_스토어패키지" : name === "cover.jpg" ? "_표지" : name.startsWith("metadata") ? "_등록정보" : name.startsWith("epubcheck") ? "_EPUBCheck" : "");
  const download = `${base}${suffix}.${spec.ext}`;
  return new Response(fs.readFileSync(file), {
    headers: {
      "Content-Type": spec.type,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="download.${spec.ext}"; filename*=UTF-8''${encodeURIComponent(download)}`,
      "Cache-Control": "no-store",
    },
  });
}
