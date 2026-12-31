import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolvePublicHost, startGuardProxy, type GuardProxy } from "../src/lib/scan/guardProxy";

let target: http.Server;
let port: number;
let proxy: GuardProxy;
const lookups: string[] = [];
const seen: http.IncomingHttpHeaders[] = [];

beforeAll(async () => {
  target = http.createServer((req, res) => {
    seen.push(req.headers);
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      res.setHeader("x-path", req.url ?? "");
      res.end(`${req.method}:${body}`);
    });
  });
  await new Promise<void>((done) => target.listen(0, "127.0.0.1", done));
  port = (target.address() as AddressInfo).port;
  // site.example만 이 기계의 서버로 풀고, 나머지는 실제 확인을 거친다
  proxy = await startGuardProxy(async (host) => {
    lookups.push(host);
    return host === "site.example" ? [{ address: "127.0.0.1", family: 4 }] : resolvePublicHost(host);
  });
});
afterAll(() => {
  proxy.close();
  target.close();
});

const viaProxy = (url: string, method = "GET", body?: string) =>
  new Promise<{ status?: number; path?: string; text: string }>((done, fail) => {
    const { hostname, port: proxyPort } = new URL(proxy.url);
    const req = http.request(
      { host: hostname, port: proxyPort, method, path: url, headers: { host: new URL(url).host, "proxy-connection": "keep-alive" }, agent: false },
      (res) => {
        let text = "";
        res.on("data", (d) => (text += d)).on("end", () => done({ status: res.statusCode, path: String(res.headers["x-path"]), text }));
      },
    );
    req.on("error", fail);
    req.end(body);
  });

/** CONNECT로 뚫은 길에 요청 한 줄을 보내고 받은 것을 모은다. 끊기면 그때까지 받은 것 */
const viaTunnel = (authority: string) =>
  new Promise<string>((done) => {
    const socket = net.connect(Number(new URL(proxy.url).port), "127.0.0.1", () => socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`));
    let got = "";
    socket.on("data", (d) => {
      if (!got) socket.write("GET /tunnel HTTP/1.1\r\nHost: site.example\r\nConnection: close\r\n\r\n");
      got += d;
    });
    socket.on("error", () => undefined);
    socket.on("close", () => done(got));
  });

describe("검사용 프록시", () => {
  it("공개 주소의 http 요청을 그대로 나르고, 프록시용 머리글은 넘기지 않는다", async () => {
    expect(await viaProxy(`http://site.example:${port}/a?b=1`, "POST", "본문")).toEqual({ status: 200, path: "/a?b=1", text: "POST:본문" });
    expect(seen.at(-1)).toMatchObject({ host: `site.example:${port}` });
    expect(seen.at(-1)).not.toHaveProperty("proxy-connection");
  });

  it("CONNECT로 길을 뚫는다", async () => {
    const got = await viaTunnel(`site.example:${port}`);
    expect(got).toContain("200 Connection Established");
    expect(got).toContain("x-path: /tunnel");
  });

  it.each(["127.0.0.1", "localhost", "[::1]", "[::ffff:127.0.0.1]", "10.0.0.1", "169.254.169.254", "0.0.0.0", "printer.local"])(
    "공개 인터넷이 아닌 %s 는 응답 없이 끊는다",
    async (host) => {
      const before = seen.length;
      await expect(viaProxy(`http://${host}:${port}/`)).rejects.toThrow();
      expect(await viaTunnel(`${host}:${port}`)).toBe("");
      expect(seen.length).toBe(before);
    },
  );

  it("같은 이름은 한 번만 푼다 — 확인한 주소가 검사 도중에 바뀌지 않는다", () => {
    expect(lookups.filter((h) => h === "site.example")).toHaveLength(1);
  });

  it("닫으면 열린 연결도 끊긴다", async () => {
    const p = await startGuardProxy(async () => [{ address: "127.0.0.1", family: 4 }]);
    const socket = net.connect(Number(new URL(p.url).port), "127.0.0.1");
    await new Promise((done) => socket.once("connect", done));
    const closed = new Promise((done) => socket.once("close", done));
    socket.on("error", () => undefined);
    p.close();
    await closed;
  });
});
