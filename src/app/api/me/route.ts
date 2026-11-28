import { HOSTED, currentUser } from "@/lib/auth";

export const runtime = "nodejs";

/** 화면이 모드(local/hosted)와 로그인 상태를 알기 위한 정보 */
export async function GET(req: Request) {
  if (!HOSTED) return Response.json({ mode: "local", user: null, ai: true, metadataAi: true, signup: false });
  const u = await currentUser(req);
  return Response.json({
    mode: "hosted",
    ai: false,
    metadataAi: !!process.env.LLM_API_KEY,
    signup: process.env.SIGNUP !== "closed",
    user: u ? { email: u.email, name: u.name, credits: u.credits, isAdmin: u.isAdmin === 1 } : null,
  });
}
