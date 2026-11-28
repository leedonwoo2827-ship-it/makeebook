/**
 * 구성안(설정집 + 권 줄기 + 목차)을 사람이 읽고 고칠 수 있는 md로 주고받는다.
 * 브라우저·서버 공용 (DB를 불러오지 않는다).
 *
 *   # 책 제목
 *   부제: …
 *
 *   === 설정집 ===
 *   (설정집 md 그대로)
 *
 *   === 목차 ===
 *   ## 1권 · 권 제목
 *   줄기: 이 권의 큰 줄기
 *
 *   ### 1. 장 제목
 *   이 장의 계획 (여러 줄 가능)
 *   - 절 제목: 절 계획
 *
 * 장 번호가 곧 그 장이다. 번호를 바꾸지 않으면 본문·절 본문이 그대로 따라간다.
 */

export interface PlanChapter {
  no: number;
  title: string;
  summary: string;
  volume: number;
  sections: { title: string; plan: string }[];
}

export interface PlanDoc {
  title: string;
  subtitle: string;
  bible: string | null; // null = 설정집 부분이 없음 (바꾸지 않음)
  volumes: { title: string; arc: string }[];
  chapters: PlanChapter[];
  hasToc: boolean;
}

const NL = String.fromCharCode(10);
const BIBLE = "=== 설정집 ===";
const TOC = "=== 목차 ===";

export function planToMd(p: {
  title: string;
  subtitle: string;
  bible: string;
  volumes: { title: string; arc: string }[];
  volumeCount: number;
  unitName: string;
  chapters: { title: string; summary: string; volume: number; sections: { title: string; plan: string }[] }[];
  only?: "bible" | "toc";
}) {
  const head = `# ${p.title || "(제목)"}${NL}부제: ${p.subtitle}${NL}`;
  const bible = `${BIBLE}${NL}${p.bible.trim() || "(설정집을 여기에)"}${NL}`;
  const lines: string[] = [];
  p.chapters.forEach((c, i) => {
    if (p.volumeCount > 1 && (i === 0 || p.chapters[i - 1].volume !== c.volume)) {
      const v = p.volumes[c.volume - 1];
      lines.push(`## ${c.volume}권 · ${v?.title ?? ""}`.trimEnd());
      if (v?.arc) lines.push(`줄기: ${v.arc.replace(/\s*\n\s*/g, " ")}`);
      lines.push("");
    }
    lines.push(`### ${i + 1}. ${c.title}`);
    if (c.summary.trim()) lines.push(c.summary.trim());
    for (const s of c.sections) lines.push(`- ${s.title}${s.plan ? `: ${s.plan.replace(/\s*\n\s*/g, " ")}` : ""}`);
    lines.push("");
  });
  // 장이 없는 권의 줄기도 남긴다
  for (let v = 1; v <= p.volumeCount; v++) {
    if (p.volumeCount > 1 && !p.chapters.some((c) => c.volume === v) && p.volumes[v - 1]) {
      lines.push(`## ${v}권 · ${p.volumes[v - 1].title}`, `줄기: ${p.volumes[v - 1].arc}`, "");
    }
  }
  const toc = `${TOC}${NL}${lines.join(NL).trim()}${NL}`;
  if (p.only === "bible") return `${head}${NL}${bible}`;
  if (p.only === "toc") return `${head}${NL}${toc}`;
  return `${head}${NL}${bible}${NL}${toc}`;
}

export function parsePlanMd(md: string): PlanDoc {
  const text = md.replace(/\r\n?/g, NL).replace(/^﻿/, "");
  const lines = text.split(NL);
  let title = "";
  let subtitle = "";
  const bi = lines.findIndex((l) => l.trim() === BIBLE);
  const ti = lines.findIndex((l) => l.trim() === TOC);
  const headEnd = Math.min(...[bi, ti, lines.length].filter((x) => x >= 0));
  for (const l of lines.slice(0, headEnd)) {
    const t = /^#\s+(.+)$/.exec(l);
    if (t && !title) title = t[1].trim();
    const s = /^부제\s*[:：]\s*(.*)$/.exec(l.trim());
    if (s) subtitle = s[1].trim();
  }
  let bible: string | null = null;
  if (bi >= 0) bible = lines.slice(bi + 1, ti > bi ? ti : lines.length).join(NL).trim();
  if (bible === "(설정집을 여기에)") bible = "";

  const volumes: { title: string; arc: string }[] = [];
  const chapters: PlanChapter[] = [];
  if (ti >= 0) {
    let vol = 1;
    let cur: PlanChapter | null = null;
    for (const raw of lines.slice(ti + 1, bi > ti ? bi : lines.length)) {
      const l = raw.trim();
      const vm = /^##\s+(\d+)\s*권\s*(?:[·.:\-–—]\s*)?(.*)$/.exec(l);
      if (vm) {
        vol = Number(vm[1]);
        volumes[vol - 1] = { title: vm[2].trim(), arc: volumes[vol - 1]?.arc ?? "" };
        cur = null;
        continue;
      }
      const am = /^줄기\s*[:：]\s*(.*)$/.exec(l);
      if (am && !cur) {
        volumes[vol - 1] = { title: volumes[vol - 1]?.title ?? "", arc: am[1].trim() };
        continue;
      }
      const cm = /^###\s+(\d+)(?:장|화)?[.)]?\s+(.+)$/.exec(l);
      if (cm) {
        cur = { no: Number(cm[1]), title: cm[2].trim(), summary: "", volume: vol, sections: [] };
        chapters.push(cur);
        continue;
      }
      if (!cur || !l) continue;
      const sm = /^[-*]\s+(.+?)(?:\s*[:：]\s*(.*))?$/.exec(l);
      if (sm) cur.sections.push({ title: sm[1].trim(), plan: (sm[2] ?? "").trim() });
      else cur.summary = cur.summary ? `${cur.summary} ${l}` : l;
    }
  }
  for (let i = 0; i < volumes.length; i++) volumes[i] ??= { title: "", arc: "" };
  return { title, subtitle, bible, volumes, chapters, hasToc: ti >= 0 };
}
