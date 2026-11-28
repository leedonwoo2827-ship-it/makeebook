"use client";

import { useState } from "react";
import { useMe } from "@/components/me";
import type { BookPayload } from "@/lib/api";
import { planToMd } from "@/lib/outlineMd";
import { parseSections } from "@/lib/sections";

type Summary = {
  title: string | null;
  subtitle: string | null;
  bibleChanged: boolean;
  volumesChanged: boolean;
  chapters: number;
  renamed: { no: number; from: string; to: string }[];
  added: { no: number; title: string }[];
  removed: { no: number; title: string; chars: number }[];
  planChanged: number;
};

/** 구성안(설정집·권 줄기·목차)을 md로 주고(복사) 받는다(붙여넣기·워크스페이스) */
export function PlanExchange({
  data,
  onData,
  toast,
  disabled,
}: {
  data: BookPayload;
  onData: (d: BookPayload) => void;
  toast: (m: string, err?: boolean) => void;
  disabled: boolean;
}) {
  const { book, chapters, structure, volumes } = data;
  const me = useMe();
  const u = structure.unitName;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [src, setSrc] = useState<"paste" | "workspace">("paste");
  const [preview, setPreview] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);

  const md = () =>
    planToMd({
      title: book.title,
      subtitle: book.subtitle,
      bible: book.bibleMd,
      volumes,
      volumeCount: structure.volumes,
      unitName: u,
      chapters: chapters.map((c) => ({ title: c.title, summary: c.summary, volume: c.volume, sections: parseSections(c.sectionsJson).map((s) => ({ title: s.title, plan: s.plan })) })),
    });

  async function send(preview: boolean, from = src) {
    setBusy(true);
    try {
      const res = await fetch(`/api/books/${book.id}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(from === "workspace" ? { source: "workspace", preview } : { md: text, preview }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "실패");
      if (preview) setPreview(body.plan);
      else {
        onData(body);
        setPreview(null);
        setOpen(false);
        setText("");
        toast("구성안을 반영했습니다");
      }
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const p = preview;
  const nothing = p && !p.title && p.subtitle === null && !p.bibleChanged && !p.volumesChanged && !p.renamed.length && !p.added.length && !p.removed.length && !p.planChanged;

  return (
    <div className="card space-y-2 p-5">
      <h3 className="text-[15px] font-bold">구성안 주고받기</h3>
      <p className="text-[12.5px] text-muted">
        설정집·권 줄기·목차·절을 md 한 덩어리로 복사해 외부 AI나 메모장에서 고친 뒤, 그대로 붙여 넣으면 미리 보고 반영합니다. {u} 번호가 같으면 이미 쓴 본문은 그대로 따라갑니다.
      </p>
      <button
        className="btn btn-outline btn-sm w-full"
        onClick={() => {
          void navigator.clipboard.writeText(md());
          toast("구성안을 복사했습니다");
        }}
      >
        구성안 복사
      </button>
      <button className="btn btn-outline btn-sm w-full" disabled={disabled} onClick={() => { setOpen(!open); setSrc("paste"); setPreview(null); }}>
        고친 구성안 붙여넣기
      </button>
      {me?.ai && data.workspace && (
        <button className="btn btn-ghost btn-sm w-full" disabled={disabled || busy} onClick={() => { setSrc("workspace"); setOpen(false); void send(true, "workspace"); }}>
          워크스페이스에서 읽기 (00-설정집·00-목차)
        </button>
      )}
      {disabled && <p className="text-[11.5px] text-muted">저장하지 않은 편집이 있거나 작업 중이면 받아들일 수 없습니다.</p>}
      {open && (
        <div className="space-y-2">
          <textarea className="textarea font-mono text-[12px]" rows={10} value={text} placeholder={"# 책 제목\n부제: …\n\n=== 설정집 ===\n…\n\n=== 목차 ===\n### 1. 장 제목\n계획\n- 절 제목: 절 계획"} onChange={(e) => setText(e.target.value)} />
          <button className="btn btn-primary btn-sm w-full" disabled={busy || !text.trim()} onClick={() => send(true, "paste")}>
            미리 보기
          </button>
        </div>
      )}
      {p && (
        <div className="space-y-1.5 rounded-lg border border-line bg-bg p-3 text-[12.5px]">
          <div className="font-bold text-ink">{src === "workspace" ? "워크스페이스 구성안" : "붙여 넣은 구성안"} · {p.chapters}{u}</div>
          {nothing ? (
            <p className="text-muted">바뀐 것이 없습니다.</p>
          ) : (
            <ul className="space-y-0.5 text-muted">
              {p.title && <li>제목 → <b className="text-ink">{p.title}</b></li>}
              {p.subtitle !== null && <li>부제 → {p.subtitle || "(없음)"}</li>}
              {p.bibleChanged && <li>설정집 바뀜</li>}
              {p.volumesChanged && <li>권 줄기 바뀜</li>}
              {p.renamed.slice(0, 6).map((r) => <li key={r.no}>{r.no}{u} 제목: {r.from} → <b className="text-ink">{r.to}</b></li>)}
              {p.planChanged > 0 && <li>계획·절이 바뀐 {u} {p.planChanged}개</li>}
              {p.added.length > 0 && <li className="text-[var(--ok)]">새 {u} {p.added.length}개: {p.added.slice(0, 3).map((a) => a.title).join(", ")}</li>}
              {p.removed.length > 0 && (
                <li className="text-[var(--err)]">
                  빠지는 {u} {p.removed.length}개{p.removed.some((r) => r.chars) && " (본문 있는 장 포함 — 본문도 사라집니다)"}: {p.removed.slice(0, 3).map((r) => r.title).join(", ")}
                </li>
              )}
            </ul>
          )}
          <div className="flex gap-2 pt-1">
            <button className="btn btn-primary btn-sm flex-1" disabled={busy || !!nothing} onClick={() => send(false)}>반영</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setPreview(null)}>취소</button>
          </div>
        </div>
      )}
    </div>
  );
}
