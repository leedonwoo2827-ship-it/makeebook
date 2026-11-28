"use client";

import { useEffect, useState } from "react";
import { api, fmtBytes, useNow } from "@/components/ui";
import { loadMe, useMe } from "@/components/me";
import type { ExportResult } from "@/lib/export";
import type { TabProps } from "./OutlineTab";

const FILE_INFO: Record<string, { label: string; desc: string; view?: boolean }> = {
  "store-package.zip": { label: "스토어 패키지 (전체)", desc: "아래 파일을 모두 묶은 zip" },
  "book.epub": { label: "EPUB 3", desc: "애플북스 · 구글 플레이북 · 교보 퍼플 전자책" },
  "ebook.pdf": { label: "전자책 PDF", desc: "표지 포함 · 쪽번호 목차 · 교보 퍼플 · 구글 플레이북", view: true },
  "print-interior.pdf": { label: "인쇄용 본문 PDF", desc: "재단 여백·재단선 · 좌우 쪽 여백 · POD/인쇄소", view: true },
  "print-cover.pdf": { label: "인쇄용 표지 전개도", desc: "뒤표지 + 책등 + 앞표지", view: true },
  "answers.pdf": { label: "정답 및 해설 (별책)", desc: "인쇄용 별책 PDF", view: true },
  "cover.jpg": { label: "표지 JPG", desc: "1600×2560 · 스토어 표지 업로드용", view: true },
  "mockup-3d.png": { label: "3D 책 목업", desc: "상세페이지·SNS 홍보용 PNG (투명 배경)", view: true },
  "metadata.txt": { label: "등록 정보", desc: "책 소개 · 키워드 · 분류 · 목차" },
};

export function ExportTab({ data, onData, toast }: TabProps) {
  const { book, chapters } = data;
  const last = data.lastExport as ExportResult | null;
  const [running, setRunning] = useState(false);
  const me = useMe();
  const locked = me?.mode === "hosted" && book.unlocked !== 1;
  const [unlocking, setUnlocking] = useState(false);

  async function unlock() {
    setUnlocking(true);
    try {
      onData(await api(`/api/books/${book.id}/unlock`, { method: "POST" }));
      await loadMe(true);
      toast("이용권 1장을 써서 다운로드를 열었습니다");
      setTimeout(() => window.location.reload(), 600);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setUnlocking(false);
    }
  }
  const [startedAt, setStartedAt] = useState(0);
  const now = useNow(500);
  const allDone = chapters.length > 0 && chapters.every((c) => c.contentMd.trim().length > 0);
  const stale = last && last.at < book.updatedAt - 1000;

  // 내보내는 동안 진행 단계를 받아 온다
  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      try {
        const d = await api<typeof data>(`/api/books/${book.id}`);
        if (d.exportStep) onData(d);
      } catch {
        /* 무시 */
      }
    }, 1500);
    return () => clearInterval(t);
  }, [running, book.id, onData]);

  async function run() {
    setRunning(true);
    setStartedAt(Date.now());
    try {
      onData(await api(`/api/books/${book.id}/export`, { method: "POST" }));
      toast("내보내기를 마쳤습니다");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setRunning(false);
    }
  }

  const ec = last?.epubcheck;
  return (
    <div className="space-y-6">
      <div className="card flex flex-col gap-4 p-6 md:flex-row md:items-center">
        <div className="flex-1">
          <h3 className="text-[17px] font-bold">스토어 제출 파일 만들기</h3>
          <p className="text-[13.5px] text-muted">
            표지 → EPUB 3 → 전자책 PDF → 인쇄용 PDF·표지 전개도 → 3D 목업 → EPUBCheck 검증 순서로 만들고 zip으로 묶습니다. 400쪽 기준 1분 안팎입니다. 판형·테마는 &quot;조판&quot; 탭에서 바꿉니다.
          </p>
          {!allDone && <p className="mt-1 text-[13px] font-semibold text-[var(--warn)]">아직 완성되지 않은 장이 있습니다. 지금 내보내면 빈 장이 포함됩니다.</p>}
          {stale && <p className="mt-1 text-[13px] font-semibold text-[var(--warn)]">마지막 내보내기 이후 내용이 바뀌었습니다. 다시 내보내세요.</p>}
        </div>
        <button className="btn btn-primary btn-lg" disabled={running} onClick={run}>
          {running ? <><span className="spinner" /> {data.exportStep ?? "만드는 중"}… {Math.round((now - startedAt) / 1000)}초</> : last ? "다시 내보내기" : "내보내기"}
        </button>
      </div>

      {locked && (
        <div className="card flex flex-col gap-3 border-gold p-6 md:flex-row md:items-center">
          <div className="flex-1">
            <h3 className="text-[16px] font-bold">파일 받기는 이용권이 필요합니다</h3>
            <p className="text-[13.5px] text-muted">
              조판 미리보기·내보내기 결과 확인은 무료입니다. 이용권 1장으로 이 책의 EPUB·전자책 PDF·인쇄용 PDF·표지·등록 정보를 모두 받을 수 있고, 이후 수정·재출력은 무제한입니다.
              (남은 이용권 {me?.user?.credits ?? 0}장)
            </p>
          </div>
          <button className="btn btn-primary btn-lg" disabled={unlocking || !me?.user || (me.user.credits < 1 && !me.user.isAdmin)} onClick={unlock}>
            {unlocking ? "여는 중…" : (me?.user?.credits ?? 0) > 0 || me?.user?.isAdmin ? "이용권 1장 쓰기" : "이용권이 없습니다"}
          </button>
        </div>
      )}

      {last && (
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <section className="card p-6">
            <h3 className="mb-3 text-[15px] font-bold">파일 받기</h3>
            <ul className="divide-y divide-line">
              {last.files.map(({ name }) => {
                const f = last.files.find((x) => x.name === name);
                const info = FILE_INFO[name] ?? { label: name, desc: "" };
                return (
                  <li key={name} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className={`font-bold ${name.endsWith(".zip") ? "text-navy" : "text-ink"}`}>{info.label}</div>
                      <div className="text-[12.5px] text-muted">{info.desc}{f ? ` · ${fmtBytes(f.size)}` : ""}</div>
                    </div>
                    {info.view && (!locked || name === "cover.jpg" || name === "mockup-3d.png") && (
                      <a className="btn btn-ghost btn-sm" href={`/api/books/${book.id}/files/${name}?inline`} target="_blank" rel="noreferrer">보기</a>
                    )}
                    {locked && name !== "cover.jpg" && name !== "mockup-3d.png" ? (
                      <span className="pill pill-gray">이용권 필요</span>
                    ) : (
                      <a className={`btn btn-sm ${name.endsWith(".zip") ? "btn-primary" : "btn-outline"}`} href={`/api/books/${book.id}/files/${name}`}>받기</a>
                    )}
                  </li>
                );
              })}
            </ul>
            {last.print && (
              <p className="mt-3 rounded-lg bg-bg p-3 text-[12.5px] text-ink">
                {last.print.trim} · 인쇄 본문 <b>{last.print.pages}쪽</b> · 전자책 PDF {last.print.ebookPages}쪽
                {last.print.answersPages ? ` · 정답 별책 ${last.print.answersPages}쪽` : ""} · 책등 {last.print.spineMm}mm
              </p>
            )}
            <p className="mt-3 text-[12px] text-muted">
              파일 위치: data/books/{book.id}/out/ · 마지막 내보내기 {new Date(last.at).toLocaleString("ko-KR")}
            </p>
          </section>

          <section className="card p-6">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[15px] font-bold">EPUBCheck 검증</h3>
              {ec?.available ? (
                <span className={`pill ${ec.fatal + ec.errors === 0 ? "pill-ok" : "pill-err"}`}>
                  {ec.fatal + ec.errors === 0 ? "● 통과" : "오류 있음"} · v{ec.version}
                </span>
              ) : (
                <span className="pill pill-warn">미설치</span>
              )}
            </div>
            {ec?.available ? (
              <>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <Count n={ec.fatal} label="치명적 오류" bad />
                  <Count n={ec.errors} label="오류" bad />
                  <Count n={ec.warnings} label="경고" />
                </div>
                {ec.messages.length > 0 && (
                  <ul className="mt-3 max-h-48 space-y-1 overflow-auto rounded-lg bg-bg p-3 text-[12px]">
                    {ec.messages.map((m, i) => (
                      <li key={i}><b>[{m.severity}] {m.id}</b> {m.location} — {m.message}</li>
                    ))}
                  </ul>
                )}
                <p className="mt-3 text-[12.5px] text-muted">Apple Books는 EPUBCheck 오류가 없어야 등록됩니다. 다른 스토어도 같은 기준을 씁니다.</p>
              </>
            ) : (
              <p className="text-[13px] text-muted">{ec?.note}</p>
            )}
          </section>

          <section className="card p-6 lg:col-span-2">
            <h3 className="mb-4 text-[15px] font-bold">스토어별 체크리스트</h3>
            <div className="grid gap-4 md:grid-cols-3">
              {last.checklist.map((s) => (
                <div key={s.store} className="rounded-xl border border-line p-4">
                  <div className="mb-2 font-bold text-ink">{s.store}</div>
                  <ul className="space-y-1.5 text-[13px]">
                    {s.items.map((it) => (
                      <li key={it.label} className="flex items-start gap-2">
                        <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-white ${it.ok === true ? "bg-[var(--ok)]" : it.ok === false ? "bg-[var(--err)]" : "bg-[#c7ced8]"}`}>
                          {it.ok === true ? "✓" : it.ok === false ? "!" : "·"}
                        </span>
                        <span>
                          {it.label}
                          {it.note && <span className="block text-[11.5px] text-muted">{it.note}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] text-muted">회색 항목은 앱이 확인할 수 없는 계정·정산 준비 사항입니다. 자세한 절차는 상단 메뉴의 &quot;출간 가이드&quot;를 보세요.</p>
          </section>
        </div>
      )}
    </div>
  );
}

function Count({ n, label, bad }: { n: number; label: string; bad?: boolean }) {
  return (
    <div className="rounded-lg bg-bg py-3">
      <div className={`text-[22px] font-extrabold ${n > 0 && bad ? "text-[var(--err)]" : "text-ink"}`}>{n}</div>
      <div className="text-[11.5px] text-muted">{label}</div>
    </div>
  );
}
