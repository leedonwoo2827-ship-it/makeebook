/**
 * 실행 모드와 회원 인증.
 * - local(기본): 로그인 없음, 모든 책을 볼 수 있음, AI 집필 사용
 * - hosted(APP_MODE=hosted): 이메일·비밀번호 회원, 책은 주인만, AI 집필 꺼짐
 */
import crypto from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "./db";
import type { User } from "./db/schema";

export const HOSTED = process.env.APP_MODE === "hosted";
export const SESSION_COOKIE = "mk_session";
const SESSION_DAYS = 30;

const { users, sessions } = schema;

function sha256(s: string) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("base64url");
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString("base64url");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const got = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(hash, "base64url");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export function findUserByEmail(email: string): User | undefined {
  return db.select().from(users).where(eq(users.email, email.trim().toLowerCase())).get();
}

export function getUser(id: string): User | undefined {
  return db.select().from(users).where(eq(users.id, id)).get();
}

export function createUser(email: string, password: string, name = ""): User {
  const count = db.select().from(users).all().length;
  const id = nanoid(12);
  db.insert(users)
    .values({
      id,
      email: email.trim().toLowerCase(),
      name: name.slice(0, 50),
      passwordHash: hashPassword(password),
      credits: 0,
      // 첫 가입자는 관리자 (서버 주인)
      isAdmin: count === 0 ? 1 : 0,
      createdAt: Date.now(),
    })
    .run();
  return getUser(id)!;
}

/** 세션을 만들고 쿠키 값(토큰)을 돌려준다. DB에는 토큰의 해시만 저장한다. */
export function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString("base64url");
  db.insert(sessions).values({ id: sha256(token), userId, expiresAt: Date.now() + SESSION_DAYS * 86400_000 }).run();
  return token;
}

export function deleteSession(token: string) {
  db.delete(sessions).where(eq(sessions.id, sha256(token))).run();
}

export function sessionCookie(token: string, maxAgeSec = SESSION_DAYS * 86400) {
  const secure = process.env.COOKIE_SECURE === "0" ? "" : HOSTED ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

function tokenFrom(req: Request): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return v.join("=") || null;
  }
  return null;
}

export function userFromToken(token: string | null | undefined): User | null {
  if (!token) return null;
  const s = db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, Date.now())))
    .get();
  return s ? getUser(s.userId) ?? null : null;
}

export async function currentUser(req: Request): Promise<User | null> {
  return userFromToken(tokenFrom(req));
}

/**
 * 책 주인 id. local 모드는 "" (모두 공유), hosted 모드는 로그인한 사용자 id, 로그인 안 했으면 null.
 */
export async function currentOwnerId(req: Request): Promise<string | null> {
  if (!HOSTED) return "";
  const u = await currentUser(req);
  return u ? u.id : null;
}

/** 이 요청이 이 책을 다룰 수 있는지 */
export async function canAccessBook(req: Request, book: { ownerId: string } | undefined): Promise<boolean> {
  if (!book) return false;
  if (!HOSTED) return true;
  const u = await currentUser(req);
  return !!u && (u.isAdmin === 1 || book.ownerId === u.id);
}
