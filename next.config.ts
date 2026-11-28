import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 네이티브 모듈과 브라우저 자동화는 번들링하지 않고 Node에서 직접 로드한다
  serverExternalPackages: ["better-sqlite3", "playwright", "playwright-core"],
};

export default nextConfig;
