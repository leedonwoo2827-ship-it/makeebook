import { NextResponse, type NextRequest } from "next/server";

/**
 * 회사 네트워크 공유(lan-run.bat, LAN_MODE=1)일 때만 동작한다.
 * - LAN_PASSWORD가 있으면 브라우저 기본 인증으로 비밀번호를 묻는다
 * - 이 PC가 아닌 곳에서 온 요청은 AI 집필·책 삭제를 막는다 (구독 계정은 개인용이고, 남의 PC에서 지우지 않게)
 */
const AI_ROUTES: [string, RegExp][] = [
  ["POST", /^\/api\/books\/?$/],
  ["POST", /^\/api\/books\/[^/]+\/(generate|outline|metadata|bible|volumes|review|workspace|figures)\/?$/],
  ["POST", /^\/api\/books\/[^/]+\/chapters\/[^/]+(\/branch)?\/?$/],
  ["DELETE", /^\/api\/books\/[^/]+\/?$/],
];

export function isLocalHost(host: string | null) {
  const h = (host ?? "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

export function middleware(req: NextRequest) {
  // 샘플 사이트(Vercel): 둘러보기만. 바꾸는 요청은 모두 막는다
  if ((process.env.DEMO_MODE === "1" || process.env.VERCEL === "1") && req.nextUrl.pathname.startsWith("/api/") && !["GET", "HEAD"].includes(req.method)) {
    return NextResponse.json({ error: "샘플 사이트에서는 둘러보기만 할 수 있습니다. 직접 써 보려면 GitHub에서 받아 설치하세요." }, { status: 403 });
  }
  if (process.env.LAN_MODE !== "1") return NextResponse.next();

  const pw = process.env.LAN_PASSWORD;
  const local = isLocalHost(req.headers.get("host"));
  if (pw && !local) {
    const auth = req.headers.get("authorization") ?? "";
    const ok = auth.startsWith("Basic ") && atob(auth.slice(6)).split(":").slice(1).join(":") === pw;
    if (!ok) {
      return new NextResponse("비밀번호가 필요합니다", {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="makeebook", charset="UTF-8"' },
      });
    }
  }

  if (!local && AI_ROUTES.some(([m, re]) => m === req.method && re.test(req.nextUrl.pathname))) {
    return NextResponse.json({ error: "AI 집필과 책 삭제는 makeebook을 켠 PC에서만 할 수 있습니다." }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
