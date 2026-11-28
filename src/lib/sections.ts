/** 브라우저에서도 쓰는 절 계획 파서 (books.ts는 DB를 불러오므로 화면에서 import 하지 않는다) */
export interface SectionView {
  title: string;
  plan: string;
  status?: "pending" | "done" | "error";
}

export function parseSections(json: string | null | undefined): SectionView[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
