import "server-only";
import { tmpdir } from "node:os";
import type { Browser } from "playwright-core";
import { logAppError } from "@/lib/logs";
import { createAdminClient } from "@/lib/supabase/admin";
import { clearChromiumTmp, createLaunchLock, describeTmp, killOrphanChromium, launchWithRecovery } from "./browserLaunch";

/**
 * 브라우저의 모든 연결을 검사용 프록시(guardProxy)로 보내는 실행 인자.
 * 프록시를 거치지 않는 길도 닫는다 — 크로미엄은 기본으로 루프백 주소를 프록시에서 빼므로 그 예외를 없애고,
 * 이름을 스스로 풀지 못하게 하고, 프록시를 탈 수 없는 WebRTC의 UDP를 끈다.
 */
export function guardProxyArgs(proxyUrl: string): string[] {
  return [
    `--proxy-server=${proxyUrl}`,
    "--proxy-bypass-list=<-loopback>",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  ];
}

/** 브라우저에 넘기는 환경변수 — 실행과 글꼴에 쓰는 것만. 지정하지 않으면 서버의 환경변수를 모두 물려받는다 */
const BROWSER_ENV = [
  "PATH", "HOME", "TMPDIR", "TMP", "TEMP", "LANG", "LC_ALL", "TZ", "LD_LIBRARY_PATH", "FONTCONFIG_PATH", "FONTCONFIG_FILE",
  // 윈도 개발 환경
  "SystemRoot", "LOCALAPPDATA", "USERPROFILE",
];
function browserEnv(): Record<string, string> {
  return Object.fromEntries(BROWSER_ENV.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])));
}

/** 서버리스에서 브라우저가 뜨기를 기다리는 시간 — 정상이면 몇 초다. Playwright 기본값(3분)은 검사 예산을 다 써 버린다. */
const LAUNCH_TIMEOUT_MS = 30_000;

/** 이 인스턴스가 띄운 브라우저와 실행 잠금. 라우트마다 번들이 달라 모듈이 여러 벌일 수 있어 globalThis에 둔다. */
interface InstanceState {
  live: Set<Browser>;
  lock: ReturnType<typeof createLaunchLock>;
}
const STATE_KEY = Symbol.for("a11ychk.chromium");
function instanceState(): InstanceState {
  const g = globalThis as { [STATE_KEY]?: InstanceState };
  return (g[STATE_KEY] ??= { live: new Set(), lock: createLaunchLock() });
}

/** 실행 실패의 흔적 — 함수 로그와 관리자 오류 로그(app_errors) 양쪽에 남긴다 */
async function reportLaunch(message: string): Promise<void> {
  console.error(`[scan.launch] ${message}`);
  await logAppError(createAdminClient(), message, { path: "scan.launch" });
}

/**
 * 환경별 헤드리스 크로미엄 실행.
 * - Vercel/Lambda: @sparticuz/chromium (서버리스용 경량 빌드)
 * - 로컬 (경로 지정): A11YCHK_CHROME_PATH
 * - 로컬 (기본): playwright 패키지의 chromium (npx playwright install chromium 필요)
 *
 * @param proxyUrl 검사용 프록시 주소. 사용자가 입력한 주소를 여는 브라우저에는 반드시 넘긴다
 *   (runScan.launchGuardedBrowser). 우리 보고서만 여는 PDF 출력은 넘기지 않는다.
 */
export async function launchBrowser(proxyUrl?: string): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  const guardArgs = proxyUrl ? guardProxyArgs(proxyUrl) : [];

  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const sparticuz = (await import("@sparticuz/chromium")).default;
    // 그래픽 스택(WebGL 등) 비활성화 — 접근성 검사에 불필요하고 메모리를 크게 절약.
    // Hobby 플랜의 2GB 한도 내에서 자원 고갈(ERR_INSUFFICIENT_RESOURCES)을 줄인다.
    sparticuz.setGraphicsMode = false;
    const { live, lock } = instanceState();
    return lock(async () => {
      const browser = await launchWithRecovery({
        launch: async () =>
          chromium.launch({
            args: [...sparticuz.args, "--disable-gpu", "--js-flags=--max-old-space-size=512", ...guardArgs],
            executablePath: await sparticuz.executablePath(),
            headless: true,
            env: browserEnv(),
            timeout: LAUNCH_TIMEOUT_MS,
          }),
        // 같은 인스턴스에서 다른 검사가 브라우저를 쓰는 중이면 그 파일을 지우지 않고 다시 띄우기만 한다
        reset: async () => {
          if (live.size > 0) return;
          await killOrphanChromium();
          await clearChromiumTmp(tmpdir());
        },
        describe: async () => `${await describeTmp(tmpdir())}, 쓰는 중인 브라우저 ${live.size}개`,
        report: reportLaunch,
      });
      live.add(browser);
      browser.once("disconnected", () => live.delete(browser));
      return browser;
    });
  }

  if (process.env.A11YCHK_CHROME_PATH) {
    return chromium.launch({ executablePath: process.env.A11YCHK_CHROME_PATH, headless: true, env: browserEnv(), args: guardArgs });
  }

  const playwright = await import("playwright");
  return playwright.chromium.launch({ headless: true, env: browserEnv(), args: guardArgs });
}
