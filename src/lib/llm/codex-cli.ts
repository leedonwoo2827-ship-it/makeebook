import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { llmCwd } from "../paths";
import { resolveCli, run, subscriptionEnv } from "./spawn";
import { LlmError, type GenOptions, type GenResult, type LlmProvider } from "./types";

/**
 * Codex CLI(`codex exec`)를 호출한다. 로그인된 ChatGPT 구독으로 동작한다.
 * 읽기 전용 샌드박스 + 임시 세션 + 출력 스키마로 순수 생성만 시킨다.
 */
export class CodexCliProvider implements LlmProvider {
  id = "codex" as const;
  label = "Codex (구독)";

  async generateJson<T>(opts: GenOptions): Promise<GenResult<T>> {
    const { cmd, prefix } = resolveCli("codex");
    const cwd = llmCwd();
    const tag = nanoid(8);
    const schemaFile = path.join(cwd, `schema-${tag}.json`);
    const outFile = path.join(cwd, `out-${tag}.txt`);
    fs.writeFileSync(schemaFile, JSON.stringify(opts.schema));
    const args = [
      ...prefix,
      "exec",
      "--skip-git-repo-check",
      "--sandbox", "read-only",
      "--ephemeral",
      "--color", "never",
      "--json",
      "--output-schema", schemaFile,
      "-o", outFile,
    ];
    if (opts.model) args.push("--model", opts.model);
    // codex exec에는 시스템 프롬프트 옵션이 없으므로 앞에 붙인다
    const input = `# 지시문\n${opts.system}\n\n# 요청\n${opts.prompt}`;
    try {
      const res = await run(cmd, args, {
        input,
        cwd,
        timeoutMs: opts.timeoutMs ?? 15 * 60_000,
        env: subscriptionEnv(),
      });
      if (res.code !== 0 || !fs.existsSync(outFile)) {
        const errLine = res.stdout.split("\n").reverse().find((l) => l.includes('"error"')) ?? res.stderr;
        throw new LlmError(`Codex CLI 오류 (exit ${res.code})`, errLine.slice(0, 2000));
      }
      const text = fs.readFileSync(outFile, "utf8").trim();
      let json: T;
      try {
        json = JSON.parse(text) as T;
      } catch {
        throw new LlmError("Codex 응답을 JSON으로 해석하지 못했습니다", text.slice(0, 2000));
      }
      let inputTokens: number | undefined;
      let outputTokens: number | undefined;
      for (const line of res.stdout.split("\n")) {
        if (!line.includes('"turn.completed"')) continue;
        try {
          const ev = JSON.parse(line) as { usage?: { input_tokens?: number; output_tokens?: number; reasoning_output_tokens?: number } };
          inputTokens = (inputTokens ?? 0) + (ev.usage?.input_tokens ?? 0);
          outputTokens = (outputTokens ?? 0) + (ev.usage?.output_tokens ?? 0);
        } catch {
          /* 무시 */
        }
      }
      return { json, usage: { inputTokens, outputTokens }, model: opts.model || "codex-default", durationMs: res.durationMs };
    } finally {
      fs.rmSync(schemaFile, { force: true });
      fs.rmSync(outFile, { force: true });
    }
  }

  async status() {
    try {
      const { cmd, prefix } = resolveCli("codex");
      const r = await run(cmd, [...prefix, "login", "status"], { timeoutMs: 20_000 });
      const text = (r.stdout + r.stderr).trim();
      return { ok: r.code === 0 && /logged in/i.test(text), detail: text.split("\n").pop() ?? text };
    } catch (e) {
      return { ok: false, detail: `Codex CLI를 찾을 수 없습니다: ${(e as Error).message}` };
    }
  }
}
