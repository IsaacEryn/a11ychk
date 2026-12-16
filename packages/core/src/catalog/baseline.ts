/**
 * 접근성 지원 기준(보조기술 조합, WCAG-EM 2.0 Step 1.c) 기본값과 표시 레이블.
 *
 * 저장 값은 문자열 배열 그대로다(scans.scope.accessibilitySupportBaseline — 옛 검사·report-tool과 호환).
 * 새 검사의 기본값은 요청 언어로 고르고, 알려진 프리셋 문자열은 보여 줄 때 언어별 레이블로 바꾼다.
 *
 * 순수 데이터·순수 함수 — 클라이언트 안전 엔트리(@a11ychk/core/catalog)에서 내보낸다.
 */

/** 한국어 사용자 기본값 — 국내 사용 비중이 큰 센스리더를 포함한다 */
export const DEFAULT_BASELINE_KO: readonly string[] = [
  "NVDA + Chrome (Windows)",
  "VoiceOver + Safari (macOS/iOS)",
  "센스리더 + Chrome (Windows)",
  "TalkBack + Chrome (Android)",
];

/**
 * 영어 사용자 기본값 — 영어권에서 주로 쓰는 스크린 리더 조합.
 * 근거: WebAIM Screen Reader User Survey #10 (https://webaim.org/projects/screenreadersurvey10/)
 */
export const DEFAULT_BASELINE_EN: readonly string[] = [
  "NVDA + Chrome (Windows)",
  "JAWS + Chrome (Windows)",
  "VoiceOver + Safari (macOS/iOS)",
  "TalkBack + Chrome (Android)",
];

/** 요청 언어에 맞는 기본값 (en이 아니면 한국어 기본값) — 호출자가 고쳐 쓸 수 있게 복사본을 준다 */
export function defaultBaseline(locale: string): string[] {
  return [...(locale === "en" ? DEFAULT_BASELINE_EN : DEFAULT_BASELINE_KO)];
}

/** 알려진 프리셋 문자열의 언어별 레이블 (키 = 저장 값) */
const BASELINE_LABELS: Record<string, { ko: string; en: string }> = {
  "센스리더 + Chrome (Windows)": { ko: "센스리더 + Chrome (Windows)", en: "Sense Reader + Chrome (Windows)" },
};

/** 저장된 보조기술 조합 하나를 보여 줄 언어로. 모르는 값(사용자 입력)은 그대로. */
export function localizeBaselineEntry(entry: string, locale: string): string {
  const label = BASELINE_LABELS[entry];
  if (!label) return entry;
  return locale === "en" ? label.en : label.ko;
}

/** 저장된 보조기술 조합 목록을 보여 줄 언어로 */
export function localizeBaseline(entries: readonly string[] | null | undefined, locale: string): string[] {
  return (entries ?? []).map((e) => localizeBaselineEntry(e, locale));
}
