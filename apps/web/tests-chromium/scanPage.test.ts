import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const HOST = "fixture.example";
const PUBLIC_IP = "93.184.216.34";

// 시험용 주소는 공개 IP로 풀리는 것처럼 해 주소 검증을 지나게 한다
vi.mock("node:dns/promises", async (original) => {
  const real = await original<typeof import("node:dns/promises")>();
  const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
  return { ...real, lookup, default: { ...real, lookup } };
});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/logs", () => ({ logAppError: async () => undefined }));

import { scanPageInOwnBrowser } from "../src/lib/scan/runScan";

let server: Server;
let base: string;

beforeAll(async () => {
  vi.stubEnv("VERCEL", "1"); // 서버리스 크로미엄을 고르게 한다
  // 브라우저는 진짜로 띄우되 고정된 공개 IP만 이 기계의 서버로 돌린다. browser.ts를 vi.mock으로 바꾸면
  // 동시에 import하는 둘째 쪽이 원본을 받아(vitest의 한계) 바깥 주소로 나간다
  const launch = chromium.launch.bind(chromium);
  vi.spyOn(chromium, "launch").mockImplementation((options) =>
    launch({ ...options, args: options?.args?.map((arg) => arg.replace(PUBLIC_IP, "127.0.0.1")) }),
  );
  server = createServer((req, res) => {
    const sections = Number(new URL(req.url ?? "/", "http://x").searchParams.get("n"));
    const html = Array.from({ length: sections }, (_, i) => `<h2>${i}</h2><p>본문</p><img src="/${i}.png">`).join("");
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(`<!doctype html><html lang="ko"><head><title>시험</title></head><body><main><h1>시험</h1>${html}</main></body></html>`);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://${HOST}:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const scan = async (sections: number) => {
  const { result } = await scanPageInOwnBrowser(`${base}/?n=${sections}`, "ko-KR");
  return result.violations.find((v) => v.ruleId === "image-alt")?.nodes.length;
};

it("검사 서버의 크로미엄으로 여러 쪽을 차례로 검사해도 빠지는 쪽이 없다", async () => {
  for (const sections of [3, 20, 3, 20, 3]) expect(await scan(sections)).toBe(sections);
});

// A11YCHK_SCAN_CONCURRENCY를 올렸을 때의 모양. 두 쪽이 브라우저 하나를 나눠 쓰면 여기서 멈춘다
it("두 쪽을 동시에 검사해도 빠지는 쪽이 없다", async () => {
  for (let i = 0; i < 5; i++) expect(await Promise.all([scan(3), scan(20)])).toEqual([3, 20]);
});
