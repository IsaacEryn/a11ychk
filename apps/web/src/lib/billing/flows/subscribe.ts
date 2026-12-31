import "server-only";
import { randomUUID } from "node:crypto";
import { isCardChangeTarget, type CardChangeRetry } from "@/lib/billing/checkout";
import { encryptBillingKey } from "@/lib/billing/crypto";
import { errorText } from "@/lib/billing/errorText";
import type { BillingEmailData, BillingEmailKind } from "@/lib/billing/emails";
import { endExpiredContract, hasBlockingSubscription } from "@/lib/billing/flows/expiredContract";
import { addInterval, earliestChargeAt, graceOver, iso, kstDayOfMonth } from "@/lib/billing/period";
import {
  TossError,
  classifyTossError,
  isOutcomeUnknown,
  type TossBillingAuth,
  type TossPayment,
} from "@/lib/billing/toss";
import type { BillingDeps, CheckoutRow, CustomerRow, NewSubscription, PaymentRow, PriceRow, SubscriptionRow } from "@/lib/billing/types";
// renew.ts도 이 모듈을 가져온다(순환). 서로 함수 안에서만 부르고 모듈 최상위에서는 쓰지 않아 안전하다
import { chargeSubscription } from "@/lib/billing/flows/renew";

/**
 * 결제창(토스 카드 등록) 이후의 첫 정기결제 흐름.
 *
 * 돈이 움직이는 단계의 원칙:
 * - 결제 행을 먼저 만들고 그 id를 토스 멱등 키로 쓴다 — 같은 결제를 다시 보내도 한 번만 청구된다.
 * - 결과를 모르는 실패(연결 끊김·5xx·408)는 실패로 확정하지 않는다. 결제 행을 pending, 시도를
 *   processing으로 두고 크론의 대사가 주문 조회로 확정한다.
 * - 이미 구독 중이면 빌링키를 발급하기 전에 멈춘다(발급하면 기존 구독의 카드가 덮인다).
 * 빌링키·authKey는 암호문 열 말고는 어디에도(로그·오류·메일) 남기지 않는다.
 *
 * 카드 변경(purpose card_change)은 새 빌링키를 발급해 고객 행의 카드를 바꾸고, 구독이 미납이면(유예가 끝나기 전) 바로
 * 재결제한다(갱신 크론과 같은 chargeSubscription — 결제 행 유니크가 이중 결제를 막는다). 카드 변경의
 * 오류에는 가격 id를 싣지 않는다 — 콜백이 결제 화면이 아니라 결제 관리로 돌려보낸다.
 */

export type CheckoutOutcome =
  | { kind: "subscribed"; subscriptionId: string }
  | { kind: "cardChanged"; subscriptionId: string; retry: CardChangeRetry }
  | { kind: "pending" }
  | {
      kind: "error";
      /**
       * hasActive: 결제 전에 진행 중 구독을 발견해 멈췄다(청구 없음).
       * duplicateRefunded: 결제는 됐는데 다른 시도가 먼저 구독을 만들어 이번 결제를 자동 취소했다(취소 실패면 수동 환불 대상)
       */
      code: "notFound" | "expired" | "customerMismatch" | "hasActive" | "duplicateRefunded" | "priceInactive" | "cardRejected" | "failed";
      priceId?: string;
    };

type ErrorCode = Extract<CheckoutOutcome, { kind: "error" }>["code"];

export interface CompleteCheckoutInput {
  checkoutId: string;
  userId: string;
  /** 이 서버의 결제 모드가 만드는 행의 livemode — 다른 모드의 시도는 없는 것으로 본다 */
  livemode: boolean;
  authKey: string;
  customerKey: string;
  customerEmail: string | null;
}

/** 시도의 오류 결과 — 새 구독이면 그 가격의 결제 화면으로 돌아가게 가격 id를 싣는다 */
function errorFor(checkout: Pick<CheckoutRow, "purpose" | "price_id">, code: ErrorCode): CheckoutOutcome {
  return checkout.purpose === "subscribe" ? { kind: "error", code, priceId: checkout.price_id } : { kind: "error", code };
}

/** 사용자가 결제창을 닫거나 그만둔 경우 — 실패가 아니라 취소로 안내한다 */
const CANCEL_CODES = new Set(["PAY_PROCESS_CANCELED", "PAY_PROCESS_ABORTED"]);
const PLAN_NAMES: Record<string, string> = { pro: "Pro", enterprise: "Enterprise" };
const DUPLICATE_CANCEL_REASON = "중복 구독 자동 취소";
/** 받은 결제로 줄 기간이 없을 때의 취소 사유(토스 취소 요청에 실린다) — 경위를 단정하지 않는 중립 문구 */
export const UNGRANTED_CANCEL_REASON = "결제 기간을 제공할 수 없어 자동 취소";
/** 기록용 오류 문자열 — 결제 흐름 전체가 쓰는 하나(errorText.ts)를 그대로 내보낸다(기존 import 경로 유지) */
export { errorText };

/** 메일·주문명에 쓰는 플랜 표시 이름 */
export function planNameFor(planCode: string): string {
  return PLAN_NAMES[planCode] ?? planCode.charAt(0).toUpperCase() + planCode.slice(1);
}

export function orderNameFor(planCode: string, interval: "month" | "year"): string {
  return `A11y Check ${planNameFor(planCode)} ${interval === "year" ? "연간" : "월간"} 구독`;
}

export function newOrderId(): string {
  return `pay_${randomUUID()}`;
}

/** 토스가 승인한 결제에서 결제 행에 옮겨 적는 값 — 갱신·대사·경합 취소가 함께 쓴다 */
export function paidFields(deps: BillingDeps, charged: TossPayment): Pick<PaymentRow, "external_payment_id" | "approved_at" | "receipt_url" | "card_summary"> {
  return {
    external_payment_id: charged.paymentKey,
    approved_at: charged.approvedAt ?? iso(deps.now()),
    receipt_url: charged.receiptUrl,
    card_summary: charged.card,
  };
}

/** 보낸 금액·주문번호와 응답이 다르면 기록한다 — 결제 행(실제로 요청한 값)을 기준으로 진행하고 운영자가 확인한다 */
export async function warnIfResponseDiffers(deps: BillingDeps, payment: PaymentRow, charged: TossPayment): Promise<void> {
  if (charged.totalAmount === payment.amount && charged.orderId === payment.order_id) return;
  await deps.log(
    `billing payment ${payment.id} response differs from the payment row (amount ${charged.totalAmount} vs ${payment.amount}, orderId ${charged.orderId === payment.order_id ? "same" : "different"})`,
  );
}

/**
 * 결제 메일 — 관리·요금제 주소는 메일러가 붙인다. 메일러는 원래 던지지 않지만, 던지더라도
 * 결제 상태는 이미 바뀐 뒤라 결과를 바꾸지 않고 기록만 한다(ref = 기록에 남길 결제·구독 id).
 */
export async function sendBillingMail<K extends BillingEmailKind>(
  deps: BillingDeps,
  userId: string | null,
  kind: K,
  data: Omit<BillingEmailData[K], "manageUrl" | "pricingUrl">,
  ref: string,
): Promise<void> {
  try {
    await deps.mailer.send(userId, kind, data as Record<string, unknown>);
  } catch (e) {
    await deps.log(`billing ${kind} mail failed for ${ref}: ${errorText(e)}`);
  }
}

/**
 * 결제 완료 영수증 — 금액·통화·기간은 실제로 청구한 결제 행의 값이다. 다음 결제일은 다른 모든 화면·메일과 같은 규칙
 * (기간 끝 하루 전 — earliestChargeAt). 카드 표기는 메일러가 정한 수신자 언어로 메일이 만든다.
 */
export async function sendReceipt(deps: BillingDeps, userId: string | null, planCode: string, payment: PaymentRow, charged: TossPayment): Promise<void> {
  const periodEnd = payment.period_end ?? "";
  await sendBillingMail(
    deps,
    userId,
    "receipt",
    {
      planName: planNameFor(planCode),
      amount: payment.amount,
      currency: payment.currency,
      periodEnd,
      nextChargeAt: periodEnd ? earliestChargeAt(periodEnd) : "",
      receiptUrl: charged.receiptUrl,
      card: charged.card,
    },
    `payment ${payment.id}`,
  );
}

/** 실행 중 어디까지 왔는지 — 예외가 났을 때 시도를 닫을지, 결제를 대사에 맡길지 정한다 */
interface RunState {
  checkout: CheckoutRow | null;
  /** 이 실행이 고객 행에 쓴 암호문 — 지울 때는 이 값일 때만 지운다 */
  storedKey: { customerId: string; enc: string } | null;
  /** 결제 요청을 보냈고 거절이 확정되지 않았다 — 이후 예외는 돈이 움직였을 수 있어 pending으로 남긴다 */
  moneyInFlight: boolean;
}

export async function completeCheckout(deps: BillingDeps, input: CompleteCheckoutInput): Promise<CheckoutOutcome> {
  const state: RunState = { checkout: null, storedKey: null, moneyInFlight: false };
  try {
    return await runCheckout(deps, input, state);
  } catch (e) {
    await deps.log(`billing completeCheckout ${input.checkoutId} failed: ${errorText(e)}`);
    // 결제 행은 pending으로 남아 있다 — 대사가 토스 주문 조회로 확정한다
    if (state.moneyInFlight) return { kind: "pending" };
    if (state.checkout) {
      // 돈이 움직이지 않았다(결제 전이거나 거절 확정 뒤) — 이 실행이 쓴 빌링키를 거두고 시도를 닫는다.
      // processing으로 두면 다시 들어올 때 "확인 중"으로 오해된다
      const key = state.storedKey;
      if (key) await deps.store.clearCustomerKeyIf(key.customerId, key.enc).catch(() => false);
      await deps.store.finishCheckout(state.checkout.id, { status: "failed", failure_code: "error" }).catch(() => undefined);
      return errorFor(state.checkout, "failed");
    }
    return { kind: "error", code: "failed" };
  }
}

async function runCheckout(deps: BillingDeps, input: CompleteCheckoutInput, state: RunState): Promise<CheckoutOutcome> {
  const { store } = deps;
  const nowMs = deps.now();
  const nowIso = iso(nowMs);

  // 1. 원자적 선점 — 동시에 두 번 들어와도 한쪽만 결제까지 간다. 다른 모드의 시도는 선점하지 않는다
  const checkout = await store.claimCheckout(input.checkoutId, input.userId, input.livemode, nowIso);
  if (!checkout) return revisit(deps, input);
  state.checkout = checkout;

  const fail = async (code: ErrorCode, failureCode: string): Promise<CheckoutOutcome> => {
    await store.finishCheckout(checkout.id, { status: "failed", failure_code: failureCode });
    return errorFor(checkout, code);
  };

  if (checkout.purpose === "card_change") return runCardChange(deps, input, checkout, fail);

  // 2. 진행 중 구독 — 빌링키 발급 전에 멈춘다(발급하면 고객 행의 카드가 덮인다)
  if (await hasBlockingSubscription(store, input.userId, checkout.livemode, nowMs)) return fail("hasActive", "hasActive");

  // 3. 결제창에 넘긴 고객 키와 같아야 한다
  const customer = await store.getCustomer(input.userId, checkout.livemode);
  if (!customer || customer.toss_customer_key !== input.customerKey) return fail("customerMismatch", "customerMismatch");

  // 4. 가격 — 금액은 항상 DB 가격 행에서 읽는다
  const price = await store.getPrice(checkout.price_id);
  if (!price || !price.active || price.provider !== "toss" || price.livemode !== checkout.livemode) {
    return fail("priceInactive", "priceInactive");
  }

  // 5. 빌링키 발급 — 돈은 아직 움직이지 않는다
  const issued = await issueKey(deps, input, checkout.id);
  if (!issued.ok) return fail(issued.code, issued.failureCode);
  const auth = issued.auth;

  // 6. 암호화해 저장 — 평문 빌링키는 이 함수의 지역 변수로만 남는다
  const enc = encryptBillingKey(auth.billingKey, { userId: input.userId, livemode: checkout.livemode }, deps.encKey);
  await store.updateCustomer(customer.id, { toss_billing_key_enc: enc, toss_card_summary: auth.card });
  state.storedKey = { customerId: customer.id, enc };
  // 지울 때는 이 실행이 쓴 암호문일 때만 — 그 사이 다른 시도가 쓴 빌링키는 그 시도의 것이다
  const forgetCard = () => store.clearCustomerKeyIf(customer.id, enc);

  // 7. 기간 — 오늘부터, 앵커일은 오늘의 KST 일자
  const anchor = kstDayOfMonth(nowMs);
  const periodEnd = addInterval(nowIso, price.interval, anchor);

  // 8. 결제 행을 먼저 만든다 — 그 id가 토스 멱등 키다
  const payment = await store.insertPayment({
    user_id: input.userId,
    subscription_id: null,
    checkout_id: checkout.id,
    provider: "toss",
    livemode: checkout.livemode,
    kind: "initial",
    order_id: newOrderId(),
    amount: price.amount,
    currency: price.currency,
    period_start: nowIso,
    period_end: periodEnd,
    attempt: 1,
    status: "pending",
  });
  if (payment === "duplicate") {
    // 주문번호 충돌(UUID라 사실상 없음) — 결제를 보내지 않았으니 실패로 닫는다
    await forgetCard();
    return fail("failed", "duplicate");
  }

  // 9. 결제
  state.moneyInFlight = true;
  let charged: TossPayment;
  try {
    charged = await deps.toss.chargeBillingKey(
      auth.billingKey,
      {
        customerKey: input.customerKey,
        amount: payment.amount,
        orderId: payment.order_id,
        orderName: orderNameFor(price.plan_code, price.interval),
        ...(input.customerEmail ? { customerEmail: input.customerEmail } : {}),
      },
      payment.id,
    );
  } catch (e) {
    if (!(e instanceof TossError) || isOutcomeUnknown(e)) {
      await deps.log(`billing initial charge outcome unknown, payment ${payment.id}: ${errorText(e)}`);
      // 응답만 못 받고 결제는 된 경우가 많다 — 주문을 한 번 조회해 승인됐으면 이어서 구독을 만든다. 그 밖에는 결제 pending·시도
      // processing 그대로 둔다(결제 관리 화면과 크론의 대사가 확정한다). "없음"도 아직 처리 중일 수 있어 실패로 보지 않는다
      const found = await findApproved(deps, payment);
      if (!found) return { kind: "pending" };
      return finishInitial(deps, checkout, payment, found);
    }
    // 토스가 거절했다고 답했다 — 돈은 움직이지 않았다. 이후 정리가 실패하면 시도를 failed로 닫는다
    state.moneyInFlight = false;
    await store.updatePayment(payment.id, { status: "failed", failure_code: e.code, failure_message: e.message });
    await forgetCard();
    const kind = classifyTossError(e.code);
    if (kind === "fatal") await deps.log(`billing initial charge fatal error, payment ${payment.id}: ${errorText(e)}`);
    return fail(kind === "card_action_required" ? "cardRejected" : "failed", e.code);
  }
  if (charged.status !== "DONE") {
    await deps.log(`billing initial charge payment ${payment.id} returned status ${charged.status.slice(0, 40)}, left pending`);
    return { kind: "pending" };
  }

  // 10. 구독 생성
  return finishInitial(deps, checkout, payment, charged);
}

/** 결과를 모르는 결제의 주문을 한 번 조회한다 — 승인(DONE)이면 그 결제, 아니거나 조회에 실패하면 null */
async function findApproved(deps: BillingDeps, payment: PaymentRow): Promise<TossPayment | null> {
  try {
    const found = await deps.toss.getPaymentByOrderId(payment.order_id);
    return found?.status === "DONE" ? found : null;
  } catch {
    return null;
  }
}

/** 승인된 첫 결제로 구독을 만들고 콜백이 돌려줄 결과를 정한다 */
async function finishInitial(deps: BillingDeps, checkout: CheckoutRow, payment: PaymentRow, charged: TossPayment): Promise<CheckoutOutcome> {
  const activated = await activateInitialPayment(deps, payment, charged);
  if (activated === "duplicateRefunded") return { kind: "error", code: "duplicateRefunded", priceId: checkout.price_id };
  if (activated === null) {
    await deps.log(`billing initial payment ${payment.id} charged but could not be activated`);
    return { kind: "pending" };
  }
  return { kind: "subscribed", subscriptionId: activated };
}

/** 빌링키 발급 — 카드 문제면 cardRejected, 그 밖(설정·결과 불명 포함)은 failed. 돈이 움직이지 않는 단계라 결과 불명도 실패로 닫는다 */
async function issueKey(
  deps: BillingDeps,
  input: CompleteCheckoutInput,
  checkoutId: string,
): Promise<{ ok: true; auth: TossBillingAuth } | { ok: false; code: ErrorCode; failureCode: string }> {
  try {
    return { ok: true, auth: await deps.toss.issueBillingKey(input.authKey, input.customerKey) };
  } catch (e) {
    const failureCode = e instanceof TossError ? e.code : "ISSUE_FAILED";
    const cardProblem = e instanceof TossError && classifyTossError(e.code) === "card_action_required";
    if (!cardProblem) await deps.log(`billing issueBillingKey failed for checkout ${checkoutId}: ${errorText(e)}`);
    return { ok: false, code: cardProblem ? "cardRejected" : "failed", failureCode };
  }
}

/**
 * 카드 변경 — 대상 구독 확인 → 빌링키 발급 → 암호화 저장(기존 카드를 덮는다) → 미납이면 재결제 → 시도 completed.
 * 새 빌링키를 저장한 뒤의 오류에서는 그 키를 지우지 않는다: 기존 카드는 이미 덮였고, 지우면 구독이 갱신할 카드를 잃는다.
 * 저장 사이에 구독이 끝났다면(크론의 유예 만료 등) 결제하지 않고 이 실행이 쓴 키만 거둔다.
 */
async function runCardChange(
  deps: BillingDeps,
  input: CompleteCheckoutInput,
  checkout: CheckoutRow,
  fail: (code: ErrorCode, failureCode: string) => Promise<CheckoutOutcome>,
): Promise<CheckoutOutcome> {
  const { store } = deps;
  const target = async () => {
    const sub = checkout.subscription_id ? await store.getSubscription(checkout.subscription_id) : null;
    return sub && isCardChangeTarget(sub, input.userId, checkout.livemode) ? sub : null;
  };

  // 1. 그 사용자의 진행 중 토스 구독(같은 모드)이어야 한다 — 남의 구독·끝난 구독이면 발급하지 않는다
  if (!(await target())) return fail("failed", "subscriptionMismatch");

  // 2. 결제창에 넘긴 고객 키와 같아야 한다
  const customer: CustomerRow | null = await store.getCustomer(input.userId, checkout.livemode);
  if (!customer || customer.toss_customer_key !== input.customerKey) return fail("customerMismatch", "customerMismatch");

  // 3. 빌링키 발급 — 실패하면 기존 카드는 그대로다
  const issued = await issueKey(deps, input, checkout.id);
  if (!issued.ok) return fail(issued.code, issued.failureCode);

  // 4. 암호화해 저장 — 평문 빌링키는 이 함수의 지역 변수로만 남는다
  const enc = encryptBillingKey(issued.auth.billingKey, { userId: input.userId, livemode: checkout.livemode }, deps.encKey);
  await store.updateCustomer(customer.id, { toss_billing_key_enc: enc, toss_card_summary: issued.auth.card });

  // 5. 다시 읽는다 — 발급하는 사이 구독이 끝났으면 재결제하지 않고, 이 실행이 쓴 빌링키만 거둔다(다른 시도가 쓴 키는 남긴다)
  const sub = await target();
  if (!sub) {
    await store.clearCustomerKeyIf(customer.id, enc);
    return fail("failed", "subscriptionEnded");
  }

  // 6. 미납이면 새 카드로 바로 재결제 — skipped는 같은 시도의 결제가 이미 진행 중이라는 뜻이라 확인 중으로 안내한다.
  // 해지를 예약한 구독은 재결제하지 않는다(크론과 같은 규칙 — 해지한 사람에게 청구하지 않는다). 유예가 끝난 구독도
  // 재결제하지 않는다: 그 시각부터 크론이 미납 종료를 하므로, 재결제와 종료가 시각으로 서로 배타가 된다(카드만 바뀐다).
  // refunded는 결제했지만 그 사이 구독이 끝나 자동 취소한 경우다 — 카드 실패와 구분해 그대로 알린다(새로 구독하라는 안내).
  // review는 결제가 paid로 남았지만 운영자 확인이 필요한 경우다(자동 취소 실패 등) — 마쳤다고 알리지 않고 확인 중으로 안내한다.
  let retry: CardChangeRetry = "none";
  if (sub.status === "past_due" && !sub.cancel_at_period_end && !graceOver(sub, deps.now())) {
    try {
      const result = await chargeSubscription(deps, sub, "retry");
      retry = result === "skipped" || result === "review" ? "pending" : result;
    } catch (e) {
      // 돈이 움직이기 전의 저장소 오류 — 카드는 바뀌었고, 다음 재시도 시점에 크론이 다시 결제한다
      await deps.log(`billing card change retry failed for subscription ${sub.id}: ${errorText(e)}`);
      retry = "failed";
    }
  }

  await store.finishCheckout(checkout.id, { status: "completed", subscription_id: sub.id });
  return { kind: "cardChanged", subscriptionId: sub.id, retry };
}

/** 선점하지 못한 시도 — 새로고침·뒤로 가기·동시 요청 */
async function revisit(deps: BillingDeps, input: { checkoutId: string; userId: string; livemode: boolean }): Promise<CheckoutOutcome> {
  const existing = await deps.store.getCheckout(input.checkoutId);
  // 다른 사용자·다른 모드의 시도는 있다는 사실도 알리지 않는다
  if (!existing || existing.user_id !== input.userId || existing.livemode !== input.livemode) return { kind: "error", code: "notFound" };
  if (existing.status === "completed" && existing.subscription_id) {
    // 카드 변경의 재결제 결과는 다시 알 수 없다 — 카드가 바뀐 것만 알리고 구독 상태는 결제 관리 화면이 보여 준다
    return existing.purpose === "subscribe"
      ? { kind: "subscribed", subscriptionId: existing.subscription_id }
      : { kind: "cardChanged", subscriptionId: existing.subscription_id, retry: "none" };
  }
  // 결제를 확인하는 중(결과 불명·동시 요청) — "만료"로 안내하면 다시 결제해 이중 청구가 날 수 있다
  if (existing.status === "processing") return { kind: "pending" };
  return errorFor(existing, "expired");
}

/** 앞선 실행이 이 결제로 만든 구독인지 — 같은 가격으로 이 결제의 기간 시작 시각에 시작했다 */
function createdBy(sub: SubscriptionRow, payment: PaymentRow, price: PriceRow): boolean {
  return (
    sub.provider === "toss" &&
    sub.price_id === price.id &&
    payment.period_start !== null &&
    Date.parse(sub.current_period_start) === Date.parse(payment.period_start)
  );
}

/**
 * 첫 결제 성공 → 구독 생성(대사도 쓴다). 구독 id, 경합으로 이번 결제를 취소했으면 "duplicateRefunded", 시도·가격을 못 찾으면 null.
 * 다시 불러도 안전하다: 앞선 실행이 구독까지 만들고 멈췄다면 그 구독으로 마무리하고 취소하지 않는다.
 */
export async function activateInitialPayment(
  deps: BillingDeps,
  payment: PaymentRow,
  charged: TossPayment,
): Promise<string | "duplicateRefunded" | null> {
  const { store } = deps;
  // user_id가 빈 결제(탈퇴)는 호출부(대사)가 먼저 자동 취소한다 — 여기서는 만들 수 없다는 뜻의 null
  if (!payment.checkout_id || !payment.user_id || !payment.period_start || !payment.period_end) return null;
  const checkout = await store.getCheckout(payment.checkout_id);
  if (!checkout) return null;
  const price = await store.getPrice(checkout.price_id);
  if (!price) return null;
  const userId = payment.user_id;
  await warnIfResponseDiffers(deps, payment, charged);

  // 금액 스냅샷은 실제로 청구한 결제 행의 값이다
  const row: NewSubscription = {
    user_id: userId,
    provider: "toss",
    livemode: payment.livemode,
    plan_code: price.plan_code,
    price_id: price.id,
    amount: payment.amount,
    currency: payment.currency,
    interval: price.interval,
    current_period_start: payment.period_start,
    current_period_end: payment.period_end,
    billing_anchor_day: kstDayOfMonth(Date.parse(payment.period_start)),
  };
  let inserted = await store.insertSubscription(row);
  let live = inserted === "hasActive" ? await store.getLiveSubscription(userId, payment.livemode) : null;
  // 기간이 끝난 기관 계약이 막고 있으면 끝내고 다시 넣는다
  if (live && (await endExpiredContract(store, live, deps.now()))) {
    inserted = await store.insertSubscription(row);
    live = inserted === "hasActive" ? await store.getLiveSubscription(userId, payment.livemode) : null;
  }

  let subscriptionId: string;
  if (inserted === "hasActive") {
    if (!live || !createdBy(live, payment, price)) return cancelDuplicate(deps, payment, checkout, charged);
    subscriptionId = live.id;
  } else {
    subscriptionId = inserted.id;
  }

  await store.updatePayment(payment.id, { status: "paid", ...paidFields(deps, charged), subscription_id: subscriptionId });
  await store.linkConsents(checkout.id, subscriptionId);
  await store.finishCheckout(checkout.id, { status: "completed", subscription_id: subscriptionId });

  // 구독이 만들어진 뒤라 메일 실패는 결과를 바꾸지 않는다
  await sendReceipt(deps, userId, price.plan_code, payment, charged);
  return subscriptionId;
}

/**
 * 받은 결제를 토스에서 전액 취소하고 결제 행에 적는다(돌려줬으면 true) — 경합으로 생긴 중복 구독의 첫 결제(cancelDuplicate)와
 * 줄 기간이 없는 결제(renew.ts 머리말의 불변식)가 함께 쓴다. 멱등 키가 cancel_<결제 id>라 다시 불러도 한 번만 취소된다.
 * 취소되면 refunded·refunded_amount(결제 금액 전액), 실패하면 paid·CANCEL_FAILED로 남기고 운영자 확인을 기록한다 —
 * 환불됐다고 적지 않고, 운영자가 결제 id로 찾아 수동 환불한다. 기록에는 id와 오류 코드만 넣는다.
 */
export async function cancelChargedPayment(deps: BillingDeps, payment: PaymentRow, charged: TossPayment, cancelReason: string): Promise<boolean> {
  const settled = paidFields(deps, charged);
  let refunded = false;
  try {
    await deps.toss.cancelPayment(charged.paymentKey, { cancelReason }, `cancel_${payment.id}`);
    refunded = true;
  } catch (e) {
    await deps.log(`billing needs review: automatic cancel failed, payment ${payment.id} needs manual refund: ${errorText(e)}`);
  }
  await deps.store.updatePayment(
    payment.id,
    refunded
      ? { ...settled, status: "refunded", refunded_amount: payment.amount }
      : { ...settled, status: "paid", failure_code: "CANCEL_FAILED" },
  );
  return refunded;
}

/** 결제는 됐는데 다른 시도가 먼저 구독을 만들었다 — 이번 결제를 돌려준다 */
async function cancelDuplicate(deps: BillingDeps, payment: PaymentRow, checkout: CheckoutRow, charged: TossPayment): Promise<"duplicateRefunded"> {
  await cancelChargedPayment(deps, payment, charged, DUPLICATE_CANCEL_REASON);
  await deps.store.finishCheckout(checkout.id, { status: "failed", failure_code: "duplicateRefunded" });
  return "duplicateRefunded";
}

/** 결제창 실패 코드는 URL에서 온다 — 토스 코드 모양이 아니면 저장하지 않는다 */
const FAIL_CODE_RE = /^[A-Z0-9_]{1,64}$/;

export interface FailCheckoutResult {
  /** 그 사용자·그 모드의 시도일 때만 */
  priceId: string | null;
  reason: "canceled" | "failed";
  /** 카드 변경이었으면 결제 관리로 돌아간다. 시도를 모르면 null */
  purpose: CheckoutRow["purpose"] | null;
}

/** 결제창에서 실패·취소하고 돌아왔을 때. priceId·purpose를 돌려줘 결제 화면(또는 결제 관리)으로 되돌린다 */
export async function failCheckout(
  deps: BillingDeps,
  input: { checkoutId: string; userId: string; livemode: boolean; code: string },
): Promise<FailCheckoutResult> {
  const reason = CANCEL_CODES.has(input.code) ? "canceled" : "failed";
  const code = FAIL_CODE_RE.test(input.code) ? input.code : "UNKNOWN";
  try {
    // 선점으로 open → processing을 원자적으로 잡은 뒤 닫는다 — 같은 시도의 결제 처리와 엇갈려도 덮지 않는다
    const claimed = await deps.store.claimCheckout(input.checkoutId, input.userId, input.livemode, iso(deps.now()));
    if (claimed) {
      await deps.store.finishCheckout(claimed.id, { status: "failed", failure_code: code });
      return { priceId: claimed.price_id, reason, purpose: claimed.purpose };
    }
    const existing = await deps.store.getCheckout(input.checkoutId);
    const mine = existing && existing.user_id === input.userId && existing.livemode === input.livemode ? existing : null;
    return { priceId: mine?.price_id ?? null, reason, purpose: mine?.purpose ?? null };
  } catch (e) {
    await deps.log(`billing failCheckout ${input.checkoutId} failed: ${errorText(e)}`);
    return { priceId: null, reason, purpose: null };
  }
}
