import "server-only";
import http from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import { assertPublicHost } from "@a11ychk/core";

/**
 * 검사용 브라우저의 모든 연결이 지나는 프록시 — 연결하는 순간의 주소를 보고 공개 인터넷이 아니면 끊는다.
 *
 * 이름을 풀고, 확인하고, 바로 그 주소로 연결하는 일을 한곳에서 한다. 그래서 브라우저가 어떤 이유로 연결하든
 * 같은 검사를 받고, 확인한 주소와 실제로 연결한 주소가 달라지지 않는다.
 * https는 CONNECT로 받아 바이트만 나른다(인증서 확인은 브라우저가 그대로 한다).
 *
 * 막거나 연결하지 못하면 오류 응답을 만들지 않고 연결을 끊는다 — 응답을 주면 그 화면이 검사 대상이 된다.
 */

type Address = { address: string; family: 4 | 6 };
/** 호스트를 풀어 연결해도 되는 주소만 돌려준다. 하나라도 공개 대역이 아니면 던진다 */
export type ResolveHost = (hostname: string) => Promise<Address[]>;

export const resolvePublicHost: ResolveHost = (hostname) =>
  assertPublicHost(new URL(`http://${net.isIPv6(hostname) ? `[${hostname}]` : hostname}/`));

/** 연결할 상대에게 넘기지 않는 머리글 — 이 구간(브라우저와 프록시 사이)에만 뜻이 있다 */
const HOP_HEADERS = new Set(["proxy-connection", "proxy-authorization", "connection", "keep-alive", "te", "trailer", "upgrade"]);

const CONNECT_TIMEOUT_MS = 15_000;

/** 확인한 주소만 돌려주는 lookup — 연결할 때 이름을 다시 풀지 않는다 */
function pinned(addresses: Address[]): net.LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0]!.address, addresses[0]!.family);
  };
}

export interface GuardProxy {
  /** 브라우저의 --proxy-server에 넘길 주소 */
  url: string;
  close: () => void;
}

export async function startGuardProxy(resolveHost: ResolveHost = resolvePublicHost): Promise<GuardProxy> {
  const sockets = new Set<Duplex>();
  const track = <T extends Duplex>(socket: T): T => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    return socket;
  };

  // 같은 검사 안에서는 처음 확인한 주소를 계속 쓴다
  const known = new Map<string, Promise<Address[]>>();
  const resolve = (hostname: string) => {
    const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
    let found = known.get(host);
    if (!found) known.set(host, (found = resolveHost(host)));
    return found;
  };

  const server = http.createServer(async (req, res) => {
    const abort = () => req.socket.destroy();
    try {
      const target = new URL(req.url ?? "");
      if (target.protocol !== "http:") return abort();
      const addresses = await resolve(target.hostname);
      if (req.socket.destroyed) return;
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([name]) => !HOP_HEADERS.has(name)));
      const upstream = http.request({
        host: target.hostname.replace(/^\[|\]$/g, ""),
        port: target.port || 80,
        method: req.method,
        path: target.pathname + target.search,
        headers,
        lookup: pinned(addresses),
        agent: false,
        timeout: CONNECT_TIMEOUT_MS,
      });
      upstream.on("socket", track);
      upstream.on("timeout", () => upstream.destroy());
      upstream.on("error", abort);
      upstream.on("response", (answer) => {
        const forwarded = Object.entries(answer.headers).filter(([name]) => !HOP_HEADERS.has(name));
        res.writeHead(answer.statusCode ?? 502, Object.fromEntries(forwarded));
        answer.on("error", abort);
        answer.pipe(res);
      });
      res.on("close", () => upstream.destroy());
      req.pipe(upstream);
    } catch {
      abort();
    }
  });

  server.on("connection", track);
  server.on("connect", async (req: http.IncomingMessage, client: Duplex, head: Buffer) => {
    try {
      const target = new URL(`http://${req.url}`);
      const addresses = await resolve(target.hostname);
      if (client.destroyed) return;
      const upstream = track(
        net.connect({
          host: target.hostname.replace(/^\[|\]$/g, ""),
          port: Number(target.port || 80),
          lookup: pinned(addresses),
          timeout: CONNECT_TIMEOUT_MS,
        }),
      );
      upstream.once("timeout", () => upstream.destroy());
      upstream.once("connect", () => {
        upstream.setTimeout(0);
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length > 0) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.once("close", () => client.destroy());
      client.once("close", () => upstream.destroy());
    } catch {
      client.destroy();
    }
  });
  server.on("clientError", (_error, socket) => socket.destroy());

  await new Promise<void>((listening, failed) => {
    server.once("error", failed);
    server.listen(0, "127.0.0.1", listening);
  });
  // 브라우저가 비정상으로 끝나 close를 못 불러도 프로세스를 붙잡지 않게 한다
  server.unref();

  return {
    url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`,
    close: () => {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}
