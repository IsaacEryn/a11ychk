import { createSocket, type Socket } from "node:dgram";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const HOST = "fixture.example";

// 시험용 주소는 공개 IP로 풀리는 것처럼 해 주소 검증을 지나게 한다
vi.mock("node:dns/promises", async (original) => {
  const real = await original<typeof import("node:dns/promises")>();
  const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
  return { ...real, lookup, default: { ...real, lookup } };
});
// 프록시는 진짜로 띄우되 시험용 주소만 이 기계의 서버로 보낸다. 나머지 주소는 실제 확인을 거친다
vi.mock("@/lib/scan/guardProxy", async (original) => {
  const real = await original<typeof import("../src/lib/scan/guardProxy")>();
  return {
    ...real,
    startGuardProxy: () =>
      real.startGuardProxy(async (host) => (host === HOST ? [{ address: "127.0.0.1", family: 4 }] : real.resolvePublicHost(host))),
  };
});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/logs", () => ({ logAppError: async () => undefined }));

import { scanPageInOwnBrowser } from "../src/lib/scan/runScan";

let server: Server;
let base: string;
/** 검사 브라우저가 닿으면 안 되는 이 기계의 서버 */
let inside: Server;
let insidePort: number;
let udp: Socket;
const reached: string[] = [];

const listen = (s: Server) => new Promise<void>((done) => s.listen(0, "127.0.0.1", done));
const doc = (body: string) => `<!doctype html><html lang="ko"><head><title>시험</title></head><body><main><h1>시험</h1>${body}</main></body></html>`;

beforeAll(async () => {
  // 서버리스 크로미엄은 리눅스 x64 실행 파일이다. 개발용 맥에서는 playwright의 크로미엄으로 같은 시험을 돌린다
  if (process.platform === "linux") vi.stubEnv("VERCEL", "1");
  inside = createServer((req, res) => {
    reached.push(req.url ?? "");
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(doc("안쪽"));
  });
  inside.on("upgrade", (req, socket) => {
    reached.push(req.url ?? "");
    socket.destroy();
  });
  await listen(inside);
  insidePort = (inside.address() as AddressInfo).port;
  udp = createSocket("udp4", () => reached.push("udp"));
  await new Promise<void>((done) => udp.bind(0, "127.0.0.1", done));

  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const goto = url.searchParams.get("goto");
    if (goto) {
      res.writeHead(302, { location: goto });
      return res.end();
    }
    res.setHeader("content-type", "text/html; charset=utf-8");
    if (url.pathname === "/embeds") {
      const at = `127.0.0.1:${insidePort}`;
      return res.end(
        doc(`<iframe title="a" src="http://${at}/iframe"></iframe>
          <iframe title="b" src="/?goto=${encodeURIComponent(`http://${at}/iframe-redirect`)}"></iframe>
          <iframe title="c" src="file:///etc/hosts"></iframe><p id="log"></p>
          <script>
            fetch("http://${at}/fetch").catch(() => {});
            fetch("http://localhost:${insidePort}/fetch-name").catch(() => {});
            fetch("/?goto=" + encodeURIComponent("http://${at}/fetch-redirect")).catch(() => {});
            try { new WebSocket("ws://${at}/ws"); } catch {}
            const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:${udp.address().port}" }] });
            pc.createDataChannel("x");
            pc.createOffer().then((o) => pc.setLocalDescription(o));
            const until = Date.now() + 1500; addEventListener("load", () => { while (Date.now() < until) {} });
          </script>`),
      );
    }
    if (url.searchParams.has("status")) res.statusCode = Number(url.searchParams.get("status"));
    const sections = Number(url.searchParams.get("n"));
    res.end(doc(Array.from({ length: sections }, (_, i) => `<h2>${i}</h2><p>본문</p><img src="/${i}.png">`).join("")));
  });
  await listen(server);
  base = `http://${HOST}:${(server.address() as AddressInfo).port}`;
});
beforeEach(() => {
  reached.length = 0;
});
afterAll(() => {
  server.close();
  inside.close();
  udp.close();
  vi.unstubAllEnvs();
});

const scan = async (sections: number) => {
  const { result } = await scanPageInOwnBrowser(`${base}/?n=${sections}`, "ko-KR");
  return result.violations.find((v) => v.ruleId === "image-alt")?.nodes.length;
};

it("검사 서버의 크로미엄으로 여러 쪽을 차례로 검사해도 빠지는 쪽이 없다", async () => {
  for (const sections of [3, 20, 3, 20, 3]) expect(await scan(sections)).toBe(sections);
});

// A11YCHK_SCAN_CONCURRENCY를 올렸을 때의 모양
it("두 쪽을 동시에 검사해도 빠지는 쪽이 없다", async () => {
  for (let i = 0; i < 5; i++) expect(await Promise.all([scan(3), scan(20)])).toEqual([3, 20]);
});

it("다른 공개 주소로 옮겨 가는 페이지는 옮겨 간 곳을 검사한다", async () => {
  const { result } = await scanPageInOwnBrowser(`${base}/?goto=${encodeURIComponent("/?n=4")}`, "ko-KR");
  expect(result.violations.find((v) => v.ruleId === "image-alt")?.nodes).toHaveLength(4);
});

it("내부 주소로 옮겨 가는 페이지는 검사하지 않는다", async () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
    const to = encodeURIComponent(`http://${host}:${insidePort}/main`);
    await expect(scanPageInOwnBrowser(`${base}/?goto=${to}`, "ko-KR")).rejects.toThrow(/net::ERR/);
  }
  expect(reached).toEqual([]);
});

it("페이지 안에서 낸 어떤 연결도 내부 주소에 닿지 않는다", async () => {
  await scanPageInOwnBrowser(`${base}/embeds`, "ko-KR");
  expect(reached).toEqual([]);
});

it("브라우저 실행까지 더해 시간을 넘기면 멈추고, 늦게 뜬 브라우저도 닫는다", async () => {
  const started = Date.now();
  await expect(scanPageInOwnBrowser(`${base}/?n=3`, "ko-KR", 50)).rejects.toThrow("시간 초과");
  expect(Date.now() - started).toBeLessThan(8_000);
  expect(await scan(3)).toBe(3);
});

it("오류 응답을 돌려준 페이지는 화면이 있어도 검사하지 않는다", async () => {
  for (const status of [403, 404, 500]) {
    await expect(scanPageInOwnBrowser(`${base}/?n=1&status=${status}`, "ko-KR")).rejects.toThrow(`HTTP ${status}`);
  }
});
