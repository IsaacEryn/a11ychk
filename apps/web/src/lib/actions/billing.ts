"use server";

import { headers } from "next/headers";
import { getBillingFlags } from "@/lib/appSettings";
import {
  checkoutLocale,
  checkoutReturnUrls,
  parseCardChange,
  parseStartCheckout,
  requestOrigin,
  type CheckoutBlock,
} from "@/lib/billing/checkout";
import { billingMode, rowLivemode, tossKeys } from "@/lib/billing/config";
import { cancelSubscription, resumeSubscription } from "@/lib/billing/flows/manage";
import { startMorCheckout } from "@/lib/billing/flows/morStart";
import { abandonOpenCheckouts, startCardChangeCheckout, startSubscribeCheckout, type StartOutcome } from "@/lib/billing/flows/start";
import { errorText } from "@/lib/billing/flows/subscribe";
import { PolarError } from "@/lib/billing/polar";
import { isPolarHostedUrl } from "@/lib/billing/polarRedirect";
import { allowPolarCall } from "@/lib/billing/polarThrottle";
import { createBillingDeps, createMorDeps } from "@/lib/billing/server";
import type { BillingDeps } from "@/lib/billing/types";
import { loadViewer } from "@/lib/billing/viewer";
import { canCheckout } from "@/lib/billing/visibility";
import { actionLocale, requireUser, revalidateLocalized, type SaveState } from "./shared";

/**
 * 사용자 결제 액션 — 결제 시도를 만들고 토스 결제창(SDK)에 넘길 값, 또는 판매 대행(Polar) 결제창 주소를 돌려준다.
 * 결제창은 브라우저가 연다(Polar 주소는 브라우저가 호스트 허용 목록으로 검사한 뒤 이동한다 — 서버 redirect로 외부에 보내지 않는다).
 * 클라이언트 키는 이 응답으로만 브라우저에 간다(NEXT_PUBLIC_ 환경변수를 두지 않는다). 시크릿 키·빌링키는 나가지 않는다.
 * 돌아올 주소는 요청 헤더로 만든다 — 폼이 보내는 값은 가격 id·구독 id·동의 체크뿐이고 금액은 서버가 가격 행에서 읽는다.
 */

export interface TossCheckoutSdk {
  clientKey: string;
  customerKey: string;
  successUrl: string;
  failUrl: string;
  customerEmail: string | null;
}

export type StartCheckoutError =
  | "invalid"
  | "consent"
  | "notAllowed"
  | "hasActive"
  | "priceInactive"
  | "notConfigured"
  | "inProgress"
  | "graceOver"
  | "failed";

export interface StartCheckoutState {
  ok?: true;
  sdk?: TossCheckoutSdk;
  error?: StartCheckoutError;
  /** error가 inProgress일 때 막는 까닭 — open이면 이전 시도를 닫을 수 있고, processing이면 결과를 기다려야 한다 */
  blockedBy?: CheckoutBlock;
}

type Ready = { ok: true; deps: BillingDeps; clientKey: string; livemode: boolean } | { ok: false; error: "notAllowed" | "notConfigured" };

/** 결제 모드·키 — off면 결제 없음(notAllowed), 키·암호화 키가 없으면 콜백에서 막히기 전에 멈춘다(notConfigured) */
function billingReady(): Ready {
  const livemode = rowLivemode(billingMode());
  if (livemode === null) return { ok: false, error: "notAllowed" };
  const keys = tossKeys();
  const deps = createBillingDeps();
  if (!keys || !deps) return { ok: false, error: "notConfigured" };
  return { ok: true, deps, clientKey: keys.clientKey, livemode };
}

/** 흐름 결과 → 결제창 값. 돌아올 주소가 이상하면(헤더 위조·잘못된 프록시) 결제 시도를 만들기 전에 멈춘다 */
async function toState(
  deps: BillingDeps,
  clientKey: string,
  email: string | null,
  run: (locale: ReturnType<typeof checkoutLocale>) => Promise<StartOutcome>,
): Promise<StartCheckoutState> {
  const origin = requestOrigin(await headers());
  if (!origin) {
    await deps.log("billing checkout refused: request origin is not a valid http(s) host");
    return { error: "failed" };
  }
  const locale = checkoutLocale(await actionLocale());
  let outcome: StartOutcome;
  try {
    outcome = await run(locale);
  } catch (e) {
    await deps.log(`billing start checkout failed: ${errorText(e)}`);
    return { error: "failed" };
  }
  if (!outcome.ok) return outcome.blockedBy ? { error: outcome.error, blockedBy: outcome.blockedBy } : { error: outcome.error };
  return {
    ok: true,
    sdk: { clientKey, customerKey: outcome.customerKey, ...checkoutReturnUrls(origin, outcome.checkoutId, locale), customerEmail: email },
  };
}

/**
 * 새 구독 결제 시작 — 입력(가격 id·동의) → 결제 모드·키 → 공개 범위(canCheckout) → 흐름(가격·진행 중 구독·진행 중 시도·
 * 고객 키·시도·동의 기록) → 결제창 값.
 */
export async function startCheckout(_prev: StartCheckoutState, fd: FormData): Promise<StartCheckoutState> {
  const { supabase, user } = await requireUser();
  const input = parseStartCheckout(fd);
  if (!input.ok) return { error: input.error };
  const ready = billingReady();
  if (!ready.ok) return { error: ready.error };
  const mode = billingMode();
  const [viewer, flags] = await Promise.all([loadViewer(supabase, user.id), getBillingFlags(supabase)]);
  if (!canCheckout(mode, flags, viewer)) return { error: "notAllowed" };

  return toState(ready.deps, ready.clientKey, user.email ?? null, (locale) =>
    startSubscribeCheckout(ready.deps, { userId: user.id, livemode: ready.livemode, priceId: input.value.priceId, locale }),
  );
}

/**
 * 결제 카드 변경 시작 — 그 사용자의 진행 중 토스 구독일 때만. 공개 범위(canCheckout)는 보지 않는다: 새 가입을 닫아도
 * 이미 구독 중인 사람은 만료된 카드를 바꿀 수 있어야 한다(구독이 곧 결제 자격이다).
 */
export async function startCardChange(_prev: StartCheckoutState, fd: FormData): Promise<StartCheckoutState> {
  const { supabase, user } = await requireUser();
  const input = parseCardChange(fd);
  if (!input.ok) return { error: input.error };
  const ready = billingReady();
  if (!ready.ok) return { error: ready.error };
  // 미납이면 카드를 바꾼 즉시 결제하므로 차단된 계정은 막는다
  if ((await loadViewer(supabase, user.id)).blocked) return { error: "notAllowed" };

  return toState(ready.deps, ready.clientKey, user.email ?? null, () =>
    startCardChangeCheckout(ready.deps, { userId: user.id, livemode: ready.livemode, subscriptionId: input.value.subscriptionId }),
  );
}

/** rateLimited: 사용자당 Polar 호출 한도(polarThrottle.ts)를 넘었다 — 잠시 뒤 다시 */
export type StartMorCheckoutError = Exclude<StartCheckoutError, "graceOver"> | "rateLimited";

export interface StartMorCheckoutState {
  ok?: true;
  /** Polar 결제창 주소 — 브라우저가 polar.sh 허용 목록(polarRedirect.ts)으로 다시 검사한 뒤 이동한다 */
  url?: string;
  error?: StartMorCheckoutError;
  /** error가 inProgress일 때 막는 까닭 — processing이면 이전 결제를 확인하는 중, open이면 다른 창의 시작과 겹쳤다 */
  blockedBy?: CheckoutBlock;
}

/**
 * 해외(판매 대행 Polar) 구독 결제 시작 — 입력(가격 id·동의) → 결제 모드(off면 notAllowed) → Polar 의존성(없으면 notConfigured,
 * 토스 키와 무관) → 공개 범위(canCheckout) → 요청 origin → 사용자당 Polar 호출 한도(넘으면 rateLimited) → 흐름(flows/morStart.ts)
 * → 결제창 주소.
 */
export async function startMorCheckoutAction(_prev: StartMorCheckoutState, fd: FormData): Promise<StartMorCheckoutState> {
  const { supabase, user } = await requireUser();
  const input = parseStartCheckout(fd);
  if (!input.ok) return { error: input.error };
  const mode = billingMode();
  const livemode = rowLivemode(mode);
  if (livemode === null) return { error: "notAllowed" };
  const deps = createMorDeps();
  if (!deps) return { error: "notConfigured" };
  const [viewer, flags] = await Promise.all([loadViewer(supabase, user.id), getBillingFlags(supabase)]);
  if (!canCheckout(mode, flags, viewer)) return { error: "notAllowed" };

  const origin = requestOrigin(await headers());
  if (!origin) {
    await deps.log("billing mor checkout refused: request origin is not a valid http(s) host");
    return { error: "failed" };
  }
  if (!(await allowPolarCall(user.id))) return { error: "rateLimited" };
  const locale = checkoutLocale(await actionLocale());
  try {
    const outcome = await startMorCheckout(deps, {
      userId: user.id,
      email: user.email ?? null,
      livemode,
      priceId: input.value.priceId,
      locale,
      origin,
    });
    if (!outcome.ok) return outcome.blockedBy ? { error: outcome.error, blockedBy: outcome.blockedBy } : { error: outcome.error };
    return { ok: true, url: outcome.url };
  } catch (e) {
    await deps.log(`billing start mor checkout failed for user ${user.id}: ${errorText(e)}`);
    return { error: "failed" };
  }
}

export interface AbandonCheckoutState {
  /** 닫은 시도 수 — 0이면 닫을 것이 없었다(성공으로 안내하지 않는다) */
  closed?: number;
  /** 닫은 뒤에도 남은 막는 까닭 — processing이면 이전 결제를 확인하는 중이라 기다려야 한다 */
  blockedBy?: CheckoutBlock | null;
  error?: "notConfigured" | "failed";
}

/**
 * 그만둔 결제 시도 닫기 — 결제창을 닫았거나 뒤로 가기로 돌아와 시도가 열린 채 남았을 때(그대로 두면 30분 동안
 * inProgress로 막힌다). 그 사용자·지금 모드의 선점 전(open) 시도만 닫는다. 입력은 받지 않는다.
 */
export async function abandonCheckout(): Promise<AbandonCheckoutState> {
  const { user } = await requireUser();
  const ready = billingReady();
  if (!ready.ok) return { error: "notConfigured" };
  const result = await abandonOpenCheckouts(ready.deps, { userId: user.id, livemode: ready.livemode });
  if (!result.ok) return { error: "failed" };
  return { closed: result.closed, blockedBy: result.blockedBy };
}

/**
 * 해외 결제 확인 화면의 "이전 시도 취소" — 만료 전 MoR 시도가 새 결제 시작을 막을 때(그 Polar 결제창이 아직 살아 있다, flows/morStart.ts)
 * 사용자가 이전 결제창을 닫았다면 이 버튼으로 닫는다. 토스의 abandonCheckout과 같은 흐름이지만 Polar 의존성만 본다(토스 키가 없어도 된다).
 * 닫아도 Polar 쪽 세션은 만료 때까지 남는다 — 거기서 결제가 끝나 구독이 둘이 되면 돈 안전 불변식(나중 구독 해지 + 환불)이 받친다.
 * 그 사용자·지금 모드의 선점 전(open) 시도만 닫는다. 입력은 받지 않는다.
 */
export async function abandonMorCheckout(): Promise<AbandonCheckoutState> {
  const { user } = await requireUser();
  const livemode = rowLivemode(billingMode());
  if (livemode === null) return { error: "notConfigured" };
  const deps = createMorDeps();
  if (!deps) return { error: "notConfigured" };
  const result = await abandonOpenCheckouts(deps, { userId: user.id, livemode });
  if (!result.ok) return { error: "failed" };
  return { closed: result.closed, blockedBy: result.blockedBy };
}

export type ManageSubscriptionError = "notAllowed" | "notConfigured" | "notFound" | "already" | "busy" | "tooLate" | "retryLater" | "failed";

/** 해지·재개 결과 — ok면 done이 한 일, 아니면 error가 까닭 */
export interface ManageSubscriptionState extends SaveState {
  done?: "scheduled" | "endedNow" | "resumed";
  error?: ManageSubscriptionError;
}

/**
 * 해지·재개 공통 — 결제 모드 off면 notAllowed, 설정(키·암호화 키)이 없으면 notConfigured. 대상은 로그인 사용자의
 * 지금 모드 구독뿐이라 입력은 받지 않는다. 메일은 응답 뒤로 미룬다(deferMail). 저장소 오류는 기록하고 failed.
 * 흐름이 끝나면 결과와 무관하게 결제 관리·마이페이지를 다시 그린다 — already·notFound·tooLate도 화면이 지금 상태와
 * 어긋났다는 뜻이다.
 */
async function runManage<R extends string>(
  kind: "cancel" | "resume",
  run: (deps: BillingDeps, userId: string, livemode: boolean) => Promise<R>,
): Promise<{ result: R } | { error: "notAllowed" | "notConfigured" | "failed" }> {
  const { user } = await requireUser();
  const livemode = rowLivemode(billingMode());
  if (livemode === null) return { error: "notAllowed" };
  const deps = createBillingDeps({ deferMail: true });
  if (!deps) return { error: "notConfigured" };
  let result: R;
  try {
    result = await run(deps, user.id, livemode);
  } catch (e) {
    await deps.log(`billing ${kind} subscription failed for user ${user.id}: ${errorText(e)}`);
    return { error: "failed" };
  }
  revalidateLocalized("/mypage/billing", "/mypage");
  return { result };
}

/** 구독 해지 — active면 기간 끝 해지 예약(scheduled), 미납이면 바로 끝냄(endedNow). 결과를 모르는 결제가 있으면 busy(대사 뒤 다시) */
export async function cancelSubscriptionAction(): Promise<ManageSubscriptionState> {
  const out = await runManage("cancel", cancelSubscription);
  if ("error" in out) return { error: out.error };
  return out.result === "scheduled" || out.result === "endedNow" ? { ok: true, done: out.result } : { error: out.result };
}

/** 해지 취소(재개) — 해지 예약을 기간 끝 전에만 푼다 */
export async function resumeSubscriptionAction(): Promise<ManageSubscriptionState> {
  const out = await runManage("resume", resumeSubscription);
  if ("error" in out) return { error: out.error };
  return out.result === "resumed" ? { ok: true, done: "resumed" } : { error: out.result };
}

export type OpenMorPortalError = "notConfigured" | "notFound" | "rateLimited" | "failed";

export interface OpenMorPortalState {
  ok?: true;
  /** Polar 고객 포털 주소 — 브라우저가 polar.sh 허용 목록(polarRedirect.ts)으로 다시 검사한 뒤 이동한다 */
  url?: string;
  error?: OpenMorPortalError;
}

/**
 * 결제 관리의 "결제 관리(Polar)" — 해외 결제 구독의 해지·해지 취소·결제 수단 변경·영수증은 Polar 고객 포털이 맡는다.
 * 로그인 사용자 → 결제 모드·Polar 의존성(없으면 notConfigured, 토스 키와 무관) → 이 모드의 MoR 구독 행이 있는지(없으면 notFound,
 * 끝난 구독도 내역을 볼 수 있게 센다) → 요청 origin → 사용자당 Polar 호출 한도(넘으면 rateLimited) → Polar 고객 세션
 * (external_customer_id = 사용자 id, 돌아올 곳 = 결제 관리).
 * 포털 주소는 응답으로만 돌려준다(서버 redirect로 외부에 보내지 않는다 — CSP form-action을 넓히지 않는다). 입력은 받지 않는다.
 * Polar가 그 고객을 모르면(404) notFound, 그 밖의 실패는 기록 한 줄(id·코드만) 뒤 failed.
 */
export async function openMorPortal(): Promise<OpenMorPortalState> {
  const { user } = await requireUser();
  const livemode = rowLivemode(billingMode());
  if (livemode === null) return { error: "notConfigured" };
  const deps = createMorDeps();
  if (!deps) return { error: "notConfigured" };
  const fail = async (why: string): Promise<OpenMorPortalState> => {
    await deps.log(`billing mor portal failed for user ${user.id}: ${why}`);
    return { error: "failed" };
  };
  try {
    if (!(await deps.store.hasProviderSubscription(user.id, "mor", livemode))) return { error: "notFound" };
  } catch (e) {
    return fail(errorText(e));
  }
  const origin = requestOrigin(await headers());
  if (!origin) return fail("request origin is not a valid http(s) host");
  if (!(await allowPolarCall(user.id))) return { error: "rateLimited" };
  const locale = checkoutLocale(await actionLocale());

  let url: string;
  try {
    const session = await deps.polar.createCustomerSession({ external_customer_id: user.id, return_url: `${origin}/${locale}/mypage/billing` });
    url = session.customer_portal_url;
  } catch (e) {
    if (e instanceof PolarError && e.status === 404) return { error: "notFound" };
    return fail(errorText(e));
  }
  // 주소는 기록하지 않는다(세션 토큰이 들어 있다)
  if (!isPolarHostedUrl(url)) return fail("portal url is not a polar.sh address");
  return { ok: true, url };
}
