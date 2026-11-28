import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const books = sqliteTable("books", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  subtitle: text("subtitle").notNull().default(""),
  author: text("author").notNull().default(""),
  publisher: text("publisher").notNull().default(""),
  type: text("type").notNull(), // practical | exam | essay | story
  topic: text("topic").notNull(),
  audience: text("audience").notNull().default(""),
  tone: text("tone").notNull().default(""),
  notes: text("notes").notNull().default(""),
  chapterCount: integer("chapter_count").notNull().default(4),
  chapterLength: text("chapter_length").notNull().default("short"), // short | medium | long
  /** 단행본 모드: 장마다 절 수 (0 = 장 단위로 한 번에 쓰기). 절 단위로 쓰면 분량이 chapterLength × 절 수 */
  sectionCount: integer("section_count").notNull().default(0),
  provider: text("provider").notNull().default("claude"), // claude | codex
  model: text("model").notNull().default(""),
  // draft → outlining → outline_ready → writing → written / error
  status: text("status").notNull().default("draft"),
  error: text("error"),
  coverTemplate: text("cover_template").notNull().default("classic"),
  coverColor: text("cover_color").notNull().default(""),
  metadataJson: text("metadata_json"),
  lastExportJson: text("last_export_json"),
  /** 조판 설정 JSON (테마·판형·인쇄 옵션·정답 배치) — src/lib/typeset/layout.ts */
  layoutJson: text("layout_json"),
  /** ai: 앱 안에서 집필 / import: 외부 원고 가져오기 */
  source: text("source").notNull().default("ai"),
  /** 호스팅: 이용권을 써서 다운로드가 열린 책이면 1 */
  unlocked: integer("unlocked").notNull().default(0),
  /** 호스팅 모드에서 책 주인 (로컬은 빈 값) */
  ownerId: text("owner_id").notNull().default(""),
  /** 책 구조 (프리셋·총 쪽수·권 수·장/화 수·절 수·방향 고르기) — src/lib/structure.ts */
  structureJson: text("structure_json").notNull().default(""),
  /** 뿌리: 기획 의도·독자·문체·인물·세계관·줄거리 흐름. 집필 프롬프트에 항상 들어간다 */
  bibleMd: text("bible_md").notNull().default(""),
  /** 권별 큰 줄기 [{title, arc}] (연재·다권) */
  volumesJson: text("volumes_json").notNull().default(""),
  /** 원고 단계: '' (기획·집필·다듬기) → proof(교정) → shape(모양 교정) → copyedit(교열) → locked(원고 확정) */
  stage: text("stage").notNull().default(""),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const chapters = sqliteTable("chapters", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  idx: integer("idx").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  contentMd: text("content_md").notNull().default(""),
  recap: text("recap").notNull().default(""),
  status: text("status").notNull().default("pending"), // pending | writing | done | error
  error: text("error"),
  /** 절 계획·진행 [{title, plan, md, recap, status}] (단행본 모드) */
  sectionsJson: text("sections_json").notNull().default(""),
  /** 부·과목 이름 (같은 값이 이어지면 한 부로 묶는다) */
  part: text("part").notNull().default(""),
  /** front | body | answers | appendix */
  role: text("role").notNull().default("body"),
  /** 가져온 원본 파일 이름 */
  sourceFile: text("source_file").notNull().default(""),
  /** 몇 권에 속하는지 (1부터) */
  volume: integer("volume").notNull().default(1),
  /** 연재: 이 화 끝 시점의 인물·관계·떡밥·장소 요약 (다음 화 문맥) */
  storyState: text("story_state").notNull().default(""),
  /** 연재: 이 화를 쓰기 전에 고를 전개 방향 {options:[{title,plan}], chosen} */
  branchJson: text("branch_json").notNull().default(""),
  updatedAt: integer("updated_at").notNull(),
});

/** 다듬기·교정·모양 교정·교열 제안 (기존문구 → 수정문구) */
export const edits = sqliteTable("edits", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  chapterId: text("chapter_id").notNull(),
  stage: text("stage").notNull(), // polish | proof | shape | copyedit
  kind: text("kind").notNull().default(""),
  before: text("before").notNull().default(""),
  after: text("after"), // null = 고칠 문구 없이 확인만 필요한 지적
  note: text("note").notNull().default(""),
  status: text("status").notNull().default("pending"), // pending | accepted | rejected | stale
  createdAt: integer("created_at").notNull(),
});

/** 탈고·원고 확정 시점의 원고 동결본 */
export const snapshots = sqliteTable("snapshots", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  label: text("label").notNull(),
  json: text("json").notNull(),
  createdAt: integer("created_at").notNull(),
});

/** 책에 들어가는 그림 파일. 실제 파일은 data/books/{bookId}/assets/{name} */
export const assets = sqliteTable("assets", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  createdAt: integer("created_at").notNull(),
});

/** 호스팅 모드 회원 */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  name: text("name").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  credits: integer("credits").notNull().default(0),
  isAdmin: integer("is_admin").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(), // 토큰의 sha256
  userId: text("user_id").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

/** AI 호출 1건 = 1행. 2단계(호스팅) 원가 계산의 근거 데이터. */
export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  type: text("type").notNull(), // outline | chapter | metadata
  chapterIdx: integer("chapter_idx"),
  provider: text("provider").notNull(),
  model: text("model").notNull().default(""),
  status: text("status").notNull(), // running | done | error
  error: text("error"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  costUsd: real("cost_usd"), // Claude CLI가 알려주는 API 환산 비용
  durationMs: integer("duration_ms"),
  startedAt: integer("started_at").notNull(),
  endedAt: integer("ended_at"),
});

export type Book = typeof books.$inferSelect;
export type Chapter = typeof chapters.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type User = typeof users.$inferSelect;
export type Edit = typeof edits.$inferSelect;
export type Snapshot = typeof snapshots.$inferSelect;
