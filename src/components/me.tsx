"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export interface Me {
  mode: "local" | "hosted";
  ai: boolean;
  metadataAi: boolean;
  signup: boolean;
  /** 회사 네트워크 공유 중 */
  lan?: boolean;
  /** 이 PC가 아닌 곳에서 보는 중 */
  remote?: boolean;
  /** 샘플(보기 전용) 사이트 */
  demo?: boolean;
  user: { email: string; name: string; credits: number; isAdmin: boolean } | null;
}

let cache: Promise<Me> | null = null;

/** 실행 모드와 로그인 정보 (화면 전체에서 한 번만 받아 온다) */
export function loadMe(force = false): Promise<Me> {
  if (!cache || force) {
    cache = fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json() as Promise<Me>)
      .catch(() => ({ mode: "local", ai: true, metadataAi: true, signup: false, user: null }) as Me);
  }
  return cache;
}

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let alive = true;
    void loadMe().then((m) => alive && setMe(m));
    return () => {
      alive = false;
    };
  }, []);
  return me;
}

/** 머리글 오른쪽: 로컬은 안내 배지, 호스팅은 로그인·이용권·관리자 */
export function AccountMenu() {
  const me = useMe();
  if (!me) return <span className="ml-auto" />;
  if (me.mode === "local") {
    return (
      <>
        <span className="pill pill-gold ml-auto hidden md:inline-flex">
          {me.demo ? "샘플 · 보기 전용" : me.remote ? "회사 공유 보기 · AI 집필은 본체 PC에서" : me.lan ? "회사 네트워크 공유 중" : "로컬 내부용 · 구독 AI 사용"}
        </span>
        <Link href="/import" className="btn btn-primary btn-sm">+ 원고 가져오기</Link>
      </>
    );
  }
  if (!me.user) {
    return (
      <div className="ml-auto flex items-center gap-2">
        <Link href="/login" className="btn btn-ghost btn-sm">로그인</Link>
        {me.signup && <Link href="/login?signup=1" className="btn btn-primary btn-sm">무료로 시작</Link>}
      </div>
    );
  }
  return (
    <div className="ml-auto flex items-center gap-2 text-[13px]">
      {me.user.isAdmin && <Link href="/admin" className="pill pill-navy">관리자</Link>}
      <span className="pill pill-gold">이용권 {me.user.credits}장</span>
      <span className="hidden text-muted md:inline">{me.user.email}</span>
      <button
        className="btn btn-ghost btn-sm"
        onClick={async () => {
          await fetch("/api/auth/logout", { method: "POST" });
          window.location.href = "/login";
        }}
      >
        로그아웃
      </button>
      <Link href="/import" className="btn btn-primary btn-sm">+ 원고 가져오기</Link>
    </div>
  );
}

/** 모드에 따라 달라지는 메뉴 (빌드 시점이 아니라 실행 시점 모드를 따른다) */
export function ModeNav() {
  const me = useMe();
  return me && me.mode === "local" && me.ai ? <Link href="/new" className="hover:text-ink">AI로 새 책</Link> : null;
}

export function ModeFooter() {
  const me = useMe();
  if (me?.mode === "hosted") {
    return (
      <>
        makeebook · 원고를 넣으면 전자책·인쇄용 파일과 스토어 등록 정보를 만들어 드립니다 ·{" "}
        <Link href="/terms" className="underline">이용약관</Link> · <Link href="/privacy" className="underline">개인정보 처리방침</Link>
      </>
    );
  }
  return <>makeebook 로컬 버전 · 교보문고 퍼플 · Apple Books · Google Play Books 제출용 파일을 만듭니다</>;
}
