import { HOSTED } from "@/lib/auth";
import { getProvider, PROVIDER_MODELS } from "@/lib/llm";
import { codexImageStatus } from "@/lib/image/codex";

export const runtime = "nodejs";

export async function GET() {
  if (HOSTED) {
    // 호스팅: 구독 CLI 대신 서버의 API 키(소개글 보조용)만
    const api = await getProvider("openai").status();
    return Response.json({ providers: [{ id: "openai", label: "AI API (소개글 보조)", ...api, models: PROVIDER_MODELS.openai }] });
  }
  const [claude, codex] = await Promise.all([getProvider("claude").status(), getProvider("codex").status()]);
  return Response.json({
    providers: [
      { id: "claude", label: "Claude (구독)", ...claude, models: PROVIDER_MODELS.claude },
      { id: "codex", label: "Codex (구독)", ...codex, models: PROVIDER_MODELS.codex },
    ],
    image: codexImageStatus(),
  });
}
