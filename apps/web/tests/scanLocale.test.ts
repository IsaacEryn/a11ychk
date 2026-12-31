import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// 표본 수집(buildSample)과 fetch(guardedFetch)만 대체 — 어떤 머리글로 불리는지 보려는 것
const m = vi.hoisted(() => ({
  guardedFetch: vi.fn(),
  buildSample: vi.fn(),
  inserted: [] as unknown[],
}));
vi.mock("@a11ychk/core", async (orig) => {
  const real = await orig<typeof import("@a11ychk/core")>();
  return { ...real, guardedFetch: m.guardedFetch, buildSample: m.buildSample };
});

import { browserLocaleFor, crawlerHeadersFor, normalizeBrowserLocale, type EvaluationScope } from "@a11ychk/core";
import {
  browserLocalePatch,
  crawlerInitFor,
  scopeBrowserLocale,
} from "../src/lib/scan/scanLocale";
import { buildScanSample, scanSinglePage } from "../src/lib/scan/runScan";
import { DEFAULT_SCOPE } from "../src/lib/scan/createScan";

beforeEach(() => {
  m.guardedFetch.mockReset();
  m.buildSample.mockReset();
  m.guardedFetch.mockResolvedValue(new Response("<html></html>"));
  m.buildSample.mockResolvedValue({ pages: [], technologies: [], sampleMethod: "", methodSpec: { kind: "timeout" }, source: "root-only" });
});

describe("저장 규칙 — en일 때만 scope.browserLocale", () => {
  it("en은 en-US 키를 만들고 ko·미지정·모르는 언어는 빈 조각", () => {
    expect(browserLocalePatch("en")).toEqual({ browserLocale: "en-US" });
    expect(browserLocalePatch("ko")).toEqual({});
    expect(browserLocalePatch(undefined)).toEqual({});
    expect(browserLocalePatch(null)).toEqual({});
    expect(browserLocalePatch("fr")).toEqual({});
  });

  it("정기 검사의 기본 scope에는 키가 없다(저장된 원래 scope가 없는 경로는 ko-KR)", () => {
    expect("browserLocale" in DEFAULT_SCOPE).toBe(false);
    expect(scopeBrowserLocale(DEFAULT_SCOPE)).toBe("ko-KR");
  });
});

describe("실행 — 저장값을 읽어 locale을 정한다", () => {
  it("키가 없거나 모르는 값이면 ko-KR, en-US면 en-US", () => {
    expect(scopeBrowserLocale(null)).toBe("ko-KR");
    expect(scopeBrowserLocale(undefined)).toBe("ko-KR");
    expect(scopeBrowserLocale({})).toBe("ko-KR");
    expect(scopeBrowserLocale({ browserLocale: "fr-FR" })).toBe("ko-KR");
    expect(scopeBrowserLocale({ browserLocale: "" })).toBe("ko-KR");
    expect(scopeBrowserLocale({ browserLocale: "en-US" })).toBe("en-US");
  });

  it("ko-KR이면 표본 수집 머리글이 없고 en-US면 accept-language가 붙는다", () => {
    expect(crawlerInitFor("ko-KR")).toEqual({ headers: {} });
    expect(crawlerInitFor("en-US")).toEqual({ headers: { "accept-language": "en-US" } });
  });

  it("웹과 core는 같은 함수로 정한다 — 같은 언어면 같은 locale·머리글", () => {
    for (const lang of ["ko", "en", undefined, "fr"]) {
      const locale = browserLocaleFor(lang);
      expect(scopeBrowserLocale(browserLocalePatch(lang))).toBe(locale);
      expect(normalizeBrowserLocale(locale)).toBe(locale);
      expect(crawlerInitFor(locale).headers).toEqual(crawlerHeadersFor(locale));
    }
  });

  it("scanSinglePage는 받은 locale로 브라우저 컨텍스트를 연다", async () => {
    for (const locale of ["ko-KR", "en-US"] as const) {
      const newContext = vi.fn().mockRejectedValue(new Error("stop"));
      await expect(scanSinglePage({ newContext } as never, "https://example.com/", locale)).rejects.toThrow("stop");
      expect(newContext.mock.calls[0]![0]).toMatchObject({ locale });
    }
  });

  it("표본 수집 fetch가 locale에 맞는 머리글로 불린다 — 자동 수집", async () => {
    for (const [locale, headers] of [
      ["ko-KR", {}],
      ["en-US", { "accept-language": "en-US" }],
    ] as const) {
      m.guardedFetch.mockClear();
      m.buildSample.mockClear();
      await buildScanSample("https://example.com/", 3, null, false, locale);
      const fetcher = m.buildSample.mock.calls[0]![1].fetcher as (u: string) => Promise<Response>;
      await fetcher("https://example.com/");
      expect(m.guardedFetch).toHaveBeenCalledWith("https://example.com/", { headers });
    }
  });

  it("표본 수집 fetch가 locale에 맞는 머리글로 불린다 — 직접 입력 표본의 기술 감지", async () => {
    const scope: EvaluationScope = {
      conformanceTarget: "AA",
      accessibilitySupportBaseline: [],
      manualPages: ["https://example.com/a"],
    };
    await buildScanSample("https://example.com/", 3, scope, true, "en-US");
    expect(m.guardedFetch).toHaveBeenCalledWith("https://example.com/", { headers: { "accept-language": "en-US" } });
  });
});

describe("재검사에서 이어진다 — 저장된 scope를 그대로 쓴다", () => {
  it("createScanForUser는 넘겨받은 scope(browserLocale 포함)를 그대로 저장한다", async () => {
    vi.resetModules();
    m.inserted.length = 0;
    // 사전 검사·한도·좀비 회수 등 주변 조회는 통과시키고, scans 삽입 값만 가로챈다
    const chain = (data: unknown, onInsert?: (row: unknown) => void) => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "in", "limit", "single", "delete", "update"]) q[k] = () => q;
      q.insert = (row: unknown) => {
        onInsert?.(row);
        return q;
      };
      q.then = (res: (v: unknown) => unknown) => res({ data, error: null });
      return q;
    };
    vi.doMock("@/lib/supabase/admin", () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === "profiles") return chain({ blocked: false });
          if (table === "scans") return chain({ id: "new-scan" }, (row) => m.inserted.push(row));
          return chain([]);
        },
      }),
    }));
    vi.doMock("@/lib/entitlements", () => ({
      loadEntitlement: async () => ({ limits: {}, resets: {} }),
      sampleFor: () => 5,
    }));
    vi.doMock("@/lib/quota", () => ({
      QUOTA_WINDOWS: [],
      checkQuota: async () => ({ ok: true, used: {}, limits: {} }),
      clampRequestedPages: (n: number, r?: number) => Math.min(n, r ?? n),
    }));
    vi.doMock("@/lib/scan/reclaimStale", () => ({ reclaimStaleScans: async () => undefined }));
    vi.doMock("@/lib/referral/validate", () => ({ markReferralValidOnFirstScan: async () => undefined }));
    vi.doMock("@/lib/logs", () => ({ logAppError: async () => undefined }));

    const { createScanForUser } = await import("../src/lib/scan/createScan");
    const url = new URL("https://example.com/");
    const original = { conformanceTarget: "AA" as const, accessibilitySupportBaseline: ["NVDA"], browserLocale: "en-US" as const };
    expect(await createScanForUser("u1", url, original, { requestedPages: 3 })).toEqual({ ok: true, id: "new-scan" });
    expect((m.inserted[0] as { scope: unknown }).scope).toMatchObject({ browserLocale: "en-US" });

    // ko 검사(키 없음)의 재검사는 키를 만들지 않는다
    m.inserted.length = 0;
    const koScope = { conformanceTarget: "AA" as const, accessibilitySupportBaseline: ["NVDA"] };
    await createScanForUser("u1", url, koScope, { requestedPages: 3 });
    expect("browserLocale" in (m.inserted[0] as { scope: object }).scope).toBe(false);
    vi.doUnmock("@/lib/supabase/admin");
  });
});

describe("남은 'ko-KR' 리터럴 점검 — 검사 경로는 core 함수로만 정한다", () => {
  const src = fileURLToPath(new URL("../src", import.meta.url));
  const scanDirs = ["lib/scan", "app/api/teaser-scan", "app/api/scans", "app/api/v1", "app/api/cron"];
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(name) ? [p] : [];
    });

  it("검사 실행·생성·재검사·정기 검사·맛보기 코드에 locale 리터럴이 없다", () => {
    const offenders = scanDirs
      .flatMap((d) => walk(join(src, d)))
      .filter((f) => !f.endsWith("scanLocale.ts"))
      .filter((f) => /["'`](ko-KR|en-US)["'`]/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
