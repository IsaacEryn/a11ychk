import "server-only";
import { tmpdir } from "node:os";
import type { Browser } from "playwright-core";
import { logAppError } from "@/lib/logs";
import { createAdminClient } from "@/lib/supabase/admin";
import { clearChromiumTmp, createLaunchLock, describeTmp, killOrphanChromium, launchWithRecovery } from "./browserLaunch";

/**
 * DNS rebinding 방어용 host-resolver 규칙 생성.
 * 대상 호스트를 검증된 공개 IP로 고정해, 브라우저가 자체 DNS를 재조회하며
 * 사설 IP로 rebinding되는 것을 최상위 문서 수준에서 차단한다.
 * (guardedFetch가 undici lookup으로 하는 IP 핀의 브라우저 등가물)
 */
export function buildHostResolverRule(hostname: string, vettedIp: string): string {
  // MAP <host> <ip> — 정확히 이 호스트만 검증 IP로 강제. localhost 등은 제외 유지.
  return `MAP ${hostname} ${vettedIp}`;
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
 * @param hostResolverRule --host-resolver-rules 값 (SSRF rebinding 방어용 IP 핀).
 */
export async function launchBrowser(hostResolverRule?: string): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  const resolverArg = hostResolverRule ? [`--host-resolver-rules=${hostResolverRule}`] : [];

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
            args: [...sparticuz.args, "--disable-gpu", "--js-flags=--max-old-space-size=512", ...resolverArg],
            executablePath: await sparticuz.executablePath(),
            headless: true,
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
    return chromium.launch({ executablePath: process.env.A11YCHK_CHROME_PATH, headless: true, args: resolverArg });
  }

  const playwright = await import("playwright");
  return playwright.chromium.launch({ headless: true, args: resolverArg });
}
