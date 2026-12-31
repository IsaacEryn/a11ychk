import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encryptBillingKey } from "../src/lib/billing/crypto";
import { hasBlockingSubscription } from "../src/lib/billing/flows/expiredContract";
import { syncMorSubscription } from "../src/lib/billing/flows/mor";
import { resolveOverdue } from "../src/lib/billing/flows/overdue";
import { settlePendingInitial } from "../src/lib/billing/flows/pendingInitial";
import { decideRenewalAction, runBillingCycle } from "../src/lib/billing/flows/renew";
import { startSubscribeCheckout } from "../src/lib/billing/flows/start";
import { completeCheckout } from "../src/lib/billing/flows/subscribe";
import { syncTossRefunds } from "../src/lib/billing/flows/tossRefund";
import { cycleIssues } from "../src/lib/billing/cycleSummary";
import { TossError } from "../src/lib/billing/toss";
import { isSubscriptionEntitled } from "../src/lib/entitlements";
import {
  DAY,
  MIN,
  NOW,
  billingAuth,
  checkoutRow,
  createFakeToss,
  createMemoryStore,
  customerRow,
  iso,
  makeDeps,
  makeMorDeps,
  paymentRow,
  polarSubscription,
  priceRow,
  subscriptionRow,
  tossPayment,
  type MemoryRows,
  type TossScript,
} from "./billingFakes";

const USER = "11111111-1111-4111-8111-111111111111";
const CUSTOMER_KEY = "22222222-2222-4222-8222-222222222222";
const HOUR = DAY / 24;
const doneFor = (_bk: string, req: { orderId: string; amount: number }) => tossPayment({ orderId: req.orderId, totalAmount: req.amount });
/** 응답을 받지 못한 결제 요청 — 결제가 됐는지 모른다 */
const noAnswer = () => {
  throw new Error("socket hang up");
};

/** 카드가 등록된 사용자와 의존성 */
function setup(rows: Partial<MemoryRows>, script: Partial<TossScript> = {}, clock = { t: NOW }) {
  const encKey = randomBytes(32);
  const customer = customerRow({
    user_id: USER,
    toss_customer_key: CUSTOMER_KEY,
    toss_billing_key_enc: encryptBillingKey("billing-key", { userId: USER, livemode: false }, encKey),
  });
  const now = () => clock.t;
  const store = createMemoryStore({ profiles: [USER], customers: [customer], ...rows }, { now });
  const deps = makeDeps({ store, encKey, now, toss: createFakeToss(script) });
  return { deps, store, clock };
}

describe("갱신한 뒤에도 이용이 끊기지 않는다", () => {
  it("기간 끝 하루 전에 결제하고 새 기간이 시작되기 전까지 권한이 이어진다", async () => {
    const sub = subscriptionRow({ user_id: USER, current_period_start: iso(NOW - 30 * DAY), current_period_end: iso(NOW + 20 * HOUR) });
    const { deps, store } = setup({ subscriptions: [sub] }, { chargeBillingKey: [doneFor] });
    expect(await runBillingCycle(deps, false)).toMatchObject({ charge_paid: 1 });
    const renewed = store.rows.subscriptions[0];
    expect(Date.parse(renewed.current_period_start)).toBeGreaterThan(NOW);
    expect(isSubscriptionEntitled(renewed, NOW + MIN)).toBe(true);
  });
});

describe("48시간 넘게 밀린 갱신", () => {
  const late = (ms: number, over = {}) =>
    subscriptionRow({ user_id: USER, current_period_start: iso(NOW - 40 * DAY), current_period_end: iso(NOW - ms), ...over });

  it("48시간 전까지는 결제하고, 그 뒤로는 결제하지 않고 운영자 확인으로 센다", async () => {
    expect(decideRenewalAction(late(48 * HOUR - MIN), NOW)).toBe("charge");
    expect(decideRenewalAction(late(48 * HOUR), NOW)).toBe("overdue");
    // 해지 예약은 밀렸어도 끝낸다
    expect(decideRenewalAction(late(5 * DAY, { cancel_at_period_end: true }), NOW)).toBe("end_canceled");

    const sub = late(5 * DAY);
    const { deps, store } = setup({ subscriptions: [sub] });
    const summary = await runBillingCycle(deps, false);
    expect(summary).toMatchObject({ overdue_review: 1 });
    expect(cycleIssues(summary)).toMatchObject({ review: 1, any: true });
    expect(deps.toss.calls.chargeBillingKey).toHaveLength(0);
    expect(store.rows.payments).toHaveLength(0);
    expect(store.rows.subscriptions[0].status).toBe("active");
    expect(String(deps.log.mock.calls[0][0])).toContain(sub.id);
  });

  it("이어 가기: 오늘부터 새 기간으로 결제하고 밀린 기간은 청구하지 않는다", async () => {
    const sub = late(5 * DAY);
    const { deps, store, clock } = setup({ subscriptions: [sub] }, { chargeBillingKey: [doneFor] });
    expect(await resolveOverdue(deps, sub.id, false, "restart")).toBe("restarted");
    expect(deps.toss.calls.chargeBillingKey).toHaveLength(0);
    clock.t = NOW + 10 * MIN;
    expect(await runBillingCycle(deps, false)).toMatchObject({ charge_paid: 1 });
    expect(store.rows.payments).toHaveLength(1);
    const after = store.rows.subscriptions[0];
    expect(Date.parse(after.current_period_start)).toBe(NOW);
    expect(after.billing_anchor_day).toBe(31);
    expect(Date.parse(after.current_period_end)).toBeGreaterThan(NOW + 27 * DAY);
  });

  it("끝내기: 결제 없이 끝내고 빌링키를 거둔다", async () => {
    const sub = late(5 * DAY);
    const { deps, store } = setup({ subscriptions: [sub] });
    expect(await resolveOverdue(deps, sub.id, false, "end")).toBe("ended");
    expect(store.rows.subscriptions[0]).toMatchObject({ status: "ended", ended_reason: "admin" });
    expect(store.rows.customers[0].toss_billing_key_enc).toBeNull();
    expect(deps.mailer.sent.map((s) => s.kind)).toEqual(["ended"]);
  });

  it("밀리지 않은 구독·다른 모드·결과를 모르는 결제가 있는 구독은 건드리지 않는다", async () => {
    const fine = subscriptionRow({ user_id: USER });
    const a = setup({ subscriptions: [fine] });
    expect(await resolveOverdue(a.deps, fine.id, false, "end")).toBe("notOverdue");
    expect(await resolveOverdue(a.deps, fine.id, true, "end")).toBe("notFound");
    const sub = late(5 * DAY);
    const b = setup({ subscriptions: [sub], payments: [paymentRow({ user_id: USER, subscription_id: sub.id, kind: "renewal", period_start: sub.current_period_end })] });
    expect(await resolveOverdue(b.deps, sub.id, false, "restart")).toBe("pending");
    expect(b.store.rows.subscriptions[0].status).toBe("active");
  });
});

describe("차단된 계정", () => {
  it("갱신도 미납 재시도도 결제하지 않고 운영자 확인으로 센다. 끝내기는 밀리지 않아도 된다", async () => {
    const due = subscriptionRow({ user_id: USER, current_period_end: iso(NOW + HOUR) });
    const { deps, store } = setup({ subscriptions: [due], blocked: [USER] });
    expect(await runBillingCycle(deps, false)).toMatchObject({ blocked_review: 1 });
    expect(store.rows.payments).toHaveLength(0);
    expect(await resolveOverdue(deps, due.id, false, "restart")).toBe("notOverdue");
    expect(await resolveOverdue(deps, due.id, false, "end")).toBe("ended");

    const pastDue = subscriptionRow({
      user_id: USER,
      status: "past_due",
      dunning_attempts: 1,
      current_period_end: iso(NOW - DAY),
      next_retry_at: iso(NOW - HOUR),
      grace_until: iso(NOW + 5 * DAY),
    });
    const b = setup({ subscriptions: [pastDue], blocked: [USER] });
    expect(await runBillingCycle(b.deps, false)).toMatchObject({ blocked_review: 1 });
    expect(b.deps.toss.calls.chargeBillingKey).toHaveLength(0);
  });
});

describe("기간이 끝난 기관 계약", () => {
  const contract = (end: number) =>
    subscriptionRow({ user_id: USER, provider: "manual", interval: "contract", current_period_start: iso(NOW - 90 * DAY), current_period_end: iso(end) });

  it("새 구독을 막지 않는다. 결제를 시작만 해서는 계약을 끝내지 않고, 구독이 생길 때 끝낸다", async () => {
    const price = priceRow();
    const old = contract(NOW - DAY);
    const { deps, store } = setup({ prices: [price], subscriptions: [old] }, { issueBillingKey: [billingAuth()], chargeBillingKey: [doneFor] });
    const started = await startSubscribeCheckout(deps, { userId: USER, livemode: false, priceId: price.id, locale: "ko" });
    if (!started.ok) throw new Error(started.error);
    expect(store.rows.subscriptions[0].status).toBe("active");

    const out = await completeCheckout(deps, {
      checkoutId: started.checkoutId,
      userId: USER,
      livemode: false,
      authKey: "auth",
      customerKey: started.customerKey,
      customerEmail: null,
    });
    expect(out.kind).toBe("subscribed");
    expect(store.rows.subscriptions.map((s) => [s.provider, s.status, s.ended_reason])).toEqual([
      ["manual", "ended", "contract_expired"],
      ["toss", "active", null],
    ]);
    expect(deps.toss.calls.cancelPayment).toHaveLength(0);
  });

  it("기간이 남은 계약은 그대로 막는다", async () => {
    const store = createMemoryStore({ subscriptions: [contract(NOW + DAY)] });
    expect(await hasBlockingSubscription(store, USER, false, NOW)).toBe(true);
  });

  it("해외 결제 구독이 들어올 때도 끝난 계약을 끝내고 받는다", async () => {
    const price = priceRow({ provider: "mor", currency: "USD", external_price_id: "33333333-3333-4333-8333-333333333333" });
    const store = createMemoryStore({ prices: [price], profiles: [USER], subscriptions: [contract(NOW - DAY)] });
    const deps = makeMorDeps({ store });
    const polar = polarSubscription();
    const sub = { ...polar, product_id: price.external_price_id as string, customer: { ...polar.customer, external_id: USER } };
    expect(await syncMorSubscription(deps, sub, false)).toMatchObject({ kind: "applied" });
    expect(store.rows.subscriptions.map((s) => [s.provider, s.status])).toEqual([
      ["manual", "ended"],
      ["mor", "active"],
    ]);
  });
});

describe("결과를 모르는 첫 결제", () => {
  const start = (script: Partial<TossScript>) => {
    const price = priceRow();
    const checkout = checkoutRow({ user_id: USER, price_id: price.id });
    const s = setup({ prices: [price], checkouts: [checkout] }, { issueBillingKey: [billingAuth()], chargeBillingKey: [noAnswer], ...script });
    const input = { checkoutId: checkout.id, userId: USER, livemode: false, authKey: "auth", customerKey: CUSTOMER_KEY, customerEmail: null };
    return { ...s, input };
  };

  it("응답을 못 받았어도 주문 조회에서 승인됐으면 바로 구독을 만든다", async () => {
    const { deps, store, input } = start({ getPaymentByOrderId: [(orderId) => tossPayment({ orderId, totalAmount: 1234 })] });
    expect((await completeCheckout(deps, input)).kind).toBe("subscribed");
    expect(store.rows.payments[0].status).toBe("paid");
    expect(deps.toss.calls.chargeBillingKey).toHaveLength(1);
  });

  it("조회에서 없음·조회 실패면 실패로 확정하지 않고 확인 중으로 둔다", async () => {
    for (const step of [null, new TossError("UNKNOWN", "timeout", 500)]) {
      const { deps, store, input } = start({ getPaymentByOrderId: [step] });
      expect(await completeCheckout(deps, input)).toEqual({ kind: "pending" });
      expect(store.rows.payments[0].status).toBe("pending");
      expect(store.rows.checkouts[0].status).toBe("processing");
    }
  });

  it("결제 관리 화면을 열 때 승인된 것만 확정한다. 1분 안의 결제는 조회하지 않는다", async () => {
    const { deps, store, clock, input } = start({ getPaymentByOrderId: [null, null, (orderId) => tossPayment({ orderId, totalAmount: 1234 })] });
    await completeCheckout(deps, input);
    expect(await settlePendingInitial(deps, USER, false)).toBe(false);
    expect(deps.toss.calls.getPaymentByOrderId).toHaveLength(1);
    clock.t = NOW + 2 * MIN;
    expect(await settlePendingInitial(deps, USER, false)).toBe(false);
    expect(store.rows.payments[0].status).toBe("pending");
    expect(await settlePendingInitial(deps, USER, false)).toBe(true);
    expect(store.rows.subscriptions).toHaveLength(1);
    // 확정한 뒤에는 조회하지 않는다
    expect(await settlePendingInitial(deps, USER, false)).toBe(false);
    expect(deps.toss.calls.getPaymentByOrderId).toHaveLength(3);
  });
});

describe("토스 상점관리자에서 한 환불", () => {
  const sub = subscriptionRow({ user_id: USER });
  const paid = (over = {}) =>
    paymentRow({ user_id: USER, subscription_id: sub.id, status: "paid", period_start: sub.current_period_start, period_end: sub.current_period_end, ...over });

  it("지금 기간의 전액 환불이면 구독을 끝내고 환불을 적는다. 다시 눌러도 그대로다", async () => {
    const canceled = tossPayment({ status: "CANCELED", totalAmount: 1234, balanceAmount: 0 });
    const { deps, store } = setup({ subscriptions: [sub], payments: [paid()] }, { getPaymentByOrderId: [canceled] });
    expect(await syncTossRefunds(deps, sub.id, false)).toEqual({ checked: 1, refunded: 1, partial: 0, ended: true, failed: 0 });
    expect(store.rows.subscriptions[0]).toMatchObject({ status: "ended", ended_reason: "refunded" });
    expect(store.rows.payments[0]).toMatchObject({ status: "refunded", refunded_amount: 1234 });
    expect(store.rows.customers[0].toss_billing_key_enc).toBeNull();
    expect(deps.mailer.sent).toMatchObject([{ kind: "ended", data: { reason: "refunded" } }]);
    expect(await syncTossRefunds(deps, sub.id, false)).toMatchObject({ checked: 0, refunded: 0, ended: false });
  });

  it("지난 기간의 환불·부분 환불은 금액만 적고 구독은 그대로다", async () => {
    const old = paid({ kind: "renewal", period_start: iso(NOW - 40 * DAY), period_end: iso(NOW - 10 * DAY), requested_at: iso(NOW - 40 * DAY) });
    const { deps, store } = setup(
      { subscriptions: [sub], payments: [paid({ requested_at: iso(NOW - 10 * DAY) }), old] },
      {
        getPaymentByOrderId: [
          tossPayment({ status: "PARTIAL_CANCELED", totalAmount: 1234, balanceAmount: 1000 }),
          tossPayment({ status: "CANCELED", totalAmount: 1234, balanceAmount: 0 }),
        ],
      },
    );
    expect(await syncTossRefunds(deps, sub.id, false)).toEqual({ checked: 2, refunded: 1, partial: 1, ended: false, failed: 0 });
    expect(store.rows.subscriptions[0].status).toBe("active");
    expect(store.rows.payments.map((p) => [p.status, p.refunded_amount])).toEqual([
      ["partially_refunded", 234],
      ["refunded", 1234],
    ]);
  });

  it("조회에 실패한 결제는 바꾸지 않고 실패로 센다", async () => {
    const { deps, store } = setup({ subscriptions: [sub], payments: [paid()] }, { getPaymentByOrderId: [new TossError("X", "down", 500)] });
    expect(await syncTossRefunds(deps, sub.id, false)).toMatchObject({ failed: 1, refunded: 0, ended: false });
    expect(store.rows.payments[0].status).toBe("paid");
  });
});
