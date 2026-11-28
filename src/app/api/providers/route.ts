import { getProvider, PROVIDER_MODELS } from "@/lib/llm";

export const runtime = "nodejs";

export async function GET() {
  const [claude, codex] = await Promise.all([getProvider("claude").status(), getProvider("codex").status()]);
  return Response.json({
    providers: [
      { id: "claude", label: "Claude (구독)", ...claude, models: PROVIDER_MODELS.claude },
      { id: "codex", label: "Codex (구독)", ...codex, models: PROVIDER_MODELS.codex },
    ],
  });
}
