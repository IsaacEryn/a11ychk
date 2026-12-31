import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 재검사 데모 — 슬롯 저장소(메모리·만료), 쓰기 API(검증·레이트리밋), 대상 페이지의 두 상태, 마이그레이션.
const m = vi.hoisted(() => ({ rate: vi.fn(), fixed: false }));
vi.mock("@/lib/rateLimit", () => ({ allowRate: m.rate }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
vi.mock("next-intl/server", () => ({ setRequestLocale: () => undefined }));

process.env.DEMO_FORGE_STORE = "memory";
delete process.env.VERCEL;

import { SLOT_TTL_MS, demoUrl, isFixed, isValidSlot, newSlot, setFixed } from "../src/lib/demo/forgeSlots";
import { POST } from "../src/app/api/demo/forge/[slot]/route";
import TargetPage from "../src/app/[locale]/demo/forge/[slot]/page";
import EntryPage from "../src/app/[locale]/demo/forge/page";

const A = "0123456789abcdef";
const B = "fedcba9876543210";
const post = (slot: string, body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request(`https://www.a11ychk.com/api/demo/forge/${slot}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ slot }) },
  );
const render = async (slot: string, locale = "en") =>
  renderToStaticMarkup(await TargetPage({ params: Promise.resolve({ locale, slot }) }));

beforeEach(async () => {
  m.rate.mockReset().mockResolvedValue(true);
  await setFixed(A, false);
  await setFixed(B, false);
});

describe("슬롯과 주소", () => {
  it("슬롯은 16자리 hex이고 매번 다르다", () => {
    const a = newSlot();
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(newSlot()).not.toBe(a);
    expect(isValidSlot(A)).toBe(true);
    for (const bad of ["", "zzzzzzzzzzzzzzzz", A + "0", A.slice(1), A.toUpperCase(), "../etc/passwd"]) expect(isValidSlot(bad)).toBe(false);
  });
  it("보여 주는 주소는 로케일이 든 전체 주소이고 쿼리·끝 슬래시가 없다", () => {
    const prev = process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(demoUrl(A)).toBe(`https://www.a11ychk.com/en/demo/forge/${A}`);
    process.env.NEXT_PUBLIC_SITE_URL = "https://www.a11ychk.com/";
    expect(demoUrl(A)).toBe(`https://www.a11ychk.com/en/demo/forge/${A}`);
    if (prev === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prev;
  });
});

describe("저장소", () => {
  it("모르는 슬롯은 오류 상태, 고치면 그 슬롯만 고침", async () => {
    expect(await isFixed(A)).toBe(false);
    await setFixed(A, true);
    expect(await isFixed(A)).toBe(true);
    expect(await isFixed(B)).toBe(false);
    await setFixed(A, false);
    expect(await isFixed(A)).toBe(false);
  });
  it("24시간이 지나면 오류 상태로 돌아가고, 낡은 행은 다음 쓰기 때 지워진다", async () => {
    const t0 = Date.now();
    await setFixed(A, true, t0);
    expect(await isFixed(A, t0 + SLOT_TTL_MS - 1)).toBe(true);
    expect(await isFixed(A, t0 + SLOT_TTL_MS)).toBe(false);
    await setFixed(B, true, t0 + SLOT_TTL_MS + 1);
    expect(await isFixed(A, t0 + SLOT_TTL_MS + 2)).toBe(false);
  });
  it("형식이 틀린 슬롯은 읽으면 오류 상태, 쓰면 던진다", async () => {
    expect(await isFixed("nope")).toBe(false);
    await expect(setFixed("nope", true)).rejects.toThrow();
  });
});

describe("쓰기 API", () => {
  it("fixed/broken을 저장하고 응답은 캐시되지 않는다", async () => {
    const res = await post(A, { state: "fixed" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, state: "fixed" });
    expect(await isFixed(A)).toBe(true);
    expect((await post(A, { state: "broken" })).status).toBe(200);
    expect(await isFixed(A)).toBe(false);
  });
  it("잘못된 슬롯 404, 잘못된 본문 400 — 둘 다 저장하지 않는다", async () => {
    expect((await post("nope", { state: "fixed" })).status).toBe(404);
    for (const body of ["not json", {}, { state: "other" }, { state: true }]) {
      expect((await post(A, body)).status).toBe(400);
    }
    expect(await isFixed(A)).toBe(false);
  });
  it("IP마다 레이트리밋을 걸고, 초과하면 429에 저장하지 않는다", async () => {
    m.rate.mockResolvedValue(false);
    const res = await post(A, { state: "fixed" }, { "x-forwarded-for": "203.0.113.7, 10.0.0.1" });
    expect(res.status).toBe(429);
    expect(m.rate).toHaveBeenCalledWith("demo-forge:203.0.113.7", 60, 600_000);
    expect(await isFixed(A)).toBe(false);
  });
  it("저장 실패는 500으로 알린다", async () => {
    vi.stubEnv("DEMO_FORGE_STORE", "supabase"); // 메모리 저장소를 끄면 admin 클라이언트가 env 없이 던진다
    const res = await post(A, { state: "fixed" });
    vi.unstubAllEnvs();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: "save_failed" });
  });
});

describe("대상 페이지", () => {
  const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
  it("오류 상태: 위반 네 가지가 들어 있다", async () => {
    const html = await render(A);
    expect(html).not.toMatch(/<img[^>]*\salt=/);
    expect(html).not.toContain("<label");
    expect(html).toContain("#b3b3b3");
    expect(html).not.toMatch(/aria-label=/);
    expect(html).toContain("Current state: broken");
  });
  it("고침 상태: 같은 구조에서 네 가지만 고쳐진다", async () => {
    await setFixed(A, true);
    const html = await render(A);
    expect(html).toMatch(/<img[^>]*\salt="A11y Check logo"/);
    expect(count(html, /<label[^>]*for="demo-email"/g)).toBe(1);
    expect(html).toContain("#4a4a4a");
    expect(html).not.toContain("#b3b3b3");
    expect(html).toContain('aria-label="Read the accessibility guide"');
    expect(html).toContain("Current state: fixed");
  });
  it("두 상태의 태그 구조가 같다(레이아웃 불변) — 태그 이름 순서 비교", async () => {
    const tags = (h: string) => [...h.matchAll(/<([a-z0-9]+)[\s>]/g)].map((x) => x[1]).filter((t) => t !== "label" && t !== "span");
    const broken = await render(A);
    await setFixed(B, true);
    expect(tags(await render(B))).toEqual(tags(broken));
  });
  it("다른 슬롯의 고침은 영향을 주지 않는다", async () => {
    await setFixed(A, true);
    expect(await render(B)).toContain("Current state: broken");
  });
  it("영문 경로와 올바른 슬롯만 연다", async () => {
    await expect(render(A, "ko")).rejects.toThrow("NOT_FOUND");
    await expect(render("nope")).rejects.toThrow("NOT_FOUND");
  });
  it("진입 페이지는 새 슬롯의 제어 페이지로 보내고 아무것도 저장하지 않는다", async () => {
    await expect(EntryPage({ params: Promise.resolve({ locale: "en" }) })).rejects.toThrow(/^REDIRECT:\/en\/demo\/forge\/[0-9a-f]{16}\/control$/);
    await expect(EntryPage({ params: Promise.resolve({ locale: "ko" }) })).rejects.toThrow("NOT_FOUND");
  });
});

describe("구성", () => {
  const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const read = (p: string) => fs.readFileSync(path.join(web, p), "utf8");
  it("세 페이지 모두 noindex이고 robots.txt는 데모를 막지 않는다", () => {
    expect(read("src/lib/demo/forgeMetadata.ts")).toMatch(/index: false/);
    for (const p of ["page.tsx", "[slot]/page.tsx", "[slot]/control/page.tsx"]) {
      const src = read(`src/app/[locale]/demo/forge/${p}`);
      expect(src).toContain("forgeDemoMetadata(");
      expect(src).toContain("await connection()"); // 요청마다 렌더
    }
    expect(read("src/app/robots.ts")).not.toMatch(/demo/);
  });
  it("쓰기 API가 next.config.ts의 [locale] 밖 동적 라우트 예외 목록에 있다", () => {
    expect(read("next.config.ts")).toMatch(/api\/\(\?:[^)]*demo\/forge[^)]*\)\//);
  });
  it("0043 마이그레이션: RLS 켜고 정책 없이 anon·authenticated 권한 회수, 슬롯 형식 강제", () => {
    const sql = fs.readFileSync(path.join(web, "../../supabase/migrations/0043_demo_slots.sql"), "utf8");
    expect(sql).toMatch(/slot text primary key check \(slot ~ '\^\[0-9a-f\]\{16\}\$'\)/);
    expect(sql).toMatch(/alter table public\.demo_slots enable row level security/);
    expect(sql).toMatch(/revoke all on public\.demo_slots from anon, authenticated/);
    expect(sql).not.toMatch(/create policy/);
  });
});
