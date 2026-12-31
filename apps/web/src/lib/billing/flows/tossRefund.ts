import "server-only";
import { errorText } from "@/lib/billing/errorText";
import { closeEndedSubscription } from "@/lib/billing/flows/end";
import { RETURNED, returnedAmount, sameInstant } from "@/lib/billing/flows/renew";
import { iso } from "@/lib/billing/period";
import { isLiveStatus, type BillingDeps } from "@/lib/billing/types";

/**
 * 토스 상점관리자에서 한 환불을 읽어 온다 — 우리 쪽에는 환불 알림이 오지 않아, 그대로 두면 환불한 뒤에도 이용이 이어지고
 * 다음 달에 다시 청구된다. 구독의 최근 결제를 주문번호로 다시 조회해 취소된 만큼 적는다.
 * 전액 환불된 결제가 지금 이용 기간을 준 결제면 구독도 끝낸다. 부분 환불은 금액만 적고 구독은 그대로 둔다.
 * 쓰는 순서는 구독 먼저, 결제 나중 — 중간에 멈춰도 결제가 paid로 남아 다시 돌리면 이어서 마무리된다.
 */
export interface TossRefundSync {
  /** 조회한 결제 수 */
  checked: number;
  /** 새로 전액 환불로 적은 결제 수 */
  refunded: number;
  /** 새로 적은(또는 금액이 늘어난) 부분 환불 수 */
  partial: number;
  /** 구독을 끝냈는지 */
  ended: boolean;
  /** 조회하지 못한 결제 수 — 다시 돌려야 한다 */
  failed: number;
}

/** 최근 결제만 본다 — 연간이면 여러 해, 월간이면 1년 치 */
const PAYMENT_LIMIT = 12;

export async function syncTossRefunds(deps: BillingDeps, subscriptionId: string, livemode: boolean): Promise<TossRefundSync | "notFound"> {
  const { store } = deps;
  const sub = await store.getSubscription(subscriptionId);
  if (!sub || sub.provider !== "toss" || sub.livemode !== livemode) return "notFound";
  const result: TossRefundSync = { checked: 0, refunded: 0, partial: 0, ended: false, failed: 0 };

  for (const p of await store.listPaidPayments(sub.id, PAYMENT_LIMIT)) {
    let found;
    try {
      found = await deps.toss.getPaymentByOrderId(p.order_id);
    } catch (e) {
      await deps.log(`billing refund sync lookup failed for payment ${p.id}: ${errorText(e)}`);
      result.failed++;
      continue;
    }
    result.checked++;
    const status = found ? RETURNED.get(found.status) : undefined;
    if (!found || !status) continue;
    const amount = returnedAmount(p, found);
    if (p.status === status && p.refunded_amount === amount) continue;

    if (status === "refunded" && isLiveStatus(sub.status) && sameInstant(sub.current_period_end, p.period_end)) {
      const ended = await store.updateSubscriptionIf(
        sub.id,
        { statuses: ["active", "past_due"], currentPeriodEnd: sub.current_period_end },
        { status: "ended", ended_reason: "refunded", ended_at: iso(deps.now()) },
      );
      if (ended) {
        result.ended = true;
        await closeEndedSubscription(deps, sub, "refunded");
      }
    }
    if (await store.updatePaymentIf(p.id, { status: p.status, refundedAmount: p.refunded_amount }, { status, refunded_amount: amount })) {
      if (status === "refunded") result.refunded++;
      else result.partial++;
    }
  }
  return result;
}
