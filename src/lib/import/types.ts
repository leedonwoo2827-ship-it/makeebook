export type ChapterRole = "front" | "body" | "answers" | "appendix";

export interface DraftChapter {
  title: string;
  contentMd: string;
  part: string;
  role: ChapterRole;
  sourceFile: string;
}

export interface DraftAsset {
  /** assets/ 안의 파일 이름 */
  name: string;
  size: number;
}

/** 가져오기 분석 결과 (확정 전 검토용) */
export interface ImportDraft {
  id: string;
  title: string;
  subtitle: string;
  chapters: DraftChapter[];
  assets: DraftAsset[];
  warnings: string[];
  files: { name: string; kind: string; chars: number }[];
  /** 제안: 수험서처럼 보이면 exam */
  suggestedType: "practical" | "exam" | "essay" | "story";
}

/** 변환기가 그림을 저장하고 원본 묶음(zip) 안의 파일을 찾는 창구 */
export interface AssetSink {
  /** 그림을 저장하고 원고에 쓸 주소(assets/…)를 돌려준다 */
  add(data: Buffer, ext: string, hint?: string): string;
  /** zip·폴더 안의 상대 경로 파일 (md·html의 그림 참조용) */
  resolve(fromFile: string, rel: string): Buffer | undefined;
}

/** 변환기 결과: 파일 하나 → MMD 문서 하나 */
export interface ConvertedDoc {
  sourceFile: string;
  kind: string;
  md: string;
  /** PDF 책갈피처럼 원본이 장 구분을 알려주는 경우 */
  sections?: { title: string; md: string; part?: string }[];
  title?: string;
  warnings: string[];
}
