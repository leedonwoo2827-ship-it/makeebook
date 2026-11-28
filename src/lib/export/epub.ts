import JSZip from "jszip";
import { randomUUID } from "node:crypto";
import type { Book, Chapter } from "../db/schema";
import { escapeXml as x, mdToXhtml } from "./markdown";

/** 리플로우형 EPUB 3. 글꼴은 넣지 않는다(각 리더 앱의 한글 글꼴 사용 — 라이선스·용량 문제 회피). */
const CSS = `
@charset "utf-8";
html { line-height: 1.75; }
body { margin: 0 4%; word-break: keep-all; overflow-wrap: break-word; }
h1 { font-size: 1.5em; line-height: 1.4; margin: 2.5em 0 1.6em; text-align: left; }
h1 .no { display: block; font-size: .6em; font-weight: normal; color: #8a6a23; letter-spacing: .1em; margin-bottom: .4em; }
h2 { font-size: 1.2em; line-height: 1.45; margin: 2em 0 .8em; padding-bottom: .3em; border-bottom: 1px solid #ccc; }
h3 { font-size: 1.05em; margin: 1.6em 0 .6em; }
p { margin: 0 0 1em; text-indent: 0; }
ul, ol { margin: 0 0 1em; padding-left: 1.4em; }
li { margin-bottom: .35em; }
blockquote { margin: 1.2em 0; padding: .6em 1em; border-left: 4px solid #c9a55c; background: #f7f3ea; }
table { border-collapse: collapse; width: 100%; margin: 1em 0 1.4em; font-size: .92em; }
th, td { border: 1px solid #bbb; padding: .4em .5em; vertical-align: top; }
th { background: #eef1f6; }
code { font-family: monospace; font-size: .92em; }
pre { white-space: pre-wrap; background: #f4f4f4; padding: .8em; font-size: .85em; }
hr { border: 0; border-top: 1px solid #ccc; margin: 2em 0; }
.title-page { text-align: center; margin-top: 30%; }
.title-page .t { font-size: 2em; font-weight: bold; line-height: 1.35; margin-bottom: .6em; }
.title-page .s { font-size: 1.1em; color: #555; margin-bottom: 4em; }
.title-page .a { font-size: 1.1em; }
.title-page .p { font-size: .9em; color: #777; margin-top: .6em; }
.colophon { margin-top: 40%; font-size: .85em; line-height: 1.9; }
.colophon .t { font-weight: bold; font-size: 1.1em; }
.cover { margin: 0; padding: 0; text-align: center; }
.cover img { max-width: 100%; max-height: 100%; }
`.trim();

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

export interface EpubInput {
  book: Book;
  chapters: Chapter[];
  coverJpg: Buffer;
  identifier?: string;
  pubDate?: string; // YYYY-MM-DD
}

export async function buildEpub({ book, chapters, coverJpg, identifier, pubDate }: EpubInput): Promise<Buffer> {
  const id = identifier ?? `urn:uuid:${randomUUID()}`;
  const date = pubDate ?? new Date().toISOString().slice(0, 10);
  const modified = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const title = book.title || "제목 없음";
  const author = book.author || "저자 미상";
  const publisher = book.publisher || author;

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
  o.file("styles.css", CSS);
  o.file("images/cover.jpg", coverJpg);
  o.file(
    "cover.xhtml",
    page(title, `<section class="cover" epub:type="cover"><img src="images/cover.jpg" alt="${x(title)} 표지"/></section>`, {
      bodyClass: "cover",
    }),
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

  const chapterFiles = chapters.map((c, i) => {
    const file = `ch${String(i + 1).padStart(2, "0")}.xhtml`;
    o.file(
      file,
      page(
        c.title,
        `<section epub:type="chapter" id="c${i + 1}">
<h1><span class="no">${i + 1}장</span>${x(c.title)}</h1>
${mdToXhtml(c.contentMd || "(본문이 아직 없습니다)")}
</section>`,
      ),
    );
    return { file, title: `${i + 1}장. ${c.title}`, id: `ch${i + 1}` };
  });

  o.file(
    "colophon.xhtml",
    page(
      "판권",
      `<section class="colophon" epub:type="copyright-page">
<p class="t">${x(title)}</p>
<p>발행일 ${x(date)}<br/>지은이 ${x(author)}<br/>펴낸곳 ${x(publisher)}</p>
<p>이 책의 저작권은 지은이에게 있습니다. 저작권자의 허락 없이 내용의 전부 또는 일부를 복제·전재할 수 없습니다.</p>
<p>이 책은 AI 글쓰기 도구의 도움을 받아 제작되었습니다.</p>
</section>`,
    ),
  );

  const navItems = chapterFiles.map((c) => `<li><a href="${c.file}">${x(c.title)}</a></li>`).join("\n");
  o.file(
    "nav.xhtml",
    page(
      "목차",
      `<nav epub:type="toc" id="toc"><h1>목차</h1>
<ol>
<li><a href="title.xhtml">${x(title)}</a></li>
${navItems}
<li><a href="colophon.xhtml">판권</a></li>
</ol></nav>
<nav epub:type="landmarks" hidden="hidden"><ol>
<li><a epub:type="cover" href="cover.xhtml">표지</a></li>
<li><a epub:type="toc" href="nav.xhtml">목차</a></li>
<li><a epub:type="bodymatter" href="${chapterFiles[0]?.file ?? "title.xhtml"}">본문</a></li>
</ol></nav>`,
    ),
  );

  // 구형 리더 호환용 NCX
  o.file(
    "toc.ncx",
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="ko">
<head><meta name="dtb:uid" content="${x(id)}"/></head>
<docTitle><text>${x(title)}</text></docTitle>
<navMap>
${chapterFiles.map((c, i) => `<navPoint id="np${i + 1}" playOrder="${i + 1}"><navLabel><text>${x(c.title)}</text></navLabel><content src="${c.file}"/></navPoint>`).join("\n")}
</navMap>
</ncx>`,
  );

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
${chapterFiles.map((c) => `<item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml"/>`).join("\n")}
<item id="colophon" href="colophon.xhtml" media-type="application/xhtml+xml"/>
</manifest>
<spine toc="ncx">
<itemref idref="cover" linear="yes"/>
<itemref idref="title"/>
<itemref idref="nav"/>
${chapterFiles.map((c) => `<itemref idref="${c.id}"/>`).join("\n")}
<itemref idref="colophon"/>
</spine>
</package>`,
  );

  return zip.generateAsync({ type: "nodebuffer", mimeType: "application/epub+zip", compression: "DEFLATE" });
}
