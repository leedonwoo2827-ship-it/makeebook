"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/ui";
import { useMe } from "@/components/me";
import { parseSections } from "@/lib/sections";
import { externalWritingPrompt } from "@/lib/mmd/guide";
import type { BookPayload } from "@/lib/api";

export interface TabProps {
  data: BookPayload;
  onData: (d: BookPayload) => void;
  toast: (msg: string, err?: boolean) => void;
}

type Item = { title: string; summary: string };

export function OutlineTab({ data, working, onData, toast, onStart }: TabProps & { working: boolean; onStart: () => void }) {
  const { book, chapters } = data;
  const me = useMe();
  const canAi = !!me?.ai;
  const [title, setTitle] = useState(book.title);
  const [subtitle, setSubtitle] = useState(book.subtitle);
  const [items, setItems] = useState<Item[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // 서버 상태가 바뀌면(목차 생성 완료 등) 편집 중이 아닐 때만 덮어쓴다
  useEffect(() => {
    if (dirty) return;
    setTitle(book.title);
    setSubtitle(book.subtitle);
    setItems(chapters.map((c) => ({ title: c.title, summary: c.summary })));
  }, [book.title, book.subtitle, chapters, dirty]);

  const edit = (fn: (xs: Item[]) => Item[]) => {
    setItems(fn);
    setDirty(true);
  };

  async function save() {
    setSaving(true);
    try {
      onData(await api(`/api/books/${book.id}/outline`, { method: "PUT", json: { title, subtitle, chapters: items } }));
      setDirty(false);
      toast("목차를 저장했습니다");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  async function regenerate() {
    try {
      onData(await api(`/api/books/${book.id}/outline`, { method: "POST" }));
      setDirty(false);
      toast("목차를 다시 만듭니다");
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  if (book.status === "outlining" && chapters.length === 0) {
    return (
      <div className="card flex flex-col items-center gap-3 p-12 text-center">
        <span className="spinner text-navy" style={{ width: 28, height: 28, borderWidth: 3 }} />
        <p className="font-bold text-ink">AI가 제목과 목차를 설계하고 있습니다</p>
        <p className="text-[13.5px] text-muted">보통 20초~1분 걸립니다.</p>
      </div>
    );
  }

  const hasContent = chapters.some((c) => c.contentMd);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <div className="card space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>제목</span>
            <input className="input text-[16px] font-bold" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
          </label>
          <label className="field">
            <span>부제</span>
            <input className="input" value={subtitle} onChange={(e) => { setSubtitle(e.target.value); setDirty(true); }} />
          </label>
        </div>

        <ol className="space-y-3">
          {items.map((it, i) => (
            <li key={i} className="rounded-xl border border-line p-4">
              <div className="flex items-start gap-3">
                <span className="mt-2 w-10 shrink-0 text-[13px] font-extrabold text-gold-ink">{i + 1}장</span>
                <div className="flex-1 space-y-2">
                  <input
                    className="input font-bold"
                    value={it.title}
                    onChange={(e) => edit((xs) => xs.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                  />
                  <textarea
                    className="textarea text-[13.5px]"
                    rows={2}
                    value={it.summary}
                    placeholder="이 장에서 다룰 내용 (AI가 본문을 쓸 때 참고합니다)"
                    onChange={(e) => edit((xs) => xs.map((x, j) => (j === i ? { ...x, summary: e.target.value } : x)))}
                  />
                  {chapters[i]?.contentMd && chapters[i].title === it.title && <span className="pill pill-ok">본문 있음</span>}
                  {(() => {
                    const secs = chapters[i] && chapters[i].title === it.title ? parseSections(chapters[i].sectionsJson) : [];
                    if (!secs.length) return null;
                    const doneN = secs.filter((x) => x.status === "done").length;
                    return (
                      <ol className="mt-1 space-y-0.5 rounded-lg bg-bg px-3 py-2 text-[12.5px] text-muted">
                        {secs.map((x, k) => (
                          <li key={k} className="flex gap-2">
                            <span className={x.status === "done" ? "text-[var(--ok)]" : x.status === "error" ? "text-[var(--err)]" : ""}>{x.status === "done" ? "✓" : x.status === "error" ? "!" : "·"}</span>
                            <span><b className="text-ink">{x.title}</b> — {x.plan}</span>
                          </li>
                        ))}
                        <li className="pt-1 text-[11.5px]">절 {doneN}/{secs.length} 완료</li>
                      </ol>
                    );
                  })()}
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <button className="btn btn-ghost btn-sm" aria-label="위로" disabled={i === 0} onClick={() => edit((xs) => swap(xs, i, i - 1))}>↑</button>
                  <button className="btn btn-ghost btn-sm" aria-label="아래로" disabled={i === items.length - 1} onClick={() => edit((xs) => swap(xs, i, i + 1))}>↓</button>
                  <button className="btn btn-ghost btn-sm text-[var(--err)]" aria-label="삭제" disabled={items.length <= 1} onClick={() => edit((xs) => xs.filter((_, j) => j !== i))}>✕</button>
                </div>
              </div>
            </li>
          ))}
        </ol>
        <button className="btn btn-outline btn-sm" onClick={() => edit((xs) => [...xs, { title: "새 장", summary: "" }])}>+ 장 추가</button>
      </div>

      <aside className="space-y-3">
        <div className="card space-y-3 p-5">
          <h3 className="text-[15px] font-bold">목차 확인</h3>
          <p className="text-[13px] text-muted">
            제목·순서·장별 계획을 고친 뒤 저장하세요. 본문은 이 목차와 장별 계획을 바탕으로 씁니다.
          </p>
          <button className="btn btn-primary w-full" disabled={!dirty || saving || working} onClick={save}>
            {saving ? "저장 중…" : dirty ? "목차 저장" : "저장됨"}
          </button>
          {canAi && !dirty && !working && chapters.length > 0 && chapters.some((c) => c.status !== "done") && (
            <button className="btn btn-outline w-full" onClick={onStart}>이 목차로 본문 쓰기 →</button>
          )}
          {canAi && book.source !== "import" && <button className="btn btn-ghost btn-sm w-full" disabled={working} onClick={regenerate}>
            {hasContent ? "목차 새로 만들기 (본문 유지 안 됨)" : "목차 새로 만들기"}
          </button>}
        </div>
        <div className="card space-y-2 p-5">
          <h3 className="text-[15px] font-bold">외부 AI로 쓰기</h3>
          <p className="text-[12.5px] text-muted">
            이 목차와 원고 형식 규칙이 들어간 프롬프트입니다. Claude·Codex 데스크톱에 붙여 넣고 장마다 &quot;01-장제목.md&quot;로 받은 뒤, 원고 탭의 &quot;원고 파일로 바꾸기&quot;로 넣으세요.
          </p>
          <button
            className="btn btn-outline btn-sm w-full"
            onClick={() => {
              const text = externalWritingPrompt({
                topic: book.topic,
                type: book.type,
                audience: book.audience,
                chapters: items.map((x, k) => {
                  const secs = chapters[k] ? parseSections(chapters[k].sectionsJson) : [];
                  return { title: x.title, summary: [x.summary, ...secs.map((s) => `  · ${s.title}: ${s.plan}`)].filter(Boolean).join(" / ") };
                }),
              });
              void navigator.clipboard.writeText(text);
              toast("목차가 들어간 집필 프롬프트를 복사했습니다");
            }}
          >
            집필 프롬프트 복사
          </button>
        </div>
        <div className="rounded-xl bg-gold-soft/50 p-4 text-[12.5px] leading-relaxed text-gold-ink">
          팁: 장 계획을 구체적으로 적을수록 본문이 원하는 방향으로 나옵니다. 예) &quot;실제 하루 일과표 예시를 표로 넣기&quot;
        </div>
      </aside>
    </div>
  );
}

function swap<T>(xs: T[], a: number, b: number) {
  const c = xs.slice();
  [c[a], c[b]] = [c[b], c[a]];
  return c;
}
