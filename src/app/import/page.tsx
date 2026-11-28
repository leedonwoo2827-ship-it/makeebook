"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, fmtBytes, useToast } from "@/components/ui";
import { mdToXhtml } from "@/lib/export/markdown";
import { externalWritingPrompt } from "@/lib/mmd/guide";
import { mmdStats } from "@/lib/mmd/normalize";
import type { DraftChapter, ImportDraft } from "@/lib/import/types";

const ROLE_LABEL: Record<string, string> = { front: "앞부분(머리말)", body: "본문", answers: "정답·해설", appendix: "부록" };
const TYPES = [
  { id: "practical", label: "실용·자기계발서" },
  { id: "exam", label: "수험서·교재" },
  { id: "essay", label: "에세이·교양" },
  { id: "story", label: "동화·소설" },
];
const ACCEPT = ".md,.markdown,.txt,.html,.htm,.docx,.hwpx,.pdf,.zip,.png,.jpg,.jpeg,.gif,.svg,.webp";

type Phase = "pick" | "running" | "review";

export default function ImportPage() {
  const router = useRouter();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>("pick");
  const [files, setFiles] = useState<File[]>([]);
  const [split, setSplit] = useState("auto");
  const [drag, setDrag] = useState(false);
  const [jobId, setJobId] = useState("");
  const [step, setStep] = useState("");
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [chapters, setChapters] = useState<DraftChapter[]>([]);
  const [meta, setMeta] = useState({ title: "", subtitle: "", author: "", publisher: "", type: "practical" });
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dirInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("makeebook:author") ?? "{}");
      setMeta((m) => ({ ...m, author: saved.author ?? "", publisher: saved.publisher ?? "" }));
    } catch {
      /* 무시 */
    }
  }, []);

  // 분석 진행 상황 받아 오기
  useEffect(() => {
    if (phase !== "running" || !jobId) return;
    const t = setInterval(async () => {
      try {
        const r = await api<{ status: string; step: string; error: string | null; draft: ImportDraft | null }>(`/api/import/${jobId}`);
        setStep(r.step);
        if (r.status === "error") {
          toast.show(r.error ?? "가져오기 실패", true);
          setPhase("pick");
        } else if (r.status === "done" && r.draft) {
          setDraft(r.draft);
          setChapters(r.draft.chapters);
          setMeta((m) => ({ ...m, title: r.draft!.title, subtitle: r.draft!.subtitle, type: r.draft!.suggestedType }));
          setSel(0);
          setPhase("review");
        }
      } catch {
        /* 다음 차례에 다시 */
      }
    }, 800);
    return () => clearInterval(t);
  }, [phase, jobId, toast]);

  function addFiles(list: FileList | File[]) {
    const arr = [...list].filter((f) => f.size > 0);
    setFiles((prev) => {
      const names = new Set(prev.map((f) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name));
      return [...prev, ...arr.filter((f) => !names.has((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name))];
    });
  }

  async function start() {
    if (!files.length) return;
    setBusy(true);
    try {
      const fd = new FormData();
      for (const f of files) {
        fd.append("files", f, f.name);
        const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
        if (rel) fd.append(`path:${f.name}`, rel);
      }
      fd.append("split", split);
      const res = await fetch("/api/import", { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "업로드 실패");
      setJobId(body.id);
      setStep("업로드 완료, 분석을 시작합니다");
      setPhase("running");
    } catch (e) {
      toast.show((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const edit = (i: number, patch: Partial<DraftChapter>) => setChapters((cs) => cs.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  const move = (i: number, d: -1 | 1) =>
    setChapters((cs) => {
      const j = i + d;
      if (j < 0 || j >= cs.length) return cs;
      const n = cs.slice();
      [n[i], n[j]] = [n[j], n[i]];
      setSel(j);
      return n;
    });
  const mergeUp = (i: number) =>
    setChapters((cs) => {
      if (i === 0) return cs;
      const n = cs.slice();
      n[i - 1] = { ...n[i - 1], contentMd: `${n[i - 1].contentMd}\n\n## ${n[i].title}\n\n${n[i].contentMd}`.trim() };
      n.splice(i, 1);
      setSel(i - 1);
      return n;
    });
  const remove = (i: number) => {
    setChapters((cs) => cs.filter((_, k) => k !== i));
    setSel((s) => Math.max(0, Math.min(s, chapters.length - 2)));
  };

  async function confirm() {
    if (!meta.title.trim()) return toast.show("책 제목을 입력하세요", true);
    setBusy(true);
    try {
      localStorage.setItem("makeebook:author", JSON.stringify({ author: meta.author, publisher: meta.publisher }));
      const r = await api<{ bookId: string }>(`/api/import/${jobId}/confirm`, { method: "POST", json: { ...meta, chapters } });
      router.push(`/books/${r.bookId}?tab=typeset`);
    } catch (e) {
      toast.show((e as Error).message, true);
      setBusy(false);
    }
  }

  const totals = useMemo(() => {
    const s = chapters.map((c) => mmdStats(c.contentMd));
    return {
      chars: s.reduce((a, x) => a + x.chars, 0),
      questions: s.reduce((a, x) => a + x.questions, 0),
      answers: s.reduce((a, x) => a + x.answers, 0),
      images: s.reduce((a, x) => a + x.images, 0),
      boxes: s.reduce((a, x) => a + x.boxes, 0),
    };
  }, [chapters]);

  const cur = chapters[sel];
  const previewHtml = useMemo(
    () => (cur ? mdToXhtml(cur.contentMd).replace(/src="assets\//g, `src="/api/import/${jobId}/assets/`) : ""),
    [cur, jobId],
  );

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-[26px] font-extrabold">원고 가져오기</h1>
        <p className="text-[14.5px] text-muted">
          Claude·Codex 데스크톱이나 한글·워드로 쓴 원고를 넣으면 장을 나누고 문제·정답·박스·그림을 찾아 조판할 준비를 합니다.
        </p>
      </section>

      {phase === "pick" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="card space-y-4 p-6">
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
              className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition ${drag ? "border-navy bg-[#f2f6fb]" : "border-line bg-bg"}`}
            >
              <div className="text-[15px] font-bold text-ink">파일을 여기에 끌어다 놓으세요</div>
              <div className="text-[13px] text-muted">MD · TXT · HTML · DOCX · HWPX · PDF · ZIP(원고 + 그림 폴더) — 여러 개 가능, 파일 이름 순서 = 장 순서</div>
              <div className="flex gap-2">
                <button className="btn btn-outline btn-sm" onClick={() => fileInput.current?.click()}>파일 선택</button>
                <button className="btn btn-ghost btn-sm" onClick={() => dirInput.current?.click()}>폴더 선택</button>
              </div>
              <input ref={fileInput} type="file" multiple accept={ACCEPT} hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
              <input
                ref={dirInput}
                type="file"
                multiple
                hidden
                onChange={(e) => e.target.files && addFiles(e.target.files)}
                {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
              />
            </div>

            {files.length > 0 && (
              <ul className="max-h-64 divide-y divide-line overflow-auto rounded-xl border border-line">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center gap-3 px-3 py-2 text-[13px]">
                    <span className="pill pill-gray">{f.name.split(".").pop()?.toUpperCase()}</span>
                    <span className="min-w-0 flex-1 truncate">{(f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name}</span>
                    <span className="text-muted">{fmtBytes(f.size)}</span>
                    <button className="text-muted hover:text-[var(--err)]" onClick={() => setFiles((fs) => fs.filter((_, k) => k !== i))}>✕</button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-end gap-3">
              <label className="field min-w-[260px]">
                <span>장 나누기</span>
                <select value={split} onChange={(e) => setSplit(e.target.value)}>
                  <option value="auto">자동 (PDF 책갈피 → # 제목 → 파일 단위)</option>
                  <option value="h1"># 제목마다 한 장</option>
                  <option value="h2">## 제목마다 한 장 (# 은 부/과목)</option>
                  <option value="file">파일 하나 = 한 장</option>
                </select>
              </label>
              <button className="btn btn-primary btn-lg ml-auto" disabled={!files.length || busy} onClick={start}>
                {busy ? "올리는 중…" : `가져오기 (${files.length}개)`}
              </button>
            </div>
            <p className="text-[12.5px] text-muted">
              PDF는 글자가 들어 있는 PDF만 됩니다(스캔본 불가). 원본이 있다면 HWPX·DOCX·HTML·MD가 더 정확합니다. 구형 HWP는 한글에서 &quot;HWPX로 저장&quot; 후 올려 주세요.
            </p>
          </div>

          <aside className="card h-fit space-y-3 p-6">
            <h3 className="text-[15px] font-bold">원고를 AI로 쓴다면</h3>
            <p className="text-[13px] text-muted">
              아래 규칙을 Claude 데스크톱·Codex 데스크톱에 붙여 넣고 쓰면 문제·정답·박스·그림이 자동으로 정확히 조판됩니다.
            </p>
            <div className="flex gap-2">
              <button className="btn btn-outline btn-sm" onClick={() => { void navigator.clipboard.writeText(externalWritingPrompt()); toast.show("작성 규칙 프롬프트를 복사했습니다"); }}>
                프롬프트 복사
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowGuide((v) => !v)}>{showGuide ? "접기" : "규칙 보기"}</button>
            </div>
            {showGuide && <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-bg p-3 text-[12px] leading-relaxed">{externalWritingPrompt()}</pre>}
            <p className="text-[12px] text-muted">책마다 목차가 들어간 프롬프트는 책 작업 화면의 목차 탭에서 받을 수 있습니다.</p>
          </aside>
        </div>
      )}

      {phase === "running" && (
        <div className="card flex items-center gap-3 p-10 text-[15px] text-navy">
          <span className="spinner" /> {step || "분석 중…"}
        </div>
      )}

      {phase === "review" && draft && (
        <div className="space-y-6">
          <div className="card grid gap-4 p-6 md:grid-cols-5">
            <label className="field md:col-span-2"><span>책 제목</span><input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></label>
            <label className="field md:col-span-3"><span>부제</span><input value={meta.subtitle} onChange={(e) => setMeta({ ...meta, subtitle: e.target.value })} /></label>
            <label className="field"><span>지은이</span><input value={meta.author} onChange={(e) => setMeta({ ...meta, author: e.target.value })} /></label>
            <label className="field"><span>펴낸곳</span><input value={meta.publisher} onChange={(e) => setMeta({ ...meta, publisher: e.target.value })} /></label>
            <label className="field">
              <span>책 유형 (조판 테마 기본값)</span>
              <select value={meta.type} onChange={(e) => setMeta({ ...meta, type: e.target.value })}>
                {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
            <div className="flex items-end gap-2 md:col-span-2">
              <button className="btn btn-ghost" onClick={() => { setPhase("pick"); setDraft(null); }}>다시 올리기</button>
              <button className="btn btn-primary btn-lg ml-auto" disabled={busy || !chapters.length} onClick={confirm}>
                {busy ? "만드는 중…" : "이대로 책 만들기 →"}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-[13px]">
            <span className="pill pill-gray">{chapters.length}개 장</span>
            <span className="pill pill-gray">{totals.chars.toLocaleString()}자 (약 {Math.round(totals.chars / 900).toLocaleString()}쪽)</span>
            <span className="pill pill-gray">문제 {totals.questions}</span>
            <span className="pill pill-gray">정답·해설 {totals.answers}</span>
            <span className="pill pill-gray">박스 {totals.boxes}</span>
            <span className="pill pill-gray">그림 {totals.images}</span>
            {draft.files.map((f) => <span key={f.name} className="pill pill-gold">{f.kind} · {f.name.split("/").pop()}</span>)}
          </div>
          {draft.warnings.length > 0 && (
            <details className="card p-4 text-[13px]">
              <summary className="cursor-pointer font-bold text-[var(--warn)]">확인할 점 {draft.warnings.length}개</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">{draft.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </details>
          )}

          <div className="grid gap-6 xl:grid-cols-[520px_1fr]">
            <div className="card divide-y divide-line overflow-hidden">
              {chapters.map((c, i) => {
                const s = mmdStats(c.contentMd);
                return (
                  <div key={i} className={`space-y-2 p-3 ${sel === i ? "bg-[#f2f6fb]" : ""}`} onClick={() => setSel(i)}>
                    <div className="flex items-center gap-2">
                      <span className="w-7 text-right text-[12px] font-bold text-muted">{i + 1}</span>
                      <input className="min-w-0 flex-1 rounded-md border border-line px-2 py-1 text-[13.5px] font-bold" value={c.title} onChange={(e) => edit(i, { title: e.target.value })} />
                      <select className="rounded-md border border-line px-1 py-1 text-[12px]" value={c.role} onChange={(e) => edit(i, { role: e.target.value as DraftChapter["role"] })}>
                        {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div className="flex items-center gap-2 pl-9">
                      <input className="min-w-0 flex-1 rounded-md border border-line px-2 py-0.5 text-[12px]" placeholder="부·과목 (비우면 없음)" value={c.part} onChange={(e) => edit(i, { part: e.target.value })} />
                      <span className="whitespace-nowrap text-[11.5px] text-muted">
                        {s.chars.toLocaleString()}자{s.questions ? ` · 문제${s.questions}` : ""}{s.answers ? ` · 정답${s.answers}` : ""}{s.images ? ` · 그림${s.images}` : ""}
                      </span>
                      <div className="flex gap-0.5 text-[12px]">
                        <button className="rounded px-1.5 hover:bg-white" title="위로" onClick={(e) => { e.stopPropagation(); move(i, -1); }}>↑</button>
                        <button className="rounded px-1.5 hover:bg-white" title="아래로" onClick={(e) => { e.stopPropagation(); move(i, 1); }}>↓</button>
                        <button className="rounded px-1.5 hover:bg-white" title="앞 장에 합치기" disabled={i === 0} onClick={(e) => { e.stopPropagation(); mergeUp(i); }}>⤒합침</button>
                        <button className="rounded px-1.5 text-[var(--err)] hover:bg-white" title="빼기" onClick={(e) => { e.stopPropagation(); remove(i); }}>✕</button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="card overflow-hidden">
              <div className="border-b border-line px-5 py-3 text-[13px] text-muted">
                미리보기 · {cur?.title} {cur?.sourceFile ? `· ${cur.sourceFile.split("/").pop()}` : ""}
              </div>
              <article className="prose-book max-h-[75vh] overflow-auto p-6" dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </div>
          </div>
        </div>
      )}
      {toast.node}
    </div>
  );
}
