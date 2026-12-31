"use server";

import { resolveTxt } from "node:dns/promises";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guardedFetch, readBodyText, readStartTags } from "@a11ychk/core";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadEntitlement } from "@/lib/entitlements";
import { reevaluateEarnedPlan } from "@/lib/referral/promote";
import { setupCloudflareTxt } from "@/lib/cloudflare";
import { foldHost, scanUrlMatchesHost } from "@/lib/host";
import { rememberLocale } from "@/lib/profileLocale";
import { actionLocale, requireUser, revalidateLocalized, type SaveState } from "./shared";

// ─────────────── 도메인 ───────────────
const HostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(/^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/, "올바른 도메인 형식이 아닙니다.");

/** 도메인 추가 — useActionState 시그니처. error: "invalid" | "duplicate" | "failed" */
export async function addDomain(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const { supabase, user } = await requireUser();
  const raw = String(formData.get("hostname") ?? "")
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  const parsed = HostnameSchema.safeParse(raw);
  if (!parsed.success) return { error: "invalid" };
  // 사용자 클라이언트 insert는 이 두 컬럼만 허용된다(0037 컬럼 grant) — 소유 확인·정기 검사·공개
  // 여부는 서버가 검증 뒤 service role로 갱신한다. 여기 컬럼을 늘리면 0037의 grant도 넓힐 것.
  const { error } = await supabase.from("domains").insert({ user_id: user.id, hostname: parsed.data });
  if (error) return { error: error.code === "23505" ? "duplicate" : "failed" };
  revalidateLocalized("/dashboard");
  return { ok: true };
}

export async function deleteDomain(formData: FormData): Promise<void> {
  const { supabase, user } = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const { data: deleted } = await supabase
    .from("domains")
    .delete()
    .eq("id", id.data)
    .eq("user_id", user.id)
    .select("hostname, public_listed")
    .maybeSingle();
  // 공개해 둔 도메인이면 공개 주소가 발급한 링크도 함께 닫는다 — 도메인이 사라지면 끌 화면이 없다
  if (deleted?.public_listed) await revokeShareTokens(createAdminClient(), user.id, deleted.hostname as string);
  revalidateLocalized("/dashboard", "/directory");
}

/** 이 호스트를 검사한 보고서의 공유 링크를 모두 닫는다 */
async function revokeShareTokens(admin: SupabaseClient, userId: string, hostname: string): Promise<void> {
  const { data: tokenScans } = await admin
    .from("scans")
    .select("id, root_url")
    .eq("user_id", userId)
    .not("share_token", "is", null)
    .ilike("root_url", `%${foldHost(hostname)}%`)
    .limit(200);
  const ids = (tokenScans ?? []).filter((s) => scanUrlMatchesHost(s.root_url as string, hostname)).map((s) => s.id as string);
  if (ids.length > 0) await admin.from("scans").update({ share_token: null }).in("id", ids);
}

/**
 * 도메인 정기 자동 스캔 켜기/끄기.
 * domains에는 UPDATE RLS 정책이 없어 사용자 클라이언트로는 갱신되지 않으므로,
 * 소유자(user_id) 필터를 명시한 admin 클라이언트로 갱신한다(verifyDomain과 동일 패턴).
 * 켜기는 소유 확인 도메인만 — 크론도 미확인 도메인은 건너뛴다. 끄기는 언제나 허용
 * (미확인 상태로 켜 둔 예전 도메인을 사용자가 정리할 수 있어야 한다).
 */
export async function toggleAutoScan(formData: FormData): Promise<void> {
  const { user } = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  const enabled = formData.get("enabled") === "true";
  if (!id.success) return;
  const admin = createAdminClient();
  if (!enabled) {
    const { data: domain } = await admin
      .from("domains")
      .select("verified")
      .eq("id", id.data)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!domain?.verified) return;
  }
  await admin.from("domains").update({ auto_scan: !enabled }).eq("id", id.data).eq("user_id", user.id);
  // 회귀 알림은 사용자가 화면에 없을 때 가므로, 정기 검사를 다루는 지금의 언어를 기억한다
  await rememberLocale(admin, user.id, await actionLocale());
  revalidateLocalized("/dashboard");
}

/** 정기 스캔 회귀 알림 이메일 켜기/끄기 (domains.notify — migration 0013) */
export async function toggleNotify(formData: FormData): Promise<void> {
  const { user } = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  const enabled = formData.get("enabled") === "true";
  if (!id.success) return;
  const admin = createAdminClient();
  await admin.from("domains").update({ notify: !enabled }).eq("id", id.data).eq("user_id", user.id);
  await rememberLocale(admin, user.id, await actionLocale());
  revalidateLocalized("/dashboard");
}

/** 정기 검사 주기 설정 (domains.scan_frequency — migration 0021). useActionState 시그니처 */
export async function setScanFrequency(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const { user } = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  const freq = z.enum(["daily", "weekly", "monthly"]).safeParse(formData.get("frequency"));
  if (!id.success || !freq.success) return { error: "invalid" };
  // domains에는 UPDATE RLS 정책이 없어 admin 클라이언트로 갱신(소유자 필터 명시)
  const { error } = await createAdminClient()
    .from("domains")
    .update({ scan_frequency: freq.data })
    .eq("id", id.data)
    .eq("user_id", user.id);
  if (error) return { error: "failed" };
  revalidateLocalized("/dashboard");
  return { ok: true };
}

/**
 * 검사 제외 규칙 설정 (domains.disabled_rules — migration 0023, 오탐 관리).
 * 소유자가 오탐이라 판단한 규칙을 도메인 단위로 제외한다 — 이후 검사부터 적용되고
 * 보고서 summary.excludedRules에 적용 사실이 기록된다. useActionState 시그니처.
 */
export async function setDisabledRules(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const { user } = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "invalid" };
  // rules: 콤마 구분 규칙 id — 카탈로그에 있는 규칙만 허용, 최대 20개 (빈 목록 = 해제)
  const { RULE_BY_ID } = await import("@a11ychk/core/catalog");
  const rules = [
    ...new Set(
      String(formData.get("rules") ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (rules.length > 20 || rules.some((r) => !RULE_BY_ID.has(r))) return { error: "invalid" };
  // domains에는 UPDATE RLS 정책이 없어 admin 클라이언트로 갱신(소유자 필터 명시)
  const { error } = await createAdminClient()
    .from("domains")
    .update({ disabled_rules: rules })
    .eq("id", id.data)
    .eq("user_id", user.id);
  if (error) return { error: "failed" };
  revalidateLocalized("/dashboard");
  return { ok: true };
}

/**
 * 정기 검사 제외 페이지 설정 (domains.excluded_paths — migration 0032).
 * 소유자가 지정한 URL/경로 패턴을 정기(스케줄) 검사 표본에서 제외한다 — 크론이 검사를
 * 만들 때 scope.excludePatterns로 주입된다. 개행/콤마 구분, 최대 30개·각 300자. useActionState 시그니처.
 */
export async function setExcludedPaths(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const { user } = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "invalid" };
  const paths = [
    ...new Set(
      String(formData.get("paths") ?? "")
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (paths.length > 30 || paths.some((p) => p.length > 300)) return { error: "invalid" };
  const { error } = await createAdminClient()
    .from("domains")
    .update({ excluded_paths: paths })
    .eq("id", id.data)
    .eq("user_id", user.id);
  if (error) return { error: "failed" };
  revalidateLocalized("/dashboard");
  return { ok: true };
}

/**
 * 공개 보고서 지정 — 단일 컨트롤로 공개 여부·디렉터리 등재·배지가 가리킬 보고서를 함께 정한다.
 * value: "off"(비공개) | "latest"(최신 검사 자동) | <scanId>(특정 보고서 고정).
 * 소유 확인된 도메인만 공개 가능. 특정 scan은 소유자·done·같은 호스트인지 검증한다.
 * (domains.public_listed 0018 + public_scan_id 0022)
 */
export async function setPublicReport(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const { user } = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  const value = String(formData.get("value") ?? "");
  if (!id.success) return { error: "invalid" };

  const admin = createAdminClient();
  const { data: domain } = await admin
    .from("domains")
    .select("verified, hostname")
    .eq("id", id.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!domain) return { error: "invalid" }; // 타인 도메인/부재

  // 0022(public_scan_id) 적용 확정 — 폴백 없이 직접 갱신, 실패는 결과로 반환
  const applyUpdate = async (fields: { public_listed: boolean; listed_at: string | null; public_scan_id: string | null }) => {
    const { error } = await admin.from("domains").update(fields).eq("id", id.data).eq("user_id", user.id);
    return !error;
  };

  // 비공개 — 등재 해제 + **이 도메인 검사들의 공유 토큰 철회**.
  // /site·배지가 자동 발급한 토큰이 남아 있으면 "비공개"가 실효되지 않으므로(과거 링크 계속 유효),
  // 호스트가 일치하는 완료 검사의 share_token을 모두 무효화한다. 보고서 개별 공유가 필요하면
  // 소유자가 보고서 페이지에서 다시 켤 수 있다(새 토큰 발급).
  if (value === "off") {
    if (!(await applyUpdate({ public_listed: false, listed_at: null, public_scan_id: null }))) return { error: "failed" };
    await revokeShareTokens(admin, user.id, domain.hostname as string);
    revalidateLocalized("/dashboard", "/directory");
    return { ok: true };
  }

  if (!domain.verified) return { error: "invalid" }; // 미확인 도메인은 공개 불가

  // 특정 보고서 고정 — 소유자·done·같은 호스트 검증(무효면 최신 자동으로 처리)
  let publicScanId: string | null = null;
  if (value !== "latest" && z.string().uuid().safeParse(value).success) {
    const { data: scan } = await admin
      .from("scans")
      .select("id, root_url")
      .eq("id", value)
      .eq("user_id", user.id)
      .eq("status", "done")
      .maybeSingle();
    if (scan && scanUrlMatchesHost(scan.root_url as string, domain.hostname as string)) {
      publicScanId = scan.id as string;
    }
  }

  if (!(await applyUpdate({ public_listed: true, listed_at: new Date().toISOString(), public_scan_id: publicScanId }))) return { error: "failed" };
  // 달성 등급(plus2) 조건 검사 — 소유확인+보고서 공개 (best-effort)
  await reevaluateEarnedPlan(admin, user.id);
  revalidateLocalized("/dashboard", "/directory");
  return { ok: true };
}

/**
 * 소유 확인 결과 상태 (useActionState용). UI가 next-intl로 문구를 번역해 표시한다.
 * - verified: 확인 성공  - failed: 세 방법 모두 확인 수단을 찾지 못함(예: DNS 전파 전)
 * - limit: 등급별 소유 확인 도메인 수 초과  - error: 잘못된 요청/도메인 없음
 */
export interface VerifyDomainState {
  status?: "verified" | "failed" | "limit" | "error";
  method?: "dns_txt" | "meta_tag" | "html_file";
  /** limit 상태에서 표시할 현재 한도 */
  limit?: number;
}

/**
 * 현재 사용자가 새 도메인을 소유 확인할 수 있는지 — 이미 확인된 도메인 수 < 등급 한도.
 * @returns 초과 시 { limit } (차단), 여유 있으면 null
 */
async function checkVerifyCapacity(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ limit: number } | null> {
  const { limits } = await loadEntitlement(supabase, userId);
  const limit = limits.verifiedDomains;
  const { count } = await supabase
    .from("domains")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("verified", true);
  return (count ?? 0) >= limit ? { limit } : null;
}

/** DNS TXT(_a11ychk.호스트)·메타태그·.well-known 파일로 소유 확인. useActionState 시그니처. */
export async function verifyDomain(_prev: VerifyDomainState, formData: FormData): Promise<VerifyDomainState> {
  const { supabase, user } = await requireUser();
  const idParsed = z.string().uuid().safeParse(formData.get("id"));
  if (!idParsed.success) return { status: "error" };

  const { data: domain } = await supabase
    .from("domains")
    .select("id, hostname, verify_token, verified")
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .single();
  if (!domain) return { status: "error" };
  if (domain.verified) return { status: "verified" };

  // 등급별 소유 확인 도메인 수 한도 검사
  const over = await checkVerifyCapacity(supabase, user.id);
  if (over) return { status: "limit", limit: over.limit };

  const method = await detectVerification(domain.hostname, domain.verify_token);
  if (!method) return { status: "failed" };

  // verified 갱신은 service role로 (domains에 UPDATE RLS 없음, 소유자 필터 명시)
  const verifiedAdmin = createAdminClient();
  await verifiedAdmin.from("domains").update({ verified: true, verify_method: method }).eq("id", domain.id);
  // 달성 등급(plus2) 조건 검사 — 소유확인+보고서 공개 (best-effort)
  await reevaluateEarnedPlan(verifiedAdmin, user.id);
  revalidateLocalized("/dashboard", "/scan");
  return { status: "verified", method };
}

/** 3중 폴백(DNS TXT → 메타태그 → .well-known 파일)으로 소유 확인 수단을 탐지. 없으면 null */
async function detectVerification(
  hostname: string,
  token: string,
): Promise<"dns_txt" | "meta_tag" | "html_file" | null> {
  // 1) DNS TXT
  try {
    const records = await resolveTxt(`_a11ychk.${hostname}`);
    if (records.some((chunks) => chunks.join("").trim() === token)) return "dns_txt";
  } catch {
    // 레코드 없음 — 다음 방법으로
  }

  // 2) 메타태그 (홈페이지 <head>)
  try {
    const res = await guardedFetch(`https://${hostname}/`);
    if (res.ok) {
      const html = await readBodyText(res, 500_000);
      // 토큰을 RegExp에 보간하지 않는다(정규식 주입·ReDoS 방지) — 문자열로만 비교한다
      for (const { raw } of readStartTags(html, ["meta"])) {
        if (raw.toLowerCase().includes("a11ychk-verify") && raw.includes(token)) return "meta_tag";
      }
    }
  } catch {
    // 접속 실패 — 다음 방법으로
  }

  // 3) HTML 파일 (.well-known/a11ychk-verify.txt)
  try {
    const res = await guardedFetch(`https://${hostname}/.well-known/a11ychk-verify.txt`);
    // 일부 서버는 404 본문에도 200을 주므로 content-type도 함께 본다
    const ct = res.headers.get("content-type") ?? "";
    if (res.ok && !ct.includes("html")) {
      const body = (await readBodyText(res, 1_000)).trim();
      if (body === token) return "html_file";
    }
  } catch {
    // 접속 실패 — 미확인 유지
  }
  return null;
}

/**
 * Cloudflare 자동 설정 결과 상태 (useActionState용).
 * - verified: TXT 생성 후 즉시 확인까지 완료
 * - done: TXT 레코드는 생성했으나 아직 전파 전 → 잠시 후 "소유 확인" 필요
 * - zone_not_found: 토큰으로 이 도메인의 존을 찾지 못함  - auth_error: 토큰 무효/권한 부족
 * - api_error / invalid / limit / error
 */
export interface CloudflareState {
  status?: "verified" | "done" | "zone_not_found" | "auth_error" | "api_error" | "invalid" | "limit" | "error";
  limit?: number;
}

/**
 * Cloudflare API 토큰으로 소유 확인용 TXT 레코드를 자동 생성하고, 가능하면 즉시 확인까지 처리.
 * 토큰은 저장하지 않고 이 요청에서만 사용한다(cloudflare.ts). useActionState 시그니처.
 */
export async function setupCloudflareDns(_prev: CloudflareState, formData: FormData): Promise<CloudflareState> {
  const { supabase, user } = await requireUser();
  const idParsed = z.string().uuid().safeParse(formData.get("id"));
  const token = String(formData.get("cfToken") ?? "").trim();
  // Cloudflare API 토큰은 보통 40자. 형식만 느슨히 검증(값은 로깅하지 않음)
  if (!idParsed.success || token.length < 20 || token.length > 200) return { status: "invalid" };

  const { data: domain } = await supabase
    .from("domains")
    .select("id, hostname, verify_token, verified")
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .single();
  if (!domain) return { status: "error" };
  if (domain.verified) return { status: "verified" };

  // 자동 설정 후 곧바로 확인까지 이어지므로, 확인 한도를 미리 검사해 헛수고를 막는다
  const over = await checkVerifyCapacity(supabase, user.id);
  if (over) return { status: "limit", limit: over.limit };

  const recordName = `_a11ychk.${domain.hostname}`;
  const result = await setupCloudflareTxt(token, domain.hostname, recordName, domain.verify_token);
  if (result.status !== "ok") return { status: result.status };

  // 레코드 생성 직후 1회 확인 시도 — 전파 전이면 실패할 수 있어 done으로 안내
  try {
    const records = await resolveTxt(recordName);
    if (records.some((chunks) => chunks.join("").trim() === domain.verify_token)) {
      const cfAdmin = createAdminClient();
      await cfAdmin.from("domains").update({ verified: true, verify_method: "dns_txt" }).eq("id", domain.id);
      // 달성 등급(plus2) 조건 검사 (best-effort)
      await reevaluateEarnedPlan(cfAdmin, user.id);
      revalidateLocalized("/dashboard", "/scan");
      return { status: "verified" };
    }
  } catch {
    // 전파 전 — done으로 안내
  }
  return { status: "done" };
}
