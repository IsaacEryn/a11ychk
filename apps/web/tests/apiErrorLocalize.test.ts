import { describe, expect, it } from "vitest";
import { localizedErrorMessage } from "../src/lib/apiError";

const HANGUL = /[ㄱ-ㆎ가-힣]/;

describe("localizedErrorMessage", () => {
  it("한국어는 넘겨받은 문구를 그대로 쓴다", () => {
    expect(localizedErrorMessage("ko", "url_private_address", "사설/내부 네트워크 주소는 검사할 수 없습니다: 10.0.0.1")).toBe(
      "사설/내부 네트워크 주소는 검사할 수 없습니다: 10.0.0.1",
    );
    expect(localizedErrorMessage("ko", "quota_daily", "일간 검사 한도(3회)를 모두 사용했습니다.", { limit: 3 })).toBe(
      "일간 검사 한도(3회)를 모두 사용했습니다.",
    );
  });
  it("영어는 코드별 영어 문구에 인자를 채운다", () => {
    expect(localizedErrorMessage("en", "quota_daily", "일간 검사 한도(3회)를 모두 사용했습니다.", { limit: 3 })).toBe(
      "You have used all of your daily scan quota (3).",
    );
    expect(localizedErrorMessage("en", "concurrent", "이미 진행 중인 검사가 있습니다.")).toMatch(/already in progress/);
  });
  it("영어에서 모르는 코드는 일반 오류 문구 — 한글을 싣지 않는다", () => {
    const out = localizedErrorMessage("en", "no_such_code", "대상 URL을 확인할 수 없습니다.");
    expect(HANGUL.test(out)).toBe(false);
    expect(out.length).toBeGreaterThan(0);
  });
  it("UrlGuardError 코드는 모두 영어 문구가 있다", () => {
    for (const code of ["invalid_url", "bad_scheme", "private_address", "resolve_failed", "too_many_redirects", "fetch_failed"]) {
      expect(HANGUL.test(localizedErrorMessage("en", `url_${code}`, "한국어"))).toBe(false);
    }
  });
});
