/**
 * `npx @a11ychk/mcp summarize [--group <이름>] <score 결과 파일|폴더>...` — `score` 명령이 낸 JSON 여러 개를
 * 묶음별로 모아 견줄 값을 내는 명령. 진입점(cli.ts)이 첫 인자가 summarize일 때 서버 대신 이 모듈을 불러온다.
 *
 * 검사를 하지 않고 파일만 읽으므로 브라우저가 필요 없다. 같은 결과물을 조건마다 여러 번 만들어 잰 뒤,
 * 조건별 실행 수와 위반이 난 실행 수, 수치의 중앙값과 범위를 한 표로 볼 때 쓴다.
 *
 * stdout에는 결과(JSON 또는 --text 표)만 낸다. 오류와 알림은 stderr다.
 */
import { buildSummary, renderSummaryText, summaryExitCode } from "./summary";
import { langFromArgv, pick } from "./messages";
import { collectScoreInputs, parseSummarizeArgs, summarizeUsage } from "./summarizeArgs";
import { VERSION } from "./version";

const err = (line: string) => process.stderr.write(`${line}\n`);

/** @returns 종료 코드 — 0 입력을 모두 읽었고 한 버전의 도구로 잰 결과임, 1 읽지 못한 입력이 있거나 도구 버전이 섞임, 2 인자가 잘못됨 */
function main(): number {
  const argv = process.argv.slice(3);
  const args = parseSummarizeArgs(argv);
  if (args.kind === "help") {
    process.stdout.write(`${summarizeUsage(langFromArgv(argv))}\n`);
    return 0;
  }
  if (args.kind === "error") {
    err(`${args.message}\n\n${summarizeUsage(langFromArgv(argv))}`);
    return 2;
  }
  const L = (ko: string, en: string) => pick(args.lang, ko, en);

  const unreadable: { path: string; reason: string }[] = [];
  let skippedFiles = 0;
  const groups = args.groups.map((g) => {
    const read = collectScoreInputs(g.paths, undefined, args.lang);
    unreadable.push(...read.unreadable);
    skippedFiles += read.skippedFiles;
    return { name: g.name ?? L("전체", "all"), runs: read.runs };
  });
  const summary = buildSummary({ groups, unreadable, skippedFiles, version: VERSION, lang: args.lang });

  for (const u of unreadable) err(`${L("읽지 못했습니다", "Could not read")}: ${u.path} — ${u.reason}`);
  // 읽은 결과가 하나도 없으면 낼 수치가 없다. 빈 표를 결과처럼 내지 않는다
  if (groups.every((g) => g.runs.length === 0)) {
    err(L("읽은 score 결과가 없어 요약을 내지 않았습니다.", "No score results could be read, so no summary was produced."));
    return 1;
  }

  process.stdout.write(args.format === "text" ? `${renderSummaryText(summary, args.lang)}\n` : `${JSON.stringify(summary, null, 2)}\n`);
  if (unreadable.length > 0) {
    err(
      L(
        `입력 ${unreadable.length}개를 읽지 못했습니다. 낸 수치는 나머지 입력만의 것입니다.`,
        `${unreadable.length} ${unreadable.length === 1 ? "input" : "inputs"} could not be read. The figures cover only the remaining inputs.`,
      ),
    );
  }
  if (!summary.comparable) {
    const versions = summary.measuredWith
      .map((t) => `@a11ychk/mcp ${t.version}·axe-core ${t.axeVersion} ${L(`${t.runs}회`, `${t.runs} ${t.runs === 1 ? "run" : "runs"}`)}`)
      .join(", ");
    err(L(`도구 버전이 섞여 있어 그대로 견줄 수 없습니다: ${versions}`, `The tool versions are mixed, so the runs cannot be compared as they are: ${versions}`));
  }
  return summaryExitCode(summary);
}

// process.exit()는 파이프에 쓰던 출력을 자를 수 있어 종료 코드만 정해 둔다(cli.ts와 같은 이유)
process.exitCode = main();
