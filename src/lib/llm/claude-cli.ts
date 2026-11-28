import { llmCwd } from "../paths";
import { resolveCli, run, subscriptionEnv } from "./spawn";
import { LlmError, type GenOptions, type GenResult, type LlmProvider } from "./types";

interface ClaudeJsonOut {
  is_error?: boolean;
  subtype?: string;
  result?: string;
  structured_output?: unknown;
  total_cost_usd?: number;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  modelUsage?: Record<string, unknown>;
  api_error_status?: unknown;
}

/**
 * Claude Code 헤드리스 모드(`claude -p`)를 호출한다. 로그인된 구독으로 동작한다.
 * 기본 시스템 프롬프트·도구·MCP·스킬·설정 파일을 모두 끄고 순수 생성만 시킨다
 * (끄지 않으면 호출마다 4만 토큰 이상의 부가 컨텍스트가 붙는다).
 */
export class ClaudeCliProvider implements LlmProvider {
  id = "claude" as const;
  label = "Claude (구독)";

  async generateJson<T>(opts: GenOptions): Promise<GenResult<T>> {
    const { cmd, prefix } = resolveCli("claude");
    const model = opts.model || "sonnet";
    const args = [
      ...prefix,
      "-p",
      "--output-format", "json",
      "--system-prompt", opts.system,
      "--tools", "",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--setting-sources", "",
      "--no-session-persistence",
      "--model", model,
      "--json-schema", JSON.stringify(opts.schema),
    ];
    const res = await run(cmd, args, {
      input: opts.prompt,
      cwd: llmCwd(),
      timeoutMs: opts.timeoutMs ?? 15 * 60_000,
      env: subscriptionEnv(),
    });
    let out: ClaudeJsonOut;
    try {
      out = JSON.parse(res.stdout.trim());
    } catch {
      throw new LlmError("Claude CLI 응답을 해석하지 못했습니다", (res.stderr || res.stdout).slice(0, 2000));
    }
    if (out.is_error || res.code !== 0) {
      throw new LlmError(`Claude CLI 오류: ${out.result ?? out.subtype ?? res.code}`, res.stderr.slice(0, 2000));
    }
    let json = out.structured_output as T | undefined;
    if (json === undefined && out.result) {
      try {
        json = JSON.parse(out.result) as T;
      } catch {
        throw new LlmError("구조화 출력이 비어 있습니다", out.result.slice(0, 2000));
      }
    }
    const u = out.usage ?? {};
    return {
      json: json as T,
      usage: {
        inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
        outputTokens: u.output_tokens,
        costUsd: out.total_cost_usd,
      },
      model: Object.keys(out.modelUsage ?? {}).filter((m) => !m.includes("haiku")).join(",") || model,
      durationMs: res.durationMs,
    };
  }

  async status() {
    try {
      const { cmd, prefix } = resolveCli("claude");
      const r = await run(cmd, [...prefix, "--version"], { timeoutMs: 20_000 });
      return r.code === 0 ? { ok: true, detail: r.stdout.trim() } : { ok: false, detail: r.stderr.trim() };
    } catch (e) {
      return { ok: false, detail: `Claude CLI를 찾을 수 없습니다: ${(e as Error).message}` };
    }
  }
}
