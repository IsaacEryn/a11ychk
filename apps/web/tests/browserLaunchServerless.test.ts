import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { launch, logAppError } = vi.hoisted(() => ({ launch: vi.fn(), logAppError: vi.fn(async () => undefined) }));
vi.mock("playwright-core", () => ({ chromium: { launch } }));
vi.mock("@sparticuz/chromium", () => ({ default: { args: ["--no-sandbox"], executablePath: async () => "/tmp/chromium" } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/logs", () => ({ logAppError }));

import { launchBrowser } from "../src/lib/scan/browser";

const fakeBrowser = () => new EventEmitter();
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "serverless-chromium-"));
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("TMPDIR", dir);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("a11ychk.chromium")];
  launch.mockReset();
  logAppError.mockClear();
  writeFileSync(path.join(dir, "chromium"), "깨진 파일");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe("launchBrowser — 서버리스", () => {
  it("못 뜨면 풀어 둔 브라우저를 지우고 다시 띄우며, 원인을 오류 로그에 남긴다", async () => {
    const browser = fakeBrowser();
    launch.mockRejectedValueOnce(new Error("browserType.launch: spawn ENOEXEC")).mockResolvedValueOnce(browser);
    await expect(launchBrowser()).resolves.toBe(browser);
    expect(existsSync(path.join(dir, "chromium"))).toBe(false);
    expect(logAppError).toHaveBeenCalledWith({}, expect.stringContaining("spawn ENOEXEC"), { path: "scan.launch" });
  });

  it("다른 검사가 브라우저를 쓰는 중이면 파일을 지우지 않는다. 그 브라우저가 끝나면 다시 지울 수 있다", async () => {
    const inUse = fakeBrowser();
    launch.mockResolvedValueOnce(inUse);
    await launchBrowser();

    launch.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(fakeBrowser());
    const second = (await launchBrowser()) as unknown as EventEmitter;
    expect(existsSync(path.join(dir, "chromium"))).toBe(true);

    inUse.emit("disconnected");
    second.emit("disconnected");
    launch.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(fakeBrowser());
    await launchBrowser();
    expect(existsSync(path.join(dir, "chromium"))).toBe(false);
  });

  it("프록시 인자는 다시 띄울 때도 그대로 넘긴다", async () => {
    launch.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(fakeBrowser());
    await launchBrowser("http://127.0.0.1:4321");
    expect(launch).toHaveBeenCalledTimes(2);
    for (const [options] of launch.mock.calls) {
      expect(options.args).toEqual(expect.arrayContaining(["--proxy-server=http://127.0.0.1:4321", "--proxy-bypass-list=<-loopback>"]));
    }
  });

  it("서버의 비밀값은 브라우저에 넘기지 않는다", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "secret");
    vi.stubEnv("LD_LIBRARY_PATH", "/tmp/al2023/lib");
    launch.mockResolvedValueOnce(fakeBrowser());
    await launchBrowser();
    const { env } = launch.mock.calls[0]![0];
    expect(env).toMatchObject({ LD_LIBRARY_PATH: "/tmp/al2023/lib", TMPDIR: dir });
    expect(Object.keys(env).filter((k) => /KEY|SECRET|TOKEN|SUPABASE/i.test(k))).toEqual([]);
  });
});
