/** 실제로 쓰이지 않는 이름 — 상대 경로를 브라우저와 같은 규칙으로 풀어 보는 기준 */
const BASE = "https://internal.invalid";

/**
 * open redirect 방지 — 내부 경로만 허용.
 * "/path"는 통과, "//evil.com"(protocol-relative)·절대 URL·빈 값은 fallback.
 *
 * 앞 글자만 보고 정하지 않는다. 브라우저는 주소의 탭과 줄바꿈을 지우고 백슬래시를 슬래시로 읽으므로, 같은
 * 규칙으로 풀었을 때 다른 사이트가 되는지를 본다.
 */
export function sanitizeNextPath(raw: string | null | undefined, fallback = "/ko/dashboard"): string {
  const value = raw ?? "";
  // 제어 문자가 든 경로를 우리가 만드는 일은 없다
  if (!value.startsWith("/") || /[\u0000-\u001f\u007f]/.test(value)) return fallback;
  return URL.canParse(value, BASE) && new URL(value, BASE).origin === BASE ? value : fallback;
}
