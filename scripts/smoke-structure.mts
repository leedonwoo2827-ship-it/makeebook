/**
 * 구조·목차·절 동기화·제안 적용·동결본·모양 점검 스모크 테스트 (AI 호출 없음).
 * 실행: MAKEEBOOK_DATA_DIR=임시폴더 npx tsx scripts/smoke-structure.mts
 */
import assert from "node:assert/strict";
import { PRESETS, bookStructure, sanitizeStructure, sizing, legacyFields, volumeOf } from "../src/lib/structure.ts";

if (!process.env.MAKEEBOOK_DATA_DIR) throw new Error("MAKEEBOOK_DATA_DIR를 임시 폴더로 지정하세요");

// ── 구조 계산
const single = PRESETS.single.make();
assert.equal(single.units, 17);
assert.equal(sizing(single).perUnit, Math.round(300000 / 17));
assert.equal(single.sectionsPerUnit, 4); // 17,647자 ÷ 5,000 → 4절
const serial = PRESETS.serial.make();
assert.equal(sizing(serial).unitsPerVolume, 10);
assert.equal(sizing(serial).perUnit, 20000);
assert.equal(volumeOf(serial, 0), 1);
assert.equal(volumeOf(serial, 49), 5);
assert.equal(sanitizeStructure({ preset: "short", units: 999, sectionsPerUnit: 5 }).sectionsPerUnit, 0);
assert.equal(sanitizeStructure({ preset: "single", units: 999 }).units, 120);
const legacy = bookStructure({ structureJson: "", chapterCount: 16, chapterLength: "medium", sectionCount: 5 });
assert.equal(legacy.targetPages, 320);
assert.equal(legacyFields(single).sectionCount, 4);
console.log("structure ok");

const books = await import("../src/lib/books.ts");
const { checkBook } = await import("../src/lib/check/shape.ts");

const b = books.createBook({
  type: "story", topic: "테스트", audience: "", tone: "", notes: "", provider: "claude", model: "", author: "", publisher: "", coverTemplate: "story",
  ...legacyFields(serial, 10), structureJson: JSON.stringify(serial),
});
books.replaceOutline(b.id, [
  { title: "가", summary: "a", volume: 1, sections: [{ title: "가1", plan: "p" }, { title: "가2", plan: "p" }] },
  { title: "나", summary: "b", volume: 1 },
]);
let chs = books.getChapters(b.id);
// 본문 직접 수정 → 절 동기화
books.setChapterContent(b.id, 0, "## 가1\n\n첫 절 본문 😀 입니다.\n\n## 가2\n\n둘째 절 undefined 본문.");
chs = books.getChapters(b.id);
const secs = books.parseSections(chs[0].sectionsJson);
assert.equal(secs.length, 2);
assert.equal(secs[1].md, "둘째 절 undefined 본문.");
assert.equal(secs[0].status, "done");
console.log("section sync ok");

// 순서를 바꾸고 제목을 고쳐도 본문·절 계획 유지 (id로 맞춤)
books.replaceOutline(b.id, [
  { id: chs[1].id, title: "나", summary: "b", volume: 1 },
  { id: chs[0].id, title: "가(고침)", summary: "a", volume: 2 },
]);
chs = books.getChapters(b.id);
assert.equal(chs[1].title, "가(고침)");
assert.ok(chs[1].contentMd.includes("첫 절"));
assert.equal(books.parseSections(chs[1].sectionsJson).length, 2);
assert.equal(chs[1].volume, 2);
console.log("outline reorder keeps content ok");

// 동결본
books.takeSnapshot(b.id, "탈고");

// 모양 점검 → 제안 → 적용
const res = checkBook(chs, new Set());
const issues = res.get(1)!;
const kinds = issues.map((i) => i.kind);
assert.ok(kinds.includes("이모지"), "이모지 검출");
assert.ok(kinds.includes("찌꺼기"), "undefined 검출");
books.replacePendingEdits(b.id, chs[1].id, "shape", issues);
const emoji = books.listEdits(b.id, "shape").find((e) => e.kind === "이모지")!;
assert.ok(books.applyEdit(emoji));
chs = books.getChapters(b.id);
assert.ok(!chs[1].contentMd.includes("😀"), "이모지 제거됨");
assert.ok(!books.parseSections(chs[1].sectionsJson)[0].md!.includes("😀"), "절에도 반영");
// 같은 제안을 다시 적용하면 stale
assert.equal(books.applyEdit({ ...emoji, status: "pending" }), false);
console.log("shape check + apply ok");

// 되돌리기
const snap = books.listSnapshots(b.id)[0];
books.restoreSnapshot(b.id, snap.id);
assert.ok(books.getChapters(b.id)[1].contentMd.includes("😀"));
console.log("snapshot restore ok");

// 다음 권 덧붙이기
books.appendChapters(b.id, [{ title: "다", summary: "c", volume: 2 }]);
assert.equal(books.getChapters(b.id).length, 3);
books.deleteBook(b.id);
console.log("ALL OK");
