import { DEFAULT_BROWSER_LOCALE, defaultBaseline, type EvaluationScope } from "@a11ychk/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { browserLocalePatch, scopeBrowserLocale, type StoredScope } from "./scanLocale";

/**
 * 정기 검사의 범위(scope) — 일정을 만든 쪽의 언어를 이어받는다.
 *
 * 정기 검사는 도메인 단위 기본 범위로 만들어지는데, 그대로 두면 영어 사용자가 en-US로 검사한 사이트를
 * 정기 검사는 ko-KR로 검사해 회귀 알림이 서로 다른 언어판을 견주게 된다. 도메인 표에는 jsonb 열이 없어
 * 마이그레이션 없이 언어를 둘 곳이 없으므로, 같은 도메인의 가장 최근 브라우저 검사(사용자 검사·정기 검사)의
 * scope.browserLocale을 이어받는다. 사용자가 영어로 검사하면 그다음 정기 검사부터 en-US가 되고, 정기 검사도
 * 이 값을 다시 저장하므로 다음 주기로 이어진다.
 *
 * 한국어 검사와 이 키가 없는 옛 검사(AX2 이전의 모든 검사)는 키를 남기지 않으므로, 이미 있는 일정과 한국어
 * 사용자의 정기 검사는 예전과 같은 범위(ko-KR, 한국어 기본 보조기술)로 만들어진다.
 */
export function buildScheduledScope(
  base: EvaluationScope,
  excludedPaths: string[],
  previousScope: unknown,
): StoredScope {
  const withExcludes: EvaluationScope = excludedPaths.length > 0 ? { ...base, excludePatterns: excludedPaths } : base;
  const locale = scopeBrowserLocale((previousScope ?? null) as object | null);
  if (locale === DEFAULT_BROWSER_LOCALE) return withExcludes;
  // 영어 일정은 새 영어 검사와 같은 기본 보조기술 조합을 쓴다(createScan의 en 기본값과 같은 규칙)
  return {
    ...withExcludes,
    accessibilitySupportBaseline: defaultBaseline("en"),
    ...browserLocalePatch("en"),
  };
}

/**
 * 같은 도메인·같은 소유자의 가장 최근 브라우저 검사 scope. 확장 검사(source extension)는 브라우저 locale과
 * 무관하므로 빼고 본다. 조회가 실패하면 null — 예전처럼 ko-KR로 만든다(정기 검사를 멈추지 않는다).
 */
export async function latestBrowserScanScope(
  admin: SupabaseClient,
  domainId: string,
  userId: string,
): Promise<unknown> {
  const { data, error } = await admin
    .from("scans")
    .select("scope")
    .eq("domain_id", domainId)
    .eq("user_id", userId)
    .in("source", ["user", "scheduled"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return (data as { scope?: unknown } | null)?.scope ?? null;
}
