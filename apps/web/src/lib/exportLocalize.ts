import {
  localizeBaseline,
  localizeSampleSummaryMethod,
  type EvaluationScope,
  type SampleSummary,
} from "@a11ychk/core/catalog";

/**
 * 내보내기(CSV·EARL·Report Tool)에 들어가는 저장 값의 언어 처리.
 *
 * 저장 값(진단문·표본 방법·보조기술 조합)은 한국어라서, 영어 요청에는 core의 localize* 함수로
 * 영어로 바꾼다. 한국어(그 밖의 로케일 포함)는 저장 값을 그대로 돌려주므로 출력이 달라지지 않는다.
 * 키와 모양은 바꾸지 않고 사람이 읽는 필드의 값만 바꾼다. 순수 함수 — 시험이 고정한다.
 */

/** 평가 범위 — 영어면 보조기술 조합 레이블만 영어로. 한국어·범위 없음·조합 없음은 같은 객체를 그대로. */
export function localizeScopeForExport(scope: EvaluationScope | null, locale: string): EvaluationScope | null {
  if (locale !== "en" || !scope || !Array.isArray(scope.accessibilitySupportBaseline)) return scope;
  return { ...scope, accessibilitySupportBaseline: localizeBaseline(scope.accessibilitySupportBaseline, locale) };
}

/**
 * 표본 요약(EARL의 sample) — 내보내는 모양은 두 언어 모두 예전과 같게 methodSpec 키를 뺀다
 * (새 검사부터 저장되는 내부 구조화 값이라 내보내기 계약에 없었다). 영어면 method 문장만 영어로.
 */
export function localizeSampleForExport(sample: SampleSummary | null | undefined, locale: string): SampleSummary | null | undefined {
  if (!sample) return sample;
  const { methodSpec: _methodSpec, ...rest } = sample;
  void _methodSpec;
  return locale === "en" ? { ...rest, method: localizeSampleSummaryMethod(sample, locale) } : rest;
}

/** 표본 방법 문장 하나 (Report Tool evaluationSpecifics 등) — 표본이 없으면 빈 문자열 */
export function sampleMethodForExport(sample: SampleSummary | null | undefined, locale: string): string {
  if (!sample) return "";
  return locale === "en" ? localizeSampleSummaryMethod(sample, locale) : (sample.method ?? "");
}

/** 보조기술 조합을 구분자로 이어 붙인다 */
export function baselineForExport(scope: EvaluationScope | null | undefined, locale: string, separator: string): string {
  return localizeBaseline(scope?.accessibilitySupportBaseline, locale).join(separator);
}
