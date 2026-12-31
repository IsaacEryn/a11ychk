/**
 * 스캔 페이지 실패 원인을 사용자 친화적 카테고리로 분류한다.
 * 원본 에러(Playwright/브라우저 로그)는 기술적이고 위협적이므로, 사용자에게는
 * 이해하기 쉬운 설명과 대처 방법을 보여준다. (원본 에러는 관리자 로그에만 노출)
 */
export type ScanErrorReason =
  | "timeout"
  | "unreachable"
  | "blocked"
  | "refused"
  | "httpError"
  | "temporary"
  | "engine"
  | "unknown";

/** 검사 서버의 브라우저가 뜨지 않은 실패의 머리말 — 만드는 쪽은 lib/scan/browserLaunch.ts */
export const BROWSER_LAUNCH_FAILED = "검사 서버의 브라우저를 실행하지 못했습니다";

export function classifyScanError(raw: string | null | undefined): ScanErrorReason {
  if (!raw) return "unknown";
  // 뒤에 붙는 원문에 timeout·net:: 같은 말이 있어도 대상 사이트 탓이 아니므로 가장 먼저 가린다
  if (raw.startsWith(BROWSER_LAUNCH_FAILED)) return "temporary";
  // 사이트가 돌려준 오류 응답 (core HttpStatusError) — 접근을 막은 것과 페이지가 없거나 고장 난 것을 가른다
  const status = /\(HTTP (\d{3})\)/.exec(raw)?.[1];
  if (status) return ["401", "403", "406", "429", "503"].includes(status) ? "refused" : "httpError";
  const e = raw.toLowerCase();

  if (e.includes("timeout") || e.includes("timed out")) return "timeout";
  // 검사 엔진 쪽 자원 고갈 — 대상 사이트 문제가 아니므로 '접속 불가'보다 먼저 분류
  if (e.includes("err_insufficient_resources") || e.includes("out of memory")) return "temporary";
  if (
    e.includes("err_name_not_resolved") ||
    e.includes("err_connection") ||
    e.includes("err_cert") ||
    e.includes("net::err") ||
    e.includes("ns_error") ||
    e.includes("dns")
  )
    return "unreachable";
  if (
    e.includes("사설") ||
    e.includes("내부") ||
    e.includes("private") ||
    e.includes("robots") ||
    e.includes("허용하지 않")
  )
    return "blocked";
  // 브라우저가 도중에 종료됨 — 일시적 자원 문제(재시도로 대개 해결)
  if (e.includes("has been closed") || e.includes("crash") || e.includes("target closed")) return "temporary";
  if (e.includes("referenceerror") || e.includes("evaluate")) return "engine";
  return "unknown";
}
