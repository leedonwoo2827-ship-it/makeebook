import type { BookPayload } from "@/lib/api";
import { externalWritingPrompt } from "@/lib/mmd/guide";
import { parseSections } from "@/lib/sections";
import { charRange, describe, sizing } from "@/lib/structure";

const TYPE: Record<string, string> = { practical: "실용·자기계발서", exam: "수험·교재 요약서", essay: "에세이·교양", story: "동화·소설" };

/** 책 전체(또는 일부 장)를 외부 AI로 쓰게 하는 프롬프트 */
export function bookExternalPrompt(data: BookPayload, only?: number[]) {
  const { book, chapters, structure } = data;
  return externalWritingPrompt({
    topic: book.topic,
    type: TYPE[book.type] ?? book.type,
    audience: book.audience,
    tone: book.tone,
    bible: book.bibleMd,
    unitName: structure.unitName,
    structure: describe(structure),
    unitLength: charRange(sizing(structure).perUnit),
    chapters: chapters.map((c) => ({ title: c.title, summary: c.summary, volume: c.volume, sections: parseSections(c.sectionsJson).map((s) => ({ title: s.title, plan: s.plan })) })),
    only,
  });
}
