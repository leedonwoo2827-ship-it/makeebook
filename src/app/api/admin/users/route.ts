import { eq } from "drizzle-orm";
import { bad } from "@/lib/api";
import { HOSTED, currentUser } from "@/lib/auth";
import { db, schema } from "@/lib/db";

export const runtime = "nodejs";

async function admin(req: Request) {
  if (!HOSTED) return null;
  const u = await currentUser(req);
  return u?.isAdmin === 1 ? u : null;
}

/** 회원 목록 (관리자) */
export async function GET(req: Request) {
  if (!(await admin(req))) return bad("권한이 없습니다", 403);
  const users = db.select().from(schema.users).all();
  const books = db.select().from(schema.books).all();
  return Response.json({
    users: users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      credits: u.credits,
      isAdmin: u.isAdmin === 1,
      createdAt: u.createdAt,
      books: books.filter((b) => b.ownerId === u.id).length,
      unlocked: books.filter((b) => b.ownerId === u.id && b.unlocked === 1).length,
    })),
  });
}

/** 이용권 지급·회수 (관리자). 결제 연동 전까지 수동으로 지급한다. */
export async function PATCH(req: Request) {
  if (!(await admin(req))) return bad("권한이 없습니다", 403);
  const b = (await req.json().catch(() => ({}))) as { userId?: string; add?: number };
  const add = Math.round(Number(b.add) || 0);
  const user = db.select().from(schema.users).where(eq(schema.users.id, String(b.userId ?? ""))).get();
  if (!user || !add) return bad("요청을 확인하세요");
  db.update(schema.users).set({ credits: Math.max(0, user.credits + add) }).where(eq(schema.users.id, user.id)).run();
  return Response.json({ ok: true });
}
