import fs from "node:fs";
import path from "node:path";
import { TOOLS_DIR } from "../paths";
import { run } from "../llm/spawn";

export interface EpubCheckResult {
  available: boolean;
  fatal: number;
  errors: number;
  warnings: number;
  messages: { severity: string; id: string; message: string; location?: string }[];
  version?: string;
  note?: string;
}

function findJava(): string | null {
  if (process.env.JAVA_BIN) return process.env.JAVA_BIN;
  if (fs.existsSync(TOOLS_DIR)) {
    for (const d of fs.readdirSync(TOOLS_DIR)) {
      if (!/^(jre|jdk)/i.test(d)) continue;
      const exe = path.join(TOOLS_DIR, d, "bin", process.platform === "win32" ? "java.exe" : "java");
      if (fs.existsSync(exe)) return exe;
    }
  }
  return null;
}

function findEpubcheckJar(): string | null {
  const jar = path.join(TOOLS_DIR, "epubcheck", "epubcheck.jar");
  return fs.existsSync(jar) ? jar : null;
}

/** W3C EPUBCheck로 검증 (애플북스는 이 검사를 통과해야 등록 가능) */
export async function epubCheck(epubPath: string): Promise<EpubCheckResult> {
  const java = findJava();
  const jar = findEpubcheckJar();
  if (!java || !jar) {
    return {
      available: false, fatal: 0, errors: 0, warnings: 0, messages: [],
      note: "EPUBCheck가 설치되지 않았습니다. `npm run setup:tools`를 실행하세요.",
    };
  }
  const jsonOut = epubPath + ".check.json";
  await run(java, ["-Dfile.encoding=UTF-8", "-jar", jar, epubPath, "--json", jsonOut], { timeoutMs: 120_000 });
  if (!fs.existsSync(jsonOut)) {
    return { available: true, fatal: 1, errors: 0, warnings: 0, messages: [], note: "EPUBCheck 실행 결과가 없습니다." };
  }
  const report = JSON.parse(fs.readFileSync(jsonOut, "utf8")) as {
    checker?: { checkerVersion?: string; nFatal?: number; nError?: number; nWarning?: number };
    messages?: { severity: string; ID: string; message: string; locations?: { path?: string; line?: number }[] }[];
  };
  fs.rmSync(jsonOut, { force: true });
  return {
    available: true,
    version: report.checker?.checkerVersion,
    fatal: report.checker?.nFatal ?? 0,
    errors: report.checker?.nError ?? 0,
    warnings: report.checker?.nWarning ?? 0,
    messages: (report.messages ?? []).slice(0, 50).map((m) => ({
      severity: m.severity,
      id: m.ID,
      message: m.message,
      location: m.locations?.[0] ? `${m.locations[0].path ?? ""}:${m.locations[0].line ?? ""}` : undefined,
    })),
  };
}
