/**
 * OpenAI 호환 API 어댑터 (호스팅 모드 전용).
 * DeepSeek·Qwen(DashScope)·GLM(Zhipu)·Kimi(Moonshot) 등 중국 모델 API는 대부분 OpenAI 형식을 지원한다.
 *   LLM_BASE_URL  예) https://api.deepseek.com/v1 · https://dashscope-intl.aliyuncs.com/compatible-mode/v1
 *   LLM_API_KEY
 *   LLM_MODEL     예) deepseek-chat · qwen-plus · glm-4-flash · moonshot-v1-8k
 *   LLM_PRICE_IN / LLM_PRICE_OUT  (선택) 100만 토큰당 USD — 원가 기록용
 */
import { LlmError, type GenOptions, type GenResult, type LlmProvider } from "./types";

export class OpenAiCompatProvider implements LlmProvider {
  id = "openai" as const;
  label = "API (OpenAI 호환)";

  private cfg() {
    return {
      base: (process.env.LLM_BASE_URL ?? "https://api.deepseek.com/v1").replace(/\/+$/, ""),
      key: process.env.LLM_API_KEY ?? "",
      model: process.env.LLM_MODEL ?? "deepseek-chat",
      priceIn: Number(process.env.LLM_PRICE_IN ?? 0),
      priceOut: Number(process.env.LLM_PRICE_OUT ?? 0),
    };
  }

  async generateJson<T>(opts: GenOptions): Promise<GenResult<T>> {
    const c = this.cfg();
    if (!c.key) throw new LlmError("LLM_API_KEY가 설정되지 않았습니다");
    const started = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 300_000);
    try {
      const res = await fetch(`${c.base}/chat/completions`, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.key}` },
        body: JSON.stringify({
          model: c.model,
          temperature: 0.7,
          // json_object는 대부분의 호환 API가 지원한다 (json_schema는 일부만 지원)
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: opts.system },
            {
              role: "user",
              content: `${opts.prompt}\n\n# 출력 형식\n아래 JSON Schema를 따르는 JSON 객체 하나만 출력한다. 설명이나 코드 블록 없이 JSON만.\n${JSON.stringify(opts.schema)}`,
            },
          ],
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        error?: { message?: string };
        model?: string;
      } | null;
      if (!res.ok || !body) throw new LlmError(`API 오류 (${res.status})`, body?.error?.message ?? "");
      const text = body.choices?.[0]?.message?.content ?? "";
      const json = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
      const inputTokens = body.usage?.prompt_tokens;
      const outputTokens = body.usage?.completion_tokens;
      const costUsd = c.priceIn || c.priceOut ? ((inputTokens ?? 0) * c.priceIn + (outputTokens ?? 0) * c.priceOut) / 1e6 : undefined;
      return { json, usage: { inputTokens, outputTokens, costUsd }, model: body.model ?? c.model, durationMs: Date.now() - started };
    } catch (e) {
      if (e instanceof LlmError) throw e;
      throw new LlmError("API 호출 실패", String((e as Error).message ?? e));
    } finally {
      clearTimeout(timer);
    }
  }

  async status() {
    const c = this.cfg();
    return c.key ? { ok: true, detail: `${c.model} @ ${new URL(c.base).host}` } : { ok: false, detail: "LLM_API_KEY 미설정" };
  }
}
