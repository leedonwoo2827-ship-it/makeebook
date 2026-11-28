"use client";

import { useEffect, useMemo, useState } from "react";
import { StatusPill, api } from "@/components/ui";
import { useMe } from "@/components/me";
import { mdToXhtml } from "@/lib/export/markdown";
import { parseSections } from "@/lib/sections";
import { fmtPages, parseBranch, sizing } from "@/lib/structure";
import type { BookPayload } from "@/lib/api";
import type { TabProps } from "./OutlineTab";
import { ReimportBox } from "./ReimportBox";
import { bookExternalPrompt } from "./extPrompt";
import { BookFigureButton, FigurePanel } from "./FigurePanel";

export function ManuscriptTab({ data, onData, toast }: TabProps) {
  const { book, chapters, structure, volumes, queue } = data;
  const u = structure.unitName;
  const z = sizing(structure);
  const [sel, setSel] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [redo, setRedo] = useState<{ section: number | null; text: string } | null>(null);
  const [custom, setCustom] = useState<{ title: string; plan: string } | null>(null);
  const [autoGo, setAutoGo] = useState(true);
  const [showState, setShowState] = useState(false);
  const ch = chapters[sel];
  const me = useMe();
  const locked = book.stage === "locked";
  const working = !!queue.running || queue.pending.length > 0;

  // 쓰는 중이거나 전개를 고를 화를 따라간다 (편집 중이 아닐 때)
  useEffect(() => {
    if (editing) return;
    const w = chapters.findIndex((c) => c.status === "writing");
    const pick = book.status === "awaiting_choice" ? chapters.findIndex((c) => !c.contentMd && parseBranch(c.branchJson)?.chosen === null) : -1;
    if (w >= 0) setSel(w);
    else if (pick >= 0) setSel(pick);
  }, [chapters, editing, book.status]);

  useEffect(() => {
    if (!editing) setDraft(ch?.contentMd ?? "");
  }, [ch?.contentMd, editing]);

  // 그림 주소(assets/…)를 미리보기 경로로 바꾼다
  const html = useMemo(
    () => (ch?.contentMd ? mdToXhtml(ch.contentMd).replace(/src="assets\//g, `src="/api/books/${book.id}/assets/`) : ""),
    [ch?.contentMd, book.id],
  );

  if (!chapters.length) return <div className="card p-10 text-center text-muted">먼저 뿌리(목차)를 만드세요.</div>;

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

  const save = () =>
    call(() => api(`/api/books/${book.id}/chapters/${sel}`, { method: "PATCH", json: { contentMd: draft } }), `${sel + 1}${u}을 저장했습니다`).then((ok) => ok && setEditing(false));

  const rewrite = (section: number | null, instruction: string) =>
    call(
      () => api(`/api/books/${book.id}/chapters/${sel}`, { method: "POST", json: { instruction, ...(section !== null ? { section } : {}) } }),
      section !== null ? `${sel + 1}${u} ${section + 1}절을 다시 씁니다` : `${sel + 1}${u}을 다시 씁니다`,
    ).then((ok) => ok && setRedo(null));

  const choose = (body: object) =>
    call(() => api(`/api/books/${book.id}/chapters/${sel}/branch`, { method: "POST", json: { ...body, continue: autoGo } }), autoGo ? "이 전개로 이어 씁니다" : "전개를 정했습니다").then((ok) => ok && setCustom(null));

  const secs = parseSections(ch.sectionsJson);
  const br = parseBranch(ch.branchJson);
  const choosing = !ch.contentMd && br && br.chosen === null;
  const canAi = !!me?.ai && book.source !== "import";
  const prevState = chapters.filter((c) => c.idx < sel && c.storyState).at(-1);
  const pct = (n: number) => Math.min(100, Math.round((n / Math.max(1, z.perUnit)) * 100));

  return (
    <div className="grid gap-6 lg:grid-cols-[270px_1fr]">
      <div className="h-fit space-y-3">
        <div className="card space-y-2 p-4">
          <ReimportBox bookId={book.id} unit={u} locked={locked} onData={onData} toast={toast} workspace={me?.ai ? data.workspace : null} />
          <a className="btn btn-ghost btn-sm w-full" href={`/api/books/${book.id}/manuscript`}>원고 내려받기 (zip)</a>
          {me?.ai && <BookFigureButton data={data} onData={onData} toast={toast} disabled={working || locked} />}
          {me?.ai && data.workspace && (
            <div className="border-t border-line pt-2">
              <button className="btn btn-ghost btn-sm w-full" onClick={() => call(() => api(`/api/books/${book.id}/workspace`, { method: "POST", json: { action: "open" } }), "워크스페이스 폴더를 열었습니다")}>
                워크스페이스 폴더 열기
              </button>
              <p className="break-all text-[11px] leading-snug text-muted" title={data.workspace}>{data.workspace.replace(/^.*[\\/](workspace[\\/])/, "$1")}</p>
              <p className="mt-1 text-[11px] leading-snug text-muted">{u}별 md · 설정집 · 목차 · 그림 · book.html(뷰어) · 내보내기 파일이 자동으로 모입니다.</p>
            </div>
          )}
        </div>
        <ol className="card max-h-[75vh] divide-y divide-line overflow-auto">
          {chapters.map((c, i) => {
            const newVol = structure.volumes > 1 && (i === 0 || chapters[i - 1].volume !== c.volume);
            const volChs = chapters.filter((x) => x.volume === c.volume);
            const volChars = volChs.reduce((s, x) => s + x.contentMd.length, 0);
            const waiting = !c.contentMd && parseBranch(c.branchJson)?.chosen === null;
            return (
              <li key={c.id}>
                {newVol && (
                  <div className="bg-bg px-4 py-2 text-[12px] font-extrabold text-navy">
                    {c.volume}권{volumes[c.volume - 1]?.title ? ` · ${volumes[c.volume - 1].title}` : ""}
                    <span className="ml-1 font-normal text-muted">약 {fmtPages(volChars / structure.charsPerPage)}/{fmtPages(volChs.length * z.unitPages)}쪽</span>
                  </div>
                )}
                <button
                  onClick={() => { if (!editing || window.confirm("편집 중인 내용을 버릴까요?")) { setSel(i); setEditing(false); setRedo(null); } }}
                  className={`flex w-full items-start gap-2 px-4 py-3 text-left transition ${i === sel ? "bg-[#f2f6fb]" : "hover:bg-bg"}`}
                >
                  <span className="mt-0.5 w-9 shrink-0 text-[12.5px] font-extrabold text-gold-ink">{book.source === "import" ? i + 1 : `${i + 1}${u}`}</span>
                  <span className="min-w-0 flex-1">
                    {c.part && (i === 0 || chapters[i - 1].part !== c.part) && <span className="block text-[11px] font-bold text-navy">{c.part}</span>}
                    <span className="line-clamp-2 text-[13.5px] font-semibold text-ink">{c.title}</span>
                    <span className="mt-1 flex items-center gap-1.5">
                      {waiting ? <span className="pill pill-gold">전개 고르기</span> : <StatusPill status={c.status} />}
                      {c.contentMd && <span className="text-[11.5px] text-muted">{c.contentMd.length.toLocaleString()}자</span>}
                    </span>
                    {c.contentMd && book.source !== "import" && (
                      <span className="mt-1 block h-1 overflow-hidden rounded bg-line">
                        <span className="block h-full bg-[var(--ok)]" style={{ width: `${pct(c.contentMd.length)}%` }} />
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <article className="card min-h-[480px] p-7">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div className="min-w-0">
            <div className="text-[12.5px] font-extrabold tracking-widest text-gold-ink">
              {structure.volumes > 1 ? `${ch.volume}권 · ` : ""}{ch.part ? `${ch.part} · ` : ""}{book.source === "import" ? `${sel + 1}번째` : `${sel + 1}${u}`}
              {ch.role === "answers" ? " · 정답·해설" : ch.role === "front" ? " · 앞부분" : ch.role === "appendix" ? " · 부록" : ""}
            </div>
            <h2 className="text-[22px] font-extrabold">{ch.title}</h2>
            {ch.summary && <p className="mt-1 max-w-2xl text-[13px] text-muted">계획: {ch.summary}</p>}
            {book.source !== "import" && (
              <p className="mt-1 text-[12px] text-muted">
                목표 약 {z.perUnit.toLocaleString()}자 · 지금 {ch.contentMd.length.toLocaleString()}자 ({pct(ch.contentMd.length)}%)
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {editing ? (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => setEditing(false)}>취소</button>
                <button className="btn btn-primary btn-sm" onClick={save}>저장</button>
              </>
            ) : (
              <>
                <button className="btn btn-outline btn-sm" disabled={ch.status === "writing" || locked} onClick={() => setEditing(true)}>직접 수정</button>
                {canAi && (
                  <button className="btn btn-outline btn-sm" disabled={ch.status === "writing" || locked || !!choosing} onClick={() => setRedo(redo?.section === null ? null : { section: null, text: "" })}>
                    AI로 다시 쓰기
                  </button>
                )}
                <button
                  className="btn btn-ghost btn-sm"
                  title={`이 ${u}만 외부 AI에 맡기는 프롬프트`}
                  onClick={() => {
                    void navigator.clipboard.writeText(bookExternalPrompt(data, [sel]));
                    toast(`${sel + 1}${u} 집필 프롬프트를 복사했습니다`);
                  }}
                >
                  프롬프트 복사
                </button>
              </>
            )}
          </div>
        </div>

        {locked && <p className="mb-4 rounded-lg bg-bg px-3 py-2 text-[12.5px] text-muted">원고가 확정되어 고칠 수 없습니다. 교열 탭에서 &quot;확정 풀기&quot;를 하면 다시 고칠 수 있습니다.</p>}

        {redo && (
          <RedoForm
            label={redo.section === null ? `${sel + 1}${u} 전체 다시 쓰기` : `${redo.section + 1}절 "${secs[redo.section]?.title}" 다시 쓰기`}
            text={redo.text}
            onText={(t) => setRedo({ ...redo, text: t })}
            onCancel={() => setRedo(null)}
            onGo={() => rewrite(redo.section, redo.text)}
            note={redo.section === null && secs.length ? "모든 절을 처음부터 다시 씁니다. 한 절만 바꾸려면 아래 절 목록에서 고르세요." : undefined}
          />
        )}

        {/* 연재: 다음 전개 고르기 */}
        {choosing && br && (
          <div className="mb-6 space-y-3 rounded-xl border-2 border-gold/40 bg-gold-soft/30 p-5">
            <div>
              <h3 className="text-[16px] font-extrabold">{sel + 1}{u}, 어떻게 이어 갈까요?</h3>
              <p className="text-[12.5px] text-muted">하나를 고르거나 직접 적으면 그 전개로 이 {u}의 계획을 바꾸고 씁니다.</p>
            </div>
            <div className="grid gap-2.5 md:grid-cols-3">
              {br.options.map((o, k) => (
                <div key={k} className="flex flex-col rounded-xl border border-line bg-white p-4">
                  <div className="text-[11.5px] font-extrabold text-gold-ink">{k === 0 ? "1안 · 원래 계획" : `${k + 1}안`}</div>
                  <div className="mt-1 font-bold text-ink">{o.title}</div>
                  <p className="mt-1 flex-1 text-[13px] leading-relaxed text-muted">{o.plan}</p>
                  <div className="mt-3 flex gap-1.5">
                    <button className="btn btn-primary btn-sm flex-1" disabled={working} onClick={() => choose({ pick: k })}>이 전개로</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setCustom({ title: o.title, plan: o.plan })}>고쳐서</button>
                  </div>
                </div>
              ))}
            </div>
            {custom ? (
              <div className="space-y-2 rounded-xl border border-line bg-white p-4">
                <input
                  className="input font-bold"
                  value={custom.title}
                  placeholder={`${u} 제목 (외부 AI가 준 "제목: … 계획: …"을 통째로 붙여 넣어도 됩니다)`}
                  onChange={(e) => setCustom({ ...custom, title: e.target.value })}
                  onPaste={(e) => {
                    const t = e.clipboardData.getData("text");
                    const ti = /제목\s*[:：]\s*(.+)/.exec(t);
                    const pl = /계획\s*[:：]\s*([\s\S]+?)(?:\n\s*\n|\n\s*제목\s*[:：]|$)/.exec(t);
                    if (ti && pl) {
                      e.preventDefault();
                      setCustom({ title: ti[1].trim(), plan: pl[1].trim() });
                    }
                  }}
                />
                <textarea className="textarea text-[13px]" rows={3} value={custom.plan} placeholder="이 화에서 일어날 일" onChange={(e) => setCustom({ ...custom, plan: e.target.value })} />
                <div className="flex gap-2">
                  <button className="btn btn-primary btn-sm" disabled={working || !custom.title.trim()} onClick={() => choose({ custom })}>이대로 쓰기</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setCustom(null)}>취소</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-outline btn-sm" onClick={() => setCustom({ title: "", plan: "" })}>직접 적기</button>
                <button
                  className="btn btn-ghost btn-sm"
                  title="외부 AI에게 전개 후보를 받아 '직접 적기'로 넣습니다"
                  onClick={() => {
                    void navigator.clipboard.writeText(branchPromptText(data, sel, br.options));
                    toast("전개 추천 프롬프트를 복사했습니다. 받은 안을 '직접 적기'로 넣으세요");
                  }}
                >
                  추천 프롬프트 복사 (외부 AI)
                </button>
              </div>
            )}
            <label className="flex items-center gap-2 text-[12.5px] text-ink">
              <input type="checkbox" checked={autoGo} onChange={(e) => setAutoGo(e.target.checked)} />
              고른 뒤 바로 이어 쓰기 (끄면 전개만 정하고 멈춤)
            </label>
          </div>
        )}

        {/* 절 목록 */}
        {secs.length > 0 && !editing && (
          <ol className="mb-5 grid gap-1.5 rounded-xl bg-bg p-3 text-[12.5px] sm:grid-cols-2">
            {secs.map((s, k) => (
              <li key={k} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-white">
                <span className={s.status === "done" ? "text-[var(--ok)]" : s.status === "error" ? "text-[var(--err)]" : "text-muted"}>{s.status === "done" ? "✓" : s.status === "error" ? "!" : k + 1}</span>
                <span className="min-w-0 flex-1 truncate" title={s.plan}><b className="text-ink">{s.title}</b>{s.md ? <span className="text-muted"> · {s.md.length.toLocaleString()}자</span> : ""}</span>
                {canAi && !locked && ch.status !== "writing" && (
                  <button className="shrink-0 text-[11.5px] font-bold text-navy" onClick={() => setRedo({ section: k, text: "" })}>{s.md ? "다시 쓰기" : "쓰기"}</button>
                )}
              </li>
            ))}
          </ol>
        )}

        {/* 그림 */}
        {me?.ai && !editing && !choosing && book.source !== "import" && (
          <FigurePanel data={data} sel={sel} onData={onData} toast={toast} disabled={working || locked || ch.status === "writing"} />
        )}

        {/* 이야기 상태 */}
        {(ch.storyState || prevState) && !editing && (
          <div className="mb-5 text-[12.5px]">
            <button className="font-bold text-navy" onClick={() => setShowState(!showState)}>{showState ? "이야기 상태 접기 ▲" : "이야기 상태 보기 ▼"}</button>
            {showState && (
              <div className="mt-2 grid gap-3 md:grid-cols-2">
                {prevState && <StateBox title={`이 ${u} 앞 (${prevState.idx + 1}${u} 끝)`} text={prevState.storyState} />}
                {ch.storyState && <StateBox title={`이 ${u} 끝`} text={ch.storyState} />}
              </div>
            )}
          </div>
        )}

        {ch.status === "error" && ch.error && (
          <pre className="mb-4 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--err-soft)] p-3 text-[12.5px] text-[var(--err)]">{ch.error}</pre>
        )}

        {editing ? (
          <div>
            <textarea className="textarea font-mono text-[13.5px]" rows={28} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <p className="mt-2 text-[12px] text-muted">Markdown 형식: ## 절 제목, ### 작은 제목, - 목록, | 표 |, &gt; 인용. ## 제목을 그대로 두면 절 구분이 유지됩니다.</p>
          </div>
        ) : ch.status === "writing" && html ? (
          <div>
            <p className="mb-4 flex items-center gap-2 rounded-lg bg-[#eef3f9] px-3 py-2 text-[13px] text-navy"><span className="spinner" /> 절 단위로 쓰는 중입니다. 다 쓴 절부터 보입니다.</p>
            <div className="prose-book max-w-[680px]" dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        ) : ch.status === "writing" ? (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <span className="spinner text-navy" style={{ width: 26, height: 26, borderWidth: 3 }} />
            <p className="font-bold text-ink">{sel + 1}{u}을 쓰고 있습니다</p>
            <p className="text-[13px] text-muted">{secs.length ? "절 하나에 보통 1~3분 걸립니다." : "보통 1~3분 걸립니다."}</p>
          </div>
        ) : html ? (
          <div className="prose-book max-w-[680px]" dangerouslySetInnerHTML={{ __html: html }} />
        ) : choosing ? null : (
          <div className="py-20 text-center text-muted">아직 본문이 없습니다. 위의 &quot;본문 쓰기 시작&quot;을 누르거나, 외부 AI로 쓴 파일을 넣으세요.</div>
        )}
      </article>
    </div>
  );
}

/** 외부 AI에게 다음 화 전개 후보를 받는 프롬프트 */
function branchPromptText(data: BookPayload, sel: number, options: { title: string; plan: string }[]) {
  const { book, chapters, structure, volumes } = data;
  const u = structure.unitName;
  const ch = chapters[sel];
  const recent = chapters
    .filter((c) => c.idx < sel && (c.recap || c.summary))
    .slice(-5)
    .map((c) => `[${c.idx + 1}${u}] ${c.title}: ${c.recap || c.summary}`)
    .join("\n");
  const state = chapters.filter((c) => c.idx < sel && c.storyState).at(-1);
  const later = chapters
    .filter((c) => c.idx > sel)
    .slice(0, 4)
    .map((c) => `${c.idx + 1}${u}. ${c.title} — ${c.summary}`)
    .join("\n");
  const vol = volumes[ch.volume - 1];
  return `연재물 「${book.title}」의 ${sel + 1}${u} 전개 후보 3개를 제안해 주세요. 작가가 하나를 골라 이어 씁니다.

[설정집]
${book.bibleMd.trim() || "(없음)"}
${vol ? `\n[${ch.volume}권 「${vol.title}」 줄기]\n${vol.arc}\n` : ""}
[최근 ${u}]
${recent || "(없음)"}
${state ? `\n[직전까지의 이야기 상태]\n${state.storyState}\n` : ""}
[원래 계획한 ${sel + 1}${u}]
${ch.title} — ${ch.summary}
${later ? `\n[그 뒤 계획]\n${later}\n` : ""}${options.length ? `\n[앱이 낸 후보 (참고, 겹치지 않게)]\n${options.map((o, k) => `${k + 1}안. ${o.title} — ${o.plan}`).join("\n")}\n` : ""}
[요구사항]
- 설정집과 권 줄기를 깨지 않는다. 직전 이야기 상태에서 자연스럽게 이어진다.
- 각 안은 아래 형식으로 쓴다:
제목: (${u} 제목)
계획: (이 ${u}에서 일어나는 일 2~3문장과 그 결과)`;
}

function RedoForm({ label, text, onText, onCancel, onGo, note }: { label: string; text: string; onText: (t: string) => void; onCancel: () => void; onGo: () => void; note?: string }) {
  return (
    <div className="mb-5 space-y-2 rounded-xl border border-navy/20 bg-[#f6f9fc] p-4">
      <div className="text-[13.5px] font-bold text-ink">{label}</div>
      <textarea className="textarea text-[13px]" rows={2} value={text} placeholder="바라는 점 (선택) — 예: 대화를 늘리고 긴장감 있게 / 사례를 하나 더 / 분량을 줄여서" onChange={(e) => onText(e.target.value)} />
      {note && <p className="text-[12px] text-muted">{note}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary btn-sm" onClick={onGo}>다시 쓰기</button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>취소</button>
      </div>
    </div>
  );
}

function StateBox({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg bg-bg p-3">
      <div className="mb-1 font-bold text-ink">{title}</div>
      <pre className="whitespace-pre-wrap font-sans leading-relaxed text-muted">{text}</pre>
    </div>
  );
}
