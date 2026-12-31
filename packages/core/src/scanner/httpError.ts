import type { Response } from "playwright-core";
import { coreMessage } from "../catalog/diagnostics";

/** 페이지가 오류 응답을 돌려줬다 — 화면은 있어도 검사하려던 페이지가 아니다 */
export class HttpStatusError extends Error {
  constructor(public readonly status: number) {
    super(coreMessage("httpError", { status }));
    this.name = "HttpStatusError";
  }
}

/**
 * 오류 응답(400 이상)이면 던진다. 접근 차단 화면이나 404 화면은 짧고 단순해서 검사하면 대개 위반이 없고,
 * 그대로 두면 보지도 못한 사이트가 높은 준수율을 받는다. 웹·Action·MCP가 페이지를 연 직후 함께 쓴다.
 * file://처럼 응답이 없으면 통과시킨다.
 */
export function assertPageResponse(response: Response | null): void {
  const status = response?.status() ?? 0;
  if (status >= 400) throw new HttpStatusError(status);
}
