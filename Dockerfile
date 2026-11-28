# makeebook 호스팅 버전 (APP_MODE=hosted) — Hostinger KVM 등 리눅스 VPS용
# 빌드: docker compose build   실행: docker compose up -d

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# better-sqlite3 소스 빌드가 필요할 때를 대비
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    APP_MODE=hosted \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    MAKEEBOOK_DATA_DIR=/app/data \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    JAVA_BIN=/usr/bin/java

# Java(EPUBCheck) · 한중일 대체 글꼴(한자 등 본문 글꼴에 없는 글자용) · 압축 도구
RUN apt-get update && apt-get install -y --no-install-recommends \
      openjdk-17-jre-headless fonts-noto-cjk ca-certificates curl unzip tini \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/package.json /app/package-lock.json /app/next.config.mjs ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public

# 표지·PDF 조판·PDF 가져오기용 Chromium (+ 필요한 시스템 라이브러리)
RUN npx playwright install --with-deps chromium && rm -rf /var/lib/apt/lists/*

# EPUBCheck (Apple Books 제출 기준 검증기)
ARG EPUBCHECK_VERSION=5.4.0
RUN mkdir -p /app/tools && cd /app/tools \
    && curl -fsSL -o epubcheck.zip "https://github.com/w3c/epubcheck/releases/download/v${EPUBCHECK_VERSION}/epubcheck-${EPUBCHECK_VERSION}.zip" \
    && unzip -q epubcheck.zip && mv "epubcheck-${EPUBCHECK_VERSION}" epubcheck && rm epubcheck.zip

RUN mkdir -p /app/data && chown -R node:node /app/data /app/.next
USER node
VOLUME ["/app/data"]
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["npx", "next", "start", "-p", "3000", "-H", "0.0.0.0"]
