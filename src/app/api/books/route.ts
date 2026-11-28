import { bad } from "@/lib/api";
import { bookStats, createBook, getChapters, listBooks } from "@/lib/books";
import { queueOutline } from "@/lib/pipeline";
import { BOOK_TYPES, CHAPTER_LENGTHS, type BookType } from "@/lib/prompts";

export const runtime = "nodejs";

export async function GET() {
  const books = listBooks().map((b) => {
    const chs = getChapters(b.id);
    return {
      ...b,
      done: chs.filter((c) => c.status === "done").length,
      total: chs.length,
      stats: bookStats(b.id),
    };
  });
  return Response.json({ books });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return bad("요청 형식이 잘못되었습니다");
  const type = body.type as BookType;
  if (!BOOK_TYPES[type]) return bad("책 유형을 선택하세요");
  const topic = String(body.topic ?? "").trim();
  if (topic.length < 2) return bad("주제를 입력하세요");
  const sectionCount = Math.min(10, Math.max(0, Math.round(Number(body.sectionCount) || 0)));
  const chapterCount = Math.min(sectionCount ? 40 : 20, Math.max(2, Number(body.chapterCount) || 4));
  const chapterLength = CHAPTER_LENGTHS[body.chapterLength] ? body.chapterLength : "short";
  const provider = body.provider === "codex" ? "codex" : "claude";
  const book = createBook({
    type,
    topic,
    audience: String(body.audience ?? "").trim(),
    tone: String(body.tone ?? "").trim(),
    notes: String(body.notes ?? "").trim(),
    chapterCount,
    chapterLength,
    sectionCount,
    provider,
    model: String(body.model ?? (provider === "claude" ? "sonnet" : "")),
    author: String(body.author ?? "").trim(),
    publisher: String(body.publisher ?? "").trim(),
    coverTemplate: BOOK_TYPES[type].coverTemplate,
  });
  queueOutline(book.id);
  return Response.json({ id: book.id });
}
