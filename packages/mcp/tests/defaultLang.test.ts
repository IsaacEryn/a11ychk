/**
 * 결과의 기본 언어 — lang 인자 > 환경 변수 A11YCHK_LANG > ko.
 * 서버(server.ts)는 불러오는 순간 stdio에 붙으므로 값을 정하는 순수 함수만 시험한다.
 */
import { describe, expect, it } from "vitest";
import { LANG_ENV, readEnvLang, resolveLang } from "../src/defaultLang";

describe("readEnvLang — 환경 변수 읽기", () => {
  it("이름은 A11YCHK_LANG이다", () => {
    expect(LANG_ENV).toBe("A11YCHK_LANG");
  });

  it("ko·en은 받고 앞뒤 공백과 대소문자는 눈감는다", () => {
    expect(readEnvLang("en")).toEqual({ lang: "en", warning: null });
    expect(readEnvLang("ko")).toEqual({ lang: "ko", warning: null });
    expect(readEnvLang(" EN ")).toEqual({ lang: "en", warning: null });
  });

  it("설정하지 않았거나 비어 있으면 조용히 넘어간다", () => {
    expect(readEnvLang(undefined)).toEqual({ lang: null, warning: null });
    expect(readEnvLang("")).toEqual({ lang: null, warning: null });
    expect(readEnvLang("   ")).toEqual({ lang: null, warning: null });
  });

  it("잘못된 값은 무시하고 영어 한 줄 경고를 돌려준다", () => {
    const r = readEnvLang("fr");
    expect(r.lang).toBeNull();
    expect(r.warning).toBe('a11ychk: ignoring invalid A11YCHK_LANG value "fr" (expected "ko" or "en"); results default to Korean.');
    expect(r.warning).not.toContain("\n");
    expect(r.warning).not.toMatch(/[ㄱ-ㆎ가-힣]/);
  });

  it("경고에 실리는 값은 길이를 자르고 줄바꿈을 이스케이프한다", () => {
    const r = readEnvLang(`${"x".repeat(100)}\nrest`);
    expect(r.warning).not.toContain("\n");
    expect(r.warning!.length).toBeLessThan(200);
  });
});

describe("resolveLang — 우선순위", () => {
  it("인자가 있으면 환경 변수보다 앞선다", () => {
    expect(resolveLang("ko", "en")).toBe("ko");
    expect(resolveLang("en", "ko")).toBe("en");
    expect(resolveLang("en", null)).toBe("en");
  });

  it("인자가 없으면 환경 변수를 따른다", () => {
    expect(resolveLang(undefined, "en")).toBe("en");
    expect(resolveLang(undefined, "ko")).toBe("ko");
  });

  it("둘 다 없으면 ko — 설정하지 않은 사용자의 결과는 예전과 같다", () => {
    expect(resolveLang(undefined, null)).toBe("ko");
  });

  it("잘못된 환경 변수는 무시되어 ko로 돌아간다", () => {
    expect(resolveLang(undefined, readEnvLang("fr").lang)).toBe("ko");
  });
});
