// 값은 클라이언트 안전한 catalog 입구에서 가져온다 — 보고서 화면(ScopeSection)도 이 파일을 쓰는데, core 루트를
// import하면 스캐너·undici까지 보고서 번들에 끌려온다. EvaluationScope는 타입이라 빌드 때 지워진다.
import {
  DEFAULT_BROWSER_LOCALE,
  browserLocaleFor,
  crawlerHeadersFor,
  normalizeBrowserLocale,
  type BrowserLocale,
} from "@a11ychk/core/catalog";
import type { EvaluationScope } from "@a11ychk/core";

/**
 * 검사 브라우저 locale의 저장과 읽기 — 웹 검사 경로 한 곳.
 *
 * 정하는 함수는 core의 browserLocaleFor·normalizeBrowserLocale·crawlerHeadersFor이고(MCP·Action과 같은
 * 함수), 여기서는 scans.scope(jsonb)에 어떻게 넣고 꺼내는지만 정한다. 마이그레이션은 없다.
 * 한국어(ko-KR)는 키를 저장하지 않는다 — ko 검사의 scope와 내보내기가 예전과 바이트 단위로 같게 하려는 것이고,
 * 키가 없는 옛 검사와 한국어 검사를 같은 값(ko-KR)으로 읽으면 된다.
 */
export type StoredScope = EvaluationScope & { browserLocale?: BrowserLocale };

/**
 * 새 검사의 요청 언어를 scope에 덧붙일 조각 — 영어(en-US)일 때만 키를 둔다.
 * 요청 언어를 모르는 경로(undefined)와 한국어는 빈 객체다.
 */
export function browserLocalePatch(lang: string | null | undefined): { browserLocale?: BrowserLocale } {
  const locale = browserLocaleFor(lang);
  return locale === DEFAULT_BROWSER_LOCALE ? {} : { browserLocale: locale };
}

/** 저장된 scope에서 이 검사가 쓸 브라우저 locale — 키가 없거나 모르는 값이면 ko-KR */
export function scopeBrowserLocale(scope: object | null | undefined): BrowserLocale {
  return normalizeBrowserLocale((scope as { browserLocale?: unknown } | null | undefined)?.browserLocale);
}

/**
 * 표본 수집 fetch의 init — en-US면 Accept-Language를 붙여 수집한 표본과 브라우저가 본 화면의 언어를 맞춘다.
 * ko-KR은 headers가 비어 예전 호출(init 없음)과 같다.
 */
export function crawlerInitFor(locale: BrowserLocale): { headers: Record<string, string> } {
  return { headers: crawlerHeadersFor(locale) };
}
