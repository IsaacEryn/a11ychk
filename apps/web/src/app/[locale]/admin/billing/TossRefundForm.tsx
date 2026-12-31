"use client";

import { useTranslations } from "next-intl";
import { syncTossRefundsNow, type TossRefundState } from "@/lib/actions";
import { FormFeedback } from "@/components/FormFeedback";
import { useAdminAction } from "../useAdminAction";
import { BTN_PRIMARY } from "./contractForm";

/** syncTossRefundsNow가 돌려주는 오류 코드 전부 */
const ERROR_CODES = ["off", "invalid", "notConfigured", "notFound", "failed"] as const;

/** 토스 상점관리자에서 한 환불을 읽어 오는 버튼 — 조회하지 못한 결제가 있으면 성공 표시(✓)로 덮지 않는다 */
export function TossRefundForm({ subscriptionId, describedBy }: { subscriptionId: string; describedBy: string }) {
  const t = useTranslations("admin.billing.payments.sync");
  const [state, formAction, pending] = useAdminAction<TossRefundState, FormData>(syncTossRefundsNow, {});
  const errors = Object.fromEntries(ERROR_CODES.map((c) => [c, t(`errors.${c}`)])) as Record<string, string>;
  const sync = state.sync;
  const label = !sync
    ? ""
    : [
        sync.refunded + sync.partial > 0 ? t("found", { refunded: sync.refunded, partial: sync.partial }) : t("none", { checked: sync.checked }),
        sync.ended ? t("ended") : "",
        sync.failed > 0 ? t("incomplete", { failed: sync.failed }) : "",
      ]
        .filter(Boolean)
        .join(" ");
  return (
    <form action={formAction} className="mt-3 flex flex-wrap items-center gap-2">
      <input type="hidden" name="subscriptionId" value={subscriptionId} />
      <button type="submit" disabled={pending} aria-describedby={describedBy} className={BTN_PRIMARY}>
        {t("submit")}
      </button>
      {sync && sync.failed > 0 ? (
        <span role="alert" className="text-xs font-bold text-[var(--color-crit)]">
          {label}
        </span>
      ) : (
        <FormFeedback state={state} okLabel={label} errors={errors} fallback={errors.failed} />
      )}
    </form>
  );
}
