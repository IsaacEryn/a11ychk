import { beforeEach, describe, expect, it, vi } from "vitest";

// SSRF 가드의 DNS 조회만 대체하고 정규화·같은 origin 판정은 진짜를 쓴다
const m = vi.hoisted(() => ({ guard: vi.fn() }));
vi.mock("@a11ychk/core", async (orig) => {
  const real = await orig<typeof import("@a11ychk/core")>();
  return { ...real, assertPublicHttpUrl: m.guard };
});

import { UrlGuardError, defaultBaseline } from "@a11ychk/core";
import { prepareScanInput } from "../src/lib/scan/scanInput";
import { DEFAULT_BASELINE } from "../src/lib/scan/createScan";

const HANGUL = /[ㄱ-ㆎ가-힣]/;

beforeEach(() => {
  m.guard.mockReset();
  m.guard.mockImplementation(async (raw: string) => new URL(raw));
});

describe("prepareScanInput (웹 폼·연동 API 공용)", () => {
  it("SSRF 가드 오류 코드를 url_* 로 옮긴다", async () => {
    m.guard.mockRejectedValue(new UrlGuardError("x", "private-address"));
    expect(await prepareScanInput({ url: "http://10.0.0.1" })).toEqual({ ok: false, code: "url_private_address" });
    m.guard.mockRejectedValue(new Error("other"));
    expect(await prepareScanInput({ url: "http://x" })).toEqual({ ok: false, code: "urlUnknown" });
  });

  it("다른 origin 표본은 pageOtherDomain(원래 값을 params로)", async () => {
    const r = await prepareScanInput({ url: "https://example.com", pages: ["https://example.com/a", "https://evil.com/b"] });
    expect(r).toEqual({ ok: false, code: "pageOtherDomain", params: { url: "https://evil.com/b" } });
  });

  it("표본은 정규화·중복 제거하고, 직접 입력이면 pageCount를 무시한다", async () => {
    const r = await prepareScanInput({
      url: "https://example.com",
      pages: ["https://example.com/a", "https://example.com/a#x", "https://example.com/b"],
      pageCount: 3,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.scope.manualPages).toHaveLength(2);
    expect(r.requestedPages).toBeUndefined();
  });

  it("자동 수집이면 pageCount를 넘기고 평가 범위는 기본값", async () => {
    const r = await prepareScanInput({ url: "https://example.com", pageCount: 4 });
    expect(r).toMatchObject({ ok: true, requestedPages: 4 });
    if (!r.ok) return;
    expect(r.url.href).toBe("https://example.com/");
    expect(r.scope).toEqual({
      conformanceTarget: "AA",
      accessibilitySupportBaseline: DEFAULT_BASELINE,
      includePatterns: undefined,
      excludePatterns: undefined,
      manualPages: undefined,
      notes: undefined,
    });
  });

  it("로케일이 en이면 영어 기본값, ko·미지정·그 밖은 한국어 기본값(DEFAULT_BASELINE)", async () => {
    const base = async (locale?: string) => {
      const r = await prepareScanInput({ url: "https://example.com" }, locale);
      return r.ok ? r.scope.accessibilitySupportBaseline : null;
    };
    const en = await base("en");
    expect(en).toEqual(defaultBaseline("en"));
    expect(en?.some((e) => HANGUL.test(e))).toBe(false);
    expect(await base("ko")).toEqual(DEFAULT_BASELINE);
    expect(await base(undefined)).toEqual(DEFAULT_BASELINE);
    expect(await base("fr")).toEqual(DEFAULT_BASELINE);
    expect(DEFAULT_BASELINE).toContain("센스리더 + Chrome (Windows)");
  });

  it("폼이 넘긴 평가 범위는 로케일과 무관하게 그대로", async () => {
    const r = await prepareScanInput(
      { url: "https://example.com", scope: { accessibilitySupportBaseline: ["센스리더 + Chrome (Windows)"] } },
      "en",
    );
    expect(r.ok && r.scope.accessibilitySupportBaseline).toEqual(["센스리더 + Chrome (Windows)"]);
  });

  it("폼이 넘긴 평가 범위는 그대로", async () => {
    const r = await prepareScanInput({
      url: "https://example.com",
      scope: { conformanceTarget: "A", accessibilitySupportBaseline: ["NVDA"], excludePatterns: ["/admin/*"], notes: "n" },
    });
    expect(r.ok && r.scope).toMatchObject({ conformanceTarget: "A", accessibilitySupportBaseline: ["NVDA"], excludePatterns: ["/admin/*"], notes: "n" });
  });
});

describe("explicitEnglishQuery — 연동 API 기본 보조기술 언어", () => {
  it("?lang=en을 명시했을 때만 en", async () => {
    const { explicitEnglishQuery } = await import("../src/lib/scan/scanInput");
    expect(explicitEnglishQuery(new Request("https://x.test/api/v1/scans?lang=en"))).toBe("en");
    expect(explicitEnglishQuery(new Request("https://x.test/api/v1/scans?lang=ko"))).toBeUndefined();
    expect(explicitEnglishQuery(new Request("https://x.test/api/v1/scans", { headers: { "accept-language": "en-US" } }))).toBeUndefined();
  });
});

describe("검사 브라우저 locale 저장 — en일 때만 scope.browserLocale", () => {
  const run = async (locale?: string) => {
    const r = await prepareScanInput({ url: "https://example.com", pageCount: 3 }, locale);
    if (!r.ok) throw new Error("준비 실패");
    return r.scope;
  };

  it("en은 en-US를 저장한다", async () => {
    expect((await run("en")).browserLocale).toBe("en-US");
  });

  it("ko·미지정·모르는 언어는 키 자체를 두지 않는다(ko 검사의 scope는 예전과 같다)", async () => {
    for (const locale of ["ko", undefined, "fr"]) {
      const scope = await run(locale);
      expect("browserLocale" in scope).toBe(false);
    }
  });

  it("연동 API(v1)는 ?lang=en을 명시했을 때만 en-US — explicitEnglishQuery 결과를 그대로 넘긴다", async () => {
    const { explicitEnglishQuery } = await import("../src/lib/scan/scanInput");
    const en = await run(explicitEnglishQuery(new Request("https://x.test/api/v1/scans?lang=en")));
    const accept = await run(explicitEnglishQuery(new Request("https://x.test/api/v1/scans", { headers: { "accept-language": "en-US" } })));
    expect(en.browserLocale).toBe("en-US");
    expect("browserLocale" in accept).toBe(false);
  });
});
