"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/components/ui";
import { ANSWER_MODES, BODY_FONTS, THEMES, TRIMS, type Layout } from "@/lib/typeset/layout";
import type { TabProps } from "./OutlineTab";

export function TypesetTab({ data, onData, toast }: TabProps) {
  const { book, chapters } = data;
  const saved = data.layout as Layout;
  const [layout, setLayout] = useState<Layout>(saved);
  const [target, setTarget] = useState<"print" | "ebook">("print");
  const [ch, setCh] = useState<string>(chapters.length ? String(chapters.find((c) => c.role !== "front")?.idx ?? 0) : "all");
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [debounced, setDebounced] = useState(layout);

  useEffect(() => setLayout(saved), [saved]);
  // 설정을 바꿀 때마다 미리보기를 다시 그리되, 연속 입력은 0.6초 모아서
  useEffect(() => {
    const t = setTimeout(() => setDebounced(layout), 600);
    return () => clearTimeout(t);
  }, [layout]);

  const dirty = JSON.stringify(layout) !== JSON.stringify(saved);
  const src = useMemo(
    () => `/api/books/${book.id}/typeset?target=${target}&ch=${ch}&layout=${encodeURIComponent(JSON.stringify(debounced))}&v=${book.updatedAt}-${reloadKey}`,
    [book.id, book.updatedAt, target, ch, debounced, reloadKey],
  );

  const set = <K extends keyof Layout>(k: K, v: Layout[K]) => setLayout((l) => ({ ...l, [k]: v }));
  const setPrint = <K extends keyof Layout["print"]>(k: K, v: Layout["print"][K]) => setLayout((l) => ({ ...l, print: { ...l.print, [k]: v } }));

  async function save() {
    setSaving(true);
    try {
      onData(await api(`/api/books/${book.id}`, { method: "PATCH", json: { layout } }));
      toast("조판 설정을 저장했습니다. 내보내기에 반영됩니다");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  const hasQuestions = chapters.some((c) => /(:::question|:::answer|정답\s*[①-⑩])/.test(c.contentMd));

  return (
    <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
      <div className="card h-fit space-y-5 p-5 xl:sticky xl:top-4">
        <section>
          <h3 className="mb-2 text-[14px] font-bold">테마</h3>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(THEMES).map(([id, t]) => (
              <button
                key={id}
                onClick={() => setLayout((l) => ({ ...l, theme: id as Layout["theme"], bodyFont: t.bodyFont }))}
                className={`rounded-xl border p-2.5 text-left transition ${layout.theme === id ? "border-navy bg-[#f2f6fb] ring-1 ring-navy" : "border-line hover:bg-bg"}`}
              >
                <div className="text-[13.5px] font-bold text-ink">{t.label}</div>
                <div className="text-[11.5px] leading-snug text-muted">{t.desc}</div>
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <label className="field">
            <span>판형</span>
            <select
              value={layout.trim}
              onChange={(e) => {
                const trim = e.target.value as Layout["trim"];
                setLayout((l) => ({ ...l, trim, fontSize: TRIMS[trim].fontSize }));
              }}
            >
              {Object.entries(TRIMS).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>본문 글꼴</span>
            <select value={layout.bodyFont} onChange={(e) => set("bodyFont", e.target.value as Layout["bodyFont"])}>
              {Object.entries(BODY_FONTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="field">
              <span>글자 크기 {layout.fontSize}pt</span>
              <input type="range" min={8.5} max={12.5} step={0.1} value={layout.fontSize} onChange={(e) => set("fontSize", Number(e.target.value))} />
            </label>
            <label className="field">
              <span>행간 {layout.lineHeight.toFixed(2)}</span>
              <input type="range" min={1.4} max={2.1} step={0.05} value={layout.lineHeight} onChange={(e) => set("lineHeight", Number(e.target.value))} />
            </label>
          </div>
          <label className="field">
            <span>정답·해설 배치 {hasQuestions ? "" : "(원고에 정답 블록이 없음)"}</span>
            <select value={layout.answerMode} onChange={(e) => set("answerMode", e.target.value as Layout["answerMode"])}>
              {Object.entries(ANSWER_MODES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>목차</span>
            <select value={layout.tocDepth} onChange={(e) => set("tocDepth", Number(e.target.value) as 1 | 2)}>
              <option value={1}>장 제목만</option>
              <option value={2}>장 + 절(소제목)</option>
            </select>
          </label>
          <Check label="머리말 (왼쪽 책 제목 / 오른쪽 장 제목)" checked={layout.runningHead} onChange={(v) => set("runningHead", v)} />
          <Check label="장 번호 붙이기 (1장, 2장…)" checked={layout.chapterNumbers} onChange={(v) => set("chapterNumbers", v)} />
        </section>

        <section className="space-y-2 rounded-xl bg-bg p-3">
          <h3 className="text-[13.5px] font-bold">인쇄용 PDF 옵션</h3>
          <Check label="재단 여백 3mm (도련)" checked={layout.print.bleed} onChange={(v) => setPrint("bleed", v)} />
          <Check label="재단선 표시" checked={layout.print.cropMarks} onChange={(v) => setPrint("cropMarks", v)} />
          <Check label="장은 오른쪽 쪽에서 시작" checked={layout.print.rectoChapters} onChange={(v) => setPrint("rectoChapters", v)} />
          <label className="field">
            <span>종이 두께 (1쪽당 mm, 책등 계산)</span>
            <input type="number" min={0.03} max={0.15} step={0.005} value={layout.print.paperMmPerPage} onChange={(e) => setPrint("paperMmPerPage", Number(e.target.value))} />
          </label>
          <p className="text-[11.5px] text-muted">전자책 PDF와 EPUB에는 재단 여백·재단선이 들어가지 않습니다.</p>
        </section>

        <div className="flex gap-2">
          <button className="btn btn-primary flex-1" disabled={!dirty || saving} onClick={save}>{saving ? "저장 중…" : dirty ? "설정 저장" : "저장됨"}</button>
          {dirty && <button className="btn btn-ghost" onClick={() => setLayout(saved)}>되돌리기</button>}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex rounded-lg bg-bg p-1">
            {(["print", "ebook"] as const).map((t) => (
              <button key={t} onClick={() => setTarget(t)} className={`rounded-md px-3 py-1 text-[13px] font-bold ${target === t ? "bg-white text-navy shadow-sm" : "text-muted"}`}>
                {t === "print" ? "인쇄용 (펼침면)" : "전자책 PDF"}
              </button>
            ))}
          </div>
          <select className="rounded-lg border border-line px-2 py-1.5 text-[13px]" value={ch} onChange={(e) => setCh(e.target.value)}>
            <option value="all">책 전체 (목차·쪽번호 포함 — 오래 걸릴 수 있음)</option>
            {chapters.map((c) => (
              <option key={c.idx} value={String(c.idx)}>{c.part ? `[${c.part}] ` : ""}{c.title}</option>
            ))}
          </select>
          <button className="btn btn-ghost btn-sm" onClick={() => setReloadKey((k) => k + 1)}>새로고침</button>
          <span className="ml-auto text-[12px] text-muted">{TRIMS[layout.trim].label}</span>
        </div>
        <iframe key={src} src={src} title="조판 미리보기" className="h-[78vh] w-full bg-[#e5e7eb]" />
      </div>
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[13px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--navy)]" />
      {label}
    </label>
  );
}
