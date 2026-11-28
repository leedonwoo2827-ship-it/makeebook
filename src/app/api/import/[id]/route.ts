import { bad } from "@/lib/api";
import { getImportJob } from "@/lib/import";
import { currentOwnerId } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const owner = await currentOwnerId(req);
  const job = getImportJob((await ctx.params).id);
  if (!job || owner === null || (job.ownerId && job.ownerId !== owner)) return bad("가져오기 작업을 찾을 수 없습니다", 404);
  return Response.json({ status: job.status, step: job.step, error: job.error ?? null, draft: job.status === "done" ? job.draft : null });
}
