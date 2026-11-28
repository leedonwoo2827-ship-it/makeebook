"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/ui";
import { useMe } from "@/components/me";
import { parseSections } from "@/lib/sections";
import { describe, parseBranch, type Structure, type VolumePlan } from "@/lib/structure";
import type { BookPayload } from "@/lib/api";
import { StructurePicker } from "./StructurePicker";
import { bookExternalPrompt } from "./extPrompt";
import { PlanExchange } from "./PlanExchange";

export interface TabProps {
  data: BookPayload;
  onData: (d: BookPayload) => void;
  toast: (msg: string, err?: boolean) => void;
}

type Sec = { title: string; plan: string };
type Item = { id?: string; title: string; summary: string; volume: number; sections: Sec[]; open: boolean };

/** 뿌리: 구조 · 설정집 · 권 줄기 · 목차(권 → 장/화 → 절) */
export function OutlineTab({ data, working, onData, toast, onStart }: TabProps & { working: boolean; onStart: () => void }) {
  const { book, chapters, structure, volumes } = data;
  const me = useMe();
  const canAi = !!me?.ai;
  const u = structure.unitName;
  const locked = book.stage === "locked";
  const [title, setTitle] = useState(book.title);
  const [subtitle, setSubtitle] = useState(book.subtitle);
  const [items, setItems] = useState<Item[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bible, setBible] = useState(book.bibleMd);
  const [bibleDirty, setBibleDirty] = useState(false);
  const [vols, setVols] = useState<VolumePlan[]>(volumes);
  const [volsDirty, setVolsDirty] = useState(false);
  const [editStruct, setEditStruct] = useState<Structure | null>(null);

  // 서버 상태가 바뀌면(목차 생성 완료 등) 편집 중이 아닐 때만 덮어쓴다
  useEffect(() => {
    if (dirty) return;
    setTitle(book.title);
    setSubtitle(book.subtitle);
    setItems((prev) =>
      chapters.map((c, i) => ({
        id: c.id,
        title: c.title,
        summary: c.summary,
        volume: c.volume,
        sections: parseSections(c.sectionsJson).map((s) => ({ title: s.title, plan: s.plan })),
        open: prev[i]?.id === c.id ? prev[i].open : false,
      })),
    );
  }, [book.title, book.subtitle, chapters, dirty]);
  useEffect(() => {
    if (!bibleDirty) setBible(book.bibleMd);
  }, [book.bibleMd, bibleDirty]);
  useEffect(() => {
    if (!volsDirty) setVols(volumes);
  }, [volumes, volsDirty]);

  const edit = (fn: (xs: Item[]) => Item[]) => {
    setItems(fn);
    setDirty(true);
  };
  const editAt = (i: number, patch: Partial<Item>) => edit((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function call(fn: () => Promise<BookPayload>, ok?: string) {
    try {
      onData(await fn());
      if (ok) toast(ok);
      return true;
    } catch (e) {
      toast((e as Error).message, true);
      return false;
    }
  }

  async function save() {
    setSaving(true);
    const ok = await call(
      () =>
        api(`/api/books/${book.id}/outline`, {
          method: "PUT",
          json: { title, subtitle, chapters: items.map((x) => ({ id: x.id, title: x.title, summary: x.summary, volume: x.volume, sections: x.sections.filter((s) => s.title.trim()) })) },
        }),
      "목차를 저장했습니다",
    );
    if (ok) setDirty(false);
    setSaving(false);
  }

  const regenerate = () => call(() => api(`/api/books/${book.id}/outline`, { method: "POST" }), "뿌리를 다시 만듭니다").then((ok) => ok && setDirty(false));
  const saveBible = () => call(() => api(`/api/books/${book.id}`, { method: "PATCH", json: { bibleMd: bible } }), "설정집을 저장했습니다").then((ok) => ok && setBibleDirty(false));
  const saveVols = () => call(() => api(`/api/books/${book.id}`, { method: "PATCH", json: { volumes: vols } }), "권 줄기를 저장했습니다").then((ok) => ok && setVolsDirty(false));
  const saveStruct = (s: Structure) => call(() => api(`/api/books/${book.id}`, { method: "PATCH", json: { structure: s } }), "구조를 바꿨습니다").then((ok) => ok && setEditStruct(null));

  if (book.status === "outlining" && chapters.length === 0) {
    return (
      <div className="card flex flex-col items-center gap-3 p-12 text-center">
        <span className="spinner text-navy" style={{ width: 28, height: 28, borderWidth: 3 }} />
        <p className="font-bold text-ink">AI가 제목·설정집·목차를 설계하고 있습니다</p>
        <p className="text-[13.5px] text-muted">보통 30초~2분 걸립니다. {structure.units > 30 && "장이 많으면 더 걸립니다."}</p>
      </div>
    );
  }

  const hasContent = chapters.some((c) => c.contentMd);
  const maxVol = Math.max(1, ...chapters.map((c) => c.volume));
  const showVol = structure.volumes > 1;
  const nextVolReady = showVol && maxVol < structure.volumes && chapters.length > 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-5">
        {/* 구조 */}
        <section className="card space-y-3 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold">책 구조</h2>
              <p className="text-[13px] text-muted">{describe(structure)}{structure.branching && ` · ${u}마다 전개 고르기`}</p>
            </div>
            {!editStruct && book.source !== "import" && (
              <button className="btn btn-outline btn-sm" onClick={() => setEditStruct(structure)}>구조 바꾸기</button>
            )}
          </div>
          {editStruct && (
            <div className="space-y-3 border-t border-line pt-3">
              <StructurePicker value={editStruct} onChange={setEditStruct} compact imageOk={data.imageEngine.ok} />
              <p className="text-[12px] text-muted">이미 만든 목차·본문은 그대로입니다. 바뀐 분량·절 수는 앞으로 쓰는 {u}부터, 장 수는 &quot;목차 새로 만들기&quot;나 직접 추가·삭제로 맞춥니다.</p>
              <div className="flex gap-2">
                <button className="btn btn-primary btn-sm" onClick={() => saveStruct(editStruct)}>저장</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setEditStruct(null)}>취소</button>
              </div>
            </div>
          )}
        </section>

        {/* 설정집 */}
        <section className="card space-y-3 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold">설정집</h2>
              <p className="text-[12.5px] text-muted">기획 의도·독자·문체·{book.type === "story" ? "인물·세계관·" : ""}전체 흐름. AI는 모든 {u}을 쓸 때 이것을 지킵니다.</p>
            </div>
            <div className="flex gap-2">
              {canAi && <button className="btn btn-ghost btn-sm" disabled={working || bibleDirty} onClick={() => call(() => api(`/api/books/${book.id}/bible`, { method: "POST" }), "설정집을 만듭니다")}>{bible.trim() ? "AI로 보완" : "AI로 만들기"}</button>}
              <button className="btn btn-primary btn-sm" disabled={!bibleDirty} onClick={saveBible}>{bibleDirty ? "저장" : "저장됨"}</button>
            </div>
          </div>
          <textarea
            className="textarea font-mono text-[13px] leading-relaxed"
            rows={bible ? Math.min(22, Math.max(8, bible.split("\n").length + 1)) : 6}
            value={bible}
            placeholder={"## 작품 개요\n## 주요 인물\n## 세계관·배경\n## 전체 줄거리 흐름\n## 지켜야 할 설정"}
            onChange={(e) => { setBible(e.target.value); setBibleDirty(true); }}
          />
        </section>

        {/* 권 줄기 */}
        {showVol && (
          <section className="card space-y-3 p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-bold">권별 줄기</h2>
              <button className="btn btn-primary btn-sm" disabled={!volsDirty} onClick={saveVols}>{volsDirty ? "저장" : "저장됨"}</button>
            </div>
            <ol className="space-y-2">
              {Array.from({ length: structure.volumes }, (_, k) => vols[k] ?? { title: "", arc: "" }).map((v, k) => (
                <li key={k} className="flex gap-3">
                  <span className="mt-2 w-9 shrink-0 text-[13px] font-extrabold text-gold-ink">{k + 1}권</span>
                  <div className="flex-1 space-y-1.5">
                    <input className="input font-bold" value={v.title} placeholder="권 제목" onChange={(e) => { const n = [...Array.from({ length: structure.volumes }, (_, j) => vols[j] ?? { title: "", arc: "" })]; n[k] = { ...v, title: e.target.value }; setVols(n); setVolsDirty(true); }} />
                    <textarea className="textarea text-[13px]" rows={2} value={v.arc} placeholder="이 권의 시작 상황 · 핵심 사건 · 끝나는 지점" onChange={(e) => { const n = [...Array.from({ length: structure.volumes }, (_, j) => vols[j] ?? { title: "", arc: "" })]; n[k] = { ...v, arc: e.target.value }; setVols(n); setVolsDirty(true); }} />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* 목차 */}
        <section className="card space-y-5 p-6">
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
            {items.map((it, i) => {
              const ch = it.id ? chapters.find((c) => c.id === it.id) : undefined;
              const secs = ch ? parseSections(ch.sectionsJson) : [];
              const doneN = secs.filter((x) => x.status === "done").length;
              const br = ch ? parseBranch(ch.branchJson) : null;
              return (
                <li key={it.id ?? `n${i}`}>
                  {showVol && (i === 0 || items[i - 1].volume !== it.volume) && (
                    <div className="mb-2 mt-4 flex items-center gap-2 text-[13px] font-extrabold text-navy first:mt-0">
                      {it.volume}권{vols[it.volume - 1]?.title ? ` · ${vols[it.volume - 1].title}` : ""}
                      <span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  <div className="rounded-xl border border-line p-4">
                    <div className="flex items-start gap-3">
                      <span className="mt-2 w-10 shrink-0 text-[13px] font-extrabold text-gold-ink">{i + 1}{u}</span>
                      <div className="min-w-0 flex-1 space-y-2">
                        <input className="input font-bold" value={it.title} onChange={(e) => editAt(i, { title: e.target.value })} />
                        <textarea className="textarea text-[13.5px]" rows={2} value={it.summary} placeholder={`이 ${u}에서 다룰 내용 (AI가 본문을 쓸 때 참고합니다)`} onChange={(e) => editAt(i, { summary: e.target.value })} />
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ch?.contentMd && <span className="pill pill-ok">본문 있음 · {ch.contentMd.length.toLocaleString()}자</span>}
                          {br && br.chosen !== null && br.options.length > 1 && <span className="pill pill-gold">전개 {br.chosen + 1}안 선택</span>}
                          {showVol && (
                            <select className="select !h-7 !w-auto !py-0 text-[12px]" value={it.volume} onChange={(e) => editAt(i, { volume: Number(e.target.value) })}>
                              {Array.from({ length: structure.volumes }, (_, k) => <option key={k} value={k + 1}>{k + 1}권</option>)}
                            </select>
                          )}
                          {structure.sectionsPerUnit > 0 && (
                            <button className="text-[12px] font-bold text-navy" onClick={() => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, open: !x.open } : x)))}>
                              {it.open ? "절 접기 ▲" : `절 ${it.sections.length ? `${it.sections.length}개${doneN ? ` (${doneN} 완료)` : ""}` : "계획 없음 (쓸 때 자동)"} ▼`}
                            </button>
                          )}
                        </div>
                        {it.open && (
                          <ol className="space-y-1.5 rounded-lg bg-bg p-3">
                            {it.sections.map((s, k) => (
                              <li key={k} className="flex items-start gap-2">
                                <span className={`mt-1.5 w-4 text-[12px] ${secs[k]?.status === "done" ? "text-[var(--ok)]" : "text-muted"}`}>{secs[k]?.status === "done" ? "✓" : k + 1}</span>
                                <div className="grid flex-1 gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                                  <input className="input !h-8 text-[13px] font-semibold" value={s.title} placeholder="절 제목" onChange={(e) => editAt(i, { sections: it.sections.map((x, m) => (m === k ? { ...x, title: e.target.value } : x)) })} />
                                  <input className="input !h-8 text-[13px]" value={s.plan} placeholder="이 절에서 다룰 내용" onChange={(e) => editAt(i, { sections: it.sections.map((x, m) => (m === k ? { ...x, plan: e.target.value } : x)) })} />
                                </div>
                                <button className="btn btn-ghost btn-sm !px-2 text-[var(--err)]" aria-label="절 삭제" onClick={() => editAt(i, { sections: it.sections.filter((_, m) => m !== k) })}>✕</button>
                              </li>
                            ))}
                            <li>
                              <button className="btn btn-ghost btn-sm" onClick={() => editAt(i, { sections: [...it.sections, { title: "", plan: "" }] })}>+ 절 추가</button>
                            </li>
                          </ol>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col gap-1">
                        <button className="btn btn-ghost btn-sm" aria-label="위로" disabled={i === 0} onClick={() => edit((xs) => swap(xs, i, i - 1))}>↑</button>
                        <button className="btn btn-ghost btn-sm" aria-label="아래로" disabled={i === items.length - 1} onClick={() => edit((xs) => swap(xs, i, i + 1))}>↓</button>
                        <button className="btn btn-ghost btn-sm text-[var(--err)]" aria-label="삭제" disabled={items.length <= 1} onClick={() => edit((xs) => xs.filter((_, j) => j !== i))}>✕</button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          <button className="btn btn-outline btn-sm" onClick={() => edit((xs) => [...xs, { title: `새 ${u}`, summary: "", volume: xs.at(-1)?.volume ?? 1, sections: [], open: false }])}>+ {u} 추가</button>
        </section>
      </div>

      <aside className="space-y-3">
        <div className="card space-y-3 p-5">
          <h3 className="text-[15px] font-bold">뿌리 확인</h3>
          <p className="text-[13px] text-muted">
            제목·순서·{u}별 계획·절을 고친 뒤 저장하세요. 순서를 바꾸거나 제목을 고쳐도 이미 쓴 본문과 절 계획은 따라갑니다.
          </p>
          <button className="btn btn-primary w-full" disabled={!dirty || saving || working || locked} onClick={save}>
            {saving ? "저장 중…" : dirty ? "목차 저장" : "저장됨"}
          </button>
          {canAi && !dirty && !working && chapters.length > 0 && chapters.some((c) => c.status !== "done") && (
            <button className="btn btn-outline w-full" onClick={onStart}>이 뿌리로 본문 쓰기 →</button>
          )}
          {canAi && nextVolReady && (
            <button className="btn btn-outline w-full" disabled={working || dirty} onClick={() => call(() => api(`/api/books/${book.id}/volumes`, { method: "POST" }), `${maxVol + 1}권 목차를 만듭니다`)}>
              {maxVol + 1}권 목차 만들기
            </button>
          )}
          {canAi && book.source !== "import" && (
            <button className="btn btn-ghost btn-sm w-full" disabled={working || locked} onClick={regenerate}>
              {hasContent ? "목차 새로 만들기 (본문 유지 안 됨)" : "목차 새로 만들기"}
            </button>
          )}
        </div>
        <PlanExchange data={data} onData={onData} toast={toast} disabled={working || locked || dirty || bibleDirty || volsDirty} />
        <div className="card space-y-2 p-5">
          <h3 className="text-[15px] font-bold">외부 AI로 쓰기</h3>
          <p className="text-[12.5px] text-muted">
            설정집·목차·절·분량·원고 형식 규칙이 들어간 프롬프트입니다. Claude·Codex 데스크톱에 붙여 넣고 {u}마다 &quot;01-{u}제목.md&quot;로 받은 뒤, 집필 탭의 &quot;원고 파일로 바꾸기&quot;로 넣으세요. {u} 하나만 맡기려면 집필 탭에서 복사하세요.
          </p>
          <button
            className="btn btn-outline btn-sm w-full"
            onClick={() => {
              void navigator.clipboard.writeText(bookExternalPrompt({ ...data, book: { ...book, bibleMd: bible } }));
              toast("뿌리가 들어간 집필 프롬프트를 복사했습니다");
            }}
          >
            집필 프롬프트 복사
          </button>
        </div>
        <div className="rounded-xl bg-gold-soft/50 p-4 text-[12.5px] leading-relaxed text-gold-ink">
          팁: 설정집과 {u} 계획을 구체적으로 적을수록 본문이 원하는 방향으로 나옵니다. 예) &quot;주인공은 끝까지 존댓말&quot;, &quot;실제 하루 일과표를 표로 넣기&quot;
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
