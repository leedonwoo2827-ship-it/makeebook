import { bad } from "@/lib/api";
import { HOSTED, createSession, createUser, findUserByEmail, sessionCookie } from "@/lib/auth";
import { clientIp, tooMany } from "@/lib/ratelimit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!HOSTED) return bad("로컬 모드에서는 가입이 필요 없습니다", 404);
  if (process.env.SIGNUP === "closed") return bad("지금은 가입을 받지 않습니다", 403);
  if (tooMany(`signup:${clientIp(req)}`, 5, 60 * 60_000)) return bad("잠시 뒤 다시 시도하세요", 429);
  const b = (await req.json().catch(() => ({}))) as { email?: string; password?: string; name?: string; agree?: boolean };
  const email = String(b.email ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return bad("이메일 형식을 확인하세요");
  if (password.length < 8 || password.length > 200) return bad("비밀번호는 8자 이상으로 정하세요");
  if (!b.agree) return bad("이용약관과 개인정보 처리방침에 동의해야 합니다");
  if (findUserByEmail(email)) return bad("이미 가입된 이메일입니다", 409);
  const user = createUser(email, password, String(b.name ?? ""));
  return Response.json(
    { ok: true, user: { email: user.email, isAdmin: user.isAdmin === 1 } },
    { headers: { "Set-Cookie": sessionCookie(createSession(user.id)) } },
  );
}
