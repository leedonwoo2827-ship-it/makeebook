"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/ui";
import { useMe } from "@/components/me";
import type { MetadataOut } from "@/lib/prompts";
import type { TabProps } from "./OutlineTab";

const EMPTY: MetadataOut = { description_short: "", description_long: "", author_bio: "", keywords: [], category: "", target_reader: "", price_krw: 0 };

export function MetadataTab({ data, onData, toast }: TabProps) {
  const server = (data.metadata as MetadataOut | null) ?? null;
  const me = useMe();
  const [m, setM] = useState<MetadataOut>(server ?? EMPTY);
  const [kw, setKw] = useState((server?.keywords ?? []).join(", "));
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (dirty || !server) return;
    setM(server);
    setKw(server.keywords.join(", "));
  }, [data.book.metadataJson]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof MetadataOut>(k: K, v: MetadataOut[K]) => {
    setM((s) => ({ ...s, [k]: v }));
    setDirty(true);
  };

  async function save() {
    try {
      onData(await api(`/api/books/${data.book.id}/metadata`, { method: "PUT", json: { ...m, keywords: kw } }));
      setDirty(false);
      toast("스토어 정보를 저장했습니다");
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function regen() {
    try {
      onData(await api(`/api/books/${data.book.id}/metadata`, { method: "POST" }));
      setDirty(false);
      toast("소개글을 다시 만듭니다. 잠시 후 반영됩니다");
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  const allDone = data.chapters.length > 0 && data.chapters.every((c) => c.status === "done");

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <div className="card space-y-4 p-6">
        {!server && (
          <p className="rounded-lg bg-bg px-4 py-3 text-[13.5px] text-muted">
            본문을 모두 쓰면 AI가 책 소개·키워드·분류·권장가를 자동으로 만듭니다. 직접 입력해도 됩니다.
          </p>
        )}
        <label className="field">
          <span>한 줄 소개</span>
          <input className="input" value={m.description_short} onChange={(e) => set("description_short", e.target.value)} maxLength={120} />
          <small>{m.description_short.length}/80자 권장</small>
        </label>
        <label className="field">
          <span>책 소개</span>
          <textarea className="textarea" rows={9} value={m.description_long} onChange={(e) => set("description_long", e.target.value)} />
          <small>{m.description_long.length.toLocaleString()}자</small>
        </label>
        <label className="field">
          <span>이런 분께 추천합니다</span>
          <textarea className="textarea" rows={3} value={m.target_reader} onChange={(e) => set("target_reader", e.target.value)} />
        </label>
        <label className="field">
          <span>저자 소개</span>
          <textarea className="textarea" rows={3} value={m.author_bio} onChange={(e) => set("author_bio", e.target.value)} />
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="field sm:col-span-3">
            <span>검색 키워드 (쉼표로 구분)</span>
            <input className="input" value={kw} onChange={(e) => { setKw(e.target.value); setDirty(true); }} />
          </label>
          <label className="field sm:col-span-2">
            <span>분류</span>
            <input className="input" value={m.category} onChange={(e) => set("category", e.target.value)} />
          </label>
          <label className="field">
            <span>권장 판매가 (원)</span>
            <input className="input" type="number" min={0} step={100} value={m.price_krw || ""} onChange={(e) => set("price_krw", Number(e.target.value))} />
          </label>
        </div>
        <div className="flex justify-end">
          <button className="btn btn-primary" disabled={!dirty} onClick={save}>{dirty ? "저장" : "저장됨"}</button>
        </div>
      </div>
      <aside className="space-y-3">
        <div className="card space-y-3 p-5">
          <h3 className="text-[15px] font-bold">스토어 등록 정보</h3>
          <p className="text-[13px] text-muted">여기 내용이 내보내기 묶음의 metadata.txt로 들어갑니다. 스토어 등록 화면에 그대로 붙여 넣으세요.</p>
          {me?.metadataAi && <button className="btn btn-outline w-full" disabled={!allDone} onClick={regen}>{server ? "AI로 다시 만들기" : "AI로 초안 만들기"}</button>}
          {!allDone && <p className="text-[12px] text-muted">본문이 모두 완성되어야 만들 수 있습니다.</p>}
        </div>
      </aside>
    </div>
  );
}
