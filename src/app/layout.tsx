import type { Metadata } from "next";
import Link from "next/link";
import { AccountMenu, ModeFooter, ModeNav } from "@/components/me";
import "pretendard/dist/web/static/pretendard.css";
import "./globals.css";
import { DEMO } from "@/lib/paths";

export const metadata: Metadata = {
  title: "makeebook — 원고를 출판 수준 전자책으로",
  description: "원고(MD·HWPX·DOCX·PDF)를 넣으면 자동 조판해 교보문고 퍼플·애플북스·구글 플레이북 등록 파일을 만듭니다.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="min-h-screen antialiased">
        <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy text-[15px] font-black text-white">m</span>
              <span className="text-[19px] font-extrabold tracking-tight text-ink">
                make<span className="text-gold">ebook</span>
              </span>
            </Link>
            <nav className="hidden items-center gap-5 text-[14px] font-semibold text-text sm:flex">
              <Link href="/" className="hover:text-ink">내 책</Link>
              <Link href="/import" className="hover:text-ink">원고 가져오기</Link>
              <ModeNav />
              <Link href="/guide" className="hover:text-ink">출간 가이드</Link>
            </nav>
            <AccountMenu />
          </div>
        </header>
        {DEMO && (
          <div className="border-b border-gold/30 bg-gold-soft/70 px-5 py-2 text-center text-[13px] text-gold-ink">
            <b>샘플 사이트</b> — 만들어 둔 책을 둘러볼 수만 있습니다. 직접 쓰고 조판하려면{" "}
            <a className="font-bold underline" href="https://github.com/leedonwoo2827-ship-it/makeebook" target="_blank" rel="noreferrer">
              GitHub에서 받아
            </a>{" "}
            내 PC에 설치하세요.
          </div>
        )}
        <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
        <footer className="border-t border-line py-6 text-center text-[12.5px] text-muted">
          <ModeFooter />
        </footer>
      </body>
    </html>
  );
}
