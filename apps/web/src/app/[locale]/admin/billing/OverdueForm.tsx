"use client";

import { useTranslations } from "next-intl";
import { resolveOverdueSubscription, type OverdueState } from "@/lib/actions";
import { FormFeedback } from "@/components/FormFeedback";
import { useAdminAction } from "../useAdminAction";
import { BTN_DANGER } from "./contractForm";

/** resolveOverdueSubscription이 돌려주는 오류 코드 전부 */
const ERROR_CODES = ["off", "invalid", "confirm", "notConfigured", "notFound", "notOverdue", "pending", "changed", "failed"] as const;

/**
 * 크론이 청구하지 않고 남긴 구독의 처리 — 48시간 넘게 밀린 갱신은 새 기간으로 잇거나(restart) 결제 없이 끝내고, 차단된 계정의
 * 구독은 끝내기만 한다. 처리하면 화면을 다시 읽어 폼이 사라지므로(reason이 없어진다) 결과 문구는 폼 밖에 늘 둔다.
 */
export function OverdueForm({ subscriptionId, reason }: { subscriptionId: string; reason: "overdue" | "blocked" | null }) {
  const t = useTranslations("admin.billing.overdue");
  const [state, formAction, pending] = useAdminAction<OverdueState, FormData>(resolveOverdueSubscription, {});
  const errors = Object.fromEntries(ERROR_CODES.map((c) => [c, t(`errors.${c}`)])) as Record<string, string>;
  const feedback = <FormFeedback state={state} okLabel={state.done ? t(`done.${state.done}`) : ""} errors={errors} fallback={errors.failed} />;
  if (reason === null) return state.ok ? <p className="mt-4">{feedback}</p> : null;

  const choices = reason === "overdue" ? (["restart", "end"] as const) : (["end"] as const);
  return (
    <section aria-labelledby="overdue-heading" className="mt-6 border-[1.5px] border-[var(--color-crit)] p-4">
      <h3 id="overdue-heading" className="font-display text-lg font-bold">
        {t(`title.${reason}`)}
      </h3>
      <p id="overdue-hint" className="mt-1 text-sm text-[var(--color-ink-soft)]">
        {t(`hint.${reason}`)}
      </p>
      <form action={formAction} className="mt-3 space-y-3">
        <input type="hidden" name="subscriptionId" value={subscriptionId} />
        <fieldset aria-describedby="overdue-hint" className="space-y-2">
          <legend className="text-sm font-semibold">{t("legend")}</legend>
          {choices.map((c) => (
            <label key={c} htmlFor={`overdue-${c}`} className="flex items-start gap-2 text-sm">
              <input
                id={`overdue-${c}`}
                name="decision"
                type="radio"
                value={c}
                required
                className="mt-1 size-4 shrink-0 accent-[var(--color-seal)]"
              />
              <span>{t(`choice.${c}`)}</span>
            </label>
          ))}
        </fieldset>
        <label htmlFor="overdue-confirm" className="flex items-start gap-2 text-sm font-semibold">
          <input id="overdue-confirm" name="confirm" type="checkbox" required className="mt-1 size-4 shrink-0 accent-[var(--color-crit)]" />
          <span>{t("confirm")}</span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={pending} className={BTN_DANGER}>
            {t("submit")}
          </button>
          {feedback}
        </div>
      </form>
    </section>
  );
}
