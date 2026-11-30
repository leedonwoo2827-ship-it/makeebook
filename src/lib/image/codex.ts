/**
 * 그림 엔진 — Codex 로그인(ChatGPT 구독)으로 그림을 만든다. API 키 없음.
 *
 * backplate-studio/imgstudio/services/codex_image.py 를 옮겨 왔다.
 *   ~/.codex/auth.json 의 토큰으로 https://chatgpt.com/backend-api/codex/responses 에
 *   image_generation 툴을 붙여 보내고, SSE 응답에서 그림(base64)을 꺼낸다.
 *
 * ⚠ Codex CLI가 쓰는 내부(비공식) 창구다. OpenAI가 바꾸면 갑자기 안 될 수 있다.
 * ⚠ 로컬 전용. 호스팅 모드에서는 쓰지 않는다 (토큰이 이 PC 사용자의 것).
 */
import { exec } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BACKEND = "https://chatgpt.com/backend-api/codex/responses";
const OAUTH_TOKEN_URL = "https://auth.openai.com/oauth/token";
const OAUTH_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann"; // Codex CLI 공개 client id
const FALLBACK_VERSION = "0.130.0";
const CODEX_DIR = path.join(os.homedir(), ".codex");
const AUTH_PATH = process.env.CODEX_AUTH_PATH ?? path.join(CODEX_DIR, "auth.json");

export class ImageError extends Error {
  constructor(
    message: string,
    public status?: number,
    public auth = false,
  ) {
    super(message);
  }
}

type Auth = { tokens?: { access_token?: string; refresh_token?: string; id_token?: string; account_id?: string }; last_refresh?: string };

function loadAuth(): Auth {
  try {
    const v = JSON.parse(fs.readFileSync(AUTH_PATH, "utf8"));
    return v && typeof v === "object" ? v : {};
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new ImageError("Codex 로그인이 없습니다. 터미널에서 `codex login`을 하세요.", 401, true);
    throw new ImageError(`Codex 로그인 정보를 읽지 못했습니다: ${(e as Error).message}`);
  }
}

/** 그림을 그릴 수 있는 상태인지 (토큰 파일이 있는지) */
export function codexImageStatus(): { ok: boolean; detail: string } {
  if (process.env.APP_MODE === "hosted") return { ok: false, detail: "호스팅에서는 쓰지 않습니다" };
  if (process.env.DEMO_MODE === "1" || process.env.VERCEL === "1") return { ok: false, detail: "샘플 사이트에서는 그리지 않습니다" };
  try {
    const a = loadAuth();
    return a.tokens?.access_token ? { ok: true, detail: "Codex 로그인으로 그림 생성" } : { ok: false, detail: "codex login 필요" };
  } catch (e) {
    return { ok: false, detail: (e as Error).message };
  }
}

/** Codex CLI가 지금 쓰는 모델 (~/.codex/config.toml). 모델 이름을 박아 두면 계정이 그 모델을 잃는 날 전부 실패한다 */
function cliModel(): string | null {
  try {
    const t = fs.readFileSync(path.join(CODEX_DIR, "config.toml"), "utf8");
    return /^\s*model\s*=\s*"([^"]+)"/m.exec(t)?.[1] ?? null;
  } catch {
    return null;
  }
}

let versionCache: string | null = null;
/** 새 모델은 낮은 버전 헤더를 거절하므로 설치된 CLI 버전을 보낸다 */
async function cliVersion(): Promise<string> {
  if (versionCache) return versionCache;
  const parse = (v: string) => (/^\d+\.\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null);
  const ge = (a: string, b: string) => {
    const x = parse(a)!;
    const y = parse(b)!;
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return true;
  };
  let v = FALLBACK_VERSION;
  const cli = await new Promise<string>((res) =>
    exec("codex --version", { timeout: 15_000 }, (err, out) => res(err ? "" : /(\d+\.\d+\.\d+)/.exec(out)?.[1] ?? "")),
  );
  if (cli && parse(cli) && ge(cli, v)) v = cli;
  try {
    const latest = JSON.parse(fs.readFileSync(path.join(CODEX_DIR, "version.json"), "utf8")).latest_version;
    if (typeof latest === "string" && parse(latest) && ge(latest, v)) v = latest;
  } catch {
    /* 없으면 그대로 */
  }
  versionCache = v;
  return v;
}

async function refresh(auth: Auth): Promise<string> {
  const rt = auth.tokens?.refresh_token;
  if (!rt) throw new ImageError("Codex 로그인이 끊겼습니다. `codex login`을 다시 하세요.", 401, true);
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: OAUTH_CLIENT_ID, grant_type: "refresh_token", refresh_token: rt, scope: "openid profile email" }),
  });
  if (!res.ok) {
    // 세션이 죽으면 400/401/403 — 로그인 문제로 올려 첫 장에서 전체를 세운다
    if ([400, 401, 403].includes(res.status)) throw new ImageError(`Codex 로그인이 끊겼습니다(토큰 갱신 HTTP ${res.status}). \`codex login\`을 다시 하세요.`, res.status, true);
    throw new ImageError(`토큰 갱신 실패: HTTP ${res.status}`, res.status);
  }
  const j = (await res.json()) as Record<string, string>;
  const tokens = { ...(auth.tokens ?? {}) };
  for (const k of ["access_token", "refresh_token", "id_token"] as const) if (typeof j[k] === "string") tokens[k] = j[k];
  const next = { ...auth, tokens, last_refresh: new Date().toISOString().replace(/\.\d+Z$/, "Z") };
  try {
    const tmp = `${AUTH_PATH}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, AUTH_PATH);
  } catch {
    /* 저장 못 해도 이번 요청은 새 토큰으로 */
  }
  return tokens.access_token!;
}

function payload(prompt: string, size: string, model: string, format: "png" | "jpeg") {
  let text = `Use the image_generation tool to render the following. Request: ${prompt}. Output format: ${format}.`;
  if (size !== "auto") text += ` Size: ${size}.`;
  text += " Do not include explanatory text — produce only the image.";
  return {
    model,
    stream: true,
    instructions: "You are an image generation assistant.",
    input: [{ type: "message", role: "user", content: [{ type: "input_text", text }] }],
    // 배경을 불투명으로 못박는다 (auto면 가끔 투명으로 비워 어두운 화면에서 묻힌다)
    tools: [{ type: "image_generation", output_format: format, background: "opaque", ...(size !== "auto" ? { size } : {}) }],
    tool_choice: "auto",
    parallel_tool_calls: false,
    store: false,
    // reasoning 블록은 넣지 않는다 (일부 모델이 이미지 툴 complexity로 넘겨 거절)
    text: { verbosity: "low" },
  };
}

async function post(token: string, accountId: string | undefined, body: object, timeoutMs: number): Promise<Buffer> {
  const version = await cliVersion();
  const sid = crypto.randomUUID();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(BACKEND, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        Accept: "text/event-stream",
        version,
        session_id: sid,
        "x-client-request-id": sid,
        "User-Agent": `codex_cli_rs/${version} (Windows 11; x64) makeebook`,
        originator: "codex_cli_rs",
        ...(accountId ? { "chatgpt-account-id": accountId } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) {
      const t = await res.text().catch(() => "");
      throw new ImageError(`HTTP ${res.status}: ${t.slice(0, 300)}`, res.status, res.status === 401);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let data: string[] = [];
    let image: string | null = null;
    let fail = "";
    const seen = new Set<string>();
    const handle = (raw: string) => {
      if (raw === "[DONE]") return;
      let evt: Record<string, unknown>;
      try {
        evt = JSON.parse(raw);
      } catch {
        return;
      }
      const t = String(evt.type ?? "?");
      seen.add(t);
      if (t === "error" || t === "response.failed") {
        const r = evt.response as { error?: { message?: string; code?: string } } | undefined;
        const e = evt.error as { message?: string } | undefined;
        fail = String(e?.message ?? r?.error?.message ?? r?.error?.code ?? evt.message ?? "");
      }
      if (t === "response.output_item.done") {
        const item = evt.item as { type?: string; result?: string } | undefined;
        if (item?.type === "image_generation_call" && typeof item.result === "string") image = item.result;
      }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).replace(/\r$/, "");
        buf = buf.slice(nl + 1);
        if (line === "") {
          if (data.length) handle(data.join("\n"));
          data = [];
        } else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
    }
    if (data.length) handle(data.join("\n"));
    if (!image) throw new ImageError(fail ? `그림 생성 실패: ${fail}` : `그림이 오지 않았습니다 (events: ${[...seen].join(", ") || "없음"})`);
    return Buffer.from(image, "base64");
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new ImageError("그림 생성이 너무 오래 걸려 멈췄습니다. 다시 시도하세요.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 그림 한 장을 만든다 (png).
 * size: "1536x1024"(가로 3:2) 등. 가로·세로 16의 배수, 비율 1:3~3:1. 실제 해상도는 백엔드가 다시 잡는다.
 */
export async function generateImage(prompt: string, opts: { size?: string; timeoutMs?: number; format?: "png" | "jpeg" } = {}): Promise<Buffer> {
  if (process.env.APP_MODE === "hosted") throw new ImageError("호스팅에서는 그림 생성을 쓰지 않습니다");
  const size = opts.size ?? "1536x1024";
  const timeoutMs = opts.timeoutMs ?? 300_000;
  const model = process.env.CODEX_IMAGE_MODEL || cliModel() || "gpt-5.5";
  let auth = loadAuth();
  let token = auth.tokens?.access_token;
  if (!token) throw new ImageError("Codex 로그인이 없습니다. `codex login`을 하세요.", 401, true);
  const body = payload(prompt, size, model, opts.format ?? "png");
  try {
    return await post(token, auth.tokens?.account_id, body, timeoutMs);
  } catch (e) {
    if (e instanceof ImageError && e.status === 401) {
      // 토큰 만료 → 한 번 갱신하고 다시
      token = await refresh(auth);
      auth = loadAuth();
      return await post(token, auth.tokens?.account_id, body, timeoutMs);
    }
    throw e;
  }
}

/** 사용량 한도 오류인지 */
export function isImageLimit(msg: string) {
  return /(usage limit|rate.?limit|too many requests|\b429\b|quota|limit reached)/i.test(msg);
}
