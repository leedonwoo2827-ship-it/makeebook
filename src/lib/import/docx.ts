import mammoth from "mammoth";
import { htmlToMmd } from "./html";
import type { AssetSink, ConvertedDoc } from "./types";

// 한글 워드 스타일 이름도 제목으로 인식
const STYLE_MAP = [
  "p[style-name='제목 1'] => h1:fresh",
  "p[style-name='제목 2'] => h2:fresh",
  "p[style-name='제목 3'] => h3:fresh",
  "p[style-name='제목'] => h1:fresh",
  "p[style-name='부제'] => h2:fresh",
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='인용'] => blockquote:fresh",
  "p[style-name='Quote'] => blockquote:fresh",
];

export async function docxToMmd(data: Buffer, sourceFile: string, sink: AssetSink): Promise<ConvertedDoc> {
  const warnings: string[] = [];
  const result = await mammoth.convertToHtml(
    { buffer: data },
    {
      styleMap: STYLE_MAP,
      convertImage: mammoth.images.imgElement(async (image) => {
        const buf = Buffer.from(await image.read("base64"), "base64");
        const ext = (image.contentType.split("/")[1] ?? "png").replace("jpeg", "jpg").replace("svg+xml", "svg").replace("x-emf", "emf");
        if (ext === "emf" || ext === "wmf") {
          warnings.push("EMF/WMF 그림은 변환하지 못했습니다. PNG로 바꿔 넣어 주세요.");
          return { src: "" };
        }
        return { src: sink.add(buf, ext, "docx") };
      }),
    },
  );
  for (const m of result.messages) if (m.type === "warning" && !/Unrecognised (paragraph|run) style/.test(m.message)) warnings.push(m.message);
  const r = htmlToMmd(result.value, sourceFile, sink);
  return { sourceFile, kind: "DOCX", md: r.md, warnings: [...warnings, ...r.warnings].slice(0, 20) };
}
