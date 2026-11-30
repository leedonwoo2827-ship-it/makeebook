import { HOSTED, currentUser } from "@/lib/auth";
import { DEMO } from "@/lib/paths";

export const runtime = "nodejs";

function isLocalHost(host: string | null) {
  const h = (host ?? "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

/** 화면이 모드(local/hosted)와 로그인 상태를 알기 위한 정보 */
export async function GET(req: Request) {
  if (DEMO) return Response.json({ mode: "local", user: null, ai: false, metadataAi: false, signup: false, demo: true });
  if (!HOSTED) {
    // 회사 네트워크 공유 중 다른 PC에서 보면 AI 집필 버튼을 숨긴다
    const remote = process.env.LAN_MODE === "1" && !isLocalHost(req.headers.get("host"));
    return Response.json({ mode: "local", user: null, ai: !remote, metadataAi: !remote, signup: false, lan: process.env.LAN_MODE === "1", remote });
  }
  const u = await currentUser(req);
  return Response.json({
    mode: "hosted",
    ai: false,
    metadataAi: !!process.env.LLM_API_KEY,
    signup: process.env.SIGNUP !== "closed",
    user: u ? { email: u.email, name: u.name, credits: u.credits, isAdmin: u.isAdmin === 1 } : null,
  });
}
