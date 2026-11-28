"use client";

import { useRef, useState } from "react";
import type { BookPayload } from "@/lib/api";

type Change = { idx: number; title: string; beforeChars: number; afterChars: number; same: boolean };
type Result = { replaced: string[]; skipped: string[]; changes: Change[]; warnings: string[] };

/** 원고 파일로 바꾸기: 먼저 무엇이 바뀌는지 보여 주고, 확인하면 적용한다 */
export function ReimportBox({
  bookId,
  unit,
  locked,
  onData,
  toast,
  hint,
  workspace,
}: {
  bookId: string;
  unit: string;
  locked: boolean;
  onData: (d: BookPayload) => void;
  toast: (m: string, err?: boolean) => void;
  hint?: string;
  /** 이 PC의 워크스페이스 폴더 경로 (있으면 폴더에서 다시 읽기 버튼) */
  workspace?: string | null;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [fromWs, setFromWs] = useState(false);

  async function send(list: File[] | "workspace", dry: boolean) {
    setBusy(true);
    try {
      let res: Response;
      if (list === "workspace") {
        res = await fetch(`/api/books/${bookId}/workspace`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pull", preview: dry }) });
      } else {
        const fd = new FormData();
        for (const f of list) fd.append("files", f, f.name);
        res = await fetch(`/api/books/${bookId}/reimport${dry ? "?preview=1" : ""}`, { method: "POST", body: fd });
      }
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "실패");
      const r = body.reimport as Result;
      if (dry) {
        setPreview(r);
        if (!r.changes.length) toast(`맞는 ${unit}이 없습니다${r.skipped[0] ? `: ${r.skipped[0]}` : ""}`, true);
      } else {
        onData(body);
        setPreview(null);
        setFiles([]);
        setFromWs(false);
        toast(`${r.replaced.length}개 ${unit}을 바꿨습니다`);
      }
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const changed = preview?.changes.filter((c) => !c.same) ?? [];
  return (
    <div className="space-y-2">
      <button className="btn btn-outline btn-sm w-full" disabled={busy || locked} onClick={() => fileRef.current?.click()}>
        {busy ? "읽는 중…" : "원고 파일로 바꾸기"}
      </button>
      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        accept=".md,.markdown,.txt,.html,.htm,.docx,.hwpx,.pdf,.zip"
        onChange={(e) => {
          const list = e.target.files ? [...e.target.files] : [];
          if (!list.length) return;
          setFiles(list);
          setFromWs(false);
          void send(list, true);
        }}
      />
      {workspace && (
        <button className="btn btn-ghost btn-sm w-full" disabled={busy || locked} onClick={() => { setFromWs(true); void send("workspace", true); }}>
          워크스페이스에서 다시 읽기
        </button>
      )}
      <p className="text-[11.5px] leading-snug text-muted">{hint ?? `"01-${unit}제목.md" 파일(또는 zip)을 넣으면 번호(또는 제목)가 맞는 ${unit}을 바꿉니다. 바꾸기 전에 무엇이 바뀌는지 먼저 보여 줍니다.`}</p>
      {preview && (
        <div className="space-y-2 rounded-lg border border-line bg-bg p-3 text-[12.5px]">
          <div className="font-bold text-ink">
            바뀔 {unit} {changed.length}개{preview.changes.length - changed.length > 0 && <span className="font-normal text-muted"> · 같음 {preview.changes.length - changed.length}개</span>}
          </div>
          <ul className="max-h-48 space-y-0.5 overflow-auto">
            {changed.map((c) => (
              <li key={c.idx} className="flex justify-between gap-2">
                <span className="truncate">{c.idx + 1}{unit} {c.title}</span>
                <span className="shrink-0 text-muted">
                  {c.beforeChars.toLocaleString()} → <b className={c.afterChars < c.beforeChars * 0.7 ? "text-[var(--err)]" : "text-ink"}>{c.afterChars.toLocaleString()}</b>자
                </span>
              </li>
            ))}
          </ul>
          {preview.skipped.length > 0 && <p className="text-[var(--err)]">맞는 {unit} 없음: {preview.skipped.slice(0, 3).join(" · ")}</p>}
          {preview.warnings.length > 0 && <p className="text-muted">{preview.warnings.slice(0, 3).join(" · ")}</p>}
          <div className="flex gap-2">
            <button className="btn btn-primary btn-sm flex-1" disabled={busy || !changed.length} onClick={() => send(fromWs ? "workspace" : files, false)}>
              바꾸기
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => { setPreview(null); setFiles([]); setFromWs(false); }}>취소</button>
          </div>
        </div>
      )}
    </div>
  );
}
