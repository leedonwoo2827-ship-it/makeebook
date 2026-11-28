import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
}

/** 하위 프로세스를 셸 없이 실행하고 stdin으로 입력을 넘긴다 (인자에 사용자 문자열이 들어가지 않게). */
export function run(
  cmd: string,
  args: string[],
  opts: { input?: string; cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (d) => (stdout += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (stderr += d));
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          child.kill();
          reject(new Error(`시간 초과 (${Math.round(opts.timeoutMs! / 1000)}초)`));
        }, opts.timeoutMs)
      : null;
    child.on("error", (e) => {
      if (timer) clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code, stdout, stderr, durationMs: Date.now() - started });
    });
    if (opts.input !== undefined) child.stdin.end(opts.input, "utf8");
    else child.stdin.end();
  });
}

/**
 * npm 전역 설치된 CLI의 실제 실행 파일을 찾는다.
 * Windows의 .cmd 래퍼는 셸 없이 실행할 수 없으므로 내부 바이너리/스크립트를 직접 호출한다.
 */
export function resolveCli(name: "claude" | "codex"): { cmd: string; prefix: string[] } {
  const envBin = process.env[name === "claude" ? "CLAUDE_BIN" : "CODEX_BIN"];
  if (envBin) return { cmd: envBin, prefix: [] };
  if (process.platform === "win32") {
    // 빌드 시 파일 추적(nft)이 사용자 폴더 전체를 훑지 않도록 경로를 런타임에만 계산한다
    const envKey = ["APP", "DATA"].join("");
    const appData = process.env[envKey] ?? [os.homedir(), "AppData", "Roaming"].join(path.sep);
    const npmRoot = [appData, "npm", "node_modules"].join(path.sep);
    if (name === "claude") {
      const exe = path.join(npmRoot, "@anthropic-ai", "claude-code", "bin", "claude.exe");
      if (fs.existsSync(exe)) return { cmd: exe, prefix: [] };
    } else {
      const js = path.join(npmRoot, "@openai", "codex", "bin", "codex.js");
      if (fs.existsSync(js)) return { cmd: process.execPath, prefix: [js] };
    }
  }
  return { cmd: name, prefix: [] };
}

/** 구독(OAuth)으로 동작하도록 API 키 환경변수를 제거한 env */
export function subscriptionEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.OPENAI_API_KEY;
  return env;
}
