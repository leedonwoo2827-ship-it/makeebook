"use client";

import { useMemo, useState } from "react";
import { api } from "@/components/ui";
import { useMe } from "@/components/me";
import type { BookPayload } from "@/lib/api";
import { stageAtLeast, type Stage } from "@/lib/structure";
import type { TabProps } from "./OutlineTab";
import { ReimportBox } from "./ReimportBox";

type ReviewStage = "polish" | "proof" | "shape" | "copyedit";
type EditRow = BookPayload["edits"][number];

const INFO: Record<ReviewStage, { title: string; desc: string; run: string; ai: boolean; next: Stage; nextLabel: string; prev: Stage }> = {
  polish: {
    title: "다듬기 · 탈고",
    desc: "설정집과 앞뒤 내용에 비춰 모순·반복·흐름·분량을 점검합니다. 장면·구성 문제는 집필 탭에서 절 단위로 다시 쓰고, 문장은 여기서 고칩니다. 다 됐으면 탈고합니다.",
    run: "AI로 원고 점검",
    ai: true,
    next: "proof",
    nextLabel: "탈고하기 → 교정",
    prev: "",
  },
  proof: {
    title: "교정 (맞춤법·표기)",
    desc: "맞춤법·띄어쓰기·문장부호·표기 통일·문장 종결을 고칩니다. 뜻과 문체는 바꾸지 않습니다.",
    run: "AI 교정 제안 받기",
    ai: true,
    next: "shape",
    nextLabel: "교정 마치기 → 모양 교정",
    prev: "proof",
  },
  shape: {
    title: "모양 교정 (조판 전 점검)",
    desc: "판을 깨뜨릴 것을 찾습니다: 없는 그림·캡션, 글꼴에 없는 이모지·기호, 숨은 문자, 닫히지 않은 상자, 제목 단계, 넓은 표·긴 코드, undefined 같은 찌꺼기. 자동으로 고칠 수 있는 것은 바로 고치고, 나머지는 원고를 내려받아 밖에서 고친 뒤 다시 넣을 수 있습니다.",
    run: "점검 실행",
    ai: false,
    next: "copyedit",
    nextLabel: "모양 교정 마치기 → 교열",
    prev: "shape",
  },
  copyedit: {
    title: "최종 교열 (뜻·문맥)",
    desc: "비문·어색한 문장·모호한 표현·중복·사실 의심을 마지막으로 봅니다. 끝나면 원고를 확정합니다. 확정한 원고로 조판합니다.",
    run: "AI 교열 제안 받기",
    ai: true,
    next: "locked",
    nextLabel: "원고 확정 → 조판",
    prev: "copyedit",
  },
};

export function ReviewTab({ stage, data, onData, toast, goTab }: TabProps & { stage: ReviewStage; goTab: (t: string) => void }) {
  const { book, chapters, edits, snapshots, queue, structure } = data;
  const info = INFO[stage];
  const me = useMe();
  const u = structure.unitName;
  const [show, setShow] = useState<"open" | "done">("open");
  const [only, setOnly] = useState<number | "all">("all");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const working = !!queue.running || queue.pending.length > 0;
  const locked = book.stage === "locked";

  const mine = useMemo(() => edits.filter((e) => e.stage === stage), [edits, stage]);
  const open = mine.filter((e) => e.status === "pending" || e.status === "stale");
  const closed = mine.filter((e) => e.status === "accepted" || e.status === "rejected");
  const byCh = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const list = (show === "open" ? open : closed).filter((e) => only === "all" || byCh.get(e.chapterId)?.idx === only);
  const groups = useMemo(() => {
    const m = new Map<string, EditRow[]>();
    for (const e of list) m.set(e.chapterId, [...(m.get(e.chapterId) ?? []), e]);
    return [...m.entries()].sort((a, b) => (byCh.get(a[0])?.idx ?? 0) - (byCh.get(b[0])?.idx ?? 0));
  }, [list, byCh]);

  async function call<T extends BookPayload>(fn: () => Promise<T>, ok?: (r: T) => string) {
    setBusy(true);
    try {
      const r = await fn();
      onData(r);
      if (ok) toast(ok(r));
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const act = (ids: string[], action: "accept" | "reject" | "reopen", after?: string) =>
    call(
      () => api<BookPayload & { result: { ok: number; stale: number } }>(`/api/books/${book.id}/edits`, { method: "PATCH", json: { ids, action, after } }),
      (r) =>
        action === "accept"
          ? `${r.result.ok}건 적용${r.result.stale ? ` · ${r.result.stale}건은 원고에서 문구를 찾지 못했습니다(이미 바뀜)` : ""}`
          : action === "reject"
            ? `${r.result.ok}건 넘김`
            : "되돌렸습니다",
    );

  const run = () =>
    call(
      () =>
        stage === "shape"
          ? api<BookPayload & { result: { total: number } }>(`/api/books/${book.id}/shape`, { method: "POST" })
          : api<BookPayload>(`/api/books/${book.id}/review`, { method: "POST", json: { stage, idxs: only === "all" ? undefined : [only] } }),
      (r) => ("result" in r ? `점검 완료 · ${(r as { result: { total: number } }).result.total}건` : `${info.run}: 시작했습니다. 장마다 결과가 쌓입니다`),
    );

  const setStage = (to: Stage) => call(() => api<BookPayload>(`/api/books/${book.id}/stage`, { method: "POST", json: { to } }));

  const reached = stageAtLeast(book.stage, info.prev);
  const finished = stageAtLeast(book.stage, info.next);
  const fixable = open.filter((e) => e.after != null && e.status === "pending");
  const notDone = chapters.filter((c) => c.status !== "done").length;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        <div className="card space-y-2 p-5">
          <h2 className="text-[18px] font-extrabold">{info.title}</h2>
          <p className="text-[13px] leading-relaxed text-muted">{info.desc}</p>
          {!reached && (
            <p className="rounded-lg bg-gold-soft/60 px-3 py-2 text-[12.5px] text-gold-ink">
              앞 단계를 아직 마치지 않았습니다. 지금 해도 되지만, 보통은 {stage === "proof" ? "탈고" : stage === "shape" ? "교정" : "모양 교정"} 뒤에 합니다.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-bg p-1 text-[13px] font-bold">
            <button className={`rounded-md px-3 py-1.5 ${show === "open" ? "bg-white text-navy shadow-sm" : "text-muted"}`} onClick={() => setShow("open")}>남은 것 {open.length}</button>
            <button className={`rounded-md px-3 py-1.5 ${show === "done" ? "bg-white text-navy shadow-sm" : "text-muted"}`} onClick={() => setShow("done")}>처리함 {closed.length}</button>
          </div>
          <select className="select !w-auto text-[13px]" value={only} onChange={(e) => setOnly(e.target.value === "all" ? "all" : Number(e.target.value))}>
            <option value="all">모든 {u}</option>
            {chapters.map((c) => (
              <option key={c.id} value={c.idx}>{c.idx + 1}{u} {c.title.slice(0, 24)}</option>
            ))}
          </select>
          {show === "open" && fixable.length > 0 && (
            <button className="btn btn-outline btn-sm ml-auto" disabled={busy || working || locked} onClick={() => act(fixable.filter((e) => only === "all" || byCh.get(e.chapterId)?.idx === only).map((e) => e.id), "accept")}>
              보이는 수정 모두 적용 ({fixable.filter((e) => only === "all" || byCh.get(e.chapterId)?.idx === only).length})
            </button>
          )}
        </div>

        {groups.length === 0 ? (
          <div className="card p-10 text-center text-[13.5px] text-muted">
            {show === "open" ? (mine.length ? "남은 지적이 없습니다." : `아직 ${info.ai ? "검토" : "점검"}하지 않았습니다. 오른쪽의 "${info.run}"을 누르세요.`) : "처리한 것이 없습니다."}
          </div>
        ) : (
          groups.map(([cid, rows]) => {
            const c = byCh.get(cid);
            return (
              <section key={cid} className="card overflow-hidden">
                <header className="flex items-center justify-between gap-2 border-b border-line bg-bg px-5 py-2.5">
                  <b className="text-[13.5px]">{c ? `${c.idx + 1}${u} ${c.title}` : "(지워진 장)"}</b>
                  <span className="text-[12px] text-muted">{rows.length}건</span>
                </header>
                <ul className="divide-y divide-line">
                  {rows.map((e) => (
                    <li key={e.id} className="space-y-2 px-5 py-3">
                      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                        <span className="pill pill-gray">{e.kind || "지적"}</span>
                        {e.status === "stale" && <span className="pill pill-err">문구 못 찾음</span>}
                        {e.status === "accepted" && <span className="pill pill-ok">적용</span>}
                        {e.status === "rejected" && <span className="pill pill-gray">넘김</span>}
                        <span className="text-muted">{e.note}</span>
                      </div>
                      {e.before && (
                        <div className="rounded-lg bg-bg px-3 py-2 font-mono text-[12.5px] leading-relaxed">
                          <div className={e.after != null || editing?.id === e.id ? "text-[var(--err)] line-through decoration-[var(--err)]/50" : "text-ink"}>{clip(e.before)}</div>
                          {editing?.id === e.id ? (
                            <textarea className="textarea mt-1 text-[12.5px]" rows={3} value={editing.text} onChange={(ev) => setEditing({ id: e.id, text: ev.target.value })} />
                          ) : (
                            e.after != null && <div className="text-[var(--ok)]">{e.after === "" ? "(지움)" : clip(e.after)}</div>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {show === "open" ? (
                          editing?.id === e.id ? (
                            <>
                              <button className="btn btn-primary btn-sm" disabled={busy || locked} onClick={() => { void act([e.id], "accept", editing.text); setEditing(null); }}>이대로 적용</button>
                              <button className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>취소</button>
                            </>
                          ) : (
                            <>
                              {e.after != null && e.status === "pending" && (
                                <button className="btn btn-primary btn-sm" disabled={busy || working || locked} onClick={() => act([e.id], "accept")}>적용</button>
                              )}
                              {e.before && e.status === "pending" && (
                                <button className="btn btn-outline btn-sm" disabled={busy || working || locked} onClick={() => setEditing({ id: e.id, text: e.after ?? e.before })}>고쳐서 적용</button>
                              )}
                              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act([e.id], "reject")}>{e.after == null ? "확인함" : "넘기기"}</button>
                            </>
                          )
                        ) : (
                          e.status === "rejected" && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act([e.id], "reopen")}>다시 보기</button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>

      <aside className="space-y-3">
        <div className="card space-y-3 p-5">
          <h3 className="text-[15px] font-bold">{info.ai ? "AI 검토" : "점검"}</h3>
          {info.ai && !me?.ai ? (
            <p className="text-[12.5px] text-muted">이 서비스에서는 AI 검토를 제공하지 않습니다. 원고를 내려받아 밖에서 고친 뒤 다시 넣으세요.</p>
          ) : (
            <>
              <button className="btn btn-primary w-full" disabled={busy || working || locked} onClick={run}>
                {working && queue.running ? <><span className="spinner" /> {queue.running}</> : `${info.run}${only === "all" ? " (전체)" : ` (${only + 1}${u})`}`}
              </button>
              <p className="text-[12px] text-muted">
                {info.ai ? `${u}마다 AI를 한 번 이상 부릅니다 (긴 ${u}은 나눠서). 다시 누르면 아직 처리 안 한 제안만 새로 바뀝니다.` : "AI를 쓰지 않습니다. 원고를 고친 뒤 다시 누르세요."}
              </p>
            </>
          )}
        </div>

        {stage === "shape" && (
          <div className="card space-y-3 p-5">
            <h3 className="text-[15px] font-bold">밖에서 고치기</h3>
            <a className="btn btn-outline btn-sm w-full" href={`/api/books/${book.id}/manuscript`}>원고 내려받기 (zip)</a>
            <p className="text-[12px] text-muted">{u}별 md 파일 + 그림 + 점검목록.md가 들어 있습니다. 그림을 바꾸거나 깨지는 글자를 고친 뒤 다시 넣으세요.</p>
            <ReimportBox bookId={book.id} unit={u} locked={locked} onData={onData} toast={toast} workspace={me?.ai ? data.workspace : null} hint="고친 md 파일들(또는 zip)을 넣으면 바뀌는 장을 먼저 보여 줍니다." />
          </div>
        )}

        <div className="card space-y-3 p-5">
          <h3 className="text-[15px] font-bold">이 단계 마치기</h3>
          {stage === "copyedit" && locked ? (
            <>
              <p className="text-[12.5px] text-[var(--ok)]">원고가 확정되었습니다. 조판·표지·내보내기로 가세요.</p>
              <button className="btn btn-primary w-full" onClick={() => goTab("typeset")}>조판으로 →</button>
              <button className="btn btn-ghost btn-sm w-full" disabled={busy} onClick={() => setStage("copyedit")}>확정 풀기 (원고 다시 고치기)</button>
            </>
          ) : finished ? (
            <>
              <p className="text-[12.5px] text-[var(--ok)]">이 단계를 마쳤습니다.</p>
              <button className="btn btn-outline btn-sm w-full" onClick={() => goTab(info.next === "locked" ? "typeset" : info.next)}>다음 단계로 →</button>
            </>
          ) : (
            <>
              {stage === "polish" && notDone > 0 && <p className="text-[12px] text-[var(--err)]">아직 본문이 없는 {u}이 {notDone}개 있습니다.</p>}
              {open.length > 0 && <p className="text-[12px] text-muted">남은 지적 {open.length}건은 그대로 두고 넘어갈 수 있습니다.</p>}
              <button className="btn btn-primary w-full" disabled={busy || working || (stage === "polish" && chapters.length === 0)} onClick={async () => { await setStage(info.next); goTab(info.next === "locked" ? "typeset" : info.next); }}>
                {info.nextLabel}
              </button>
              {(stage === "polish" || stage === "copyedit") && <p className="text-[11.5px] text-muted">{stage === "polish" ? "탈고" : "확정"} 시점의 원고를 동결본으로 저장합니다.</p>}
            </>
          )}
        </div>

        {snapshots.length > 0 && (stage === "polish" || stage === "copyedit") && (
          <div className="card space-y-2 p-5">
            <h3 className="text-[15px] font-bold">동결본</h3>
            <ul className="space-y-1.5 text-[12.5px]">
              {snapshots.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span>
                    <b>{s.label}</b> <span className="text-muted">{new Date(s.createdAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                  <RestoreButton disabled={busy || working || locked} onConfirm={() => call(() => api<BookPayload>(`/api/books/${book.id}/stage`, { method: "POST", json: { restore: s.id } }), () => `${s.label} 시점으로 되돌렸습니다`)} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}

function clip(s: string) {
  return s.length > 400 ? `${s.slice(0, 400)}…` : s;
}

function RestoreButton({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button className={`btn btn-sm ${sure ? "btn-danger" : "btn-ghost"}`} disabled={disabled} onBlur={() => setSure(false)} onClick={() => (sure ? (setSure(false), onConfirm()) : setSure(true))}>
      {sure ? "정말 되돌리기" : "되돌리기"}
    </button>
  );
}
