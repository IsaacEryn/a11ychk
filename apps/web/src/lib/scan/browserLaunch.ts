import "server-only";
import { readdir, readFile, rm, stat, statfs } from "node:fs/promises";
import path from "node:path";
import { BROWSER_LAUNCH_FAILED } from "@/lib/scanError";

/**
 * 서버리스 크로미엄 실행의 복구와 기록.
 *
 * 함수 인스턴스는 요청 사이에 살아남고 /tmp(500MB)도 그대로 남는다. @sparticuz/chromium은 거기에 브라우저를
 * 한 번 풀어 두고 파일이 있으면 그대로 다시 쓴다. 그래서 인스턴스 상태가 한 번 나빠지면 그 인스턴스가 사라질
 * 때까지 모든 검사가 실패한다(2026-12-24, 재배포할 때까지 한 시간 넘게). 여기서는 실행에 실패하면 상태를
 * 적어 두고, 크로미엄이 남긴 것을 비운 뒤 한 번 더 띄운다.
 */

/** 브라우저를 두 번 띄워 보고도 실패했다 — 대상 사이트와는 상관없는 실패 */
export class BrowserLaunchError extends Error {
  constructor(detail: string) {
    super(`${BROWSER_LAUNCH_FAILED}: ${detail}`);
    this.name = "BrowserLaunchError";
  }
}

const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Playwright가 브라우저 기록에 끼워 넣는 진행 줄 — 원인을 찾는 데 쓸모가 없다 */
const LOG_NOISE =
  /^(?:Browser logs:|Call log:|<(?:launching|launched|gracefully close|kill|will force kill)|exception while trying to kill|(?:starting|finished) temporary directories cleanup)/;

/**
 * Playwright 오류를 원인이 남게 줄인다.
 *
 * 브라우저가 죽으면 메시지 앞에 실행 인자 전체(수천 자)가 붙고, 정작 브라우저가 남긴 말과 종료 코드는 그 뒤에 온다.
 * 앞에서 자르면 원인이 통째로 사라진다. 실행 인자와 진행 줄을 걷어 내고, 그래도 길면 오래된 줄부터 버린다
 * (죽은 까닭은 대개 마지막 줄에 있다).
 */
export function condenseBrowserError(message: string, max: number): string {
  if (!message.includes("<launching>")) return truncate(message, max);
  const lines = message
    .split("\n")
    .map((l) => l.replace(/^\s*(?:- )?(?:\[pid=\d+\])?\s*/, "").trim())
    .filter((l) => l && !LOG_NOISE.test(l));
  const [headline = "", ...rest] = [...new Set(lines)];
  const isExit = (l: string) => l.startsWith("<process did exit");
  const fixed = [headline, ...rest.filter(isExit)];
  const output = rest.filter((l) => !isExit(l));
  while (output.length > 1 && [...fixed, ...output].join(" | ").length > max) output.shift();
  return truncate([...fixed, ...output].join(" | "), max);
}

export interface LaunchSteps<B> {
  launch: () => Promise<B>;
  /** 크로미엄이 남긴 것을 비운다 */
  reset: () => Promise<void>;
  /** 비우기 전의 인스턴스 상태 — 무엇이 모자랐는지는 이때만 알 수 있다 */
  describe: () => Promise<string>;
  report: (message: string) => Promise<void>;
}

const REPORT_MAX = 900;

/** 띄우고, 실패하면 상태를 적어 두고 비운 뒤 한 번 더 띄운다. 둘 다 실패하면 BrowserLaunchError. */
export async function launchWithRecovery<B>(steps: LaunchSteps<B>): Promise<B> {
  try {
    return await steps.launch();
  } catch (first) {
    const state = await steps.describe().catch(() => "상태를 읽지 못함");
    await steps.reset().catch(() => undefined);
    const cause = condenseBrowserError((first as Error).message, REPORT_MAX);
    const report = (outcome: string) => steps.report(`${outcome} · ${state} · ${cause}`).catch(() => undefined);
    let browser: B;
    try {
      browser = await steps.launch();
    } catch (second) {
      const again = condenseBrowserError((second as Error).message, REPORT_MAX);
      await report(`브라우저 실행 실패, 비우고 다시 띄워도 실패(${again})`);
      throw new BrowserLaunchError(again);
    }
    await report("브라우저 실행 실패, 비우고 다시 띄워 복구함");
    return browser;
  }
}

/** @sparticuz/chromium이 /tmp에 풀어 두는 것 */
const UNPACKED = new Set([
  "chromium",
  "al2023",
  "fonts",
  "libEGL.so",
  "libGLESv2.so",
  "libvk_swiftshader.so",
  "libvulkan.so.1",
  "vk_swiftshader_icd.json",
]);
/** 비정상 종료한 브라우저가 남기는 프로필·공유 메모리·코어 덤프 */
const LEFTOVER = /^(?:playwright_chromiumdev_profile-|playwright-artifacts-|\.org\.chromium\.|core(?:\.|$))/;

/** 크로미엄이 만든 것만 지운다. 하나를 못 지워도 나머지는 지운다. */
export async function clearChromiumTmp(dir: string): Promise<void> {
  const names = await readdir(dir).catch(() => [] as string[]);
  await Promise.all(
    names
      .filter((n) => UNPACKED.has(n) || LEFTOVER.test(n))
      .map((n) => rm(path.join(dir, n), { recursive: true, force: true }).catch(() => undefined)),
  );
}

/** 살아 있는 chromium 프로세스 — /proc이 없는 곳(맥)에서는 빈 목록 */
async function chromiumPids(): Promise<number[]> {
  const pids = (await readdir("/proc").catch(() => [] as string[])).filter((n) => /^\d+$/.test(n));
  const found = await Promise.all(
    pids.map(async (pid) => ((await readFile(`/proc/${pid}/comm`, "utf8").catch(() => "")).trim() === "chromium" ? Number(pid) : 0)),
  );
  return found.filter(Boolean);
}

/** 주인 없는 크로미엄을 끝낸다 — 이 인스턴스가 쓰는 브라우저가 하나도 없을 때만 부른다 */
export async function killOrphanChromium(): Promise<void> {
  for (const pid of await chromiumPids()) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // 그 사이 끝난 프로세스
    }
  }
}

const MB = 1024 * 1024;

/** 인스턴스 상태 한 줄 — 공간·브라우저 파일·남은 프로필·프로세스·열린 파일 */
export async function describeTmp(dir: string): Promise<string> {
  const [fs, names, binary, pids, fds] = await Promise.all([
    statfs(dir).catch(() => null),
    readdir(dir).catch(() => [] as string[]),
    stat(path.join(dir, "chromium")).catch(() => null),
    chromiumPids(),
    readdir("/proc/self/fd").catch(() => [] as string[]),
  ]);
  return [
    fs ? `tmp 여유 ${Math.round((fs.bavail * fs.bsize) / MB)}/${Math.round((fs.blocks * fs.bsize) / MB)}MB` : "tmp 여유 모름",
    binary ? `chromium ${Math.round(binary.size / MB)}MB` : "chromium 없음",
    `남은 임시 항목 ${names.filter((n) => LEFTOVER.test(n)).length}개`,
    `크로미엄 프로세스 ${pids.length}개`,
    `열린 파일 ${fds.length}개`,
  ].join(", ");
}

/**
 * 실행을 하나씩 차례로 돌리는 잠금. 한 인스턴스가 요청 여럿을 동시에 받으므로(Fluid compute), 한쪽이 브라우저를
 * 푸는 중에 다른 쪽이 덜 풀린 파일을 실행하거나 비우는 중에 띄우는 일을 막는다.
 */
export function createLaunchLock(): <T>(job: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return (job) => {
    const run = tail.then(job, job);
    tail = run.catch(() => undefined);
    return run;
  };
}

/** 한 페이지도 검사하지 못한 검사의 사유. 검사 API가 그대로 내보내므로 엔진 오류 원문은 넣지 않는다. */
export function allPagesFailedMessage(errors: Error[]): string {
  if (errors.length > 0 && errors.every((e) => e.name === "BrowserLaunchError")) {
    return `${BROWSER_LAUNCH_FAILED}. 대상 사이트의 문제가 아닙니다. 잠시 후 다시 검사해 주세요.`;
  }
  // 모두 같은 오류 응답이면 그 사유가 가장 쓸모 있다
  const first = errors[0];
  if (first?.name === "HttpStatusError" && errors.every((e) => e.message === first.message)) return first.message;
  return "모든 페이지 검사에 실패했습니다. 일시적인 자원 부족일 수 있으니 잠시 후 다시 검사해 주세요. 계속 실패하면 '봇 차단 검증' 메뉴로 사이트의 봇 차단 여부를 진단하고, 차단된 사이트는 크롬 확장으로 검사하세요.";
}
