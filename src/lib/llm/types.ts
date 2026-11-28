export type ProviderId = "claude" | "codex" | "openai";

export interface GenOptions {
  /** 시스템 지시문 (작가 역할, 문체 규칙 등) */
  system: string;
  /** 사용자 프롬프트 */
  prompt: string;
  /** 구조화 출력 JSON Schema (모든 속성 required, additionalProperties:false 로 작성) */
  schema: Record<string, unknown>;
  model?: string;
  timeoutMs?: number;
}

export interface GenUsage {
  inputTokens?: number;
  outputTokens?: number;
  /** API로 같은 작업을 했을 때의 환산 비용(USD). Claude CLI만 제공 */
  costUsd?: number;
}

export interface GenResult<T> {
  json: T;
  usage: GenUsage;
  model: string;
  durationMs: number;
}

/**
 * LLM 호출 어댑터.
 * 1단계: 로컬 CLI(구독 OAuth) — ClaudeCliProvider / CodexCliProvider
 * 2단계: 호스팅 — AnthropicApiProvider (API 키, 사용량 과금)로 교체
 */
export interface LlmProvider {
  id: ProviderId;
  label: string;
  generateJson<T>(opts: GenOptions): Promise<GenResult<T>>;
  status(): Promise<{ ok: boolean; detail: string }>;
}

export class LlmError extends Error {
  constructor(message: string, public readonly detail?: string) {
    super(message);
  }
}
