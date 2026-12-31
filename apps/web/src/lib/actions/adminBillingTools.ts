"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { logAdminAction, logAppError } from "@/lib/logs";
import { UUID_RE } from "@/lib/billing/checkout";
import { billingMode, rowLivemode } from "@/lib/billing/config";
import { isMissingTable } from "@/lib/billing/dbErrors";
import { syncMorSubscription, type MorSyncResult } from "@/lib/billing/flows/mor";
import { runMorCycle } from "@/lib/billing/flows/morCycle";
import { PolarError } from "@/lib/billing/polar";
import { resolveOverdue, type OverdueResult } from "@/lib/billing/flows/overdue";
import { runBillingCycle } from "@/lib/billing/flows/renew";
import { errorText } from "@/lib/billing/flows/subscribe";
import { syncTossRefunds, type TossRefundSync } from "@/lib/billing/flows/tossRefund";
import { parsePullDue, planPullDue, type PullKind, type PullableSubscription } from "@/lib/billing/pullDue";
import { createBillingDeps, createMorDeps } from "@/lib/billing/server";
import { requireAdmin, type SaveState } from "./shared";

/**
 * 결제 테스트 도구 — 결제 크론을 지금 돌리고, MoR 대사·Polar 구독 하나의 동기화를 지금 하고, 테스트 구독의 결제일을 당긴다.
 * 결제일 당기기는 테스트 결제(livemode=false)의 카드 구독에만 쓸 수 있다. 실결제 구독의 기간을
 * 건드리면 사용자에게 예정에 없던 결제가 나가므로, 읽을 때와 쓸 때 모두 livemode=false를 요구한다.
 */

const PATH = "adminBillingTools";

/** 크론 실행 결과 — summary는 runBillingCycle이 돌려준 개수 그대로(키 이름은 renew.ts가 정한다) */
export interface CycleState extends SaveState {
  summary?: Record<string, number>;
}

/**
 * 결제 크론 지금 실행 — 결제 크론(/api/cron/billing)과 같은 함수·같은 모드를 쓴다(Polar 키가 있으면 MoR 대사 단계도 함께).
 * 모드가 off면 아무것도 하지 않고(off), 키·암호화 키가 없으면 결제사 호출 전에 멈춘다(notConfigured).
 * live 모드는 기한이 된 실결제 구독에 실제 결제가 나가므로 확인 체크를 요구한다.
 */
export async function runBillingCycleNow(_prev: CycleState, fd: FormData): Promise<CycleState> {
  const { user: actor } = await requireAdmin();
  const mode = billingMode();
  const livemode = rowLivemode(mode);
  if (livemode === null) return { error: "off" };
  if (mode === "live" && fd.get("confirm") !== "on") return { error: "confirm" };
  const deps = createBillingDeps();
  if (!deps) return { error: "notConfigured" };

  const admin = createAdminClient();
  let summary: Record<string, number>;
  try {
    summary = await runBillingCycle(deps, livemode, { mor: createMorDeps() });
  } catch (e) {
    // 중간까지 결제가 나갔을 수 있으니 실패도 감사에 남긴다. 오류 문구는 흐름이 쓰는 errorText(비밀 값 없음)로
    await logAppError(admin, `runBillingCycleNow failed: ${errorText(e)}`, { path: PATH });
    await logAdminAction(admin, actor.id, "billing.cycle_run", undefined, { mode, ok: false });
    return { error: "failed" };
  }

  await logAdminAction(admin, actor.id, "billing.cycle_run", undefined, { mode, ok: true, summary });
  return { ok: true, summary };
}

/**
 * MoR 지금 대사 — 결제 크론의 판매 대행(Polar) 단계만 지금 돌린다(flows/morCycle.ts: 만료된 결제 시도 닫기, Polar id 없이 남은 자동
 * 환불 알림, 기존 구독 행을 정본으로 맞추기). 토스 결제는 하지 않고 결제를 일으키지 않아 live에서도 확인 체크를 받지 않는다.
 * 모드가 off면 off, Polar 키가 없으면 notConfigured(토스 키와 무관). 폼 입력은 받지 않는다(useActionState가 넘기는 값은 쓰지 않는다).
 */
export async function runMorReconcileNow(): Promise<CycleState> {
  const { user: actor } = await requireAdmin();
  const mode = billingMode();
  const livemode = rowLivemode(mode);
  if (livemode === null) return { error: "off" };
  const deps = createMorDeps();
  if (!deps) return { error: "notConfigured" };

  const admin = createAdminClient();
  let summary: Record<string, number>;
  try {
    summary = await runMorCycle(deps, livemode);
  } catch (e) {
    await logAppError(admin, `runMorReconcileNow failed: ${errorText(e)}`, { path: PATH });
    await logAdminAction(admin, actor.id, "billing.mor_reconcile_run", undefined, { mode, ok: false });
    return { error: "failed" };
  }
  await logAdminAction(admin, actor.id, "billing.mor_reconcile_run", undefined, { mode, ok: true, summary });
  return { ok: true, summary };
}

/** Polar 구독 동기화 결과 — result는 동기화 결과의 종류, applied·stale이면 우리 행 id(와 applied의 상태), ungranted면 환불 결과 */
export interface MorSyncState extends SaveState {
  result?: MorSyncResult["kind"];
  subscriptionId?: string;
  status?: "active" | "past_due" | "ended";
  refund?: "refunded" | "none" | "review";
}

/**
 * Polar 구독 id로 지금 동기화 — 결제는 됐는데 review로 끝나 우리 행이 없는 새 구독(가격 행 없음·지원하지 않는 주기·사용자 id 문제·
 * 기간 없음 등)을, 원인을 고친 뒤 되살린다. 웹훅·크론과 같은 동기화(flows/mor.ts syncMorSubscription)에 Polar API로 다시 읽은 정본을
 * 넘긴다 — 결과는 흐름의 판정 그대로(review면 흐름이 needs review를 남겼다). 웹훅 재전송은 같은 webhook-id라 duplicate로 무시되고
 * 크론 대사는 행이 있는 구독만 보므로 이 길이 필요하다.
 * 이 배포 모드의 Polar만 부른다(livemode = 배포 모드). 동기화는 돈 안전 불변식으로 해지·환불을 일으킬 수 있어 live 모드는 확인 체크를
 * 요구한다. 입력은 UUID만(소문자로). 실패도 감사에 남긴다(외부 id·결과·오류 코드만). 오류 문구는 errorText(비밀 없음).
 */
export async function syncMorSubscriptionNow(_prev: MorSyncState, fd: FormData): Promise<MorSyncState> {
  const { user: actor } = await requireAdmin();
  const mode = billingMode();
  const livemode = rowLivemode(mode);
  if (livemode === null) return { error: "off" };
  const raw = String(fd.get("subscriptionId") ?? "").trim();
  if (!UUID_RE.test(raw)) return { error: "invalid" };
  const externalId = raw.toLowerCase();
  if (mode === "live" && fd.get("confirm") !== "on") return { error: "confirm" };
  const deps = createMorDeps();
  if (!deps) return { error: "notConfigured" };

  const admin = createAdminClient();
  const audit = (detail: Record<string, unknown>) => logAdminAction(admin, actor.id, "billing.mor_sync", undefined, { mode, externalId, ...detail });
  let result: MorSyncResult;
  try {
    result = await syncMorSubscription(deps, await deps.polar.getSubscription(externalId), livemode);
  } catch (e) {
    const notFound = e instanceof PolarError && e.status === 404;
    if (!notFound) await logAppError(admin, `syncMorSubscriptionNow failed for polar subscription ${externalId}: ${errorText(e)}`, { path: PATH });
    await audit({ ok: false, error: notFound ? "notFound" : "failed" });
    return { error: notFound ? "notFound" : "failed" };
  }
  const detail: Omit<MorSyncState, "ok" | "error"> =
    result.kind === "applied"
      ? { result: result.kind, subscriptionId: result.subscriptionId, status: result.status }
      : result.kind === "stale"
        ? { result: result.kind, subscriptionId: result.subscriptionId }
        : result.kind === "ungranted"
          ? { result: result.kind, refund: result.refund }
          : { result: result.kind };
  await audit({ ok: true, ...detail });
  return { ok: true, ...detail };
}

/** 밀린 갱신 처리 결과 — done이 한 일이다 */
export interface OverdueState extends SaveState {
  done?: Extract<OverdueResult, "restarted" | "ended">;
}

/**
 * 48시간 넘게 밀린 갱신의 처리 — 크론은 이런 구독을 청구하지 않고 남겨 둔다(flows/overdue.ts). restart면 오늘부터 새 기간으로 이어
 * 다음 크론이 결제하고, end면 결제 없이 끝낸다(차단된 계정의 구독도). 사용자에게 돈과 이용이 걸린 일이라 모드와 무관하게 확인 체크를
 * 요구하고, 이 배포 모드의 구독만 다룬다.
 */
export async function resolveOverdueSubscription(_prev: OverdueState, fd: FormData): Promise<OverdueState> {
  const { user: actor } = await requireAdmin();
  const mode = billingMode();
  const livemode = rowLivemode(mode);
  if (livemode === null) return { error: "off" };
  const subscriptionId = String(fd.get("subscriptionId") ?? "");
  const decision = String(fd.get("decision") ?? "");
  if (!UUID_RE.test(subscriptionId) || (decision !== "restart" && decision !== "end")) return { error: "invalid" };
  if (fd.get("confirm") !== "on") return { error: "confirm" };
  const deps = createBillingDeps({ deferMail: true });
  if (!deps) return { error: "notConfigured" };

  const admin = createAdminClient();
  const audit = (detail: Record<string, unknown>) =>
    logAdminAction(admin, actor.id, "billing.overdue_resolve", undefined, { mode, subscriptionId, decision, ...detail });
  let result: OverdueResult;
  try {
    result = await resolveOverdue(deps, subscriptionId, livemode, decision);
  } catch (e) {
    await logAppError(admin, `resolveOverdueSubscription failed for subscription ${subscriptionId}: ${errorText(e)}`, { path: PATH });
    await audit({ ok: false });
    return { error: "failed" };
  }
  if (result !== "restarted" && result !== "ended") return { error: result };
  await audit({ ok: true, result });
  return { ok: true, done: result };
}

/** 토스 환불 읽어 오기 결과 — 개수와 구독을 끝냈는지 */
export interface TossRefundState extends SaveState {
  sync?: TossRefundSync;
}

/**
 * 토스 상점관리자에서 한 환불을 지금 읽어 온다(flows/tossRefund.ts) — 결제를 일으키지 않는다. 전액 환불한 결제가 지금 이용 기간의
 * 것이면 구독이 끝난다. 환불 자체를 하지는 않는다.
 */
export async function syncTossRefundsNow(_prev: TossRefundState, fd: FormData): Promise<TossRefundState> {
  const { user: actor } = await requireAdmin();
  const mode = billingMode();
  const livemode = rowLivemode(mode);
  if (livemode === null) return { error: "off" };
  const subscriptionId = String(fd.get("subscriptionId") ?? "");
  if (!UUID_RE.test(subscriptionId)) return { error: "invalid" };
  const deps = createBillingDeps({ deferMail: true });
  if (!deps) return { error: "notConfigured" };

  const admin = createAdminClient();
  const audit = (detail: Record<string, unknown>) =>
    logAdminAction(admin, actor.id, "billing.toss_refund_sync", undefined, { mode, subscriptionId, ...detail });
  let sync: TossRefundSync | "notFound";
  try {
    sync = await syncTossRefunds(deps, subscriptionId, livemode);
  } catch (e) {
    await logAppError(admin, `syncTossRefundsNow failed for subscription ${subscriptionId}: ${errorText(e)}`, { path: PATH });
    await audit({ ok: false });
    return { error: "failed" };
  }
  if (sync === "notFound") return { error: "notFound" };
  await audit({ ok: true, ...sync });
  return { ok: true, sync };
}

/** 결제일 당기기 결과 — 실제로 당긴 종류(charge·remind·retry)를 알려 성공 문구를 맞춘다 */
export interface PullState extends SaveState {
  kind?: PullKind;
}

/**
 * 테스트 구독의 결제일을 당긴다. 무엇을 바꾸는지는 lib/billing/pullDue.ts planPullDue가 정한다:
 * 진행 중이면 기간 끝(charge = 1분 뒤, remind = 2일 뒤 — 안내 기록도 비운다), 미납이면 다음 재시도 시점만.
 * 해지 예약 구독은 remind를 막고(cancelScheduled), charge는 종료 시험(end)이 된다.
 * livemode=false인 toss 구독의 진행 중(active·past_due) 행만 바꾼다 — 읽을 때와 쓸 때 모두 같은 조건을 건다.
 */
export async function pullDueDate(_prev: PullState, fd: FormData): Promise<PullState> {
  const { user: actor } = await requireAdmin();
  const parsed = parsePullDue(fd);
  if (!parsed.ok) return { error: parsed.error };
  const admin = createAdminClient();

  const { data: sub, error } = await admin
    .from("subscriptions")
    .select("id, user_id, provider, livemode, status, current_period_start, current_period_end, next_retry_at, grace_until, cancel_at_period_end")
    .eq("id", parsed.value.subscriptionId)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return { error: "migrationMissing" };
    await logAppError(admin, `pullDueDate lookup failed: ${error.message}`, { path: PATH });
    return { error: "failed" };
  }
  if (!sub) return { error: "notFound" };
  if (sub.provider !== "toss" || sub.livemode !== false) return { error: "notTest" };
  if (sub.status !== "active" && sub.status !== "past_due") return { error: "ended" };

  const plan = planPullDue(sub as PullableSubscription, parsed.value.target, Date.now());
  if (!plan.ok) return { error: plan.error };

  const { data: changed, error: updateError } = await admin
    .from("subscriptions")
    .update(plan.patch)
    .eq("id", sub.id)
    // 쓸 때도 같은 조건을 건다 — 읽은 뒤 끝났거나 다른 경로(크론·카드 변경)가 바꾼 행을 되살리거나 덮어쓰지 않게
    .eq("provider", "toss")
    .eq("livemode", false)
    .in("status", ["active", "past_due"])
    .eq("status", sub.status)
    .eq("current_period_end", sub.current_period_end)
    // 해지 예약 여부도 읽은 그대로일 때만 — 종료 시험(end)과 결제 시험(charge)이 뒤바뀌지 않게
    .eq("cancel_at_period_end", sub.cancel_at_period_end)
    .select("id");
  if (updateError) {
    if (isMissingTable(updateError)) return { error: "migrationMissing" };
    await logAppError(admin, `pullDueDate failed: ${updateError.message}`, { path: PATH });
    return { error: "failed" };
  }
  if (!changed || changed.length === 0) return { error: "ended" };

  await logAdminAction(admin, actor.id, "billing.pull_due", (sub.user_id as string | null) ?? undefined, {
    subscriptionId: sub.id,
    status: sub.status,
    target: plan.kind,
    from: plan.from,
    to: plan.to,
  });
  return { ok: true, kind: plan.kind };
}
