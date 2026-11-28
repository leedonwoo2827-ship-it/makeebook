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
  provider: text("provider").notNull().default("claude"), // claude | codex
  model: text("model").notNull().default(""),
  // draft → outlining → outline_ready → writing → written / error
  status: text("status").notNull().default("draft"),
  error: text("error"),
  coverTemplate: text("cover_template").notNull().default("classic"),
  coverColor: text("cover_color").notNull().default(""),
  metadataJson: text("metadata_json"),
  lastExportJson: text("last_export_json"),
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
  updatedAt: integer("updated_at").notNull(),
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
