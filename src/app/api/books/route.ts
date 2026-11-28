import { bad } from "@/lib/api";
import { HOSTED, currentOwnerId, currentUser } from "@/lib/auth";
import { bookStats, createBook, getChapters, listBooks } from "@/lib/books";
import { queueOutline } from "@/lib/pipeline";
import { BOOK_TYPES, type BookType } from "@/lib/prompts";
import { legacyFields, sanitizeStructure, sizing } from "@/lib/structure";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const owner = await currentOwnerId(req);
  if (owner === null) return bad("로그인이 필요합니다", 401);
  const me = HOSTED ? await currentUser(req) : null;
  const books = listBooks()
    .filter((b) => !HOSTED || me?.isAdmin === 1 || b.ownerId === owner)
    .map((b) => {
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
  if (HOSTED) return bad("이 서비스에서는 AI 집필을 제공하지 않습니다. 원고 가져오기를 이용하세요.", 403);
  const body = await req.json().catch(() => null);
  if (!body) return bad("요청 형식이 잘못되었습니다");
  const type = body.type as BookType;
  if (!BOOK_TYPES[type]) return bad("책 유형을 선택하세요");
  const topic = String(body.topic ?? "").trim();
  if (topic.length < 2) return bad("주제를 입력하세요");
  const structure = sanitizeStructure(body.structure);
  // 연재는 1권 목차만 먼저 만든다
  const firstUnits = structure.preset === "serial" ? Math.min(structure.units, sizing(structure).unitsPerVolume) : structure.units;
  const legacy = legacyFields(structure, firstUnits);
  const provider = body.provider === "codex" ? "codex" : "claude";
  const book = createBook({
    type,
    topic,
    audience: String(body.audience ?? "").trim(),
    tone: String(body.tone ?? "").trim(),
    notes: String(body.notes ?? "").trim(),
    ...legacy,
    structureJson: JSON.stringify(structure),
    provider,
    model: String(body.model ?? (provider === "claude" ? "sonnet" : "")),
    author: String(body.author ?? "").trim(),
    publisher: String(body.publisher ?? "").trim(),
    coverTemplate: BOOK_TYPES[type].coverTemplate,
  });
  queueOutline(book.id, { thenWrite: body.quick === true });
  return Response.json({ id: book.id });
}
