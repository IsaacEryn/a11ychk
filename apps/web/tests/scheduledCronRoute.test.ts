/**
 * 정기 검사 크론 라우트가 실제로 어떤 범위(scope)로 검사를 만드는지 — 라우트를 돌려서 본다.
 * 소스 문자열이 아니라 createScanForUser가 받은 인자를 확인하므로, 호출 앞뒤에 무엇을 덧붙여도 잡힌다.
 * DB는 조회 사슬을 흉내 낸 가짜 클라이언트이고, 정기 검사 범위 함수(scheduledScope)는 진짜를 쓴다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  createScanForUser: vi.fn(),
  admin: null as unknown,
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => m.admin }));
vi.mock("@/lib/scan/drain", () => ({ drainQueue: vi.fn(async () => undefined) }));
vi.mock("@/lib/scan/reclaimStale", () => ({ reclaimStaleScans: vi.fn(async () => 0) }));
vi.mock("@/lib/scan/createScan", async (orig) => ({
  ...(await orig<typeof import("@/lib/scan/createScan")>()),
  createScanForUser: m.createScanForUser,
}));
vi.mock("@/lib/referral/validate", () => ({ markReferralValidOnFirstScan: vi.fn() }));
vi.mock("@/lib/referral/promote", () => ({ reevaluateEarnedPlan: vi.fn() }));
vi.mock("@/lib/cronAuth", () => ({ isAuthorizedCron: () => true }));
vi.mock("@/lib/logs", () => ({ logAppError: vi.fn(async () => undefined) }));
vi.mock("@/lib/cronRun", () => ({
  CRON_STALE_HOURS: 26,
  isCronStale: () => false,
  lastCronOkAt: async () => null,
  withCronRun: async (_name: string, fn: () => Promise<unknown>) => fn(),
}));
vi.mock("@/lib/notify", () => ({ sendCronStaleAlert: vi.fn() }));
vi.mock("@a11ychk/core", async (orig) => ({
  ...(await orig<typeof import("@a11ychk/core")>()),
  assertPublicHttpUrl: async (u: string) => new URL(u),
}));

import { DEFAULT_SCOPE } from "@/lib/scan/createScan";
import { GET } from "@/app/api/cron/scheduled-scans/route";

/** 도메인·소유자·source별 직전 검사 scope(없으면 검사 없음) */
type Prev = Partial<Record<"scheduled" | "user", object | null>>;

/** 조회 사슬을 흉내 낸다 — scans의 scope 조회만 도메인별 값을 돌려주고 나머지는 빈 결과 */
function fakeAdmin(domains: Record<string, unknown>[], prevByDomain: Record<string, Prev>) {
  const chain = (table: string) => {
    const eqs: Record<string, unknown> = {};
    const result = () => {
      if (table === "scans" && typeof eqs.source === "string") {
        const prev = prevByDomain[eqs.domain_id as string] ?? {};
        const source = eqs.source as "scheduled" | "user";
        return { data: source in prev ? { scope: prev[source] } : null, error: null };
      }
      return { data: [], error: null, count: 0 };
    };
    const c: Record<string, unknown> = {};
    for (const k of ["select", "update", "delete", "in", "or", "order", "limit", "lt", "not", "is"]) c[k] = () => c;
    c.eq = (col: string, val: unknown) => ((eqs[col] = val), c);
    c.maybeSingle = async () => result();
    c.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result()).then(res, rej);
    return c;
  };
  return {
    rpc: async () => ({ data: domains, error: null }),
    from: (t: string) => chain(t),
  };
}

const KO_SCOPE = { conformanceTarget: "AA", accessibilitySupportBaseline: ["NVDA"] }; // 키 없는 한국어 검사 scope
const EN_SCOPE = { ...KO_SCOPE, browserLocale: "en-US" };

beforeEach(() => {
  m.createScanForUser.mockReset();
  m.createScanForUser.mockResolvedValue({ ok: true });
});

async function runWith(domains: Record<string, unknown>[], prev: Record<string, Prev>) {
  m.admin = fakeAdmin(domains, prev);
  const res = await GET(new Request("https://example.com/api/cron/scheduled-scans"));
  expect(res.status).toBe(200);
  return new Map(m.createScanForUser.mock.calls.map((c) => [String(c[1]), c]));
}

const domain = (id: string, user: string, hostname: string, excluded?: string[]) => ({
  id,
  user_id: user,
  hostname,
  scan_frequency: "daily",
  ...(excluded ? { excluded_paths: excluded } : {}),
});

describe("정기 검사 크론 라우트 — 검사 언어", () => {
  it("이미 있는 한국어 일정은 예전과 같은 범위 객체로 만든다(뒤에 영어로 한 번 검사했어도)", async () => {
    const calls = await runWith(
      [domain("d1", "u1", "ko.example.com"), domain("d2", "u2", "kx.example.com", ["/admin"])],
      { d1: { scheduled: KO_SCOPE, user: EN_SCOPE }, d2: { scheduled: null } },
    );
    const [user1, , scope1, opts1] = calls.get("https://ko.example.com/")!;
    expect(user1).toBe("u1");
    expect(scope1).toBe(DEFAULT_SCOPE);
    expect(opts1).toEqual({ source: "scheduled" });
    expect(calls.get("https://kx.example.com/")![2]).toStrictEqual({ ...DEFAULT_SCOPE, excludePatterns: ["/admin"] });
  });

  it("영어로 돌던 일정과, 영어 검사 뒤에 켠 새 일정은 en-US로 만든다", async () => {
    const calls = await runWith(
      [domain("d3", "u3", "en.example.com", ["/x"]), domain("d4", "u4", "new.example.com")],
      { d3: { scheduled: EN_SCOPE, user: KO_SCOPE }, d4: { user: EN_SCOPE } },
    );
    for (const [url, excluded] of [["https://en.example.com/", ["/x"]], ["https://new.example.com/", undefined]] as const) {
      const scope = calls.get(url)![2] as Record<string, unknown>;
      expect(scope.browserLocale).toBe("en-US");
      expect(scope.excludePatterns).toEqual(excluded);
      expect(scope.conformanceTarget).toBe(DEFAULT_SCOPE.conformanceTarget);
    }
  });

  it("검사가 하나도 없는 새 일정과 한국어 검사 뒤의 새 일정은 ko-KR(예전 범위)", async () => {
    const calls = await runWith(
      [domain("d5", "u5", "none.example.com"), domain("d6", "u6", "kou.example.com")],
      { d6: { user: KO_SCOPE } },
    );
    expect(calls.get("https://none.example.com/")![2]).toBe(DEFAULT_SCOPE);
    expect(calls.get("https://kou.example.com/")![2]).toBe(DEFAULT_SCOPE);
  });
});
