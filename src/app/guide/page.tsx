import Link from "next/link";

export const metadata = { title: "출간 가이드 — makeebook" };

const STORES = [
  {
    name: "교보문고 퍼플 (PubPle)",
    tag: "국내 · 1인 출판",
    files: "EPUB 또는 PDF + 표지 이미지",
    steps: [
      "교보문고 퍼플 사이트에서 작가 회원가입",
      "전자책 등록: 원고 파일(book.epub 또는 book.pdf)과 표지(cover.jpg) 업로드",
      "metadata.txt의 제목·소개·목차·키워드·분류·가격을 등록 화면에 붙여 넣기",
      "ISBN 발급 여부 선택 (퍼플에서 발급 신청 가능 여부는 등록 화면에서 확인)",
      "심사 후 교보문고 전자책 판매 시작",
    ],
  },
  {
    name: "Apple Books",
    tag: "iOS · 글로벌",
    files: "EPUB 3 (EPUBCheck 통과) + 표지 가로 1400px 이상",
    steps: [
      "Apple ID로 Apple Books for Authors에 가입하고 정산·세금 정보 등록",
      "새 책 만들기 → book.epub 업로드 (EPUBCheck 오류가 있으면 거절됨 — makeebook 내보내기에서 0개 확인)",
      "표지·소개·카테고리·가격·판매 국가(대한민국 포함) 설정",
      "Apple 검토 후 Apple Books 스토어에 게시",
    ],
  },
  {
    name: "Google Play Books",
    tag: "Android · 글로벌",
    files: "EPUB(권장) 또는 PDF + 표지",
    steps: [
      "Google Play Books 파트너 센터 가입, 결제 프로필(정산 계좌) 등록",
      "도서 추가 → 콘텐츠 파일로 book.epub(권장) 또는 book.pdf 업로드",
      "도서 정보(소개·저자·분류)와 판매 가격·국가 설정",
      "검토 완료 후 Google Play 도서에 게시",
    ],
  },
];

export default function Guide() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <span className="pill pill-gold">출간 가이드</span>
        <h1 className="mt-3 text-[28px] font-extrabold">만든 책을 스토어에 올리는 방법</h1>
        <p className="text-[14px] text-muted">
          makeebook의 &quot;내보내기&quot;는 세 스토어에 공통으로 쓰이는 파일 묶음(EPUB 3 · A5 PDF · 1600×2560 표지 · 등록 정보)을 만듭니다. 스토어 계정과
          정산 정보는 직접 준비해야 합니다.
        </p>
      </div>

      <section className="card p-6">
        <h2 className="text-[16px] font-bold">스토어 패키지 구성</h2>
        <ul className="mt-3 grid gap-2 text-[13.5px] sm:grid-cols-2">
          <li><b>book.epub</b> — EPUB 3, 리플로우형, 목차 포함, EPUBCheck 검증</li>
          <li><b>book.pdf</b> — A5 조판, 본문 Noto Serif KR(OFL) 내장</li>
          <li><b>cover.jpg</b> — 1600×2560 (1:1.6), 제목은 글자로 렌더링</li>
          <li><b>metadata.txt</b> — 제목·소개·키워드·분류·권장가·목차</li>
        </ul>
      </section>

      {STORES.map((s) => (
        <section key={s.name} className="card p-6">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[18px] font-extrabold">{s.name}</h2>
            <span className="pill pill-gray">{s.tag}</span>
          </div>
          <p className="mt-1 text-[13px] text-muted">받는 파일: {s.files}</p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[14px]">
            {s.steps.map((t) => <li key={t}>{t}</li>)}
          </ol>
        </section>
      ))}

      <section className="rounded-xl bg-gold-soft/50 p-5 text-[13.5px] leading-relaxed text-gold-ink">
        <b>주의할 점</b>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>각 스토어의 규격·심사 기준은 바뀔 수 있습니다. 등록 전에 스토어 안내를 다시 확인하세요.</li>
          <li>AI로 만든 원고는 사실관계를 직접 검토하세요. 스토어가 AI 사용 여부를 물으면 사실대로 표시하세요.</li>
          <li>남의 책·기출문제를 그대로 옮긴 원고는 저작권 문제가 생길 수 있습니다.</li>
        </ul>
      </section>
      <Link href="/" className="btn btn-outline">내 책으로</Link>
    </div>
  );
}
