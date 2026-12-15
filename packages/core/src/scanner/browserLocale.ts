/**
 * 검사 브라우저의 locale — 요청 언어를 따른다.
 *
 * Playwright는 이 값으로 Accept-Language 머리글과 navigator.language를 정한다. 언어를 협상하는
 * 사이트는 이 값에 따라 다른 언어판으로 보내거나 다른 DOM을 그리므로, 영어 사용자가 ko-KR로
 * 검사하면 한국어판을 검사하게 된다. 웹(runScan)·MCP·Action(scanUrls)이 이 함수 하나로 값을
 * 정해야 같은 언어에서 세 진입점의 판정이 갈리지 않는다.
 *
 * ko와 언어 미지정은 예전 고정값 ko-KR 그대로다(한국어 사용자 결과 불변).
 */
export type BrowserLocale = "ko-KR" | "en-US";

/** 예전부터 쓰던 고정값 — 언어를 모르는 경로(옛 검사의 재검사 등)의 기본 */
export const DEFAULT_BROWSER_LOCALE: BrowserLocale = "ko-KR";

/** 요청 언어 → 검사 브라우저 locale. en만 en-US이고 나머지는 ko-KR */
export function browserLocaleFor(lang: string | null | undefined): BrowserLocale {
  return lang === "en" ? "en-US" : DEFAULT_BROWSER_LOCALE;
}

/** 저장된 값(scope.browserLocale 등)을 믿을 수 있는 값으로 — 모르는 값과 빈 값은 ko-KR */
export function normalizeBrowserLocale(value: unknown): BrowserLocale {
  return value === "en-US" ? "en-US" : DEFAULT_BROWSER_LOCALE;
}

/**
 * 표본 수집 fetch에 붙일 머리글. 수집한 표본과 브라우저가 검사한 화면의 언어를 맞추려고
 * en-US일 때만 Accept-Language를 보낸다. ko-KR은 예전처럼 아무것도 더하지 않는다 — 크롤러는
 * 원래 이 머리글을 보내지 않았고, 보내기 시작하면 한국어 사용자의 표본이 바뀔 수 있다.
 */
export function crawlerHeadersFor(locale: BrowserLocale): Record<string, string> {
  return locale === DEFAULT_BROWSER_LOCALE ? {} : { "accept-language": locale };
}
