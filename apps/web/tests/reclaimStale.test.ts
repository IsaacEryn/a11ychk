import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ drain: vi.fn(async () => undefined) }));
vi.mock("next/server", () => ({ after: (job: () => unknown) => void job() }));
vi.mock("@/lib/scan/drain", () => ({ drainQueue: m.drain }));

import type { SupabaseClient } from "@supabase/supabase-js";
import { reclaimStaleScans } from "@/lib/scan/reclaimStale";
import { reclaimStaleRunning } from "@/lib/scan/staleRunning";

type Row = { id: string; user_id: string; status: string; error: string | null; created_at: string; started_at: string | null };
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const row = (id: string, status: string, created: number, started: number | null, over: Partial<Row> = {}): Row => ({
  id, user_id: "u1", status, error: null, created_at: ago(created), started_at: started === null ? null : ago(started), ...over,
});

/** PostgREST의 or 식 가운데 이 코드가 쓰는 것만 푼다: `열.연산.값`과 `and(…)` */
function matches(r: Row, expr: string): boolean {
  if (expr.startsWith("and(")) return expr.slice(4, -1).split(",").every((e) => matches(r, e));
  const [col, op, ...rest] = expr.split(".");
  const value = rest.join(".");
  const actual = r[col as keyof Row];
  if (op === "is") return actual === null;
  if (actual === null) return false;
  if (op === "lt") return actual < value;
  if (op === "neq") return actual !== value;
  throw new Error(`모르는 연산: ${expr}`);
}

function fakeAdmin(rows: Row[]): SupabaseClient {
  const update = (values: Partial<Row>) => {
    const tests: ((r: Row) => boolean)[] = [];
    const q = {
      eq: (col: keyof Row, v: unknown) => (tests.push((r) => r[col] === v), q),
      or: (expr: string) => (tests.push((r) => expr.split(/,(?![^(]*\))/).some((e) => matches(r, e))), q),
      select: async () => {
        const hit = rows.filter((r) => tests.every((t) => t(r)));
        for (const r of hit) Object.assign(r, values);
        return { data: hit.map((r) => ({ id: r.id })) };
      },
    };
    return q;
  };
  return { from: () => ({ update }) } as unknown as SupabaseClient;
}

beforeEach(() => m.drain.mockClear());

describe("멈춘 검사 회수", () => {
  it("만든 지 오래된 검사도 자동 재시도로 되돌리면 대기 초과로 취소하지 않는다", async () => {
    const rows = [row("a", "running", 45, 12)];
    expect(await reclaimStaleScans(fakeAdmin(rows))).toBe(1);
    expect(rows[0]).toMatchObject({ status: "queued", error: "auto-retry:1" });
    expect(m.drain).toHaveBeenCalledTimes(1);
  });

  it("되돌린 뒤 30분이 지나도 시작하지 못하면 취소한다", async () => {
    const rows = [row("a", "queued", 90, 31, { error: "auto-retry:1" }), row("b", "queued", 90, 29, { error: "auto-retry:1" })];
    await reclaimStaleScans(fakeAdmin(rows));
    expect(rows.map((r) => r.status)).toEqual(["failed", "queued"]);
  });

  it("다시 돌려도 멈추면 실패로 확정한다", async () => {
    const rows = [row("a", "running", 45, 12, { error: "auto-retry:1" })];
    await reclaimStaleRunning(fakeAdmin(rows));
    expect(rows[0]!.status).toBe("failed");
  });

  it("남의 멈춘 검사도 치운다. 대기 중인 검사는 물어본 것만 취소한다", async () => {
    const rows = [row("other", "running", 20, 12, { user_id: "u2" }), row("otherQueued", "queued", 40, null, { user_id: "u2" }), row("mine", "queued", 40, null)];
    await reclaimStaleScans(fakeAdmin(rows), { userId: "u1" });
    expect(rows.map((r) => r.status)).toEqual(["queued", "queued", "failed"]);
  });

  it("도는 중이거나 기다리는 중인 검사는 건드리지 않는다", async () => {
    const rows = [row("a", "running", 60, 4), row("b", "queued", 20, null)];
    expect(await reclaimStaleScans(fakeAdmin(rows))).toBe(0);
    expect(rows.map((r) => r.status)).toEqual(["running", "queued"]);
    expect(m.drain).not.toHaveBeenCalled();
  });
});
