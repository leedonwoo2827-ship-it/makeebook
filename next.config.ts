import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 네이티브 모듈과 브라우저 자동화는 번들링하지 않고 Node에서 직접 로드한다
  serverExternalPackages: ["better-sqlite3", "playwright", "playwright-core", "pdfjs-dist", "mammoth", "linkedom", "turndown"],
  // 개발 서버와 별도로 빌드할 때(예: 호스팅 모드 시험) 출력 폴더를 바꿀 수 있게
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Docker 이미지용 최소 실행 파일
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
};

export default nextConfig;
