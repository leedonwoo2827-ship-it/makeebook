import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { randomUUID } from "node:crypto";
import type { Book } from "../db/schema";
import { escapeXml as x } from "../mmd/render";
import { assembleBook, epubFileOf, unitHtml, type ChapterLike, type Unit } from "../typeset/assemble";
import { epubCss } from "../typeset/css";
import type { Layout } from "../typeset/layout";

/** 리플로우형 EPUB 3. 글꼴은 넣지 않는다(각 리더 앱의 한글 글꼴 사용 — 라이선스·용량 문제 회피). */

function page(title: string, body: string, opts: { epubType?: string; bodyClass?: string } = {}) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ko" lang="ko">
<head>
<meta charset="utf-8"/>
<title>${x(title)}</title>
<link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body${opts.bodyClass ? ` class="${opts.bodyClass}"` : ""}${opts.epubType ? ` epub:type="${opts.epubType}"` : ""}>
${body}
</body>
</html>`;
}

const MEDIA: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp",
};

export interface EpubInput {
  book: Book;
  chapters: ChapterLike[];
  layout: Layout;
  coverJpg: Buffer;
  /** data/books/{id} — assets/ 그림을 찾는 곳 */
  bookRoot: string;
  chapterNumbers?: boolean;
  identifier?: string;
  pubDate?: string; // YYYY-MM-DD
}

export async function buildEpub(input: EpubInput): Promise<Buffer> {
  const { book, coverJpg } = input;
  const id = input.identifier ?? `urn:uuid:${randomUUID()}`;
  const date = input.pubDate ?? new Date().toISOString().slice(0, 10);
  const modified = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const title = book.title || "제목 없음";
  const author = book.author || "저자 미상";
  const publisher = book.publisher || author;
  // 전자책은 별책이 없으므로 '별책'은 책 뒤 정답으로 넣는다
  const layout: Layout = { ...input.layout, answerMode: input.layout.answerMode === "separate" ? "bookEnd" : input.layout.answerMode };
  const a = assembleBook(input.chapters, { layout, linkStyle: "epub", chapterNumbers: input.chapterNumbers ?? layout.chapterNumbers });
  const units: Unit[] = [...a.front, ...a.body];

  const zip = new JSZip();
  // mimetype은 첫 번째 파일, 무압축이어야 한다
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
  );

  const o = zip.folder("OEBPS")!;
  o.file("styles.css", epubCss(layout));
  o.file("images/cover.jpg", coverJpg);
  o.file(
    "cover.xhtml",
    page(title, `<section class="cover" epub:type="cover"><img src="images/cover.jpg" alt="${x(title)} 표지"/></section>`, { bodyClass: "cover" }),
  );
  o.file(
    "title.xhtml",
    page(
      title,
      `<section class="title-page" epub:type="titlepage">
<p class="t">${x(title)}</p>
${book.subtitle ? `<p class="s">${x(book.subtitle)}</p>` : ""}
<p class="a">${x(author)} 지음</p>
<p class="p">${x(publisher)}</p>
</section>`,
    ),
  );

  // 본문 단위 → 파일. 그림은 실제 있는 것만 넣고, 없으면 대체 글로 바꾼다.
  const usedAssets = new Map<string, string>(); // href → media type
  const files = units.map((u) => {
    const file = epubFileOf(u);
    let html = unitHtml(u);
    html = html.replace(/<img src="(assets\/[^"]+)" alt="([^"]*)"\/>/g, (m, src: string, alt: string) => {
      const name = src.slice("assets/".length);
      const abs = path.join(input.bookRoot, "assets", name);
      const type = MEDIA[path.extname(name).toLowerCase()];
      if (!type || !fs.existsSync(abs)) return `<span class="img-missing">[그림: ${alt || x(name)}]</span>`;
      if (!usedAssets.has(src)) {
        usedAssets.set(src, type);
        o.file(src, fs.readFileSync(abs));
      }
      return m;
    });
    const epubType = u.kind === "part" ? "part" : u.kind === "answers" ? "backmatter" : u.role === "front" ? "preface" : "chapter";
    const t = u.kind === "chapter" ? u.title : u.title;
    o.file(file, page(t, html.replace(/^<section /, `<section epub:type="${epubType}" `)));
    return { file, unit: u, id: `u-${file.replace(/\.xhtml$/, "")}` };
  });

  o.file(
    "colophon.xhtml",
    page(
      "판권",
      `<section class="colophon" epub:type="copyright-page">
<p class="t">${x(title)}</p>
<p>발행일 ${x(date)}<br/>지은이 ${x(author)}<br/>펴낸곳 ${x(publisher)}</p>
<p>이 책의 저작권은 지은이에게 있습니다. 저작권자의 허락 없이 내용의 전부 또는 일부를 복제·전재할 수 없습니다.</p>
${book.source === "ai" ? "<p>이 책은 AI 글쓰기 도구의 도움을 받아 제작되었습니다.</p>" : ""}
</section>`,
    ),
  );

  // 목차: 부 > 장 > (절). 앞부분(머리말)은 맨 앞에 평평하게.
  const label = (u: Unit) => (u.kind === "chapter" && u.label ? `${u.label}. ${u.title}` : u.title);
  const secItems = (f: (typeof files)[number]) =>
    layout.tocDepth === 2 && f.unit.kind === "chapter"
      ? f.unit.headings
          .filter((h) => h.depth === 2)
          .map((h) => `<li><a href="${f.file}#${h.id}">${x(h.text)}</a></li>`)
          .join("\n")
      : "";
  const navLines: string[] = [];
  let openPart = false;
  for (const f of files) {
    const u = f.unit;
    if (u.kind === "part") {
      if (openPart) navLines.push("</ol></li>");
      navLines.push(`<li><a href="${f.file}">${x(u.title)}</a><ol>`);
      openPart = true;
      continue;
    }
    if (u.kind === "answers" && openPart) {
      navLines.push("</ol></li>");
      openPart = false;
    }
    const secs = secItems(f);
    navLines.push(`<li><a href="${f.file}">${x(label(u))}</a>${secs ? `<ol>${secs}</ol>` : ""}</li>`);
  }
  if (openPart) navLines.push("</ol></li>");
  // 부 안에 장이 하나도 없으면 빈 <ol>이 생겨 EPUBCheck 오류 → 제거
  const navHtml = navLines.join("\n").replace(/<ol><\/ol><\/li>/g, "</li>");
  const firstBody = files.find((f) => f.unit.kind !== "part" && !(f.unit.kind === "chapter" && f.unit.role === "front"))?.file ?? "title.xhtml";

  o.file(
    "nav.xhtml",
    page(
      "목차",
      `<nav epub:type="toc" id="toc"><h1>목차</h1>
<ol>
<li><a href="title.xhtml">${x(title)}</a></li>
${navHtml}
<li><a href="colophon.xhtml">판권</a></li>
</ol></nav>
<nav epub:type="landmarks" hidden="hidden"><ol>
<li><a epub:type="cover" href="cover.xhtml">표지</a></li>
<li><a epub:type="toc" href="nav.xhtml">목차</a></li>
<li><a epub:type="bodymatter" href="${firstBody}">본문</a></li>
</ol></nav>`,
    ),
  );

  // 구형 리더 호환용 NCX (평평한 목록)
  o.file(
    "toc.ncx",
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="ko">
<head><meta name="dtb:uid" content="${x(id)}"/></head>
<docTitle><text>${x(title)}</text></docTitle>
<navMap>
${files.map((f, i) => `<navPoint id="np${i + 1}" playOrder="${i + 1}"><navLabel><text>${x(label(f.unit))}</text></navLabel><content src="${f.file}"/></navPoint>`).join("\n")}
</navMap>
</ncx>`,
  );

  let assetNo = 0;
  o.file(
    "content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="ko">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${x(id)}</dc:identifier>
<dc:title>${x(title)}</dc:title>
<dc:language>ko</dc:language>
<dc:creator id="creator">${x(author)}</dc:creator>
<meta refines="#creator" property="role" scheme="marc:relators">aut</meta>
<dc:publisher>${x(publisher)}</dc:publisher>
<dc:date>${x(date)}</dc:date>
<meta property="dcterms:modified">${modified}</meta>
<meta name="cover" content="cover-image"/>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="styles.css" media-type="text/css"/>
<item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>
${files.map((f) => `<item id="${f.id}" href="${f.file}" media-type="application/xhtml+xml"/>`).join("\n")}
${[...usedAssets].map(([href, type]) => `<item id="img${++assetNo}" href="${x(href)}" media-type="${type}"/>`).join("\n")}
<item id="colophon" href="colophon.xhtml" media-type="application/xhtml+xml"/>
</manifest>
<spine toc="ncx">
<itemref idref="cover" linear="yes"/>
<itemref idref="title"/>
<itemref idref="nav"/>
${files.map((f) => `<itemref idref="${f.id}"/>`).join("\n")}
<itemref idref="colophon"/>
</spine>
</package>`,
  );

  return zip.generateAsync({ type: "nodebuffer", mimeType: "application/epub+zip", compression: "DEFLATE" });
}
