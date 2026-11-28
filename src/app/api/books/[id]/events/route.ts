import { guardBook } from "@/lib/guard";
import { pipelineEvents } from "@/lib/pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 생성 진행 상황을 SSE로 보낸다. 클라이언트는 이벤트를 받으면 책 상태를 다시 불러온다. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  { const deny = await guardBook(req, (await ctx.params).id); if (deny) return deny; }
  const id = (await ctx.params).id;
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (data: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(data)}\n\n`));
      const onChange = (e: { bookId: string; message: string; at: number }) => {
        if (e.bookId === id) send(e);
      };
      const ping = setInterval(() => controller.enqueue(enc.encode(": ping\n\n")), 15_000);
      pipelineEvents.on("change", onChange);
      send({ bookId: id, message: "connected", at: Date.now() });
      cleanup = () => {
        clearInterval(ping);
        pipelineEvents.off("change", onChange);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          /* 이미 닫힘 */
        }
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
