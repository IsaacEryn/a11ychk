import { beforeEach, describe, expect, it, vi } from "vitest";

// 검사 생성 라우트 — 웹 폼(/api/scans)과 연동 API(/api/v1/scans)가 같은 입력 처리·생성 정책을 쓰는지,
// 그리고 웹 폼 쪽 응답이 리팩터 전과 같은지 본다. DB·드레인·DNS는 대체한다.
const m = vi.hoisted(() => ({
  user: null as { id: string } | null,
  principal: null as unknown,
  createScan: vi.fn(),
  drain: vi.fn(),
  guard: vi.fn(),
  scanRow: null as Record<string, unknown> | null,
}));

vi.mock("next/server", async (orig) => {
  const real = await orig<typeof import("next/server")>();
  return { ...real, after: (fn: () => unknown) => void fn() };
});
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: m.user } }) } }),
}));
vi.mock("@/lib/integration/auth", () => ({
  requireIntegrationKey: async () => m.principal,
}));
vi.mock("@/lib/scan/createScan", async (orig) => {
  const real = await orig<typeof import("../src/lib/scan/createScan")>();
  return { ...real, createScanForUser: m.createScan };
});
vi.mock("@/lib/scan/drain", () => ({ drainQueue: m.drain }));
vi.mock("@/lib/apiAuth", () => ({
  requireScanOwner: async (_db: unknown, id: string, userId: string) =>
    m.scanRow && m.scanRow.id === id && m.scanRow.user_id === userId ? m.scanRow : null,
}));
vi.mock("@a11ychk/core", async (orig) => {
  const real = await orig<typeof import("@a11ychk/core")>();
  return { ...real, assertPublicHttpUrl: m.guard };
});

import { POST as webPost } from "../src/app/api/scans/route";
import { POST as v1Post } from "../src/app/api/v1/scans/route";
import { GET as v1Get } from "../src/app/api/v1/scans/[id]/route";

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://www.a11ychk.com${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  m.user = { id: "user-1" };
  m.principal = { admin: {}, userId: "user-1", keyId: "key-1" };
  m.createScan.mockReset();
  m.drain.mockReset();
  m.guard.mockReset();
  m.guard.mockImplementation(async (raw: string) => new URL(raw));
  m.scanRow = null;
});

describe("POST /api/scans (웹 폼 — 리팩터 뒤에도 같은 응답)", () => {
  it("비로그인 401 loginRequired", async () => {
    m.user = null;
    const res = await webPost(post("/api/scans", { url: "https://example.com" }));
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("loginRequired");
  });

  it("다른 도메인 표본은 400 pageOtherDomain + params", async () => {
    const res = await webPost(post("/api/scans", { url: "https://example.com", pages: ["https://evil.com"] }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "검사 주소와 다른 도메인이거나 올바르지 않은 페이지가 있습니다: https://evil.com",
      code: "pageOtherDomain",
      params: { url: "https://evil.com" },
    });
  });

  it("생성 정책 오류는 기존 모양 그대로(한국어 error·code·params·scanId)", async () => {
    m.createScan.mockResolvedValue({ ok: false, status: 409, error: "이미 진행 중", code: "concurrent", scanId: "s-1" });
    const res = await webPost(post("/api/scans", { url: "https://example.com" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "이미 진행 중", code: "concurrent", scanId: "s-1" });
  });

  it("성공은 202 {id}이고 평가 범위·옵션을 그대로 넘긴다", async () => {
    m.createScan.mockResolvedValue({ ok: true, id: "scan-1" });
    const res = await webPost(
      post("/api/scans", { url: "https://example.com", pageCount: 3, scope: { conformanceTarget: "AAA", notes: "n" } }),
    );
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ id: "scan-1" });
    const [userId, url, scope, opts] = m.createScan.mock.calls[0];
    expect(userId).toBe("user-1");
    expect(url.href).toBe("https://example.com/");
    expect(scope).toMatchObject({ conformanceTarget: "AA", notes: "n" });
    expect(opts).toEqual({ strictManualLimit: true, requestedPages: 3 });
    expect(m.drain).toHaveBeenCalled();
  });
});

describe("POST /api/v1/scans", () => {
  it("인증 실패 응답을 그대로 돌려준다", async () => {
    m.principal = new Response("{}", { status: 401 });
    const res = await v1Post(post("/api/v1/scans", { url: "https://example.com" }));
    expect(res.status).toBe(401);
    expect(m.createScan).not.toHaveBeenCalled();
  });

  it("JSON이 아니면 400 invalidBody(영어)", async () => {
    const res = await v1Post(post("/api/v1/scans?lang=en", "nope"));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "invalidBody", error: "Invalid request format." });
  });

  it("키 소유자 명의로 만들고 202 {id, status}", async () => {
    m.createScan.mockResolvedValue({ ok: true, id: "scan-9" });
    const res = await v1Post(post("/api/v1/scans", { url: "https://example.com", pageCount: 2 }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ id: "scan-9", status: "queued" });
    expect(m.createScan.mock.calls[0][0]).toBe("user-1");
    expect(m.createScan.mock.calls[0][3]).toEqual({ strictManualLimit: true, requestedPages: 2 });
    expect(m.drain).toHaveBeenCalled();
  });

  it("생성 정책 오류는 요청 언어로 번역하고 scanId를 싣는다", async () => {
    m.createScan.mockResolvedValue({ ok: false, status: 409, error: "이미 진행 중", code: "concurrent", scanId: "s-1" });
    const res = await v1Post(post("/api/v1/scans", { url: "https://example.com" }, { "accept-language": "en-US,en;q=0.9" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "A scan is already in progress. Please try again after it finishes.",
      code: "concurrent",
      scanId: "s-1",
    });
  });

  it("한도 초과는 429 quota_* + params", async () => {
    m.createScan.mockResolvedValue({ ok: false, status: 429, error: "x", code: "quota_daily", params: { limit: 5 } });
    const res = await v1Post(post("/api/v1/scans?lang=en", { url: "https://example.com" }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: "You have used all of your daily scan quota (5).",
      code: "quota_daily",
      params: { limit: 5 },
    });
  });

  it("평가 범위(scope)는 받지 않는다 — 넘겨도 기본값", async () => {
    m.createScan.mockResolvedValue({ ok: true, id: "scan-9" });
    await v1Post(post("/api/v1/scans", { url: "https://example.com", scope: { conformanceTarget: "A" } }));
    expect(m.createScan.mock.calls[0][2]).toMatchObject({ conformanceTarget: "AA" });
  });
});

describe("GET /api/v1/scans/{id}", () => {
  const ID = "22222222-2222-4222-8222-222222222222";
  const get = (id: string, q = "") => v1Get(new Request(`https://www.a11ychk.com/api/v1/scans/${id}${q}`), { params: Promise.resolve({ id }) });

  it("uuid가 아니면 400", async () => {
    expect((await get("abc")).status).toBe(400);
  });

  it("남의 검사·없는 검사는 404 scanNotFound", async () => {
    m.scanRow = { id: ID, user_id: "someone-else", status: "done" };
    const res = await get(ID, "?lang=en");
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: "scanNotFound", error: "Scan not found." });
  });

  it("진행 중이면 상태만, no-store", async () => {
    m.scanRow = { id: ID, user_id: "user-1", status: "running", root_url: "https://example.com/", created_at: "2026-12-11T00:00:00Z", summary: null };
    const res = await get(ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ id: ID, status: "running", url: "https://example.com/", createdAt: "2026-12-11T00:00:00Z" });
  });
});
