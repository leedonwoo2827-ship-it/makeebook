/** 브라우저에서도 쓰는 절 계획 파서 (books.ts는 DB를 불러오므로 화면에서 import 하지 않는다) */
export interface SectionView {
  title: string;
  plan: string;
  md?: string;
  recap?: string;
  status?: "pending" | "done" | "error";
}

export function parseSections(json: string | null | undefined): SectionView[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map((s) => ({ ...s, title: String(s?.title ?? ""), plan: String(s?.plan ?? "") })) : [];
  } catch {
    return [];
  }
}

/** 절들을 장 본문으로 합친다 (## 절제목 + 본문) */
export function assembleSections(secs: SectionView[]) {
  return secs
    .filter((s) => s.md)
    .map((s) => `## ${s.title}\n\n${s.md}`)
    .join("\n\n");
}

/** 장 본문을 ## 제목으로 나눈다. 첫 ## 앞의 글은 head로 */
export function splitByH2(md: string): { head: string; parts: { title: string; md: string }[] } {
  const lines = md.split("\n");
  const parts: { title: string; md: string[] }[] = [];
  const head: string[] = [];
  let fence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) parts.push({ title: m[1].trim(), md: [] });
    else if (parts.length) parts[parts.length - 1].md.push(line);
    else head.push(line);
  }
  return { head: head.join("\n").trim(), parts: parts.map((p) => ({ title: p.title, md: p.md.join("\n").trim() })) };
}

/**
 * 장 본문을 직접 고치거나 파일로 바꿨을 때 절 데이터도 맞춘다.
 * ## 제목 수가 절 계획과 같으면 순서대로, 아니면 ## 제목대로 절을 새로 만든다.
 * 절 계획이 없던 장(짧은 책)은 그대로 둔다.
 */
export function syncSectionsFromMd(md: string, secs: SectionView[]): SectionView[] {
  if (!secs.length) return secs;
  const { head, parts } = splitByH2(md);
  if (!parts.length) return secs.map((s, i) => (i === 0 ? { ...s, md: md.trim(), status: md.trim() ? "done" : "pending" } : { ...s, md: "", status: "pending" }));
  if (head) parts[0] = { ...parts[0], md: `${head}\n\n${parts[0].md}`.trim() };
  return parts.map((p, i) => ({
    title: p.title,
    plan: secs[i]?.plan ?? "",
    md: p.md,
    recap: secs[i]?.title === p.title ? secs[i]?.recap : undefined,
    status: p.md ? "done" : "pending",
  }));
}
