import "server-only";
import { NextResponse } from "next/server";
import { negotiateLocale } from "@/lib/negotiateLocale";

/**
 * API 라우트 에러 응답 공용화 — { error(번역), code, params? } 계약.
 * - 브라우저 직접 GET(다운로드 라우트)은 클라이언트 번역이 불가하므로 서버가
 *   요청 로케일(?lang= 우선, Accept-Language 폴백)로 번역한 error를 내려준다.
 * - fetch 클라이언트는 code를 우선 번역(scanPage.apiErrors)하고 error는 폴백.
 * 사전은 messages json이 아닌 인라인 상수 — 라우트 핸들러 번들에 전체 메시지
 * 트리가 걸리지 않게 하고, next-intl 요청 컨텍스트 의존도 피한다.
 */
export type ApiLocale = "ko" | "en";

export type ApiErrorCode = keyof typeof MESSAGES;

const MESSAGES = {
  invalidRequest: { ko: "잘못된 요청입니다.", en: "Invalid request." },
  invalidBody: { ko: "잘못된 요청 형식입니다.", en: "Invalid request format." },
  invalidInput: { ko: "확인할 URL을 입력해 주세요.", en: "Please enter a URL to check." },
  loginRequired: { ko: "로그인이 필요합니다.", en: "Please sign in." },
  scanNotFound: { ko: "검사를 찾을 수 없습니다.", en: "Scan not found." },
  reportNotFound: { ko: "보고서를 찾을 수 없습니다.", en: "Report not found." },
  reportNotReady: { ko: "완료된 보고서를 찾을 수 없습니다.", en: "No completed report found." },
  pdfNotDone: {
    ko: "검사가 완료된 보고서만 PDF로 내려받을 수 있습니다.",
    en: "Only completed reports can be downloaded as PDF.",
  },
  pdfFailed: {
    ko: "PDF 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    en: "Failed to generate the PDF. Please try again shortly.",
  },
  rescanFailed: { ko: "페이지 재검사에 실패했습니다.", en: "Failed to re-scan the page." },
  rateLimited: {
    ko: "요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.",
    en: "Too many requests. Please try again later.",
  },
  checkFailed: {
    ko: "진단에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    en: "The check failed. Please try again shortly.",
  },
  usageFailed: {
    ko: "사용량 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    en: "Failed to process usage. Please try again shortly.",
  },
  saveFailed: { ko: "저장에 실패했습니다.", en: "Failed to save." },
  invalidScanData: { ko: "잘못된 검사 데이터입니다.", en: "Invalid scan data." },
  invalidTargetUrl: { ko: "검사 대상 URL이 올바르지 않습니다.", en: "Invalid target URL." },
  extQuotaExceeded: {
    ko: "오늘의 확장 검사 한도({limit}회)를 모두 사용했습니다.",
    en: "You've used all {limit} extension scans for today.",
  },
  extReportRunning: {
    ko: "선택한 보고서는 아직 검사 중입니다. 검사가 끝난 뒤 저장해 주세요.",
    en: "The selected report is still being scanned. Please save after it finishes.",
  },
  extReportNotFound: { ko: "선택한 보고서를 찾을 수 없습니다.", en: "Selected report not found." },
  // ── 검사 생성(api/scans) — SSRF 가드(UrlGuardError.code → url_*)·표본 검증 ──
  url_invalid_url: { ko: "올바른 URL 형식이 아닙니다.", en: "Invalid URL format." },
  url_bad_scheme: { ko: "http/https 주소만 검사할 수 있습니다.", en: "Only http/https URLs can be scanned." },
  url_private_address: {
    ko: "사설/내부 네트워크 주소는 검사할 수 없습니다.",
    en: "Private or internal network addresses cannot be scanned.",
  },
  url_resolve_failed: {
    ko: "호스트를 찾을 수 없습니다. 주소를 확인해 주세요.",
    en: "Host not found. Please check the address.",
  },
  url_too_many_redirects: {
    ko: "리디렉션이 너무 많아 검사할 수 없습니다.",
    en: "Too many redirects to scan this URL.",
  },
  url_fetch_failed: {
    ko: "대상에 접속할 수 없습니다. 잠시 후 다시 시도해 주세요.",
    en: "Could not reach the target. Please try again shortly.",
  },
  urlUnknown: { ko: "URL을 확인할 수 없습니다.", en: "Could not verify the URL." },
  pageOtherDomain: {
    ko: "검사 주소와 다른 도메인이거나 올바르지 않은 페이지가 있습니다: {url}",
    en: "A page is on a different domain or invalid: {url}",
  },
  pagesEmpty: { ko: "검사할 페이지를 1개 이상 입력해 주세요.", en: "Enter at least one page to scan." },
  // ── 검사 생성 정책(createScanForUser의 code) — 연동 API(/api/v1)가 로케일 번역에 쓴다 ──
  blocked: { ko: "검사를 실행할 수 없는 계정입니다.", en: "This account cannot run scans." },
  quota_daily: {
    ko: "일간 검사 한도({limit}회)를 모두 사용했습니다.",
    en: "You have used all of your daily scan quota ({limit}).",
  },
  quota_weekly: {
    ko: "주간 검사 한도({limit}회)를 모두 사용했습니다.",
    en: "You have used all of your weekly scan quota ({limit}).",
  },
  quota_monthly: {
    ko: "월간 검사 한도({limit}회)를 모두 사용했습니다.",
    en: "You have used all of your monthly scan quota ({limit}).",
  },
  concurrent: {
    ko: "이미 진행 중인 검사가 있습니다. 완료 후 다시 시도해 주세요.",
    en: "A scan is already in progress. Please try again after it finishes.",
  },
  manualOverLimit: {
    ko: "직접 입력한 페이지가 {count}개인데, 이 도메인의 검사 한도는 {limit}페이지입니다.",
    en: "You entered {count} pages, but this domain's limit is {limit} pages.",
  },
  manualOverLimitVerify: {
    ko: "직접 입력한 페이지가 {count}개인데, 이 도메인의 검사 한도는 {limit}페이지입니다. 도메인 소유를 확인하면 더 많은 페이지를 검사할 수 있습니다.",
    en: "You entered {count} pages, but this domain's limit is {limit} pages. Verify domain ownership to scan more pages.",
  },
  createFailed: {
    ko: "검사 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    en: "Failed to create the scan. Please try again shortly.",
  },
  // ── 연동 키(/api/v1) ──
  keyMissing: {
    ko: "연동 키가 필요합니다. Authorization: Bearer a11y_... 헤더로 보내 주세요.",
    en: "An integration key is required. Send it as Authorization: Bearer a11y_...",
  },
  keyInvalid: { ko: "연동 키가 올바르지 않습니다.", en: "The integration key is invalid." },
  keyRevoked: { ko: "폐기된 연동 키입니다.", en: "The integration key has been revoked." },
  serverError: {
    ko: "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    en: "Something went wrong. Please try again shortly.",
  },
} as const;

/** 문자열 code가 사전에 있는지 — createScanForUser처럼 code를 string으로 돌려주는 쪽을 번역할 때 */
export function isApiErrorCode(code: string): code is ApiErrorCode {
  return Object.prototype.hasOwnProperty.call(MESSAGES, code);
}

/** 요청 로케일 해석 — ?lang= 명시가 우선(기존 csv/pdf/ai-fix 관례), 없으면 Accept-Language. negotiateLocale과 같은 규칙 */
export const resolveApiLocale: (req: Request) => ApiLocale = negotiateLocale;

function fill(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/**
 * 코드 없이 한국어 문구만 돌려주던 경로(createScanForUser 결과·UrlGuardError)의 error 문구를 요청 언어로.
 * 한국어(그 밖의 로케일 포함)는 넘겨받은 문구를 그대로 쓰므로 기존 출력이 달라지지 않는다.
 * 영어는 code가 사전에 있으면 영어 문구, 없으면 serverError — 영어 응답에 한국어를 싣지 않는다.
 */
export function localizedErrorMessage(
  locale: ApiLocale,
  code: string,
  koMessage: string,
  params?: Record<string, string | number>,
): string {
  if (locale !== "en") return koMessage;
  const template = MESSAGES[isApiErrorCode(code) ? code : "serverError"].en;
  return params ? fill(template, params) : template;
}

/** 코드 기반 에러 응답 — error는 로케일 번역, code/params는 클라이언트 번역용 */
export function apiError(
  locale: ApiLocale,
  code: ApiErrorCode,
  status: number,
  opts: { params?: Record<string, string | number>; extra?: Record<string, unknown> } = {},
): NextResponse {
  const template = MESSAGES[code][locale];
  const error = opts.params ? fill(template, opts.params) : template;
  return NextResponse.json(
    { error, code, ...(opts.params ? { params: opts.params } : {}), ...(opts.extra ?? {}) },
    { status },
  );
}
