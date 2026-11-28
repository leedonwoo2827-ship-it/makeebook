"use client";

import { useState } from "react";
import { api } from "@/components/ui";
import type { BookPayload } from "@/lib/api";

const NAME_RE = /!\[([^\]]*)\]\(assets\/(fig-[\w-]+\.(?:jpg|png))\)/g;

/** 이 장의 AI 그림: 보기 · 캡션 고치기 · 다시 그리기 · 빼기 · 더 넣기 */
export function FigurePanel({
  data,
  sel,
  onData,
  toast,
  disabled,
}: {
  data: BookPayload;
  sel: number;
  onData: (d: BookPayload) => void;
  toast: (m: string, err?: boolean) => void;
  disabled: boolean;
}) {
  const { book, chapters, figures, imageEngine, structure, jobs } = data;
  const ch = chapters[sel];
  const u = structure.unitName;
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ caption: string; prompt: string }>({ caption: "", prompt: "" });
  const items = [...ch.contentMd.matchAll(NAME_RE)].map((m) => ({ caption: m[1], name: m[2], meta: figures[m[2]] }));
  const lastErr = jobs.filter((j) => j.type === "image" && j.chapterIdx === sel).at(-1);

  const post = (json: object, ok: string) =>
    api<BookPayload>(`/api/books/${book.id}/figures`, { method: "POST", json })
      .then((d) => {
        onData(d);
        toast(ok);
        setOpen(null);
      })
      .catch((e) => toast((e as Error).message, true));

  if (!imageEngine.ok && !items.length) return null;
  return (
    <div className="mb-5 rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[13px] text-ink">그림 {items.length}장</b>
        {imageEngine.ok ? (
          <>
            <button className="btn btn-ghost btn-sm" disabled={disabled || !ch.contentMd.trim()} onClick={() => post({ action: "illustrate", idxs: [sel], count: 1, force: true }, `${sel + 1}${u}에 그림을 한 장 더 넣습니다`)}>
              + 이 {u}에 그림 한 장 더
            </button>
            {!items.length && (
              <button className="btn btn-outline btn-sm" disabled={disabled || !ch.contentMd.trim()} onClick={() => post({ action: "illustrate", idxs: [sel], count: structure.images || 2 }, `${sel + 1}${u}에 그림을 넣습니다`)}>
                이 {u}에 그림 넣기 ({structure.images || 2}장)
              </button>
            )}
          </>
        ) : (
          <span className="text-[12px] text-muted">{imageEngine.detail}</span>
        )}
        {lastErr?.status === "error" && <span className="text-[11.5px] text-[var(--err)]" title={lastErr.error ?? ""}>마지막 그림 실패: {(lastErr.error ?? "").slice(0, 60)}</span>}
      </div>
      {items.length > 0 && (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((f) => (
            <li key={f.name} className="overflow-hidden rounded-lg border border-line bg-bg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/books/${book.id}/assets/${f.name}`} alt={f.caption} className="aspect-[3/2] w-full object-cover" loading="lazy" />
              <div className="space-y-1.5 p-2 text-[12px]">
                {open === f.name ? (
                  <>
                    <input className="input !h-8 text-[12.5px]" value={draft.caption} placeholder="캡션" onChange={(e) => setDraft({ ...draft, caption: e.target.value })} />
                    <textarea className="textarea text-[11.5px]" rows={4} value={draft.prompt} placeholder="무엇을 그릴지 (영어가 가장 정확, 한국어도 됨)" onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
                    <div className="flex flex-wrap gap-1">
                      <button className="btn btn-primary btn-sm" disabled={disabled || !imageEngine.ok} onClick={() => post({ action: "redraw", name: f.name, prompt: draft.prompt, caption: draft.caption }, "다시 그립니다 (30초~1분)")}>다시 그리기</button>
                      <button className="btn btn-outline btn-sm" disabled={disabled} onClick={() => post({ action: "caption", name: f.name, caption: draft.caption }, "캡션을 바꿨습니다")}>캡션만 저장</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => setOpen(null)}>닫기</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="line-clamp-2 font-semibold text-ink">{f.caption || "(캡션 없음)"}</div>
                    <div className="flex gap-1">
                      <button className="btn btn-ghost btn-sm !px-2" disabled={disabled} onClick={() => { setOpen(f.name); setDraft({ caption: f.caption, prompt: f.meta?.prompt ?? "" }); }}>고치기·다시 그리기</button>
                      <RemoveButton disabled={disabled} onConfirm={() => post({ action: "remove", name: f.name }, "그림을 뺐습니다")} />
                    </div>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RemoveButton({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button className={`btn btn-sm !px-2 ${sure ? "btn-danger" : "btn-ghost text-[var(--err)]"}`} disabled={disabled} onBlur={() => setSure(false)} onClick={() => (sure ? (setSure(false), onConfirm()) : setSure(true))}>
      {sure ? "정말 빼기" : "빼기"}
    </button>
  );
}

/** 책 전체: 그림 없는 장에 그림 넣기 */
export function BookFigureButton({ data, onData, toast, disabled }: { data: BookPayload; onData: (d: BookPayload) => void; toast: (m: string, err?: boolean) => void; disabled: boolean }) {
  const { book, chapters, imageEngine, structure } = data;
  if (!imageEngine.ok) return null;
  const none = chapters.filter((c) => c.contentMd.trim() && c.role !== "answers" && !/\]\(assets\/fig-/.test(c.contentMd)).length;
  if (!none) return null;
  const n = structure.images || 2;
  return (
    <div className="border-t border-line pt-2">
      <button
        className="btn btn-outline btn-sm w-full"
        disabled={disabled}
        onClick={() =>
          api<BookPayload>(`/api/books/${book.id}/figures`, { method: "POST", json: { action: "illustrate", count: n } })
            .then((d) => {
              onData(d);
              toast(`그림 없는 ${none}개 ${structure.unitName}에 그림을 넣습니다`);
            })
            .catch((e) => toast((e as Error).message, true))
        }
      >
        이 책에 그림 넣기 ({none}개 {structure.unitName} × {n}장)
      </button>
      <p className="mt-1 text-[11px] leading-snug text-muted">Codex 로그인으로 그립니다 · 장당 30초~1분 · 그림 안에 글자는 넣지 않습니다</p>
    </div>
  );
}
