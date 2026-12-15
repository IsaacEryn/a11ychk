import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defaultBaseline } from "@a11ychk/core";
const logAppError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logs", () => ({ logAppError }));
import { buildScheduledScope, scheduleSourceScope } from "../src/lib/scan/scheduledScope";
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

/** supabase 조회 사슬을 흉내 낸다 — source별 결과를 돌려주고 어떤 조건으로 불렸는지 기록 */
type Result = { data: unknown; error: unknown };
function fakeAdmin(bySource: Partial<Record<"scheduled" | "user", Result>>) {
  const queries: Record<string, unknown[]>[] = [];
  const admin = {
    from: (table: string) => {
      const q: Record<string, unknown[]> = { from: [table], eq: [] };
      queries.push(q);
      const chain = {
        select: (...a: unknown[]) => ((q.select = a), chain),
        eq: (...a: unknown[]) => (q.eq.push(a), chain),
        in: (...a: unknown[]) => ((q.in = a), chain),
        order: (...a: unknown[]) => ((q.order = a), chain),
        limit: (...a: unknown[]) => ((q.limit = a), chain),
        maybeSingle: async () => {
          const src = (q.eq as unknown[][]).find((e) => e[0] === "source")?.[1] as "scheduled" | "user";
          return bySource[src] ?? { data: null, error: null };
        },
      };
      return chain;
    },
  };
  return { admin: admin as never, queries };
}

beforeEach(() => logAppError.mockReset());

describe("scheduleSourceScope — 일정을 만든 검사의 언어를 찾는다", () => {
  it("정기 검사가 있으면 가장 최근 정기 검사 scope — 그 뒤의 사용자 검사 언어로 바뀌지 않는다", async () => {
    const { admin, queries } = fakeAdmin({
      scheduled: { data: { scope: null }, error: null },
      user: { data: { scope: { browserLocale: "en-US" } }, error: null },
    });
    expect(await scheduleSourceScope(admin, "dom-1", "user-1")).toBeNull();
    expect(queries).toHaveLength(1);
    expect(queries[0].from).toEqual(["scans"]);
    expect(queries[0].eq).toEqual([
      ["domain_id", "dom-1"],
      ["user_id", "user-1"],
      ["source", "scheduled"],
    ]);
    expect(queries[0].order).toEqual(["created_at", { ascending: false }]);
    expect(queries[0].limit).toEqual([1]);
    // 이미 있는 일정(정기 검사에 키 없음)은 ko-KR 그대로
    expect(buildScheduledScope(DEFAULT_SCOPE, [], null)).toBe(DEFAULT_SCOPE);
  });

  it("정기 검사가 아직 없으면(새 일정) 최근 사용자 검사 scope — 확장 검사는 보지 않는다", async () => {
    const { admin, queries } = fakeAdmin({ user: { data: { scope: { browserLocale: "en-US" } }, error: null } });
    expect(await scheduleSourceScope(admin, "dom-1", "user-1")).toStrictEqual({ browserLocale: "en-US" });
    expect(queries.map((q) => (q.eq as unknown[][]).find((e) => e[0] === "source")?.[1])).toEqual(["scheduled", "user"]);
  });

  it("검사가 없으면 null", async () => {
    expect(await scheduleSourceScope(fakeAdmin({}).admin, "d", "u")).toBeNull();
    expect(logAppError).not.toHaveBeenCalled();
  });

  it("조회가 실패하면 기록을 남기고 null — 정기 검사는 예전처럼 ko-KR로 돈다", async () => {
    const failing = fakeAdmin({
      scheduled: { data: { scope: { browserLocale: "en-US" } }, error: { message: "column source does not exist" } },
    });
    expect(await scheduleSourceScope(failing.admin, "d", "u")).toBeNull();
    expect(logAppError).toHaveBeenCalledTimes(1);
    const failingUser = fakeAdmin({
      user: { data: { scope: { browserLocale: "en-US" } }, error: { message: "x" } },
    });
    expect(await scheduleSourceScope(failingUser.admin, "d", "u")).toBeNull();
  });
});

describe("정기 검사 라우트가 이 범위를 쓴다", () => {
  it("cron 라우트가 buildScheduledScope에 최근 브라우저 검사 scope를 넘긴다", () => {
    const src = readFileSync(
      fileURLToPath(new URL("../src/app/api/cron/scheduled-scans/route.ts", import.meta.url)),
      "utf8",
    );
    expect(src).toMatch(/buildScheduledScope\(\s*DEFAULT_SCOPE,\s*excludePaths,\s*await scheduleSourceScope\(admin, d\.id/);
    expect(src).toMatch(/createScanForUser\(d\.user_id, url, scheduledScope,/);
  });
});
