import { ClaudeCliProvider } from "./claude-cli";
import { CodexCliProvider } from "./codex-cli";
import type { LlmProvider, ProviderId } from "./types";

const providers: Record<ProviderId, LlmProvider> = {
  claude: new ClaudeCliProvider(),
  codex: new CodexCliProvider(),
};

export function getProvider(id: string): LlmProvider {
  return providers[(id as ProviderId) in providers ? (id as ProviderId) : "claude"];
}

export const PROVIDER_MODELS: Record<ProviderId, { value: string; label: string }[]> = {
  claude: [
    { value: "sonnet", label: "Sonnet (균형, 기본)" },
    { value: "opus", label: "Opus (최고 품질, 사용량 많이 씀)" },
    { value: "haiku", label: "Haiku (가벼움 — 실측상 Sonnet보다 크게 싸지 않음)" },
  ],
  codex: [{ value: "", label: "Codex 기본 모델" }],
};

export * from "./types";
