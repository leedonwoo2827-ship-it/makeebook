"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CoverFrame, KRW_PER_USD, StatusPill, api } from "@/components/ui";
import { useMe } from "@/components/me";
import type { Book } from "@/lib/db/schema";
import type { BookStats } from "@/lib/books";

type Row = Book & { done: number; total: number; stats: BookStats };
type Provider = { id: string; label: string; ok: boolean; detail: string };

const TYPE_LABEL: Record<string, string> = { practical: "실용·자기계발", exam: "수험·교재", essay: "에세이·교양", story: "동화·소설" };

export default function Home() {
  const [books, setBooks] = useState<Row[] | null>(null);
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const me = useMe();
  const hosted = me?.mode === "hosted";
  const guest = hosted && !me?.user;

  useEffect(() => {
    const load = () =>
      fetch("/api/books", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { books: [] }))
        .then((d: { books: Row[] }) => setBooks(d.books))
        .catch(() => setBooks([]));
    load();
    api<{ providers: Provider[] }>("/api/providers").then((d) => setProviders(d.providers)).catch(() => setProviders([]));
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  const totalChars = books?.reduce((s, b) => s + b.stats.chars, 0) ?? 0;
  const totalCost = books?.reduce((s, b) => s + b.stats.costUsd, 0) ?? 0;
  const finished = books?.filter((b) => b.status === "written").length ?? 0;

  return (
    <div className="space-y-8">
      <section className="grid gap-6 rounded-2xl bg-gradient-to-br from-white to-[#eef3f9] p-8 ring-1 ring-line md:grid-cols-[1.4fr_1fr]">
        <div>
          <span className="pill pill-gold">makeebook · 원고를 출판 수준 전자책으로</span>
          <h1 className="mt-4 text-[34px] font-extrabold leading-tight">
            원고만 넣으면
            <br />
            <span className="text-navy">조판·표지·스토어 등록 파일까지</span>
          </h1>
          <p className="mt-3 max-w-xl text-[15px] text-text">
            Claude·ChatGPT·한글·워드로 쓴 원고(MD·HWPX·DOCX·HTML·PDF)를 넣으면 출판사 수준으로 자동 조판해, 교보문고 퍼플·애플북스·구글
            플레이북에 올릴 EPUB·전자책 PDF·인쇄용 PDF·표지·등록 정보를 한 번에 만듭니다. 300~400쪽 수험서·단행본도 1분 안팎입니다.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {["HWPX·DOCX·PDF 가져오기", "문제·정답 자동 인식", "테마 4종 · 판형 5종", "쪽번호 목차·머리말", "인쇄용 재단선", "EPUB 3 + EPUBCheck", "3D 목업"].map((t) => (
              <span key={t} className="pill pill-gray">{t}</span>
            ))}
          </div>
          <div className="mt-6 flex gap-2">
            {guest ? (
              <Link href="/login?signup=1" className="btn btn-primary btn-lg">무료로 시작하기</Link>
            ) : (
              <Link href="/import" className="btn btn-primary btn-lg">원고 가져오기</Link>
            )}
            {!hosted && <Link href="/new" className="btn btn-outline btn-lg">AI로 새 책 쓰기</Link>}
            <Link href="/guide" className="btn btn-ghost btn-lg">출간 가이드</Link>
          </div>
        </div>
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[15px] font-bold">{hosted ? "AI 보조 (소개글)" : "AI 연결 상태"}</h2>
            <span className="text-[12px] text-muted">{hosted ? "서버 API" : "이 PC에 로그인된 구독"}</span>
          </div>
          <ul className="space-y-2.5">
            {(providers ?? [{ id: "claude", label: "Claude (구독)" }, { id: "codex", label: "Codex (구독)" }]).map((p) => {
              const pp = p as Provider;
              return (
                <li key={p.id} className="flex items-center justify-between rounded-lg bg-bg px-3 py-2.5">
                  <div>
                    <div className="text-[14px] font-bold text-ink">{p.label}</div>
                    <div className="max-w-[230px] truncate text-[12px] text-muted">{providers ? pp.detail : "확인 중…"}</div>
                  </div>
                  {providers ? (
                    <span className={`pill ${pp.ok ? "pill-ok" : "pill-err"}`}>{pp.ok ? "● 연결됨" : "연결 안 됨"}</span>
                  ) : (
                    <span className="spinner text-muted" />
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4 text-center">
            <Stat n={books?.length ?? 0} u="권" label="만든 책" />
            <Stat n={finished} u="권" label="원고 완성" />
            <Stat n={Math.round(totalChars / 1000)} u="천 자" label="생성 분량" />
          </div>
          {totalCost > 0 && (
            <p className="mt-3 rounded-lg bg-gold-soft/60 px-3 py-2 text-[12.5px] text-gold-ink">
              API로 같은 작업을 했다면 약 <b>{Math.round(totalCost * KRW_PER_USD).toLocaleString()}원</b> (구독이라 추가 비용 없음)
            </p>
          )}
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-[22px] font-extrabold">내 책</h2>
            <p className="text-[13.5px] text-muted">책을 눌러 목차 확인, 본문 생성, 표지, 내보내기를 진행합니다.</p>
          </div>
        </div>
        {books === null ? (
          <div className="card p-10 text-center text-muted"><span className="spinner" /> 불러오는 중…</div>
        ) : books.length === 0 ? (
          <div className="card flex flex-col items-center gap-3 p-12 text-center">
            <p className="text-[16px] font-bold text-ink">아직 만든 책이 없습니다</p>
            <p className="text-[14px] text-muted">{guest ? "로그인하면 원고를 넣어 바로 시작할 수 있습니다." : "원고 파일을 넣거나 AI로 새로 쓸 수 있습니다."}</p>
            <Link href={guest ? "/login" : "/import"} className="btn btn-primary mt-2">{guest ? "로그인" : "원고 가져오기"}</Link>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {books.map((b) => (
              <li key={b.id}>
                <Link href={`/books/${b.id}`} className="card flex gap-4 p-4 transition hover:border-navy/40 hover:shadow-[0_6px_18px_rgba(15,36,64,.08)]">
                  <CoverFrame src={`/api/books/${b.id}/cover?v=${b.updatedAt}`} width={86} />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <StatusPill status={b.status} />
                      <span className="pill pill-gray">{TYPE_LABEL[b.type]}</span>
                    </div>
                    <h3 className="line-clamp-2 text-[15.5px] font-bold leading-snug">{b.title || b.topic}</h3>
                    {b.subtitle && <p className="mt-0.5 line-clamp-1 text-[12.5px] text-muted">{b.subtitle}</p>}
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#edf1f6]">
                      <div className="h-full rounded-full bg-gradient-to-r from-navy to-gold" style={{ width: `${b.total ? (b.done / b.total) * 100 : 0}%` }} />
                    </div>
                    <p className="mt-1.5 text-[12px] text-muted">
                      {b.done}/{b.total || b.chapterCount}장 · {b.stats.chars.toLocaleString()}자 · {b.source === "import" ? "가져온 원고" : b.provider === "codex" ? "Codex" : "Claude"}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ n, u, label }: { n: number; u: string; label: string }) {
  return (
    <div>
      <div className="text-[22px] font-extrabold text-ink">
        {n.toLocaleString()}
        <span className="ml-0.5 text-[12px] font-bold">{u}</span>
      </div>
      <div className="text-[11.5px] text-muted">{label}</div>
    </div>
  );
}
