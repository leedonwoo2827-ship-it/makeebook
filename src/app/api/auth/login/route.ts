import { bad } from "@/lib/api";
import { HOSTED, createSession, findUserByEmail, sessionCookie, verifyPassword } from "@/lib/auth";
import { clientIp, tooMany } from "@/lib/ratelimit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!HOSTED) return bad("로컬 모드에서는 로그인이 필요 없습니다", 404);
  const b = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = String(b.email ?? "").trim().toLowerCase();
  if (tooMany(`login:${clientIp(req)}`, 20, 15 * 60_000) || tooMany(`login:${email}`, 10, 15 * 60_000)) {
    return bad("시도가 너무 많습니다. 15분 뒤 다시 시도하세요", 429);
  }
  const user = findUserByEmail(email);
  if (!user || !verifyPassword(String(b.password ?? ""), user.passwordHash)) return bad("이메일 또는 비밀번호가 맞지 않습니다", 401);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(createSession(user.id)) } });
}
