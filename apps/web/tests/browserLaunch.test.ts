import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BrowserLaunchError,
  allPagesFailedMessage,
  clearChromiumTmp,
  condenseBrowserError,
  createLaunchLock,
  describeTmp,
  launchWithRecovery,
} from "../src/lib/scan/browserLaunch";
import { classifyScanError } from "../src/lib/scanError";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "browser-launch-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const LIB_ERROR = "error while loading shared libraries: libnss3.so";

/** 시작하자마자 죽는 가짜 브라우저를 실제 Playwright로 띄워 얻은 오류 — 메시지 모양이 바뀌면 이 시험이 알려 준다 */
async function realLaunchError(stderrLines: string[]): Promise<Error> {
  const exe = path.join(dir, "dies.sh");
  writeFileSync(exe, `#!/bin/sh\n${stderrLines.map((l) => `echo "${l}" >&2`).join("\n")}\nexit 127\n`, { mode: 0o755 });
  try {
    await chromium.launch({ executablePath: exe, headless: true });
  } catch (e) {
    return e as Error;
  }
  throw new Error("가짜 브라우저가 떴다");
}

describe("condenseBrowserError — 500자만 저장해도 원인이 남는다", () => {
  it("실행 인자를 걷어 내고 브라우저가 남긴 말과 종료 코드를 남긴다", async () => {
    const { message } = await realLaunchError([LIB_ERROR]);
    expect(message.slice(0, 500)).not.toContain(LIB_ERROR); // 고치기 전: 앞 500자에는 원인이 없었다
    const out = condenseBrowserError(message, 500);
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out).toContain("has been closed");
    expect(out).toContain(LIB_ERROR);
    expect(out).toContain("exitCode=127");
    expect(out).not.toContain("--disable");
  });

  it("브라우저가 남긴 말이 길면 앞을 버리고 마지막 줄을 남긴다", async () => {
    const noise = Array.from({ length: 40 }, (_, i) => `noise line number ${i} from dbus`);
    const { message } = await realLaunchError([...noise, "FATAL: no space left on device"]);
    const out = condenseBrowserError(message, 500);
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out).toContain("FATAL: no space left on device");
    expect(out).not.toContain("noise line number 0 ");
  });

  it("브라우저 실행 기록이 없는 오류는 길이만 자른다", () => {
    expect(condenseBrowserError("페이지 검사 시간 초과 (55초)", 500)).toBe("페이지 검사 시간 초과 (55초)");
    expect(condenseBrowserError("a".repeat(600), 500)).toBe(`${"a".repeat(499)}…`);
  });
});

describe("launchWithRecovery", () => {
  const steps = (launch: () => Promise<string>) => ({
    launch: vi.fn(launch),
    reset: vi.fn(async () => undefined),
    describe: vi.fn(async () => "tmp 여유 3/512MB"),
    report: vi.fn(async (_message: string) => undefined),
  });

  it("바로 뜨면 임시 폴더를 건드리지 않는다", async () => {
    const s = steps(async () => "browser");
    await expect(launchWithRecovery(s)).resolves.toBe("browser");
    expect(s.launch).toHaveBeenCalledTimes(1);
    expect(s.reset).not.toHaveBeenCalled();
    expect(s.report).not.toHaveBeenCalled();
  });

  it("실패하면 상태를 적어 두고 비운 뒤 한 번 더 띄운다", async () => {
    const order: string[] = [];
    let n = 0;
    const s = steps(async () => {
      order.push("launch");
      if (++n === 1) throw new Error("spawn ENOEXEC");
      return "browser";
    });
    s.describe.mockImplementation(async () => (order.push("describe"), "tmp 여유 3/512MB"));
    s.reset.mockImplementation(async () => void order.push("reset"));
    await expect(launchWithRecovery(s)).resolves.toBe("browser");
    expect(order).toEqual(["launch", "describe", "reset", "launch"]); // 비우고 나서 재면 원인이 사라진다
    const [message] = s.report.mock.calls[0]!;
    expect(message).toContain("spawn ENOEXEC");
    expect(message).toContain("tmp 여유 3/512MB");
  });

  it("두 번째도 실패하면 기록하고 BrowserLaunchError를 던진다", async () => {
    const s = steps(async () => {
      throw new Error("spawn ENOMEM");
    });
    await expect(launchWithRecovery(s)).rejects.toBeInstanceOf(BrowserLaunchError);
    expect(s.launch).toHaveBeenCalledTimes(2);
    expect(s.report).toHaveBeenCalledTimes(1);
  });

  it("상태 읽기·비우기·기록이 실패해도 다시 띄우기를 막지 않는다", async () => {
    let n = 0;
    const s = steps(async () => {
      if (++n === 1) throw new Error("x");
      return "browser";
    });
    const boom = async () => {
      throw new Error("boom");
    };
    s.describe.mockImplementation(boom);
    s.reset.mockImplementation(boom);
    s.report.mockImplementation(boom);
    await expect(launchWithRecovery(s)).resolves.toBe("browser");
  });
});

describe("clearChromiumTmp — 크로미엄이 만든 것만 지운다", () => {
  const LEFTOVERS = ["playwright_chromiumdev_profile-Ab1", "playwright-artifacts-Cd2", ".org.chromium.Chromium.Ef3", "al2023", "fonts"];
  const FILES = ["chromium", "libGLESv2.so", "libEGL.so", "core.chromium.123"];
  const KEEP = ["next-cache", "chromium-notes.txt", "score.json", "playwright.log"];

  it("풀어 둔 브라우저와 남은 프로필을 지우고 나머지는 둔다", async () => {
    for (const d of [...LEFTOVERS, "next-cache"]) {
      mkdirSync(path.join(dir, d));
      writeFileSync(path.join(dir, d, "x"), "x");
    }
    for (const f of [...FILES, ...KEEP.slice(1)]) writeFileSync(path.join(dir, f), "x");
    await clearChromiumTmp(dir);
    for (const name of [...LEFTOVERS, ...FILES]) expect(existsSync(path.join(dir, name)), name).toBe(false);
    for (const name of KEEP) expect(existsSync(path.join(dir, name)), name).toBe(true);
  });

  it("폴더가 없어도 던지지 않는다", async () => {
    await expect(clearChromiumTmp(path.join(dir, "none"))).resolves.toBeUndefined();
  });
});

describe("describeTmp", () => {
  it("남은 공간, 브라우저 파일 크기, 남은 프로필 수를 한 줄로 적는다", async () => {
    writeFileSync(path.join(dir, "chromium"), Buffer.alloc(2 * 1024 * 1024));
    mkdirSync(path.join(dir, "playwright_chromiumdev_profile-a"));
    mkdirSync(path.join(dir, "playwright_chromiumdev_profile-b"));
    const out = await describeTmp(dir);
    expect(out).toMatch(/tmp 여유 \d+\/\d+MB/);
    expect(out).toContain("chromium 2MB");
    expect(out).toContain("남은 임시 항목 2개");
    expect(out).not.toContain("\n");
  });
});

describe("createLaunchLock — 같은 인스턴스의 실행은 하나씩", () => {
  it("앞 실행이 끝난 뒤에 다음을 시작하고, 앞이 실패해도 막히지 않는다", async () => {
    const lock = createLaunchLock();
    const log: string[] = [];
    const job = (name: string, fail = false) =>
      lock(async () => {
        log.push(`${name} 시작`);
        await new Promise((r) => setTimeout(r, 5));
        log.push(`${name} 끝`);
        if (fail) throw new Error(name);
        return name;
      });
    const settled = await Promise.allSettled([job("a", true), job("b"), job("c")]);
    expect(settled.map((s) => s.status)).toEqual(["rejected", "fulfilled", "fulfilled"]);
    expect(log).toEqual(["a 시작", "a 끝", "b 시작", "b 끝", "c 시작", "c 끝"]);
  });
});

describe("모든 페이지가 실패한 검사의 사유", () => {
  const launch = () => new BrowserLaunchError("spawn ENOEXEC");

  it("모두 브라우저 실행 실패면 사이트 문제가 아니라고 적고, 화면에서는 일시적 오류로 분류한다", () => {
    const message = allPagesFailedMessage([launch(), launch()]);
    expect(message).toContain("대상 사이트의 문제가 아닙니다");
    expect(message).not.toContain("ENOEXEC"); // 검사 API가 이 문장을 그대로 내보낸다
    expect(classifyScanError(message)).toBe("temporary");
  });

  it("다른 실패가 섞였거나 사유가 없으면 예전 안내 그대로다", () => {
    for (const errors of [[launch(), new Error("net::ERR_ABORTED")], []]) {
      expect(allPagesFailedMessage(errors)).toMatch(/^모든 페이지 검사에 실패했습니다\./);
    }
  });

  it("실행 시간 초과도 페이지가 느린 것으로 분류하지 않는다", () => {
    expect(classifyScanError(new BrowserLaunchError("browserType.launch: Timeout 30000ms exceeded.").message)).toBe("temporary");
  });
});
