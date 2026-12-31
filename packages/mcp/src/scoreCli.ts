/**
 * `npx @a11ychk/mcp score <폴더|파일|URL>...` — 검사 수치만 내는 명령. 진입점(cli.ts)이 첫 인자가
 * score일 때 서버 대신 이 모듈을 불러온다.
 *
 * MCP 도구(score_pages·score_dir)와 같은 함수(runScoreTool)를 쓰므로 수치가 같다. 도구는 AI 코딩
 * 도구 안에서 쓰고, 이 명령은 모델을 거치지 않고 같은 방식으로 여러 번 재야 할 때 쓴다. 도구와
 * 달리 클라이언트 타임아웃이 없어 한 번에 더 많은 페이지를 받는다.
 *
 * stdout에는 결과(JSON 또는 --text 요약)만 낸다. 진행 상황과 오류는 stderr다. 의존성이 stdout에
 * 쓰는 것을 막으려고 서버와 같이 silenceStdout을 첫 import로 둔다.
 */
import "./silenceStdout";

import { BrowserMissingError, closeActiveBrowser } from "./browser";
import { LocalPathError } from "./localFiles";
import { coreErrorText, langFromArgv, pick } from "./messages";
import { runScoreTool } from "./score";
import { parseScoreArgs, resolveTargets, scoreExitCode, scoreUsage } from "./scoreArgs";
import { VERSION } from "./version";

/** 한 번에 검사할 페이지 상한 — 실수로 큰 폴더를 주어도 끝이 나게 한다 */
const SCORE_CLI_MAX_URLS = 100;

const err = (line: string) => process.stderr.write(`${line}\n`);

/** @returns 종료 코드 — 0 준 대상을 모두 잼, 1 재지 못한 대상이 있음, 2 인자가 잘못됨 */
async function main(): Promise<number> {
  const argv = process.argv.slice(3);
  const args = parseScoreArgs(argv);
  if (args.kind === "help") {
    process.stdout.write(`${scoreUsage(langFromArgv(argv))}\n`);
    return 0;
  }
  if (args.kind === "error") {
    err(`${args.message}\n\n${scoreUsage(langFromArgv(argv))}`);
    return 2;
  }
  const L = (ko: string, en: string) => pick(args.lang, ko, en);

  let resolved;
  try {
    resolved = resolveTargets(args.targets, SCORE_CLI_MAX_URLS, args.lang);
  } catch (e) {
    if (!(e instanceof LocalPathError)) throw e;
    err(e.message);
    return 1;
  }
  if (resolved.truncated) {
    err(
      L(
        `대상이 ${SCORE_CLI_MAX_URLS}개를 넘어 앞 ${SCORE_CLI_MAX_URLS}개만 검사합니다.`,
        `There are more than ${SCORE_CLI_MAX_URLS} targets, so only the first ${SCORE_CLI_MAX_URLS} are scanned.`,
      ),
    );
  }

  try {
    const r = await runScoreTool(resolved.urls, {
      lang: args.lang,
      maxUrls: SCORE_CLI_MAX_URLS,
      version: VERSION,
      truncated: resolved.truncated,
      onProgress: (done, total, url) => err(`[${done}/${total}] ${url}`),
    });
    process.stdout.write(args.format === "text" ? `${r.text}\n` : `${JSON.stringify(r.structuredContent, null, 2)}\n`);
    // 재지 못한 대상이 있으면 수치를 냈어도 성공으로 끝내지 않는다 — 되풀이해 재는 스크립트가
    // 일부만 잰 수치를 온전한 것으로 읽지 않게 한다
    const failed = r.structuredContent.failedUrls.length;
    if (failed > 0) {
      err(
        L(
          `대상 ${failed}개를 재지 못했습니다. 낸 수치는 나머지 대상만의 것입니다.`,
          `${failed} ${failed === 1 ? "target" : "targets"} could not be scored. The figures cover only the remaining targets.`,
        ),
      );
    }
    return scoreExitCode(r.structuredContent);
  } catch (e) {
    err(
      e instanceof BrowserMissingError
        ? e.messageFor(args.lang)
        : `${L("검사 실행 실패", "Scan failed")}: ${coreErrorText((e as Error).message ?? String(e), args.lang)}`,
    );
    return 1;
  } finally {
    await closeActiveBrowser();
  }
}

// process.exit()는 파이프에 쓰던 출력을 자를 수 있어 종료 코드만 정해 둔다(cli.ts와 같은 이유)
process.exitCode = await main();
