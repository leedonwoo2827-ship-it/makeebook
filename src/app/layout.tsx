import type { Metadata } from "next";
import Link from "next/link";
import "pretendard/dist/web/static/pretendard.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "makeebook — AI 전자책 제작 스튜디오",
  description: "아이디어 한 줄로 교보문고 퍼플·애플북스·구글 플레이북에 올릴 전자책 파일을 만듭니다.",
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
              <Link href="/new" className="hover:text-ink">AI로 새 책</Link>
              <Link href="/guide" className="hover:text-ink">출간 가이드</Link>
            </nav>
            <span className="pill pill-gold ml-auto hidden md:inline-flex">로컬 내부용 · 구독 AI 사용</span>
            <Link href="/new" className="btn btn-primary btn-sm">+ 새 책</Link>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
        <footer className="border-t border-line py-6 text-center text-[12.5px] text-muted">
          makeebook 로컬 버전 · 생성된 책은 교보문고 퍼플 · Apple Books · Google Play Books 제출용 파일로 내보낼 수 있습니다
        </footer>
      </body>
    </html>
  );
}
