"use client";

import { useEffect, useMemo, useState } from "react";
import { StatusPill, api } from "@/components/ui";
import { mdToXhtml } from "@/lib/export/markdown";
import type { TabProps } from "./OutlineTab";

export function ManuscriptTab({ data, onData, toast }: TabProps) {
  const { book, chapters } = data;
  const [sel, setSel] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const ch = chapters[sel];

  // 쓰는 중인 장을 따라간다 (편집 중이 아닐 때)
  useEffect(() => {
    if (editing) return;
    const w = chapters.findIndex((c) => c.status === "writing");
    if (w >= 0) setSel(w);
  }, [chapters, editing]);

  useEffect(() => {
    if (!editing) setDraft(ch?.contentMd ?? "");
  }, [ch?.contentMd, editing]);

  // 그림 주소(assets/…)를 미리보기 경로로 바꾼다
  const html = useMemo(
    () => (ch?.contentMd ? mdToXhtml(ch.contentMd).replace(/src="assets\//g, `src="/api/books/${book.id}/assets/`) : ""),
    [ch?.contentMd, book.id],
  );

  if (!chapters.length) return <div className="card p-10 text-center text-muted">먼저 목차를 만드세요.</div>;

  async function save() {
    try {
      onData(await api(`/api/books/${book.id}/chapters/${sel}`, { method: "PATCH", json: { contentMd: draft } }));
      setEditing(false);
      toast(`${sel + 1}장을 저장했습니다`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function rewrite() {
    try {
      onData(await api(`/api/books/${book.id}/chapters/${sel}`, { method: "POST" }));
      toast(`${sel + 1}장을 다시 씁니다`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <ol className="card h-fit divide-y divide-line overflow-hidden">
        {chapters.map((c, i) => (
          <li key={c.id}>
            <button
              onClick={() => { if (!editing || window.confirm("편집 중인 내용을 버릴까요?")) { setSel(i); setEditing(false); } }}
              className={`flex w-full items-start gap-2 px-4 py-3 text-left transition ${i === sel ? "bg-[#f2f6fb]" : "hover:bg-bg"}`}
            >
              <span className="mt-0.5 w-8 shrink-0 text-[12.5px] font-extrabold text-gold-ink">{i + 1}장</span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-[13.5px] font-semibold text-ink">{c.title}</span>
                <span className="mt-1 flex items-center gap-1.5">
                  <StatusPill status={c.status} />
                  {c.contentMd && <span className="text-[11.5px] text-muted">{c.contentMd.length.toLocaleString()}자</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <article className="card min-h-[480px] p-7">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <div className="text-[12.5px] font-extrabold tracking-widest text-gold-ink">{sel + 1}장</div>
            <h2 className="text-[22px] font-extrabold">{ch.title}</h2>
            {ch.summary && <p className="mt-1 max-w-2xl text-[13px] text-muted">계획: {ch.summary}</p>}
          </div>
          <div className="flex gap-2">
            {editing ? (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => setEditing(false)}>취소</button>
                <button className="btn btn-primary btn-sm" onClick={save}>저장</button>
              </>
            ) : (
              <>
                <button className="btn btn-outline btn-sm" disabled={ch.status === "writing"} onClick={() => setEditing(true)}>직접 수정</button>
                <button className="btn btn-outline btn-sm" disabled={ch.status === "writing" || ch.status === "pending"} onClick={rewrite}>AI로 다시 쓰기</button>
              </>
            )}
          </div>
        </div>

        {ch.status === "error" && ch.error && (
          <pre className="mb-4 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--err-soft)] p-3 text-[12.5px] text-[var(--err)]">{ch.error}</pre>
        )}

        {editing ? (
          <div>
            <textarea className="textarea font-mono text-[13.5px]" rows={28} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <p className="mt-2 text-[12px] text-muted">Markdown 형식: ## 소제목, ### 작은 제목, - 목록, | 표 |, &gt; 인용</p>
          </div>
        ) : ch.status === "writing" ? (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <span className="spinner text-navy" style={{ width: 26, height: 26, borderWidth: 3 }} />
            <p className="font-bold text-ink">{sel + 1}장을 쓰고 있습니다</p>
            <p className="text-[13px] text-muted">장 하나에 보통 1~3분 걸립니다.</p>
          </div>
        ) : html ? (
          <div className="prose-book max-w-[680px]" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <div className="py-20 text-center text-muted">아직 본문이 없습니다. 위의 &quot;본문 쓰기 시작&quot;을 누르세요.</div>
        )}
      </article>
    </div>
  );
}
