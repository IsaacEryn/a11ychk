"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { revokeIntegrationKey, type RevokeKeyState } from "@/lib/actions";

export interface KeyRow {
  id: string;
  name: string;
  prefix: string;
  /** 서버에서 서식을 입힌 날짜 문자열 */
  created: string;
  lastUsed: string | null;
  revoked: string | null;
}

/**
 * 발급한 키 목록과 폐기. 폐기는 되돌릴 수 없어 두 단계로 받는다(폐기 → 확인 문구와 함께 다시 폐기).
 * 결과는 표 위의 상태 메시지 하나로 알린다.
 */
export function KeyList({ rows }: { rows: KeyRow[] }) {
  const t = useTranslations("mypage.integrations.list");
  const [state, formAction, pending] = useActionState<RevokeKeyState, FormData>(revokeIntegrationKey, {});
  // 확인 단계는 연 시점의 결과 상태에 묶는다 — 폐기 결과가 오면(state가 바뀌면) 저절로 닫힌다
  const [confirming, setConfirming] = useState<{ id: string; at: RevokeKeyState } | null>(null);
  const confirmingId = confirming && confirming.at === state ? confirming.id : null;
  const confirmRef = useRef<HTMLButtonElement>(null);

  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (confirmingId) confirmRef.current?.focus();
  }, [confirmingId]);
  // 폐기 결과가 오면 확인 단계의 버튼이 사라진다 — 초점을 결과 메시지로 옮겨 길을 잃지 않게
  useEffect(() => {
    if (state.ok || state.error) statusRef.current?.focus();
  }, [state]);

  const message = state.ok
    ? t("revoked", { name: state.name ?? "" })
    : state.error === "invalid"
      ? t("error.invalid")
      : state.error
        ? t("error.failed")
        : "";

  return (
    <>
      <p ref={statusRef} tabIndex={-1} role="status" className={`mt-4 min-h-5 text-sm font-medium ${state.error ? "text-[var(--color-crit)]" : ""}`}>
        {message}
      </p>
      {rows.length === 0 ? (
        <p className="mt-2 border-[1.5px] border-dashed border-[var(--color-line)] p-4 text-[var(--color-ink-faint)]">
          {t("empty")}
        </p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse border-y-[1.5px] border-[var(--color-ink)] text-sm">
            <caption className="sr-only">{t("title")}</caption>
            <thead>
              <tr className="border-b-[1.5px] border-[var(--color-ink)] text-left">
                <th scope="col" className="py-2 pr-3 font-bold">{t("colName")}</th>
                <th scope="col" className="py-2 pr-3 font-bold">{t("colPrefix")}</th>
                <th scope="col" className="py-2 pr-3 font-bold">{t("colCreated")}</th>
                <th scope="col" className="py-2 pr-3 font-bold">{t("colLastUsed")}</th>
                <th scope="col" className="py-2 font-bold">{t("colStatus")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-[var(--color-line)] align-top">
                  <th scope="row" className="py-2.5 pr-3 text-left font-medium">{r.name}</th>
                  <td className="py-2.5 pr-3 font-mono">{r.prefix}…</td>
                  <td className="whitespace-nowrap py-2.5 pr-3 tabular-nums">{r.created}</td>
                  <td className="whitespace-nowrap py-2.5 pr-3 tabular-nums">{r.lastUsed ?? t("never")}</td>
                  <td className="py-2.5">
                    {r.revoked ? (
                      <span className="text-[var(--color-ink-soft)]">{t("revokedOn", { date: r.revoked })}</span>
                    ) : confirmingId === r.id ? (
                      <form
                        action={formAction}
                        onSubmit={(e) => {
                          if (pending) e.preventDefault();
                        }}
                      >
                        <input type="hidden" name="id" value={r.id} />
                        <p className="mb-2 max-w-xs">{t("revokeConfirm", { name: r.name })}</p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            ref={confirmRef}
                            type="submit"
                            aria-label={t("revokeLabel", { name: r.name })}
                            className="rounded border-[1.5px] border-[var(--color-crit)] bg-[var(--color-crit)] px-3 py-1 font-semibold text-[var(--color-paper)]"
                          >
                            {pending ? t("revokePending") : t("revoke")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirming(null)}
                            className="rounded border-[1.5px] border-[var(--color-ink)] px-3 py-1 font-semibold"
                          >
                            {t("cancel")}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <span>{t("active")}</span>
                        <button
                          type="button"
                          onClick={() => setConfirming({ id: r.id, at: state })}
                          aria-label={t("revokeLabel", { name: r.name })}
                          className="rounded border-[1.5px] border-[var(--color-crit)] px-3 py-1 font-semibold text-[var(--color-crit)]"
                        >
                          {t("revoke")}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
