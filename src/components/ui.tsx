"use client";

import { useEffect, useRef, useState } from "react";

export const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "준비", cls: "pill-gray" },
  outlining: { label: "목차 생성 중", cls: "pill-navy" },
  outline_ready: { label: "목차 확인 대기", cls: "pill-gold" },
  writing: { label: "본문 쓰는 중", cls: "pill-navy" },
  written: { label: "원고 완성", cls: "pill-ok" },
  paused: { label: "사용량 한도 · 일시정지", cls: "pill-gold" },
  awaiting_choice: { label: "다음 전개 고르기", cls: "pill-gold" },
  error: { label: "오류", cls: "pill-err" },
  pending: { label: "대기", cls: "pill-gray" },
  done: { label: "완료", cls: "pill-ok" },
};

export function StatusPill({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, cls: "pill-gray" };
  const busy = status === "outlining" || status === "writing";
  return (
    <span className={`pill ${s.cls}`}>
      {busy && <span className="spinner" style={{ width: 10, height: 10 }} />}
      {s.label}
    </span>
  );
}

/** 1600×2560 표지 HTML을 원하는 너비로 축소해 보여 준다 */
export function CoverFrame({ src, width }: { src: string; width: number }) {
  const scale = width / 1600;
  return (
    <div
      className="overflow-hidden rounded-md shadow-[0_6px_20px_rgba(15,36,64,.18)] ring-1 ring-black/5"
      style={{ width, height: 2560 * scale }}
    >
      <iframe
        src={src}
        title="표지 미리보기"
        scrolling="no"
        style={{ width: 1600, height: 2560, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0, pointerEvents: "none" }}
      />
    </div>
  );
}

export function useToast() {
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = (text: string, err = false) => {
    setMsg({ text, err });
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setMsg(null), 4000);
  };
  const node = msg ? (
    <div
      role="status"
      className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl px-5 py-3 text-[14px] font-semibold text-white shadow-lg ${msg.err ? "bg-red-700" : "bg-ink"}`}
    >
      {msg.text}
    </div>
  ) : null;
  return { show, node };
}

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `요청 실패 (${res.status})`);
  return data as T;
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function fmtDuration(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  return `${m}분 ${s % 60}초`;
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const KRW_PER_USD = 1400;
