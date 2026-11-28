/**
 * 책 구조: 총 쪽수 · 권 수 · 장(화) 수 · 절 수.
 * 브라우저와 서버가 함께 쓴다 (DB를 불러오지 않는다).
 */

export type Preset = "short" | "single" | "serial" | "custom";
export type UnitName = "장" | "화";

export interface Structure {
  preset: Preset;
  /** 목표 총 쪽수 (1쪽 ≈ charsPerPage자) */
  targetPages: number;
  /** 권 수 */
  volumes: number;
  /** 책 전체 장(화) 수 */
  units: number;
  unitName: UnitName;
  /** 장(화)마다 절 수. 0 = 장을 한 번에 쓴다 */
  sectionsPerUnit: number;
  charsPerPage: number;
  /** 연재: 화를 하나 쓸 때마다 다음 전개를 작가가 고른다 */
  branching: boolean;
  /** 장(화)마다 넣을 그림 수 (0 = 그림 없음). Codex 로그인으로 그린다 */
  images: number;
  /** 그림 화풍 (모든 그림에 붙는다) */
  imageStyle: string;
}

export const IMAGE_STYLES = [
  { id: "flat", label: "플랫 일러스트", prompt: "Clean flat vector illustration, navy and warm gold palette, soft off-white background, friendly modern office style" },
  { id: "diagram", label: "도식·인포그래픽", prompt: "Minimal infographic-style diagram illustration using simple shapes, icons and arrows, navy and warm gold palette, white background" },
  { id: "watercolor", label: "수채화", prompt: "Soft watercolor illustration, gentle warm colors, paper texture, calm storybook mood" },
  { id: "line", label: "펜 선화", prompt: "Simple black ink line drawing with light gray wash, clean editorial book illustration" },
  { id: "photo", label: "사진 느낌", prompt: "Natural realistic photograph style, soft daylight, shallow depth of field, neutral tones" },
] as const;

export const CHARS_PER_PAGE = 1000;
/** AI 한 번에 쓰기 알맞은 분량 (자) */
export const CHARS_PER_CALL = 5000;

export const PRESETS: Record<Preset, { label: string; hint: string; example: string; make: () => Structure }> = {
  short: {
    label: "짧은 책",
    hint: "전자책 한 권, 장을 한 번에 쓰기",
    example: "8장 · 장당 4쪽 · 약 30쪽",
    make: () => ({ preset: "short", targetPages: 32, volumes: 1, units: 8, unitName: "장", sectionsPerUnit: 0, charsPerPage: CHARS_PER_PAGE, branching: false, images: 0, imageStyle: IMAGE_STYLES[0].prompt }),
  },
  single: {
    label: "단행본",
    hint: "한 권, 장마다 절 단위로 쓰기",
    example: "300쪽 · 17장 · 장당 약 18쪽",
    make: () => withSections({ preset: "single", targetPages: 300, volumes: 1, units: 17, unitName: "장", sectionsPerUnit: 0, charsPerPage: CHARS_PER_PAGE, branching: false, images: 0, imageStyle: IMAGE_STYLES[0].prompt }),
  },
  serial: {
    label: "연재 · 여러 권",
    hint: "화 단위로 이어 쓰고, 화마다 다음 전개를 고르기",
    example: "1,000쪽 · 5권 · 50화 · 화당 20쪽",
    make: () => withSections({ preset: "serial", targetPages: 1000, volumes: 5, units: 50, unitName: "화", sectionsPerUnit: 0, charsPerPage: CHARS_PER_PAGE, branching: true, images: 0, imageStyle: IMAGE_STYLES[2].prompt }),
  },
  custom: {
    label: "직접 정하기",
    hint: "쪽수·권·장·절을 모두 직접",
    example: "숫자를 자유롭게",
    make: () => withSections({ preset: "custom", targetPages: 200, volumes: 1, units: 10, unitName: "장", sectionsPerUnit: 0, charsPerPage: CHARS_PER_PAGE, branching: false, images: 0, imageStyle: IMAGE_STYLES[0].prompt }),
  },
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(n) || 0)));

/** 장 분량에 맞는 절 수를 정한다 (절 하나 ≈ 5,000자) */
export function suggestSections(s: Pick<Structure, "targetPages" | "units" | "charsPerPage">) {
  const perUnit = (s.targetPages * s.charsPerPage) / Math.max(1, s.units);
  return clamp(Math.ceil(perUnit / CHARS_PER_CALL), 1, 10);
}

export function withSections(s: Structure): Structure {
  return { ...s, sectionsPerUnit: suggestSections(s) };
}

export const LIMITS = { units: 120, pages: 3000, volumes: 20, sections: 10 };

/** 사용자 입력을 안전한 값으로 */
export function sanitizeStructure(v: unknown): Structure {
  const o = (v ?? {}) as Partial<Structure>;
  const preset: Preset = o.preset && PRESETS[o.preset] ? o.preset : "single";
  const base = PRESETS[preset].make();
  const volumes = clamp(o.volumes ?? base.volumes, 1, LIMITS.volumes);
  const units = clamp(o.units ?? base.units, Math.max(2, volumes), LIMITS.units);
  const s: Structure = {
    preset,
    targetPages: clamp(o.targetPages ?? base.targetPages, 10, LIMITS.pages),
    volumes,
    units,
    unitName: o.unitName === "화" ? "화" : "장",
    sectionsPerUnit: clamp(o.sectionsPerUnit ?? base.sectionsPerUnit, 0, LIMITS.sections),
    charsPerPage: clamp(o.charsPerPage ?? CHARS_PER_PAGE, 500, 2000),
    branching: preset === "short" ? false : !!o.branching,
    images: clamp(o.images ?? 0, 0, 3),
    imageStyle: typeof o.imageStyle === "string" && o.imageStyle.trim() ? o.imageStyle.trim().slice(0, 400) : base.imageStyle,
  };
  if (preset === "short") s.sectionsPerUnit = 0;
  return s;
}

type LegacyBook = { structureJson?: string | null; chapterCount: number; chapterLength: string; sectionCount: number };

const LEGACY_CHARS: Record<string, number> = { short: 2000, medium: 4000, long: 6000 };

/** 책의 구조. 예전 책(structureJson 없음)은 장 수·절 수·분량에서 만든다 */
export function bookStructure(b: LegacyBook): Structure {
  if (b.structureJson) {
    try {
      return sanitizeStructure(JSON.parse(b.structureJson));
    } catch {
      /* 아래로 */
    }
  }
  const per = (LEGACY_CHARS[b.chapterLength] ?? 2000) * (b.sectionCount || 1);
  return {
    preset: b.sectionCount > 0 ? "single" : "short",
    targetPages: Math.max(10, Math.round((b.chapterCount * per) / CHARS_PER_PAGE)),
    volumes: 1,
    units: b.chapterCount,
    unitName: "장",
    sectionsPerUnit: b.sectionCount,
    charsPerPage: CHARS_PER_PAGE,
    branching: false,
    images: 0,
    imageStyle: IMAGE_STYLES[0].prompt,
  };
}

/** 장(화)·절 한 개의 목표 분량 */
export function sizing(s: Structure) {
  const total = s.targetPages * s.charsPerPage;
  const perUnit = Math.round(total / Math.max(1, s.units));
  const perSection = s.sectionsPerUnit > 0 ? Math.round(perUnit / s.sectionsPerUnit) : perUnit;
  const unitsPerVolume = Math.ceil(s.units / Math.max(1, s.volumes));
  return {
    totalChars: total,
    perUnit,
    perSection,
    unitPages: perUnit / s.charsPerPage,
    unitsPerVolume,
    calls: s.units * Math.max(1, s.sectionsPerUnit),
  };
}

/** "3,600~4,400자" 처럼 프롬프트에 넣을 분량 범위 */
export function charRange(n: number) {
  const r = (x: number) => (Math.round(x / 100) * 100).toLocaleString("ko-KR");
  return `${r(n * 0.9)}~${r(n * 1.1)}자`;
}

/** n번째(0부터) 장이 몇 권인지 */
export function volumeOf(s: Structure, idx: number) {
  return Math.min(s.volumes, Math.floor(idx / sizing(s).unitsPerVolume) + 1);
}

/** 예전 열(chapterCount·sectionCount·chapterLength)도 맞춰 둔다 */
export function legacyFields(s: Structure, unitsNow = s.units) {
  const per = sizing(s).perSection;
  return {
    chapterCount: unitsNow,
    sectionCount: s.sectionsPerUnit,
    chapterLength: per < 3000 ? "short" : per < 5000 ? "medium" : "long",
  };
}

export function describe(s: Structure) {
  const z = sizing(s);
  const parts = [`총 ${s.targetPages.toLocaleString()}쪽`];
  if (s.volumes > 1) parts.push(`${s.volumes}권`);
  parts.push(`${s.units}${s.unitName}`);
  parts.push(`${s.unitName}당 약 ${fmtPages(z.unitPages)}쪽`);
  if (s.sectionsPerUnit) parts.push(`${s.unitName}마다 ${s.sectionsPerUnit}절`);
  return parts.join(" · ");
}

export function fmtPages(p: number) {
  return p >= 10 ? String(Math.round(p)) : String(Math.round(p * 10) / 10);
}

export interface VolumePlan {
  title: string;
  arc: string;
}

export function parseVolumes(json: string | null | undefined): VolumePlan[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export interface BranchOption {
  title: string;
  plan: string;
}
export interface Branch {
  options: BranchOption[];
  chosen: number | null;
}

export function parseBranch(json: string | null | undefined): Branch | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json);
    return v && Array.isArray(v.options) ? v : null;
  } catch {
    return null;
  }
}

/** 원고 단계 */
export const STAGES = ["", "proof", "shape", "copyedit", "locked"] as const;
export type Stage = (typeof STAGES)[number];
export const stageAtLeast = (cur: string, want: Stage) => STAGES.indexOf((cur || "") as Stage) >= STAGES.indexOf(want);
