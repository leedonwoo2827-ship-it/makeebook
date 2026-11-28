"use client";

import { KRW_PER_USD, fmtDuration } from "@/components/ui";
import type { BookPayload } from "@/lib/api";

const TYPE: Record<string, string> = { outline: "목차", chapter: "본문", metadata: "소개글" };

/** AI 호출 기록. 2단계(호스팅) 원가 계산의 근거 데이터를 보여 준다. */
export function LogTab({ data }: { data: BookPayload }) {
  const { jobs, stats, book } = data;
  const perChapter = stats.chars && stats.costUsd ? (stats.costUsd / stats.chars) * 4000 : 0;
  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-4">
        <Box label="AI 호출" value={`${stats.calls}회`} />
        <Box label="입력 / 출력 토큰" value={`${(stats.inputTokens / 1000).toFixed(1)}k / ${(stats.outputTokens / 1000).toFixed(1)}k`} />
        <Box label="API 환산 비용" value={stats.costUsd ? `$${stats.costUsd.toFixed(3)} ≈ ${Math.round(stats.costUsd * KRW_PER_USD).toLocaleString()}원` : "-"} />
        <Box label="4,000자당 환산 비용" value={perChapter ? `${Math.round(perChapter * KRW_PER_USD).toLocaleString()}원` : "-"} />
      </section>
      <p className="rounded-xl bg-gold-soft/50 p-4 text-[13px] leading-relaxed text-gold-ink">
        로컬 버전은 구독 계정으로 동작하므로 추가 비용이 없습니다. &quot;API 환산 비용&quot;은 Claude CLI가 알려 주는, 같은 작업을 API로 했을 때의
        금액입니다. 호스팅 버전의 권당 원가와 요금제를 정하는 근거 데이터로 씁니다.
        {book.provider === "codex" && " Codex는 토큰 수만 기록되고 비용은 제공되지 않습니다."}
      </p>
      <section className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13px]">
          <thead className="bg-bg text-left text-[12px] text-muted">
            <tr>
              <th className="px-4 py-2.5">시각</th>
              <th className="px-4 py-2.5">작업</th>
              <th className="px-4 py-2.5">AI / 모델</th>
              <th className="px-4 py-2.5">상태</th>
              <th className="px-4 py-2.5 text-right">소요</th>
              <th className="px-4 py-2.5 text-right">입력</th>
              <th className="px-4 py-2.5 text-right">출력</th>
              <th className="px-4 py-2.5 text-right">환산 비용</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {jobs.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-muted">아직 기록이 없습니다.</td></tr>
            )}
            {jobs.slice().reverse().map((j) => (
              <tr key={j.id} title={j.error ?? undefined}>
                <td className="px-4 py-2.5 text-muted">{new Date(j.startedAt).toLocaleTimeString("ko-KR")}</td>
                <td className="px-4 py-2.5 font-semibold text-ink">{TYPE[j.type] ?? j.type}{j.chapterIdx !== null ? ` ${j.chapterIdx + 1}장` : ""}</td>
                <td className="px-4 py-2.5">{j.provider} / {j.model || "-"}</td>
                <td className="px-4 py-2.5">
                  <span className={`pill ${j.status === "done" ? "pill-ok" : j.status === "error" ? "pill-err" : "pill-navy"}`}>
                    {j.status === "done" ? "완료" : j.status === "error" ? "오류" : "진행 중"}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">{j.durationMs ? fmtDuration(j.durationMs) : "-"}</td>
                <td className="px-4 py-2.5 text-right">{j.inputTokens?.toLocaleString() ?? "-"}</td>
                <td className="px-4 py-2.5 text-right">{j.outputTokens?.toLocaleString() ?? "-"}</td>
                <td className="px-4 py-2.5 text-right">{j.costUsd ? `$${j.costUsd.toFixed(4)}` : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Box({ label, value }: { label: string; value: string }) {
  return (
    <div className="card px-4 py-3">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="mt-0.5 text-[16px] font-extrabold text-ink">{value}</div>
    </div>
  );
}
