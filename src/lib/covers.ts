import { escapeXml } from "./export/markdown";
import { fileUrl, nodeModule } from "./paths";

export const COVER_W = 1600;
export const COVER_H = 2560;

export interface CoverInput {
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
  typeLabel: string;
  color?: string;
}

interface Template {
  label: string;
  defaultColor: string;
  render: (c: Required<CoverInput>) => string;
}

const esc = (s: string) => escapeXml(s);
const br = (s: string) => esc(s).replace(/\n/g, "<br/>");

/** 제목 길이에 맞춰 글자 크기를 줄인다 */
function titleSize(title: string, base: number) {
  const len = [...title].length;
  if (len <= 6) return base;
  if (len <= 10) return Math.round(base * 0.82);
  if (len <= 16) return Math.round(base * 0.66);
  return Math.round(base * 0.52);
}

export const COVER_TEMPLATES: Record<string, Template> = {
  classic: {
    label: "클래식 (네이비·골드)",
    defaultColor: "#1e3a5f",
    render: (c) => `
<div class="cv" style="background:${c.color};color:#f5ecd7">
  <div style="position:absolute;inset:90px;border:6px solid #c9a55c"></div>
  <div style="position:absolute;inset:118px;border:2px solid rgba(201,165,92,.6)"></div>
  <div style="position:absolute;top:330px;left:0;right:0;text-align:center;font-size:52px;letter-spacing:.3em;color:#c9a55c">${esc(c.typeLabel)}</div>
  <div class="serif" style="position:absolute;top:560px;left:200px;right:200px;text-align:center;font-weight:700;line-height:1.25;font-size:${titleSize(c.title, 210)}px">${br(c.title)}</div>
  <div style="position:absolute;top:1340px;left:50%;width:220px;margin-left:-110px;height:6px;background:#c9a55c"></div>
  <div style="position:absolute;top:1430px;left:220px;right:220px;text-align:center;font-size:66px;line-height:1.5;opacity:.92">${br(c.subtitle)}</div>
  <div style="position:absolute;bottom:330px;left:0;right:0;text-align:center;font-size:76px;font-weight:600">${esc(c.author)}</div>
  <div style="position:absolute;bottom:200px;left:0;right:0;text-align:center;font-size:46px;color:#c9a55c">${esc(c.publisher)}</div>
</div>`,
  },
  bold: {
    label: "볼드 (실용서)",
    defaultColor: "#e8573a",
    render: (c) => `
<div class="cv" style="background:#fbf8f2;color:#14213d">
  <div style="position:absolute;left:0;right:0;top:0;height:1180px;background:${c.color}"></div>
  <div style="position:absolute;right:-260px;top:620px;width:1100px;height:1100px;border-radius:50%;background:#14213d;opacity:.92"></div>
  <div style="position:absolute;top:170px;left:150px;font-size:56px;font-weight:700;color:#fff;letter-spacing:.08em">${esc(c.typeLabel)}</div>
  <div style="position:absolute;top:330px;left:150px;right:220px;font-weight:900;color:#fff;line-height:1.12;letter-spacing:-.02em;font-size:${titleSize(c.title, 230)}px">${br(c.title)}</div>
  <div style="position:absolute;top:1300px;left:150px;right:640px;font-size:70px;font-weight:600;line-height:1.45">${br(c.subtitle)}</div>
  <div style="position:absolute;bottom:260px;left:150px;font-size:80px;font-weight:800">${esc(c.author)}</div>
  <div style="position:absolute;bottom:170px;left:150px;font-size:44px;opacity:.6">${esc(c.publisher)}</div>
</div>`,
  },
  exam: {
    label: "수험서 (밴드·배지)",
    defaultColor: "#1e3a5f",
    render: (c) => `
<div class="cv" style="background:#ffffff;color:#0f2440">
  <div style="position:absolute;left:0;right:0;top:0;height:230px;background:${c.color}"></div>
  <div style="position:absolute;top:70px;left:130px;font-size:70px;font-weight:800;color:#fff;letter-spacing:.04em">${esc(c.typeLabel)}</div>
  <div style="position:absolute;top:420px;left:130px;padding:22px 54px;border-radius:999px;background:#f3ead6;color:#8a6a23;font-size:56px;font-weight:700">핵심 요약 · 확인 문제</div>
  <div style="position:absolute;top:640px;left:130px;right:130px;font-weight:900;line-height:1.15;letter-spacing:-.02em;font-size:${titleSize(c.title, 220)}px">${br(c.title)}</div>
  <div style="position:absolute;top:1420px;left:130px;right:130px;font-size:72px;line-height:1.45;color:#3b4d66">${br(c.subtitle)}</div>
  <div style="position:absolute;bottom:0;left:0;right:0;height:560px;background:#f6f8fb;border-top:10px solid #c9a55c"></div>
  <div style="position:absolute;bottom:300px;left:130px;font-size:84px;font-weight:800">${esc(c.author)}</div>
  <div style="position:absolute;bottom:200px;left:130px;font-size:46px;color:#5b6472">${esc(c.publisher)}</div>
  <div style="position:absolute;bottom:200px;right:130px;width:250px;height:250px;border-radius:50%;background:${c.color};color:#fff;display:flex;align-items:center;justify-content:center;font-size:62px;font-weight:800;text-align:center;line-height:1.15">합격<br/>노트</div>
</div>`,
  },
  essay: {
    label: "에세이 (여백)",
    defaultColor: "#7a8f6a",
    render: (c) => `
<div class="cv" style="background:#f4efe6;color:#2d2a26">
  <div style="position:absolute;top:520px;left:50%;width:760px;height:760px;margin-left:-380px;border-radius:50%;background:${c.color};opacity:.85"></div>
  <div style="position:absolute;top:260px;left:0;right:0;text-align:center;font-size:48px;letter-spacing:.4em;color:#8b8378">${esc(c.typeLabel)}</div>
  <div class="serif" style="position:absolute;top:1430px;left:180px;right:180px;text-align:center;font-weight:600;line-height:1.3;font-size:${titleSize(c.title, 190)}px">${br(c.title)}</div>
  <div class="serif" style="position:absolute;top:1960px;left:220px;right:220px;text-align:center;font-size:60px;line-height:1.5;color:#5d574f">${br(c.subtitle)}</div>
  <div class="serif" style="position:absolute;bottom:200px;left:0;right:0;text-align:center;font-size:66px">${esc(c.author)}</div>
</div>`,
  },
  story: {
    label: "동화 (파스텔)",
    defaultColor: "#ffb4a2",
    render: (c) => `
<div class="cv" style="background:linear-gradient(180deg,#bde0fe 0%,#fdf0d5 100%);color:#3d2c5c">
  <div style="position:absolute;top:1500px;left:-200px;width:1200px;height:900px;border-radius:50%;background:#b8e0a8"></div>
  <div style="position:absolute;top:1620px;right:-300px;width:1300px;height:1000px;border-radius:50%;background:#95cf86"></div>
  <div style="position:absolute;top:260px;right:220px;width:300px;height:300px;border-radius:50%;background:#ffe066"></div>
  <div style="position:absolute;top:900px;left:50%;width:520px;height:520px;margin-left:-260px;border-radius:50% 50% 46% 46%;background:${c.color}"></div>
  <div style="position:absolute;top:1060px;left:50%;margin-left:-130px;width:60px;height:60px;border-radius:50%;background:#3d2c5c"></div>
  <div style="position:absolute;top:1060px;left:50%;margin-left:70px;width:60px;height:60px;border-radius:50%;background:#3d2c5c"></div>
  <div style="position:absolute;top:300px;left:150px;right:150px;text-align:center;font-weight:900;line-height:1.2;font-size:${titleSize(c.title, 200)}px;text-shadow:0 6px 0 #fff">${br(c.title)}</div>
  <div style="position:absolute;top:2140px;left:150px;right:150px;text-align:center;font-size:62px;font-weight:700;color:#24452a">${br(c.subtitle)}</div>
  <div style="position:absolute;bottom:150px;left:0;right:0;text-align:center;font-size:70px;font-weight:800;color:#24452a">${esc(c.author)}</div>
</div>`,
  },
  minimal: {
    label: "미니멀 (흰 바탕)",
    defaultColor: "#111827",
    render: (c) => `
<div class="cv" style="background:#ffffff;color:${c.color}">
  <div style="position:absolute;top:200px;left:160px;width:140px;height:14px;background:${c.color}"></div>
  <div style="position:absolute;top:300px;left:160px;font-size:50px;letter-spacing:.12em;color:#6b7280">${esc(c.typeLabel)}</div>
  <div style="position:absolute;top:900px;left:160px;right:160px;font-weight:800;line-height:1.15;letter-spacing:-.03em;font-size:${titleSize(c.title, 230)}px">${br(c.title)}</div>
  <div style="position:absolute;top:1700px;left:160px;right:300px;font-size:68px;line-height:1.5;color:#4b5563">${br(c.subtitle)}</div>
  <div style="position:absolute;bottom:200px;left:160px;font-size:72px;font-weight:700">${esc(c.author)}</div>
  <div style="position:absolute;bottom:200px;right:160px;font-size:44px;color:#9ca3af">${esc(c.publisher)}</div>
</div>`,
  },
};

/** 표지 전체 HTML 문서 (미리보기 iframe과 JPG 캡처에 같이 쓴다) */
export function coverHtml(template: string, input: CoverInput, opts: { forFile?: boolean; height?: number } = {}) {
  const t = COVER_TEMPLATES[template] ?? COVER_TEMPLATES.classic;
  const c: Required<CoverInput> = { ...input, color: input.color || t.defaultColor };
  const H = opts.height ?? COVER_H;
  const body = H === COVER_H ? t.render(c) : scaleVertical(t.render(c), H / COVER_H);
  // 파일 캡처 시에는 로컬 폰트 파일, 브라우저 미리보기 시에는 앱이 서빙하는 폰트 경로
  const pre = opts.forFile ? fileUrl(nodeModule("pretendard", "dist", "web", "static")) : "/fonts/pretendard";
  const serif = opts.forFile ? fileUrl(nodeModule("@fontsource", "noto-serif-kr")) : "/fonts/noto-serif-kr";
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"/>
<link rel="stylesheet" href="${pre}/pretendard.css"/>
<link rel="stylesheet" href="${serif}/400.css"/><link rel="stylesheet" href="${serif}/700.css"/>
<style>
html,body{margin:0;padding:0}
.cv{position:relative;width:${COVER_W}px;height:${H}px;overflow:hidden;font-family:Pretendard,'Malgun Gothic',sans-serif;word-break:keep-all}
.serif{font-family:'Noto Serif KR',serif}
</style></head><body>${body}</body></html>`;
}

/**
 * 판형 비율이 1:1.6이 아닐 때(인쇄 판형) 세로 위치만 비율대로 줄인다.
 * 글자 크기와 원·정사각형 모양은 그대로 둔다.
 */
function scaleVertical(html: string, k: number) {
  return html.replace(/style="([^"]*)"/g, (_m, style: string) => {
    const w = /(?:^|;)\s*width:(\d+)px/.exec(style)?.[1];
    const out = style.replace(/(^|;)(\s*)(top|bottom|height):(-?\d+)px/g, (mm, pre: string, sp: string, prop: string, v: string) => {
      if (prop === "height" && w === v) return mm; // 원·정사각형 유지
      return `${pre}${sp}${prop}:${Math.round(Number(v) * k)}px`;
    });
    return `style="${out}"`;
  });
}
