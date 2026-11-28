"use client";

import { IMAGE_STYLES, LIMITS, PRESETS, describe, fmtPages, sizing, suggestSections, type Preset, type Structure } from "@/lib/structure";

/** 책 구조 고르기: 프리셋 카드 + 숫자 조절 (하나를 바꾸면 나머지를 맞춘다) */
export function StructurePicker({ value, onChange, compact = false, imageOk }: { value: Structure; onChange: (s: Structure) => void; compact?: boolean; imageOk?: boolean }) {
  const s = value;
  const z = sizing(s);
  const set = (patch: Partial<Structure>, resuggest = true) => {
    const next = { ...s, ...patch };
    if (resuggest && next.preset !== "short") next.sectionsPerUnit = suggestSections(next);
    onChange(next);
  };
  const num = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));

  return (
    <div className="space-y-4">
      <div className={`grid gap-2.5 ${compact ? "grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2"}`}>
        {(Object.keys(PRESETS) as Preset[]).map((k) => (
          <button
            type="button"
            key={k}
            onClick={() => onChange(PRESETS[k].make())}
            className={`rounded-xl border p-3.5 text-left transition ${s.preset === k ? "border-navy bg-[#f2f6fb] ring-2 ring-navy/15" : "border-line hover:border-navy/40"}`}
          >
            <div className="font-bold text-ink">{PRESETS[k].label}</div>
            <div className="mt-0.5 text-[12px] text-muted">{PRESETS[k].hint}</div>
            {!compact && <div className="mt-1 text-[11.5px] font-semibold text-gold-ink">{PRESETS[k].example}</div>}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="field">
          <span>총 쪽수</span>
          <input
            className="input"
            type="number"
            min={10}
            max={LIMITS.pages}
            step={10}
            value={s.targetPages}
            onChange={(e) => set({ targetPages: num(e.target.value, 10, LIMITS.pages) })}
          />
        </label>
        <label className="field">
          <span>권 수</span>
          <input
            className="input"
            type="number"
            min={1}
            max={LIMITS.volumes}
            value={s.volumes}
            disabled={s.preset === "short"}
            onChange={(e) => {
              const volumes = num(e.target.value, 1, LIMITS.volumes);
              set({ volumes, units: Math.max(s.units, volumes) });
            }}
          />
        </label>
        <label className="field">
          <span>{s.unitName} 수 (책 전체)</span>
          <input
            className="input"
            type="number"
            min={2}
            max={LIMITS.units}
            value={s.units}
            onChange={(e) => set({ units: num(e.target.value, Math.max(2, s.volumes), LIMITS.units) })}
          />
        </label>
        <label className="field">
          <span>{s.unitName}당 쪽수</span>
          <input
            className="input"
            type="number"
            min={1}
            max={200}
            value={Math.round(z.unitPages)}
            onChange={(e) => {
              // 장당 쪽수를 바꾸면 장 수를 맞춘다 (총 쪽수 유지)
              const per = num(e.target.value, 1, 200);
              set({ units: Math.min(LIMITS.units, Math.max(2, s.volumes, Math.round(s.targetPages / per))) });
            }}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex rounded-lg bg-bg p-1 text-[13px] font-bold">
          {(["장", "화"] as const).map((u) => (
            <button key={u} type="button" onClick={() => set({ unitName: u }, false)} className={`rounded-md px-3 py-1.5 ${s.unitName === u ? "bg-white text-navy shadow-sm" : "text-muted"}`}>
              {u} 단위
            </button>
          ))}
        </div>
        {s.preset !== "short" && (
          <label className="field w-36">
            <span>{s.unitName}마다 절 수</span>
            <select className="select" value={s.sectionsPerUnit} onChange={(e) => set({ sectionsPerUnit: Number(e.target.value) }, false)}>
              {Array.from({ length: LIMITS.sections }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}절{n === suggestSections(s) ? " (권장)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {s.preset !== "short" && (
          <label className="flex cursor-pointer items-center gap-2 pb-2 text-[13px] text-ink">
            <input type="checkbox" checked={s.branching} onChange={(e) => set({ branching: e.target.checked }, false)} />
            {s.unitName}마다 다음 전개를 내가 고르기
          </label>
        )}
      </div>

      <ImageOptions value={s} onChange={onChange} imageOk={imageOk} />

      <p className="rounded-lg bg-bg px-3 py-2 text-[12.5px] leading-relaxed text-muted">
        <b className="text-ink">{describe(s)}</b>
        <br />
        {s.unitName}당 약 {z.perUnit.toLocaleString()}자
        {s.sectionsPerUnit > 0 && ` · 절당 약 ${z.perSection.toLocaleString()}자`}
        {s.volumes > 1 && ` · 권당 ${z.unitsPerVolume}${s.unitName}(약 ${fmtPages(z.unitsPerVolume * z.unitPages)}쪽)`} · AI 호출 약 {z.calls.toLocaleString()}번
        {s.preset === "serial" && " · 목차는 1권부터 만들고, 한 권을 다 쓰면 다음 권 목차를 만듭니다"}
        {z.perSection > 8000 && <span className="text-[var(--err)]"> · 절 하나가 너무 깁니다. 절 수를 늘리세요</span>}
      </p>
    </div>
  );
}

/** 그림: 장마다 몇 장, 어떤 화풍 (Codex 로그인으로 그린다) */
export function ImageOptions({ value, onChange, imageOk }: { value: Structure; onChange: (s: Structure) => void; imageOk?: boolean }) {
  const s = value;
  const preset = IMAGE_STYLES.find((x) => x.prompt === s.imageStyle);
  return (
    <div className="space-y-2 rounded-xl border border-line p-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[13.5px] font-bold text-ink">그림</span>
        <select className="select !h-9 !w-auto text-[13px]" value={s.images} disabled={imageOk === false} onChange={(e) => onChange({ ...s, images: Number(e.target.value) })}>
          <option value={0}>넣지 않음</option>
          {[1, 2, 3].map((n) => <option key={n} value={n}>{s.unitName}마다 {n}장</option>)}
        </select>
        {s.images > 0 && (
          <select
            className="select !h-9 !w-auto text-[13px]"
            value={preset?.id ?? "custom"}
            onChange={(e) => {
              const p = IMAGE_STYLES.find((x) => x.id === e.target.value);
              onChange({ ...s, imageStyle: p ? p.prompt : "" });
            }}
          >
            {IMAGE_STYLES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            <option value="custom">직접 적기</option>
          </select>
        )}
        <span className="text-[12px] text-muted">
          {imageOk === false ? "Codex 로그인(codex login)이 있어야 그릴 수 있습니다" : s.images > 0 ? `${s.unitName}을 다 쓰면 AI가 자리를 골라 그려 넣습니다 · 장당 30초~1분` : "Codex 로그인으로 그립니다 · 그림 안에 글자는 넣지 않습니다"}
        </span>
      </div>
      {s.images > 0 && !preset && (
        <textarea className="textarea text-[12.5px]" rows={2} value={s.imageStyle} placeholder="화풍을 영어로 적으면 가장 정확합니다. 예: soft pastel children's book illustration" onChange={(e) => onChange({ ...s, imageStyle: e.target.value })} />
      )}
    </div>
  );
}
