import { chromium, type Browser } from "playwright";

const g = globalThis as unknown as { __makeebookBrowser?: Promise<Browser> };

/** 표지·PDF 렌더링용 Chromium을 하나만 띄워 재사용한다 */
export function getBrowser(): Promise<Browser> {
  if (!g.__makeebookBrowser) {
    g.__makeebookBrowser = chromium.launch().then((b) => {
      b.on("disconnected", () => (g.__makeebookBrowser = undefined));
      return b;
    });
  }
  return g.__makeebookBrowser;
}
