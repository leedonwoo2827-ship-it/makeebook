"use client";

import { useEffect, useState } from "react";
import { CoverFrame, api } from "@/components/ui";
import { COVER_TEMPLATE_META } from "@/lib/cover-meta";
import type { TabProps } from "./OutlineTab";

export function CoverTab({ data, onData, toast }: TabProps) {
  const { book } = data;
  const [template, setTemplate] = useState(book.coverTemplate);
  const [color, setColor] = useState(book.coverColor);
  const [author, setAuthor] = useState(book.author);
  const [publisher, setPublisher] = useState(book.publisher);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTemplate(book.coverTemplate);
    setColor(book.coverColor);
    setAuthor(book.author);
    setPublisher(book.publisher);
  }, [book.coverTemplate, book.coverColor, book.author, book.publisher]);

  const meta = COVER_TEMPLATE_META.find((t) => t.id === template) ?? COVER_TEMPLATE_META[0];
  const dirty = template !== book.coverTemplate || color !== book.coverColor || author !== book.author || publisher !== book.publisher;
  const previewSrc = `/api/books/${book.id}/cover?template=${template}&color=${encodeURIComponent(color)}&v=${book.updatedAt}`;

  async function save() {
    setSaving(true);
    try {
      onData(await api(`/api/books/${book.id}`, { method: "PATCH", json: { coverTemplate: template, coverColor: color, author, publisher } }));
      toast("표지를 저장했습니다");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="card space-y-5 p-6">
        <div>
          <h3 className="text-[15px] font-bold">템플릿</h3>
          <p className="text-[13px] text-muted">제목·부제·저자는 글자로 렌더링되어 한글이 깨지지 않습니다. 출력 크기는 1600×2560 JPG입니다.</p>
        </div>
        <ul className="grid grid-cols-3 gap-4 sm:grid-cols-6">
          {COVER_TEMPLATE_META.map((t) => (
            <li key={t.id}>
              <button
                onClick={() => { setTemplate(t.id); setColor(""); }}
                className={`flex w-full flex-col items-center gap-1.5 rounded-xl p-2 transition ${template === t.id ? "bg-[#f2f6fb] ring-2 ring-navy" : "hover:bg-bg"}`}
              >
                <CoverFrame src={`/api/books/${book.id}/cover?template=${t.id}&color=&v=${book.updatedAt}`} width={84} />
                <span className="text-[12.5px] font-bold text-ink">{t.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="field">
            <span>대표 색</span>
            <div className="flex items-center gap-2">
              <input type="color" className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-white p-1" value={color || meta.color} onChange={(e) => setColor(e.target.value)} />
              <button className="btn btn-ghost btn-sm" onClick={() => setColor("")}>기본색</button>
            </div>
          </label>
          <label className="field">
            <span>저자명</span>
            <input className="input" value={author} onChange={(e) => setAuthor(e.target.value)} />
          </label>
          <label className="field">
            <span>출판사(펴낸곳)</span>
            <input className="input" value={publisher} onChange={(e) => setPublisher(e.target.value)} />
          </label>
        </div>
        <p className="text-[12.5px] text-muted">제목·부제는 &quot;목차&quot; 탭에서 바꿀 수 있습니다.</p>
        <div className="flex justify-end">
          <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>{saving ? "저장 중…" : dirty ? "표지 저장" : "저장됨"}</button>
        </div>
      </div>
      <aside className="card flex flex-col items-center gap-3 p-6">
        <h3 className="self-start text-[15px] font-bold">미리보기 · {meta.label}</h3>
        <CoverFrame src={previewSrc} width={280} />
        <p className="text-center text-[12px] text-muted">{meta.desc}</p>
      </aside>
    </div>
  );
}
