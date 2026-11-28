import { Marked } from "marked";

// breaks: 한 줄 바꿈도 줄바꿈으로 (보기 ①②③④, 동화·시 행갈이 보존)
const marked = new Marked({ gfm: true, breaks: true });

const NAMED: Record<string, string> = {
  nbsp: "&#160;", middot: "&#183;", hellip: "&#8230;", mdash: "&#8212;", ndash: "&#8211;",
  lsquo: "&#8216;", rsquo: "&#8217;", ldquo: "&#8220;", rdquo: "&#8221;", copy: "&#169;", times: "&#215;",
};

export function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Markdown → EPUB 3에서 유효한 XHTML 조각.
 * - void 태그 self-close, HTML 명명 엔티티 → 숫자 엔티티
 * - 폐기된 align 속성 → style, 원시 HTML/스크립트 제거
 */
export function mdToXhtml(md: string): string {
  // 원고에 섞인 원시 HTML 태그는 텍스트로 취급한다
  const safe = md.replace(/<(?=[a-zA-Z/!])/g, "&lt;");
  let html = marked.parse(safe, { async: false }) as string;
  html = html
    .replace(/<(br|hr|img|input|col|wbr)([^>]*?)\s*\/?>/g, "<$1$2/>")
    .replace(/\salign="(left|right|center)"/g, ' style="text-align:$1"')
    .replace(/<input[^>]*\/>/g, "")
    .replace(/&([a-z]+);/g, (m, name: string) => (["amp", "lt", "gt", "quot", "apos"].includes(name) ? m : NAMED[name] ?? ""));
  return html.trim();
}
