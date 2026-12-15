import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defaultBaseline } from "@a11ychk/core";
import { buildScheduledScope, latestBrowserScanScope } from "../src/lib/scan/scheduledScope";
import { DEFAULT_SCOPE } from "../src/lib/scan/createScan";
import { scopeBrowserLocale } from "../src/lib/scan/scanLocale";

describe("buildScheduledScope — 정기 검사는 일정을 만든 쪽의 언어를 이어받는다", () => {
  it("이전 검사가 없거나 키가 없으면(옛 검사·한국어 검사) 예전과 같은 범위다", () => {
    for (const prev of [null, undefined, {}, DEFAULT_SCOPE, { browserLocale: "ko-KR" }, "garbage", 42]) {
      // 제외 경로 없음: 예전 코드는 DEFAULT_SCOPE 객체를 그대로 넘겼다
      expect(buildScheduledScope(DEFAULT_SCOPE, [], prev)).toBe(DEFAULT_SCOPE);
      // 제외 경로 있음: 예전 코드는 { ...DEFAULT_SCOPE, excludePatterns }
      expect(buildScheduledScope(DEFAULT_SCOPE, ["/admin"], prev)).toStrictEqual({
        ...DEFAULT_SCOPE,
        excludePatterns: ["/admin"],
      });
    }
  });

  it("모르는 locale 값은 ko-KR로 본다", () => {
    expect(buildScheduledScope(DEFAULT_SCOPE, [], { browserLocale: "fr-FR" })).toBe(DEFAULT_SCOPE);
  });

  it("영어 검사를 이어받으면 en-US와 영어 기본 보조기술 조합을 저장한다", () => {
    const scope = buildScheduledScope(DEFAULT_SCOPE, ["/admin"], { browserLocale: "en-US", conformanceTarget: "AA" });
    expect(scopeBrowserLocale(scope)).toBe("en-US");
    expect(scope).toStrictEqual({
      ...DEFAULT_SCOPE,
      excludePatterns: ["/admin"],
      accessibilitySupportBaseline: defaultBaseline("en"),
      browserLocale: "en-US",
    });
    // 다음 정기 검사도 이 scope를 이어받아 영어로 남는다
    expect(scopeBrowserLocale(buildScheduledScope(DEFAULT_SCOPE, [], scope))).toBe("en-US");
    // 기본 범위 객체를 바꾸지 않는다
    expect("browserLocale" in DEFAULT_SCOPE).toBe(false);
  });
});

/** supabase 조회 사슬을 흉내 낸다 — 어떤 조건으로 불렸는지 기록 */
function fakeAdmin(result: { data: unknown; error: unknown }) {
  const calls: [string, ...unknown[]][] = [];
  const chain = {
    select: (...a: unknown[]) => (calls.push(["select", ...a]), chain),
    eq: (...a: unknown[]) => (calls.push(["eq", ...a]), chain),
    in: (...a: unknown[]) => (calls.push(["in", ...a]), chain),
    order: (...a: unknown[]) => (calls.push(["order", ...a]), chain),
    limit: (...a: unknown[]) => (calls.push(["limit", ...a]), chain),
    maybeSingle: async () => (calls.push(["maybeSingle"]), result),
  };
  const admin = { from: (t: string) => (calls.push(["from", t]), chain) };
  return { admin: admin as never, calls };
}

describe("latestBrowserScanScope — 같은 도메인·소유자의 최근 브라우저 검사", () => {
  it("도메인·소유자·사용자/정기 검사로 좁혀 가장 최근 한 건의 scope를 읽는다", async () => {
    const { admin, calls } = fakeAdmin({ data: { scope: { browserLocale: "en-US" } }, error: null });
    expect(await latestBrowserScanScope(admin, "dom-1", "user-1")).toStrictEqual({ browserLocale: "en-US" });
    expect(calls).toContainEqual(["from", "scans"]);
    expect(calls).toContainEqual(["eq", "domain_id", "dom-1"]);
    expect(calls).toContainEqual(["eq", "user_id", "user-1"]);
    expect(calls).toContainEqual(["in", "source", ["user", "scheduled"]]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(calls).toContainEqual(["limit", 1]);
  });

  it("검사가 없거나 조회가 실패하면 null — 정기 검사는 예전처럼 ko-KR로 돈다", async () => {
    expect(await latestBrowserScanScope(fakeAdmin({ data: null, error: null }).admin, "d", "u")).toBeNull();
    expect(await latestBrowserScanScope(fakeAdmin({ data: { scope: null }, error: null }).admin, "d", "u")).toBeNull();
    expect(await latestBrowserScanScope(fakeAdmin({ data: { scope: { browserLocale: "en-US" } }, error: { message: "x" } }).admin, "d", "u")).toBeNull();
    expect(buildScheduledScope(DEFAULT_SCOPE, [], null)).toBe(DEFAULT_SCOPE);
  });
});

describe("정기 검사 라우트가 이 범위를 쓴다", () => {
  it("cron 라우트가 buildScheduledScope에 최근 브라우저 검사 scope를 넘긴다", () => {
    const src = readFileSync(
      fileURLToPath(new URL("../src/app/api/cron/scheduled-scans/route.ts", import.meta.url)),
      "utf8",
    );
    expect(src).toMatch(/buildScheduledScope\(\s*DEFAULT_SCOPE,\s*excludePaths,\s*await latestBrowserScanScope\(admin, d\.id/);
    expect(src).toMatch(/createScanForUser\(d\.user_id, url, scheduledScope,/);
  });
});
