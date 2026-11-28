import { sql } from "drizzle-orm";
import { bad, bookPayload } from "@/lib/api";
import { HOSTED, currentUser } from "@/lib/auth";
import { getBook, updateBook } from "@/lib/books";
import { db, schema } from "@/lib/db";
import { guardBook } from "@/lib/guard";

export const runtime = "nodejs";

/** 이용권 1장을 써서 이 책의 다운로드를 연다 (호스팅) */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = (await ctx.params).id;
  const deny = await guardBook(req, id);
  if (deny) return deny;
  if (!HOSTED || getBook(id)!.unlocked === 1) return Response.json(bookPayload(id));
  const u = await currentUser(req);
  if (!u) return bad("로그인이 필요합니다", 401);
  if (u.isAdmin !== 1) {
    // 남은 이용권이 있을 때만 차감 (동시 요청에도 음수가 되지 않게 조건부 UPDATE)
    const r = db
      .update(schema.users)
      .set({ credits: sql`${schema.users.credits} - 1` })
      .where(sql`${schema.users.id} = ${u.id} AND ${schema.users.credits} > 0`)
      .run();
    if (r.changes === 0) return bad("이용권이 없습니다. 이용권을 충전한 뒤 다시 시도하세요.", 402);
  }
  updateBook(id, { unlocked: 1 });
  return Response.json(bookPayload(id));
}
