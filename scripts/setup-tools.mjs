// tools/ 폴더에 포터블 JRE(Temurin 21)와 W3C EPUBCheck를 내려받는다. 시스템 설정은 바꾸지 않는다.
// 사용: npm run setup:tools
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const TOOLS = path.join(process.cwd(), "tools");
fs.mkdirSync(TOOLS, { recursive: true });

const platform = { win32: "windows", darwin: "mac", linux: "linux" }[process.platform];
const arch = { x64: "x64", arm64: "aarch64" }[process.arch];

async function download(url, dest) {
  console.log(`내려받는 중: ${url}`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

function extract(archive, dir) {
  // Windows 10+ 와 macOS/Linux 모두 tar로 zip·tar.gz를 풀 수 있다
  execFileSync("tar", ["-xf", archive, "-C", dir], { stdio: "inherit" });
  fs.rmSync(archive);
}

const hasJava = fs.readdirSync(TOOLS).some((d) => /^(jre|jdk)/i.test(d));
if (hasJava) {
  console.log("✓ JRE가 이미 있습니다");
} else {
  const ext = platform === "windows" ? "zip" : "tar.gz";
  const file = path.join(TOOLS, `jre.${ext}`);
  await download(`https://api.adoptium.net/v3/binary/latest/21/ga/${platform}/${arch}/jre/hotspot/normal/eclipse`, file);
  extract(file, TOOLS);
  console.log("✓ JRE 설치 완료");
}

if (fs.existsSync(path.join(TOOLS, "epubcheck", "epubcheck.jar"))) {
  console.log("✓ EPUBCheck가 이미 있습니다");
} else {
  const rel = await (await fetch("https://api.github.com/repos/w3c/epubcheck/releases/latest")).json();
  const ver = String(rel.tag_name).replace(/^v/, "");
  const file = path.join(TOOLS, "epubcheck.zip");
  await download(`https://github.com/w3c/epubcheck/releases/download/v${ver}/epubcheck-${ver}.zip`, file);
  extract(file, TOOLS);
  const dir = fs.readdirSync(TOOLS).find((d) => d.startsWith("epubcheck-"));
  if (dir) fs.renameSync(path.join(TOOLS, dir), path.join(TOOLS, "epubcheck"));
  console.log(`✓ EPUBCheck ${ver} 설치 완료`);
}
