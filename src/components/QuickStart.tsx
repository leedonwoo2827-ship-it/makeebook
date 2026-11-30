"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/components/ui";
import { PRESETS } from "@/lib/structure";

const TYPES = [
  { id: "practical", label: "실용서" },
  { id: "essay", label: "에세이" },
  { id: "exam", label: "수험서" },
  { id: "story", label: "소설·동화" },
];

const EXAMPLES = [
  { type: "practical", text: "신입사원을 위한 보고서 잘 쓰는 법" },
  { type: "practical", text: "엑셀 몰라도 되는 업무 자동화 입문" },
  { type: "essay", text: "15년 차 교육기획자가 본 좋은 수업" },
  { type: "exam", text: "컴퓨터활용능력 2급 필기 핵심 요약" },
];

type Provider = { id: string; ok: boolean };

/** 첫 화면: 한 줄만 쓰면 뿌리(설정집·목차)부터 본문까지 알아서 쓴다 */
export function QuickStart({ canAi, providers, imageOk, demo }: { canAi: boolean; providers: Provider[] | null; imageOk: boolean; demo?: boolean }) {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [type, setType] = useState("practical");
  const [pics, setPics] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  async function go() {
    const t = topic.trim();
    if (t.length < 2) {
      setErr("어떤 책인지 한 줄 적어 주세요");
      ref.current?.focus();
      return;
    }
    setBusy(true);
    setErr("");
    const provider = providers?.find((p) => p.ok)?.id ?? "claude";
    try {
      let author = "";
      try {
        author = JSON.parse(localStorage.getItem("makeebook:author") ?? "{}").author ?? "";
      } catch {
        /* 무시 */
      }
      const r = await api<{ id: string }>("/api/books", {
        method: "POST",
        json: {
          quick: true,
          type,
          topic: t.slice(0, 200),
          notes: t.length > 200 ? t : "",
          provider,
          model: provider === "claude" ? "sonnet" : "",
          author,
          structure: { ...PRESETS.short.make(), unitName: type === "story" ? "화" : "장", images: pics && imageOk ? 2 : 0 },
        },
      });
      router.push(`/books/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl bg-gradient-to-b from-white to-[#eef3f9] px-5 py-12 text-center ring-1 ring-line sm:px-10">
      <span className="pill pill-gold">우리 회사 사람 누구나 저자로</span>
      <h1 className="mx-auto mt-5 max-w-3xl text-[34px] font-extrabold leading-[1.2] sm:text-[44px]">
        한 줄이면 <span className="text-navy">책이 됩니다.</span>
      </h1>
      <p className="mx-auto mt-3 max-w-2xl text-[15.5px] leading-relaxed text-text">
        아는 것을 한 줄로 적으면 AI가 설정집과 목차를 짜고, 장마다 본문을 써 나갑니다. 다 쓰면 다듬기·교정을 거쳐 전자책과 인쇄용 파일로 내보냅니다.
      </p>

      <div className="relative mx-auto mt-7 max-w-3xl rounded-2xl bg-white text-left shadow-[0_10px_40px_rgba(15,36,64,.10)] ring-1 ring-line">
        <textarea
          ref={ref}
          className="block h-32 w-full resize-none rounded-2xl bg-transparent px-5 pb-14 pt-4 text-[16px] text-ink outline-none placeholder:text-muted/70"
          placeholder={canAi ? "예: 사내 강사를 위한 30분 강의 설계법" : demo ? "샘플 사이트에서는 쓸 수 없습니다 — 아래 '내 책'의 샘플을 둘러보세요" : "AI 집필은 makeebook을 켠 PC에서만 됩니다"}
          value={topic}
          disabled={!canAi || busy}
          maxLength={1000}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void go();
            }
          }}
        />
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-1.5">
          <select className="select !h-8 !w-auto !rounded-full !py-0 text-[12.5px]" value={type} disabled={!canAi || busy} onChange={(e) => setType(e.target.value)} aria-label="책 종류">
            {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <label className={`flex items-center gap-1.5 rounded-full bg-bg px-3 py-1.5 text-[12.5px] font-bold ${imageOk ? "text-ink" : "text-muted"}`} title={imageOk ? "장마다 그림 2장을 그려 넣습니다 (Codex 로그인)" : "Codex 로그인(codex login)이 있어야 그림을 그립니다"}>
            <input type="checkbox" checked={pics && imageOk} disabled={!canAi || busy || !imageOk} onChange={(e) => setPics(e.target.checked)} />
            그림 넣기
          </label>
          <span className="hidden text-[11.5px] text-muted sm:inline">약 30쪽 매뉴얼·소책자{pics && imageOk ? " · 장마다 그림 2장" : ""}</span>
          <button
            type="button"
            aria-label="책 만들기 시작"
            disabled={!canAi || busy}
            onClick={go}
            className="ml-auto flex h-10 w-10 items-center justify-center rounded-full bg-navy text-[18px] font-bold text-white transition hover:opacity-90 disabled:opacity-40"
          >
            {busy ? <span className="spinner" /> : "↑"}
          </button>
        </div>
      </div>
      {err && <p className="mt-3 text-[13px] text-[var(--err)]">{err}</p>}

      {canAi && (
        <div className="mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-2">
          {EXAMPLES.map((x) => (
            <button
              key={x.text}
              type="button"
              className="rounded-full border border-line bg-white px-4 py-2 text-[13.5px] text-ink transition hover:border-navy/40"
              onClick={() => { setTopic(x.text); setType(x.type); ref.current?.focus(); }}
            >
              {x.text}
            </button>
          ))}
        </div>
      )}
      <p className="mt-5 text-[12.5px] text-muted">
        이 PC의 Claude·Codex 구독으로 씁니다 · 단행본·연재처럼 긴 책은{" "}
        <Link href={`/new?${new URLSearchParams({ topic: topic.trim(), type }).toString()}`} className="font-bold text-navy underline">
          직접 설계로 →
        </Link>
      </p>
    </section>
  );
}
