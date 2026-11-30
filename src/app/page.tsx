"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CoverFrame, KRW_PER_USD, StatusPill, api } from "@/components/ui";
import { useMe } from "@/components/me";
import type { Book } from "@/lib/db/schema";
import type { BookStats } from "@/lib/books";
import { QuickStart } from "@/components/QuickStart";
import { bookStructure } from "@/lib/structure";

const unitOf = (b: Book) => bookStructure(b).unitName;

type Row = Book & { done: number; total: number; stats: BookStats };
type Provider = { id: string; label: string; ok: boolean; detail: string };

const TYPE_LABEL: Record<string, string> = { practical: "실용·자기계발", exam: "수험·교재", essay: "에세이·교양", story: "동화·소설" };

export default function Home() {
  const [books, setBooks] = useState<Row[] | null>(null);
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [imageOk, setImageOk] = useState(false);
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
    api<{ providers: Provider[]; image?: { ok: boolean } }>("/api/providers")
      .then((d) => {
        setProviders(d.providers);
        setImageOk(!!d.image?.ok);
      })
      .catch(() => setProviders([]));
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  const totalCost = books?.reduce((s, b) => s + b.stats.costUsd, 0) ?? 0;

  return (
    <div className="space-y-8">
      {!hosted && <QuickStart canAi={!!me?.ai} providers={providers} imageOk={imageOk} demo={!!me?.demo} />}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="card flex flex-col p-6">
          <span className="pill pill-gold w-fit">원고가 있으면</span>
          <h2 className="mt-3 text-[20px] font-extrabold">원고 가져오기</h2>
          <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-text">
            Claude·ChatGPT·한글·워드로 쓴 원고(MD·HWPX·DOCX·HTML·PDF)를 넣으면 조판해 EPUB·전자책 PDF·인쇄용 PDF·표지·등록 정보를 한 번에 만듭니다. 문제·정답도 자동으로 찾습니다.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {guest ? (
              <Link href="/login?signup=1" className="btn btn-primary">무료로 시작하기</Link>
            ) : (
              <Link href="/import" className="btn btn-primary">원고 가져오기 →</Link>
            )}
            <Link href="/guide" className="btn btn-ghost">출간 가이드</Link>
          </div>
        </div>
        <div className="card flex flex-col p-6">
          <span className="pill pill-gray w-fit">자세히 설계해서</span>
          <h2 className="mt-3 text-[20px] font-extrabold">AI로 새 책 (직접 설계)</h2>
          <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-text">
            책 구조(단행본 300쪽·17장, 연재 1,000쪽·5권·50화 등)와 독자·문체를 정하고, 설정집·목차(뿌리)를 확인·수정한 뒤 장·절 단위로 씁니다. 다듬기·교정·교열까지 이어집니다.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {me?.ai ? (
              <Link href="/new" className="btn btn-outline">AI로 새 책 쓰기 →</Link>
            ) : (
              <span className="text-[12.5px] text-muted">AI 집필은 makeebook을 켠 PC에서만 됩니다.</span>
            )}
            {providers && !hosted && (
              <span className="text-[12px] text-muted">
                {providers.map((p) => `${p.label.replace(" (구독)", "")} ${p.ok ? "●" : "○"}`).join(" · ")} · 그림 {imageOk ? "●" : "○"}
                {totalCost > 0 && ` · 지금까지 API 환산 약 ${Math.round(totalCost * KRW_PER_USD).toLocaleString()}원`}
              </span>
            )}
          </div>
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
                      {b.done}/{b.total || b.chapterCount}{unitOf(b)} · {b.stats.chars.toLocaleString()}자 · {b.source === "import" ? "가져온 원고" : b.provider === "codex" ? "Codex" : "Claude"}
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
