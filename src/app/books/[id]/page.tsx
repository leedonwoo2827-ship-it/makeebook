"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CoverFrame, KRW_PER_USD, StatusPill, api, fmtDuration, useToast } from "@/components/ui";
import { OutlineTab } from "@/components/workspace/OutlineTab";
import { ManuscriptTab } from "@/components/workspace/ManuscriptTab";
import { CoverTab } from "@/components/workspace/CoverTab";
import { MetadataTab } from "@/components/workspace/MetadataTab";
import { ExportTab } from "@/components/workspace/ExportTab";
import { LogTab } from "@/components/workspace/LogTab";
import { TypesetTab } from "@/components/workspace/TypesetTab";
import type { BookPayload } from "@/lib/api";
import { useMe } from "@/components/me";
import { mmdStats } from "@/lib/mmd/normalize";
import { ReviewTab } from "@/components/workspace/ReviewTab";
import { stageAtLeast } from "@/lib/structure";

const MS_TABS = ["outline", "manuscript", "polish", "proof", "shape", "copyedit"];

const TYPE_LABEL: Record<string, string> = { practical: "실용·자기계발서", exam: "수험·교재 요약서", essay: "에세이·교양", story: "동화·소설" };
const TABS = [
  { id: "outline", label: "뿌리" },
  { id: "manuscript", label: "집필" },
  { id: "polish", label: "다듬기·탈고" },
  { id: "proof", label: "교정" },
  { id: "shape", label: "모양 교정" },
  { id: "copyedit", label: "교열" },
  { id: "typeset", label: "조판" },
  { id: "cover", label: "표지" },
  { id: "metadata", label: "스토어 정보" },
  { id: "export", label: "내보내기" },
  { id: "log", label: "생성 기록" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function Workspace() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<BookPayload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState<TabId>("outline");
  const [tabTouched, setTabTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const me = useMe();

  const load = useCallback(async () => {
    try {
      setData(await api<BookPayload>(`/api/books/${id}`));
    } catch {
      setNotFound(true);
    }
  }, [id]);

  useEffect(() => {
    void load();
    const es = new EventSource(`/api/books/${id}/events`);
    es.onmessage = () => void load();
    return () => es.close();
  }, [id, load]);

  // ?tab=typeset 처럼 주소로 첫 탭을 지정할 수 있다 (가져오기 직후 등)
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t && TABS.some((x) => x.id === t)) {
      setTab(t as TabId);
      setTabTouched(true);
    }
  }, []);

  // 진행 상태에 맞춰 첫 탭을 고른다 (사용자가 직접 바꾼 뒤에는 유지)
  useEffect(() => {
    if (!data || tabTouched) return;
    const s = data.book.status;
    const st = data.book.stage;
    setTab(
      st === "locked" ? "typeset" : st === "copyedit" ? "copyedit" : st === "shape" ? "shape" : st === "proof" ? "proof"
        : s === "writing" || s === "written" || s === "awaiting_choice" ? "manuscript" : "outline",
    );
  }, [data, tabTouched]);

  if (notFound) {
    return (
      <div className="card p-10 text-center">
        <p className="font-bold text-ink">책을 찾을 수 없습니다.</p>
        <Link href="/" className="btn btn-outline mt-4">내 책으로</Link>
      </div>
    );
  }
  if (!data) return <div className="card p-10 text-center text-muted"><span className="spinner" /> 불러오는 중…</div>;

  const { book, chapters, stats, queue } = data;
  const done = chapters.filter((c) => c.status === "done").length;
  const working = !!queue.running || queue.pending.length > 0;

  async function act(fn: () => Promise<BookPayload>, okMsg?: string) {
    setBusy(true);
    try {
      setData(await fn());
      if (okMsg) toast.show(okMsg);
    } catch (e) {
      toast.show((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const startWriting = () => act(() => api(`/api/books/${id}/generate`, { method: "POST" }), "본문 쓰기를 시작했습니다");

  async function remove() {
    if (!confirmDelete) return setConfirmDelete(true);
    try {
      await api(`/api/books/${id}`, { method: "DELETE" });
      router.push("/");
    } catch (e) {
      toast.show((e as Error).message, true);
    }
  }

  return (
    <div className="space-y-6">
      <section className="card flex flex-col gap-6 p-6 md:flex-row">
        <CoverFrame src={`/api/books/${id}/cover?v=${book.updatedAt}`} width={128} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill status={book.status} />
            <span className="pill pill-gray">{TYPE_LABEL[book.type]}</span>
            <span className="pill pill-gray">{book.source === "import" ? "가져온 원고" : book.provider === "codex" ? "Codex" : `Claude ${book.model || ""}`}</span>
          </div>
          <h1 className="mt-2 text-[26px] font-extrabold leading-tight">{book.title || "제목을 만드는 중…"}</h1>
          {book.subtitle && <p className="text-[15px] text-muted">{book.subtitle}</p>}
          {book.source !== "import" && <p className="mt-1 text-[13px] text-muted">주제: {book.topic}</p>}

          {book.source === "import" ? (
            (() => {
              const s = chapters.map((c) => mmdStats(c.contentMd));
              const sum = (k: "questions" | "answers" | "images") => s.reduce((a, x) => a + x[k], 0);
              return (
                <div className="mt-4 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
                  <Mini label="장" value={`${chapters.length}개`} />
                  <Mini label="분량" value={`${stats.chars.toLocaleString()}자`} />
                  <Mini label="문제 · 정답" value={`${sum("questions")} · ${sum("answers")}`} />
                  <Mini label="그림" value={`${sum("images")}개`} />
                </div>
              );
            })()
          ) : (
            <div className="mt-4 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
              <Mini label="진행" value={`${done}/${chapters.length || book.chapterCount}${data.structure.unitName}`} />
              <Mini label="분량" value={`${stats.chars.toLocaleString()}자`} />
              <Mini label="AI 작업 시간" value={stats.durationMs ? fmtDuration(stats.durationMs) : "-"} />
              <Mini
                label="API 환산 비용"
                value={stats.costUsd ? `${Math.round(stats.costUsd * KRW_PER_USD).toLocaleString()}원` : book.provider === "codex" ? "측정 불가" : "-"}
              />
            </div>
          )}

          {book.status === "error" && book.error && (
            <pre className="mt-4 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--err-soft)] p-3 text-[12.5px] text-[var(--err)]">{book.error}</pre>
          )}
          {book.status === "paused" && book.error && (
            <p className="mt-4 rounded-lg bg-[var(--gold-soft)] p-3 text-[13px] text-ink">{book.error}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-2 md:w-52">
          {working ? (
            <div className="rounded-xl bg-[#eef3f9] p-3 text-[13px] text-navy">
              <div className="flex items-center gap-2 font-bold"><span className="spinner" /> {queue.running ?? "대기 중"}</div>
              {queue.pending.length > 0 && <div className="mt-1 text-[12px] text-muted">다음: {queue.pending.join(", ")}</div>}
              <div className="mt-1 text-[12px] text-muted">창을 닫아도 계속 진행됩니다</div>
            </div>
          ) : book.status === "awaiting_choice" && me?.ai ? (
            <button className="btn btn-primary btn-lg" onClick={() => { setTab("manuscript"); setTabTouched(true); }}>다음 전개 고르기 →</button>
          ) : !me?.ai ? (
            <button className="btn btn-primary btn-lg" onClick={() => { setTab("typeset"); setTabTouched(true); }}>조판 보기 →</button>
          ) : book.status === "outline_ready" || ((book.status === "error" || book.status === "paused") && chapters.length > 0 && done < chapters.length) ? (
            <button className="btn btn-primary btn-lg" disabled={busy} onClick={startWriting}>
              {done > 0 ? "남은 장 이어 쓰기" : "본문 쓰기 시작 →"}
            </button>
          ) : book.status === "written" && book.stage !== "locked" ? (
            <button className="btn btn-primary btn-lg" onClick={() => { setTab((book.stage || "polish") as TabId); setTabTouched(true); }}>
              {book.stage ? "원고 다듬기 이어서 →" : "다듬기·탈고 →"}
            </button>
          ) : book.status === "written" ? (
            <button className="btn btn-primary btn-lg" onClick={() => { setTab("export"); setTabTouched(true); }}>
              내보내기 →
            </button>
          ) : book.status === "error" && chapters.length === 0 ? (
            <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => act(() => api(`/api/books/${id}/outline`, { method: "POST" }), "목차를 다시 만듭니다")}>
              목차 다시 만들기
            </button>
          ) : null}
          {!me?.remote && !me?.demo && <button className={`btn btn-sm ${confirmDelete ? "btn-danger" : "btn-ghost"}`} disabled={working} onClick={remove} onBlur={() => setConfirmDelete(false)}>
            {confirmDelete ? "한 번 더 누르면 삭제" : "책 삭제"}
          </button>}
        </div>
      </section>

      <div role="tablist" className="flex flex-wrap items-end border-b border-line">
        {TABS.filter((t) => !(t.id === "log" && (me?.mode === "hosted" || book.source === "import"))).map((t, k) => {
          const step = MS_TABS.indexOf(t.id);
          const doneStep =
            t.id === "outline" ? chapters.length > 0
              : t.id === "manuscript" ? chapters.length > 0 && done === chapters.length
              : t.id === "polish" ? stageAtLeast(book.stage, "proof")
              : t.id === "proof" ? stageAtLeast(book.stage, "shape")
              : t.id === "shape" ? stageAtLeast(book.stage, "copyedit")
              : t.id === "copyedit" ? book.stage === "locked"
              : false;
          return (
            <span key={t.id} className="flex items-end">
              {k === MS_TABS.length && <span className="mx-2 mb-2.5 h-5 w-px bg-line" aria-hidden />}
              <button role="tab" aria-selected={tab === t.id} className="tab" onClick={() => { setTab(t.id); setTabTouched(true); }}>
                {step >= 0 && <span className={`mr-1 text-[11px] ${doneStep ? "text-[var(--ok)]" : "text-muted"}`}>{doneStep ? "✓" : step + 1}</span>}
                {t.label}
              </button>
            </span>
          );
        })}
      </div>

      {tab === "outline" && <OutlineTab data={data} working={working} onData={setData} toast={toast.show} onStart={startWriting} />}
      {tab === "manuscript" && <ManuscriptTab data={data} onData={setData} toast={toast.show} />}
      {(tab === "polish" || tab === "proof" || tab === "shape" || tab === "copyedit") && (
        <ReviewTab key={tab} stage={tab} data={data} onData={setData} toast={toast.show} goTab={(t) => { setTab(t as TabId); setTabTouched(true); }} />
      )}
      {tab === "typeset" && book.stage !== "locked" && book.source !== "import" && (
        <p className="rounded-xl bg-gold-soft/60 px-4 py-3 text-[13px] text-gold-ink">
          아직 원고가 확정되지 않았습니다. 조판은 지금도 볼 수 있지만, 교정·교열 뒤 <b>원고 확정</b>을 하면 판이 바뀌지 않습니다.{" "}
          <button className="font-bold underline" onClick={() => { setTab("copyedit"); setTabTouched(true); }}>교열 탭으로</button>
        </p>
      )}
      {tab === "typeset" && <TypesetTab data={data} onData={setData} toast={toast.show} />}
      {tab === "cover" && <CoverTab data={data} onData={setData} toast={toast.show} />}
      {tab === "metadata" && <MetadataTab data={data} onData={setData} toast={toast.show} />}
      {tab === "export" && <ExportTab data={data} onData={setData} toast={toast.show} />}
      {tab === "log" && <LogTab data={data} />}
      {toast.node}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-bg px-3 py-2">
      <div className="text-[11.5px] text-muted">{label}</div>
      <div className="text-[15px] font-bold text-ink">{value}</div>
    </div>
  );
}
