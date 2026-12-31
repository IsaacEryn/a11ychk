import "server-only";
import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowRate } from "@/lib/rateLimit";
import { apiError, type ApiLocale } from "@/lib/apiError";
import { extractBearerKey, hashKey } from "./keys";

/** 키 하나가 1분에 보낼 수 있는 요청 수(검사 생성·조회 합산). 검사 생성은 따로 사용자 한도(quota)가 막는다 */
export const INTEGRATION_RATE_LIMIT = 120;
export const INTEGRATION_RATE_WINDOW_MS = 60_000;
/** last_used_at은 이 간격보다 오래됐을 때만 쓴다 — 폴링마다 쓰기가 나가지 않게 */
export const LAST_USED_WRITE_INTERVAL_MS = 5 * 60_000;

export interface IntegrationPrincipal {
  admin: SupabaseClient;
  userId: string;
  keyId: string;
}

/**
 * 연동 API(/api/v1) 공통 인증 — Bearer 연동 키 → 해시 조회 → 폐기 여부 → 소유자 프로필·차단 확인 →
 * 레이트 리밋 → last_used_at 갱신. 실패하면 바로 돌려줄 응답을 반환한다(라우트에서 instanceof Response로 분기).
 *
 * 비교는 원문이 아닌 SHA-256 해시의 일치 조회다. 해시 자체가 원문과 무관한 값이라 조회 시간으로
 * 원문 정보가 새지 않으므로 별도의 상수 시간 비교는 두지 않는다.
 */
export async function requireIntegrationKey(
  request: Request,
  locale: ApiLocale,
): Promise<IntegrationPrincipal | NextResponse> {
  const header = request.headers.get("authorization");
  const key = extractBearerKey(header);
  if (!key) return apiError(locale, header ? "keyInvalid" : "keyMissing", 401);

  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("integration_keys")
    .select("id, user_id, revoked_at, last_used_at")
    .eq("key_hash", hashKey(key))
    .maybeSingle();
  if (error) return apiError(locale, "serverError", 500);
  if (!row) return apiError(locale, "keyInvalid", 401);
  if (row.revoked_at) return apiError(locale, "keyRevoked", 401);

  const userId = row.user_id as string;
  const { data: profile } = await admin.from("profiles").select("blocked").eq("id", userId).maybeSingle();
  if (!profile || profile.blocked) return apiError(locale, "blocked", 403);

  if (!(await allowRate(`integration:${row.id}`, INTEGRATION_RATE_LIMIT, INTEGRATION_RATE_WINDOW_MS))) {
    const res = apiError(locale, "rateLimited", 429);
    res.headers.set("Retry-After", String(Math.ceil(INTEGRATION_RATE_WINDOW_MS / 1000)));
    return res;
  }

  if (shouldTouchLastUsed(row.last_used_at as string | null, Date.now())) {
    // best-effort — 기록 실패가 요청을 막지 않는다
    await admin
      .from("integration_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", row.id)
      .then(
        () => undefined,
        () => undefined,
      );
  }

  return { admin, userId, keyId: row.id as string };
}

export function shouldTouchLastUsed(lastUsedAt: string | null, now: number): boolean {
  if (!lastUsedAt) return true;
  const t = Date.parse(lastUsedAt);
  return !Number.isFinite(t) || now - t >= LAST_USED_WRITE_INTERVAL_MS;
}
