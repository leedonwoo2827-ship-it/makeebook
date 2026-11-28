import { bad } from "./api";
import { HOSTED, canAccessBook } from "./auth";
import { getBook } from "./books";

/**
 * 책 API 공통 검사. 문제가 있으면 오류 응답을, 통과하면 null을 돌려준다.
 * - hosted: 로그인한 주인(또는 관리자)만
 * - ai: hosted에서는 AI 집필 기능을 막는다 (구독 CLI는 서버에서 쓸 수 없고, 서비스는 조판 전용)
 */
export async function guardBook(req: Request, id: string, opts: { ai?: boolean } = {}): Promise<Response | null> {
  const book = getBook(id);
  if (!(await canAccessBook(req, book))) return bad("책을 찾을 수 없습니다", 404);
  if (opts.ai && HOSTED) return bad("이 서비스에서는 AI 집필을 제공하지 않습니다. 원고 파일을 가져와 조판하세요.", 403);
  return null;
}

/** 원고 확정(locked) 뒤에는 본문을 바꿀 수 없다 */
export function lockedDeny(id: string): Response | null {
  const b = getBook(id);
  return b?.stage === "locked" ? bad("원고가 확정되어 고칠 수 없습니다. 교열 탭에서 '확정 풀기'를 먼저 하세요.", 409) : null;
}
