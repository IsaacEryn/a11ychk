"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isImpersonatingNickname } from "@/lib/nickname";
import { sendAdminInquiryAlert } from "@/lib/notify";
import { logAppError } from "@/lib/logs";
import { accountDeleteConfirmPhrase, confirmMatches } from "@/lib/accountDelete";
import { billingMode, rowLivemode } from "@/lib/billing/config";
import { isMissingTable } from "@/lib/billing/dbErrors";
import { collectDeletionTargets, endSubscriptionsForDeletion, revokeMorForDeletion, type DeletionTargets } from "@/lib/billing/flows/manage";
import { createMorDeps } from "@/lib/billing/server";
import { createSupabaseBillingStore } from "@/lib/billing/store";
import type { MorDeps } from "@/lib/billing/types";
import { actionLocale, requireUser, revalidateAll, revalidateLocalized, type SaveState } from "./shared";

// ─────────────── 인증 ───────────────
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidateAll();
  redirect("/ko");
}

// ─────────────── 프로필 ───────────────
/** 닉네임 저장 결과 코드 (UI에서 next-intl로 번역) */
export interface NicknameState {
  ok?: boolean;
  /** "invalid" | "impersonation" | "failed" */
  error?: string;
}

export async function updateNickname(_prev: NicknameState, formData: FormData): Promise<NicknameState> {
  const { supabase, user } = await requireUser();
  const parsed = z.string().trim().min(1).max(30).safeParse(formData.get("nickname"));
  if (!parsed.success) return { error: "invalid" };

  // 관리자가 아니면 운영진 사칭 닉네임 차단
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin" && isImpersonatingNickname(parsed.data)) {
    return { error: "impersonation" };
  }

  const { error } = await supabase.from("profiles").update({ nickname: parsed.data }).eq("id", user.id);
  if (error) return { error: "failed" };
  revalidateLocalized("/mypage");
  return { ok: true };
}

/**
 * 보고서 우선 표준 저장. 빈 값은 미설정(null)으로 되돌려 locale 폴백을 따른다.
 * migration 0017 미적용 환경에서는 컬럼 부재로 실패 → "failed" 반환 (페이지는 정상).
 */
export async function updatePreferredStandard(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const { supabase, user } = await requireUser();
  const parsed = z.enum(["", "wcag", "kwcag"]).safeParse(formData.get("preferredStandard"));
  if (!parsed.success) return { error: "invalid" };

  const { error } = await supabase
    .from("profiles")
    .update({ preferred_standard: parsed.data === "" ? null : parsed.data })
    .eq("id", user.id);
  if (error) return { error: "failed" };
  revalidateLocalized("/mypage");
  return { ok: true };
}

// ─────────────── 회원 탈퇴 ───────────────
/**
 * 회원 탈퇴(계정 삭제) — 개인정보처리방침 7항이 약속한 셀프 탈퇴.
 *
 * auth.users를 지우면 profiles가 on delete cascade로 지워지고, 거기 걸린 도메인·검사·페이지·
 * 위반·점검자 판정·문의·프리셋·확장 사용량, 그리고 이 사용자가 **보낸** 초대 기록(referrer_id cascade)이
 * 따라 지워진다. 남는 것: 로그인 기록(user_id만 set null — 이메일·IP·UA 스냅샷은 기록일부터 90일),
 * 이 사용자가 **받은** 초대 기록(invitee_id set null — 이메일 해시·가입 IP 90일), 관리자 열람 감사 기록
 * (audit_logs, FK 없음). 탈퇴 화면 안내(mypage.account.kept)와 맞춰 둘 것.
 *
 * 결제 기록은 지워지지 않는다(0041): 구독·결제·동의는 user_id만 set null로 남는다(전자상거래법상 5년 보존).
 * 반대로 billing_customers(고객 행 — 빌링키 암호문·카드 요약)와 billing_checkouts는 profiles cascade로 함께 지워진다.
 * 정기결제 정리 순서: 끝낼 구독(id·기간 끝)을 먼저 모으고(아무것도 바꾸지 않는다) → 계정을 지우고 → 성공하면 그 id로 구독을 끝낸다.
 * 계정 삭제가 실패하면 아무것도 끝내지 않는다 — 사용자는 "실패"만 보는데 유료 기간을 그 자리에서 잃으면 안 된다.
 * 지운 뒤 끝내기 전에 새 청구가 시작되지는 않는다: 빌링키가 고객 행과 함께 cascade로 지워졌다. 모은 뒤 지우기 전에 확정된 갱신은
 * 끝낼 때 기간이 엇갈린 것으로 드러나 확인 필요(구독·결제 id)로 남는다. 끝내기가 실패해도 탈퇴는 성공으로
 * 두고 확인 필요를 남긴다(남은 구독은 키가 없어 미납 → 유예 → 종료로 스스로 끝난다). 결제 상태는 탈퇴를 막지 않는다 — 결과를
 * 모르는 결제는 기록만 남기고, 승인으로 확인되면 대사가 자동 취소한다. 결제 모드가 off여도 라이브 구독은 남아 있을 수 있어
 * 모드와 상관없이 정리한다.
 *
 * 해외 결제(판매 대행 Polar) 구독은 예외다 — 계정을 지우기 **전에** Polar에서 즉시 해지(revoke)하고, 그 뒤 Polar 고객까지 지운다
 * (진행 중 구독은 우리 행도 끝내고, 일시정지로 끝난 행은 Polar에서 살아 있을 때만 해지한다. 고객 삭제는 이 배포 모드의 MoR 흔적이 있을
 * 때만 — 우리 행이 없는 Polar 구독도 멈추고, 같은 이메일로 다시 가입한 계정이 옛 고객에 붙지 않게 한다. flows/manage.ts
 * revokeMorForDeletion). Polar 구독은 빌링키처럼 계정과 함께 사라지지 않아, 지운 뒤에도 Polar가 계속 청구할 수 있기 때문이다.
 * 확인하지 못하면(Polar 미설정·이 배포가 다룰 수 없는 모드의 구독·해지나 고객 삭제 실패·결과 불명) 탈퇴를 막는다(billingCancelFailed —
 * 잠시 뒤 다시 시도하고 계속 안 되면 문의하라고 안내한다. 포털의 해지는 기간 끝 예약이라 막힘을 풀지 못한다. 운영자가 푸는 법은
 * docs/SETUP.md). live·off 배포의 sandbox 구독은 막지 않는다(실제 청구 없음). 해지·고객 삭제·sandbox 기록 줄은 계정 삭제가 성공한
 * 뒤에만 남긴다. 토스 구독은 위 순서 그대로다.
 *
 * 거절 조건: 확인 문구 불일치 · 관리자 계정(콘솔 잠김 방지 — 권한을 넘긴 뒤 탈퇴) ·
 * 진행 중 검사(실행 중인 함수가 지워진 검사에 결과를 쓰다 실패한다) ·
 * 끝낼 구독을 읽지 못한 저장소 오류(무엇을 끝내야 하는지 모른 채 계정을 지우지 않는다) · 해외 결제 구독을 해지하지 못함 · 계정 삭제 실패.
 * error: "mismatch" | "admin" | "active" | "failed" | "billingCancelFailed"
 */
export async function deleteAccount(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const { supabase, user } = await requireUser();
  if (!confirmMatches(accountDeleteConfirmPhrase(user.email), formData.get("confirm"))) {
    return { error: "mismatch" };
  }

  // 관리자 판정 조회가 실패하면 진행하지 않는다(관리자 계정이 오류 한 번에 지워지는 일 방지).
  // 단 profiles 행 자체가 없는 계정(PGRST116)은 관리자가 아니므로 막지 않는다 — 막으면 영영 탈퇴 못 한다.
  const { data: profile, error: profileErr } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profileErr && profileErr.code !== "PGRST116") return { error: "failed" };
  if (profile?.role === "admin") return { error: "admin" };

  const admin = createAdminClient();
  const { count } = await admin
    .from("scans")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .in("status", ["queued", "running"]);
  if ((count ?? 0) > 0) return { error: "active" };

  // 1. 끝낼 정기결제를 먼저 모은다(아무것도 바꾸지 않는다). 0041이 아직 적용되지 않은 환경(테이블 없음)은 끝낼 구독이 없는
  //    것이다 — 막으면 결제와 무관한 모든 탈퇴가 깨진다. 그 밖의 저장소 오류면 무엇을 끝내야 하는지 몰라 여기서 멈춘다.
  const billingStore = createSupabaseBillingStore(admin);
  const billingLog = (message: string) => logAppError(admin, message, { path: "actions.deleteAccount" });
  let targets: DeletionTargets = { subscriptions: [], pendingInitialModes: 0 };
  try {
    targets = await collectDeletionTargets(billingStore, user.id);
  } catch (e) {
    if (!isMissingTable(e)) {
      await logAppError(admin, `account delete: reading subscriptions failed: ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}`, {
        path: "actions.deleteAccount",
      });
      return { error: "failed" };
    }
  }

  // 1-1. 해외 결제(Polar) 구독은 지우기 전에 Polar에서 해지하고 Polar 고객을 지운다 — 확인하지 못하면 탈퇴를 막는다.
  //      테이블 없음은 해지할 것이 없는 것이다. 정리 기록 줄은 계정을 지운 뒤에 남긴다(지우지 못하면 남기지 않는다)
  let mor: MorDeps | null = null;
  let morAfterDelete: string[] = [];
  try {
    mor = createMorDeps();
  } catch {
    mor = null; // 의존성을 만들 수 없으면 Polar 미설정과 같다 — MoR 구독이 있으면 아래에서 막힌다
  }
  try {
    const morCleanup = await revokeMorForDeletion(billingStore, mor, rowLivemode(billingMode()), user.id, billingLog);
    if (!morCleanup.ok) return { error: "billingCancelFailed" };
    morAfterDelete = morCleanup.afterDelete;
  } catch (e) {
    if (!isMissingTable(e)) {
      await logAppError(admin, `account delete: reading mor subscriptions failed: ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}`, {
        path: "actions.deleteAccount",
      });
      return { error: "failed" };
    }
  }

  // 2. 계정 삭제 — 실패하면 아무 구독도 끝내지 않은 채 돌아간다(앞서 Polar에서 해지한 구독은 끝난 그대로다)
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    await logAppError(admin, `account delete failed: ${error.message.slice(0, 300)}`, { path: "actions.deleteAccount" });
    return { error: "failed" };
  }

  // 3. 지운 뒤 — Polar 정리 기록을 남기고, 모아 둔 구독을 id로 끝낸다(던지지 않는다 — 실패는 확인 필요 기록, 빌링키는 이미 cascade로 없다)
  for (const line of morAfterDelete) await billingLog(line);
  await endSubscriptionsForDeletion(billingStore, targets, Date.now(), billingLog);

  // 사용자는 이미 없으므로 서버 로그아웃 호출 없이 이 브라우저의 세션 쿠키만 지운다
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  revalidateAll();
  redirect(`/${await actionLocale()}/login?reason=deleted`);
}

// ─────────────── 문의 ───────────────
const InquirySchema = z.object({
  type: z.enum(["bug", "feature", "question"]),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(5000),
});

/**
 * 문의 등록. 실패해도 사용자가 이유를 알 수 있도록 결과 상태를 돌려준다(useActionState).
 * error: "invalid"(입력 검증) | "rateLimited"(단시간 과다) | "failed"(저장 실패)
 */
export async function createInquiry(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const { supabase, user } = await requireUser();
  const parsed = InquirySchema.safeParse({
    type: formData.get("type"),
    title: formData.get("title"),
    body: formData.get("body"),
  });
  if (!parsed.success) return { error: "invalid" };
  // 레이트리밋 — 사용자당 최근 10분 내 5건 초과 시 거절 (스팸·테이블 팽창 방지)
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await supabase
    .from("inquiries")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);
  if ((count ?? 0) >= 5) return { error: "rateLimited" };
  const { error } = await supabase.from("inquiries").insert({ user_id: user.id, ...parsed.data });
  if (error) return { error: "failed" };
  // 관리자 즉시 통지 (best-effort — 실패해도 문의 접수는 성공)
  const { data: profile } = await supabase.from("profiles").select("nickname").eq("id", user.id).maybeSingle();
  // after로 넘긴다 — 그냥 두면 응답을 보낸 뒤 함수가 멈춰 메일이 나가지 않을 수 있다
  after(() => sendAdminInquiryAlert(parsed.data.title as string, (profile?.nickname as string | null) ?? null).catch(() => undefined));
  revalidateLocalized("/inquiries", "/admin/inquiries");
  return { ok: true };
}
