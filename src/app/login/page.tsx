"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadMe } from "@/components/me";

export default function LoginPage() {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(false);

  useEffect(() => {
    setSignup(new URLSearchParams(window.location.search).has("signup"));
    void loadMe().then((m) => setLocal(m.mode === "local"));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(signup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, agree }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "실패했습니다");
      window.location.href = "/";
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  if (local) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <p className="font-bold">로컬 버전은 로그인이 필요 없습니다.</p>
        <Link href="/" className="btn btn-primary mt-4">내 책으로</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={submit} className="card space-y-4 p-8">
        <h1 className="text-[22px] font-extrabold">{signup ? "무료로 시작하기" : "로그인"}</h1>
        <p className="text-[13.5px] text-muted">
          {signup ? "가입하면 원고를 넣어 조판 미리보기까지 무료로 볼 수 있습니다. 파일 받기는 이용권이 필요합니다." : "makeebook 계정으로 로그인하세요."}
        </p>
        <label className="field">
          <span>이메일</span>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>비밀번호 {signup && "(8자 이상)"}</span>
          <input
            className="input"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            minLength={signup ? 8 : undefined}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {signup && (
          <label className="flex items-start gap-2 text-[13px]">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>
              <Link href="/terms" className="underline" target="_blank">이용약관</Link>과{" "}
              <Link href="/privacy" className="underline" target="_blank">개인정보 처리방침</Link>에 동의합니다.
            </span>
          </label>
        )}
        {err && <p className="rounded-lg bg-[var(--err-soft)] px-3 py-2 text-[13px] text-[var(--err)]">{err}</p>}
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? "처리 중…" : signup ? "가입하기" : "로그인"}</button>
        <button type="button" className="w-full text-center text-[13px] text-navy underline" onClick={() => { setSignup(!signup); setErr(""); }}>
          {signup ? "이미 계정이 있습니다 → 로그인" : "처음이신가요? → 무료로 가입"}
        </button>
      </form>
    </div>
  );
}
