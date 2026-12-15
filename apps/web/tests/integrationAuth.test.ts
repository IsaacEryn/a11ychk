import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateKey } from "../src/lib/integration/keys";

// 연동 키 인증 — service role 클라이언트와 레이트 리밋을 대체한다
type Row = Record<string, unknown> | null;
const m = vi.hoisted(() => ({
  keyRow: null as Row,
  keyError: null as { message: string } | null,
  profile: null as Row,
  allow: true,
  updates: [] as { table: string; values: Record<string, unknown>; id: unknown }[],
  lookedUpHash: "" as unknown,
}));

function fakeAdmin() {
  return {
    from(table: string) {
      return {
        select() {
          return {
            eq(col: string, val: unknown) {
              if (table === "integration_keys" && col === "key_hash") m.lookedUpHash = val;
              return {
                maybeSingle: async () =>
                  table === "integration_keys"
                    ? { data: m.keyRow, error: m.keyError }
                    : { data: m.profile, error: null },
              };
            },
          };
        },
        update(values: Record<string, unknown>) {
          return {
            eq(_col: string, id: unknown) {
              m.updates.push({ table, values, id });
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  };
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fakeAdmin() }));
vi.mock("@/lib/rateLimit", () => ({ allowRate: async () => m.allow }));

import { requireIntegrationKey, shouldTouchLastUsed } from "../src/lib/integration/auth";
import { hashKey } from "../src/lib/integration/keys";

const KEY = generateKey().plaintext;
const req = (authz?: string) =>
  new Request("https://www.a11ychk.com/api/v1/scans/x", { headers: authz ? { authorization: authz } : {} });

beforeEach(() => {
  m.keyRow = { id: "key-1", user_id: "user-1", revoked_at: null, last_used_at: null };
  m.keyError = null;
  m.profile = { blocked: false };
  m.allow = true;
  m.updates = [];
  m.lookedUpHash = "";
});

async function errorOf(res: unknown) {
  expect(res).toBeInstanceOf(Response);
  const r = res as Response;
  return { status: r.status, body: (await r.json()) as { code: string; error: string }, headers: r.headers };
}

describe("requireIntegrationKey", () => {
  it("헤더가 없으면 401 keyMissing", async () => {
    const e = await errorOf(await requireIntegrationKey(req(), "en"));
    expect(e.status).toBe(401);
    expect(e.body.code).toBe("keyMissing");
    expect(e.body.error).toMatch(/integration key is required/);
  });

  it("형식이 틀린 키는 DB 조회 없이 401 keyInvalid", async () => {
    const e = await errorOf(await requireIntegrationKey(req("Bearer nope"), "ko"));
    expect(e.status).toBe(401);
    expect(e.body.code).toBe("keyInvalid");
    expect(m.lookedUpHash).toBe("");
  });

  it("원문이 아니라 해시로 조회하고, 없으면 401 keyInvalid", async () => {
    m.keyRow = null;
    const e = await errorOf(await requireIntegrationKey(req(`Bearer ${KEY}`), "en"));
    expect(m.lookedUpHash).toBe(hashKey(KEY));
    expect(e.status).toBe(401);
    expect(e.body.code).toBe("keyInvalid");
  });

  it("폐기된 키는 401 keyRevoked", async () => {
    m.keyRow = { ...m.keyRow, revoked_at: "2026-12-01T00:00:00Z" };
    const e = await errorOf(await requireIntegrationKey(req(`Bearer ${KEY}`), "en"));
    expect(e.status).toBe(401);
    expect(e.body.code).toBe("keyRevoked");
  });

  it("조회 오류는 500 serverError", async () => {
    m.keyError = { message: "boom" };
    const e = await errorOf(await requireIntegrationKey(req(`Bearer ${KEY}`), "en"));
    expect(e.status).toBe(500);
    expect(e.body.code).toBe("serverError");
  });

  it("차단 계정·프로필 없음은 403 blocked", async () => {
    m.profile = { blocked: true };
    expect((await errorOf(await requireIntegrationKey(req(`Bearer ${KEY}`), "ko"))).status).toBe(403);
    m.profile = null;
    const e = await errorOf(await requireIntegrationKey(req(`Bearer ${KEY}`), "en"));
    expect(e.status).toBe(403);
    expect(e.body.code).toBe("blocked");
  });

  it("레이트 리밋을 넘으면 429와 Retry-After", async () => {
    m.allow = false;
    const e = await errorOf(await requireIntegrationKey(req(`Bearer ${KEY}`), "en"));
    expect(e.status).toBe(429);
    expect(e.body.code).toBe("rateLimited");
    expect(e.headers.get("retry-after")).toBe("60");
  });

  it("통과하면 소유자와 키 id를 돌려주고 last_used_at을 남긴다", async () => {
    const ok = await requireIntegrationKey(req(`Bearer ${KEY}`), "en");
    expect(ok).not.toBeInstanceOf(Response);
    expect(ok).toMatchObject({ userId: "user-1", keyId: "key-1" });
    expect(m.updates).toHaveLength(1);
    expect(m.updates[0]).toMatchObject({ table: "integration_keys", id: "key-1" });
    expect(typeof m.updates[0].values.last_used_at).toBe("string");
  });

  it("최근에 쓴 키는 last_used_at을 다시 쓰지 않는다", async () => {
    m.keyRow = { ...m.keyRow, last_used_at: new Date(Date.now() - 60_000).toISOString() };
    await requireIntegrationKey(req(`Bearer ${KEY}`), "en");
    expect(m.updates).toHaveLength(0);
  });
});

describe("shouldTouchLastUsed", () => {
  const now = Date.parse("2026-12-11T00:00:00Z");
  it("기록이 없거나 5분이 지났으면 쓴다", () => {
    expect(shouldTouchLastUsed(null, now)).toBe(true);
    expect(shouldTouchLastUsed("2026-12-10T23:55:00Z", now)).toBe(true);
    expect(shouldTouchLastUsed("2026-12-10T23:56:00Z", now)).toBe(false);
    expect(shouldTouchLastUsed("garbage", now)).toBe(true);
  });
});
