import { bookStats, getBook, getChapters, getJobs, listEdits, listSnapshots } from "./books";
import { queueInfo } from "./pipeline";
import { exportSteps } from "./export";
import { parseLayout } from "./typeset/layout";
import { bookStructure, parseVolumes } from "./structure";
import { workspaceDir } from "./workspace";
import { DEMO } from "./paths";
import { readFigures } from "./image/figures";
import { codexImageStatus } from "./image/codex";

export function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

/** 작업 화면이 한 번에 받는 책 전체 상태 */
export function bookPayload(id: string) {
  const book = getBook(id);
  if (!book) return null;
  return {
    book,
    chapters: getChapters(id),
    jobs: getJobs(id).slice(-30),
    stats: bookStats(id),
    queue: queueInfo(id),
    metadata: book.metadataJson ? JSON.parse(book.metadataJson) : null,
    lastExport: book.lastExportJson ? JSON.parse(book.lastExportJson) : null,
    layout: parseLayout(book.layoutJson, book.type),
    exportStep: exportSteps.get(id) ?? null,
    structure: bookStructure(book),
    volumes: parseVolumes(book.volumesJson),
    edits: listEdits(id),
    snapshots: listSnapshots(id),
    /** 이 PC의 워크스페이스 폴더 (호스팅이면 null) */
    workspace: process.env.APP_MODE === "hosted" || DEMO ? null : workspaceDir(book),
    /** AI 그림 지시문·캡션 (다시 그리기용) */
    figures: readFigures(id),
    /** 그림을 그릴 수 있는지 (Codex 로그인) */
    imageEngine: codexImageStatus(),
  };
}

export type BookPayload = NonNullable<ReturnType<typeof bookPayload>>;
