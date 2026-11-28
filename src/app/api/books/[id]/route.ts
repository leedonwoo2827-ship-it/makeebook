import { guardBook } from "@/lib/guard";
import fs from "node:fs";
import path from "node:path";
import { bad, bookPayload } from "@/lib/api";
import { deleteBook, getBook, updateBook } from "@/lib/books";
import { COVER_TEMPLATES } from "@/lib/covers";
import { DATA_DIR } from "@/lib/paths";
import { queueInfo } from "@/lib/pipeline";
import { sanitizeLayout } from "@/lib/typeset/layout";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const deny = await guardBook(req, (await ctx.params).id);
  if (deny) return deny;
  const p = bookPayload((await ctx.params).id);
  return p ? Response.json(p) : bad("책을 찾을 수 없습니다", 404);
}

const EDITABLE = ["title", "subtitle", "author", "publisher", "coverTemplate", "coverColor", "provider", "model"] as const;

export async function PATCH(req: Request, ctx: Ctx) {
  const id = (await ctx.params).id;
  const deny = await guardBook(req, id);
  if (deny) return deny;
  if (!getBook(id)) return bad("책을 찾을 수 없습니다", 404);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Record<string, string> = {};
  for (const k of EDITABLE) if (typeof body[k] === "string") patch[k] = (body[k] as string).slice(0, 300);
  if (patch.coverTemplate && !COVER_TEMPLATES[patch.coverTemplate]) return bad("없는 표지 템플릿입니다");
  if (patch.coverColor && !/^#[0-9a-fA-F]{6}$/.test(patch.coverColor)) patch.coverColor = "";
  if (patch.provider && !["claude", "codex"].includes(patch.provider)) return bad("없는 AI입니다");
  const full: Record<string, string> = { ...patch };
  if (body.layout !== undefined) full.layoutJson = JSON.stringify(sanitizeLayout(body.layout, getBook(id)!.type));
  updateBook(id, full);
  return Response.json(bookPayload(id));
}

export async function DELETE(req: Request, ctx: Ctx) {
  const id = (await ctx.params).id;
  const deny = await guardBook(req, id);
  if (deny) return deny;
  const q = queueInfo(id);
  if (q.running || q.pending.length) return bad("생성 작업이 진행 중이라 삭제할 수 없습니다", 409);
  deleteBook(id);
  fs.rmSync(path.join(DATA_DIR, "books", id), { recursive: true, force: true });
  return Response.json({ ok: true });
}
