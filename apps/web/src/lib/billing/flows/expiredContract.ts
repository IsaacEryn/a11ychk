import "server-only";
import { iso } from "@/lib/billing/period";
import { isLiveStatus, type BillingStore, type SubscriptionRow } from "@/lib/billing/types";

/**
 * 기간이 끝난 기관 계약 — 끝나는 날이 지나도 행은 진행 중(active)으로 남는다(기관 계약을 끝내는 크론이 없다). 이용 권한은 이미
 * 없으므로 새 구독을 막지 않아야 한다. 다만 진행 중 구독은 사용자·모드당 1건(DB 유니크)이라, 새 구독을 넣기 직전에 끝낸다.
 * 결제를 시작할 때 끝내지 않는 이유는 결제창을 닫고 나간 사람의 계약까지 끝내지 않기 위해서다(그 사이 연장될 수 있다).
 */
export function isExpiredContract(sub: SubscriptionRow, now: number): boolean {
  return sub.provider === "manual" && isLiveStatus(sub.status) && now >= Date.parse(sub.current_period_end);
}

/** 새 구독 결제를 막는 진행 중 구독이 있는지 — 기간이 끝난 기관 계약은 세지 않는다 */
export async function hasBlockingSubscription(store: BillingStore, userId: string, livemode: boolean, now: number = Date.now()): Promise<boolean> {
  const live = await store.getLiveSubscription(userId, livemode);
  return live !== null && !isExpiredContract(live, now);
}

/** 기간이 끝난 기관 계약을 끝낸다(끝냈으면 true) — 읽은 뒤 종료일이 연장됐으면 그대로 둔다 */
export async function endExpiredContract(store: BillingStore, sub: SubscriptionRow, now: number): Promise<boolean> {
  if (!isExpiredContract(sub, now)) return false;
  return store.updateSubscriptionIf(
    sub.id,
    { statuses: ["active", "past_due"], currentPeriodEnd: sub.current_period_end },
    { status: "ended", ended_reason: "contract_expired", ended_at: iso(now) },
  );
}
