"use client";

import { useCallback, useEffect, useState } from "react";
import { api, useToast } from "@/components/ui";

type U = { id: string; email: string; name: string; credits: number; isAdmin: boolean; createdAt: number; books: number; unlocked: number };

/** 관리자: 회원 목록과 이용권 지급 (결제 연동 전까지 수동) */
export default function AdminPage() {
  const toast = useToast();
  const [users, setUsers] = useState<U[] | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      setUsers((await api<{ users: U[] }>("/api/admin/users")).users);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function grant(userId: string, add: number) {
    try {
      await api("/api/admin/users", { method: "PATCH", json: { userId, add } });
      toast.show(add > 0 ? `이용권 ${add}장 지급` : `이용권 ${-add}장 회수`);
      await load();
    } catch (e) {
      toast.show((e as Error).message, true);
    }
  }

  if (err) return <div className="card p-10 text-center text-muted">{err}</div>;
  if (!users) return <div className="card p-10 text-center text-muted"><span className="spinner" /> 불러오는 중…</div>;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-extrabold">관리자</h1>
        <p className="text-[13.5px] text-muted">회원 {users.length}명 · 결제 연동(토스페이먼츠) 전까지 입금 확인 후 이용권을 여기서 지급합니다. 이용권 1장 = 책 1권 다운로드.</p>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-[13.5px]">
          <thead className="bg-bg text-left text-[12px] text-muted">
            <tr>
              <th className="px-4 py-2">이메일</th>
              <th className="px-4 py-2">가입일</th>
              <th className="px-4 py-2">책</th>
              <th className="px-4 py-2">다운로드한 책</th>
              <th className="px-4 py-2">이용권</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-2 font-semibold">{u.email} {u.isAdmin && <span className="pill pill-navy ml-1">관리자</span>}</td>
                <td className="px-4 py-2 text-muted">{new Date(u.createdAt).toLocaleDateString("ko-KR")}</td>
                <td className="px-4 py-2">{u.books}</td>
                <td className="px-4 py-2">{u.unlocked}</td>
                <td className="px-4 py-2 font-bold">{u.credits}</td>
                <td className="px-4 py-2">
                  <div className="flex gap-1">
                    <button className="btn btn-outline btn-sm" onClick={() => grant(u.id, 1)}>+1</button>
                    <button className="btn btn-outline btn-sm" onClick={() => grant(u.id, 5)}>+5</button>
                    <button className="btn btn-ghost btn-sm" disabled={u.credits === 0} onClick={() => grant(u.id, -1)}>-1</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {toast.node}
    </div>
  );
}
