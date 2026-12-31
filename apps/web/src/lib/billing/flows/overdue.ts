import "server-only";
import { closeEndedSubscription } from "@/lib/billing/flows/end";
import { iso, isRenewalOverdue, kstDayOfMonth } from "@/lib/billing/period";
import { isLiveStatus, type BillingDeps } from "@/lib/billing/types";

/**
 * 운영자가 정하는 밀린 갱신 — 크론이 48시간 넘게 멈췄던 구독은 자동으로 청구하지 않는다(renew.ts의 overdue).
 * restart: 지난 기간은 청구하지 않고 오늘부터 새 기간으로 이어 간다. 기간 끝을 지금으로 옮기면 다음 크론이 평소대로 결제한다
 *          (앵커일도 오늘로 옮겨 다음 결제일이 새 기간과 맞는다). 결제 전까지는 갱신 여유 안이라 이용도 바로 이어진다.
 * end: 결제하지 않고 끝낸다. 차단된 계정의 구독도 이 길로 끝낸다(밀리지 않았어도 된다).
 */
export type OverdueDecision = "restart" | "end";
export type OverdueResult = "restarted" | "ended" | "notFound" | "notOverdue" | "pending" | "changed";

export async function resolveOverdue(deps: BillingDeps, subscriptionId: string, livemode: boolean, decision: OverdueDecision): Promise<OverdueResult> {
  const { store } = deps;
  const sub = await store.getSubscription(subscriptionId);
  if (!sub || sub.provider !== "toss" || sub.livemode !== livemode) return "notFound";
  const now = deps.now();
  const blocked = decision === "end" && isLiveStatus(sub.status) && sub.user_id !== null && (await store.isUserBlocked(sub.user_id));
  if (!isRenewalOverdue(sub, now) && !blocked) return "notOverdue";
  // 결과를 모르는 결제가 있으면 이미 결제됐을 수 있다 — 대사가 확정한 뒤에 정한다
  if (await store.hasPendingPayment(sub.id)) return "pending";

  const asRead = {
    statuses: [sub.status as "active" | "past_due"],
    currentPeriodEnd: sub.current_period_end,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
  };
  if (decision === "restart") {
    const moved = await store.updateSubscriptionIf(sub.id, asRead, {
      current_period_end: iso(now),
      billing_anchor_day: kstDayOfMonth(now),
      reminder_sent_for: null,
    });
    return moved ? "restarted" : "changed";
  }
  const ended = await store.updateSubscriptionIf(sub.id, asRead, { status: "ended", ended_reason: "admin", ended_at: iso(now) });
  if (!ended) return "changed";
  await closeEndedSubscription(deps, sub, "unpaid");
  return "ended";
}
