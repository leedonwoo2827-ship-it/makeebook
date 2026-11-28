"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useToast } from "@/components/ui";
import { useMe } from "@/components/me";
import Link from "next/link";
import { StructurePicker } from "@/components/workspace/StructurePicker";
import { PRESETS, type Structure } from "@/lib/structure";

const TYPES = [
  { id: "practical", label: "실용·자기계발서", hint: "노하우를 단계별로. 사례·체크리스트 포함", example: "30대 직장인을 위한 퇴근 후 2시간 시간관리", audience: "자기계발에 관심 있는 20~40대 직장인", tone: "친근하고 실용적으로" },
  { id: "exam", label: "수험·교재 요약서", hint: "핵심 개념·비교표·암기 포인트·확인 문제", example: "SQLD 1과목 데이터 모델링 핵심 요약", audience: "SQLD 시험을 처음 준비하는 비전공자", tone: "명료하고 시험에 바로 쓰이게" },
  { id: "essay", label: "에세이·교양", hint: "경험과 생각을 부드러운 문장으로", example: "도시의 새벽을 걷는 사람들", audience: "잔잔한 글을 좋아하는 성인 독자", tone: "담담하고 따뜻하게" },
  { id: "story", label: "동화·소설", hint: "인물과 사건이 이어지는 이야기", example: "구름을 모으는 고양이 미루", audience: "5~8세 어린이와 읽어 주는 부모", tone: "다정하고 리듬감 있게" },
];

type Provider = { id: string; label: string; ok: boolean; detail: string; models: { value: string; label: string }[] };

export default function NewBook() {
  const router = useRouter();
  const toast = useToast();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    type: "practical",
    topic: "",
    audience: "",
    tone: "",
    notes: "",
    provider: "claude",
    model: "sonnet",
    author: "",
    publisher: "",
  });
  const set = (k: keyof typeof f, v: string | number) => setF((s) => ({ ...s, [k]: v }));
  const type = TYPES.find((t) => t.id === f.type)!;
  const me = useMe();
  const [structure, setStructure] = useState<Structure>(() => PRESETS.single.make());
  const [imageOk, setImageOk] = useState(true);

  useEffect(() => {
    api<{ providers: Provider[]; image?: { ok: boolean } }>("/api/providers")
      .then((d) => {
        setProviders(d.providers);
        setImageOk(!!d.image?.ok);
      })
      .catch(() => {});
    // 첫 화면 한 줄 입력창에서 넘어온 주제·종류
    const q = new URLSearchParams(window.location.search);
    const qt = q.get("topic");
    const qy = q.get("type");
    if (qt || qy) setF((s) => ({ ...s, topic: qt ?? s.topic, type: qy && TYPES.some((t) => t.id === qy) ? qy : s.type }));
    try {
      const saved = JSON.parse(localStorage.getItem("makeebook:author") ?? "{}");
      setF((s) => ({ ...s, author: saved.author ?? "", publisher: saved.publisher ?? "" }));
    } catch {
      /* 무시 */
    }
  }, []);

  const prov = providers.find((p) => p.id === f.provider);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.topic.trim().length < 2) return toast.show("주제를 입력하세요", true);
    setBusy(true);
    try {
      try {
        localStorage.setItem("makeebook:author", JSON.stringify({ author: f.author, publisher: f.publisher }));
      } catch {
        /* 무시 */
      }
      const r = await api<{ id: string }>("/api/books", { method: "POST", json: { ...f, structure } });
      router.push(`/books/${r.id}`);
    } catch (err) {
      toast.show((err as Error).message, true);
      setBusy(false);
    }
  }

  if (me && !me.ai) {
    return (
      <div className="card mx-auto max-w-lg p-10 text-center">
        <p className="text-[16px] font-bold text-ink">이 서비스는 원고를 조판하는 서비스입니다</p>
        <p className="mt-2 text-[14px] text-muted">Claude·ChatGPT 등으로 쓴 원고 파일을 가져와 주세요. 작성 규칙 프롬프트도 가져오기 화면에 있습니다.</p>
        <Link href="/import" className="btn btn-primary mt-5">원고 가져오기</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-6">
      <div>
        <span className="pill pill-gold">1단계 · 기획</span>
        <h1 className="mt-3 text-[28px] font-extrabold">새 책 만들기</h1>
        <p className="text-[14px] text-muted">기획과 구조를 정하면 AI가 제목·설정집·목차(뿌리)를 먼저 제안합니다. 뿌리를 확인·수정한 뒤 본문을 씁니다.</p>
      </div>

      <section className="card space-y-4 p-6">
        <h2 className="text-[16px] font-bold">어떤 책인가요?</h2>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {TYPES.map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => {
                set("type", t.id);
                if (t.id === "story" && structure.preset === "single") setStructure({ ...structure, unitName: "화" });
              }}
              className={`rounded-xl border p-4 text-left transition ${f.type === t.id ? "border-navy bg-[#f2f6fb] ring-2 ring-navy/15" : "border-line hover:border-navy/40"}`}
            >
              <div className="font-bold text-ink">{t.label}</div>
              <div className="mt-0.5 text-[12.5px] text-muted">{t.hint}</div>
            </button>
          ))}
        </div>
        <label className="field">
          <span>주제 *</span>
          <input className="input" value={f.topic} onChange={(e) => set("topic", e.target.value)} placeholder={`예: ${type.example}`} maxLength={200} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>대상 독자</span>
            <input className="input" value={f.audience} onChange={(e) => set("audience", e.target.value)} placeholder={type.audience} />
          </label>
          <label className="field">
            <span>문체·톤</span>
            <input className="input" value={f.tone} onChange={(e) => set("tone", e.target.value)} placeholder={type.tone} />
          </label>
        </div>
        <label className="field">
          <span>추가 요청 (선택)</span>
          <textarea className="textarea" rows={3} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="꼭 넣을 내용, 피하고 싶은 내용, 참고할 관점 등" />
        </label>
      </section>

      <section className="card space-y-4 p-6">
        <div>
          <h2 className="text-[16px] font-bold">책 구조</h2>
          <p className="text-[12.5px] text-muted">분량과 나누는 방식을 고르세요. 숫자는 뒤에서(뿌리 탭) 바꿀 수 있습니다.</p>
        </div>
        <StructurePicker value={structure} onChange={setStructure} imageOk={imageOk} />
      </section>

      <section className="card space-y-4 p-6">
        <h2 className="text-[16px] font-bold">저자 · AI</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>저자명</span>
            <input className="input" value={f.author} onChange={(e) => set("author", e.target.value)} placeholder="표지와 판권에 들어갑니다" />
          </label>
          <label className="field">
            <span>출판사(펴낸곳)</span>
            <input className="input" value={f.publisher} onChange={(e) => set("publisher", e.target.value)} placeholder="1인 출판사명 (없으면 비워 두기)" />
          </label>
          <label className="field">
            <span>글쓰기 AI</span>
            <select
              className="select"
              value={f.provider}
              onChange={(e) => {
                const p = providers.find((x) => x.id === e.target.value);
                setF((s) => ({ ...s, provider: e.target.value, model: p?.models[0]?.value ?? "" }));
              }}
            >
              <option value="claude">Claude (구독)</option>
              <option value="codex">Codex (구독)</option>
            </select>
            <small>{prov ? (prov.ok ? `● 연결됨 — ${prov.detail}` : `연결 안 됨 — ${prov.detail}`) : "연결 확인 중…"}</small>
          </label>
          <label className="field">
            <span>모델</span>
            <select className="select" value={f.model} onChange={(e) => set("model", e.target.value)}>
              {(prov?.models ?? [{ value: "sonnet", label: "Sonnet (균형, 기본)" }]).map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <div className="flex items-center justify-end gap-2">
        <button type="button" className="btn btn-outline" onClick={() => router.back()}>취소</button>
        <button className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? <><span className="spinner" /> 시작하는 중…</> : "뿌리(설정집·목차) 만들기 →"}
        </button>
      </div>
      {toast.node}
    </form>
  );
}
