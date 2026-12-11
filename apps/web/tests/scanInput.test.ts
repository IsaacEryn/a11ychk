import { beforeEach, describe, expect, it, vi } from "vitest";

// SSRF 가드의 DNS 조회만 대체하고 정규화·같은 origin 판정은 진짜를 쓴다
const m = vi.hoisted(() => ({ guard: vi.fn() }));
vi.mock("@a11ychk/core", async (orig) => {
  const real = await orig<typeof import("@a11ychk/core")>();
  return { ...real, assertPublicHttpUrl: m.guard };
});

import { UrlGuardError } from "@a11ychk/core";
import { prepareScanInput } from "../src/lib/scan/scanInput";
import { DEFAULT_BASELINE } from "../src/lib/scan/createScan";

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

  it("폼이 넘긴 평가 범위는 그대로", async () => {
    const r = await prepareScanInput({
      url: "https://example.com",
      scope: { conformanceTarget: "A", accessibilitySupportBaseline: ["NVDA"], excludePatterns: ["/admin/*"], notes: "n" },
    });
    expect(r.ok && r.scope).toMatchObject({ conformanceTarget: "A", accessibilitySupportBaseline: ["NVDA"], excludePatterns: ["/admin/*"], notes: "n" });
  });
});
