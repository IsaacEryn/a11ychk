/**
 * `score` 명령의 인자 해석과 대상 수집 — 실행 모듈(scoreCli.ts)은 불러오는 순간 검사를
 * 시작하므로, 시험할 수 있는 순수한 부분을 여기 따로 둔다.
 */
import { statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LocalPathError, collectHtmlFiles, isHtmlFile } from "./localFiles";
import { langFromArgv, pick } from "./messages";
import { planTargets, uniqueUrls } from "./targets";

type Lang = "ko" | "en";

export type ScoreArgs =
  | { kind: "run"; targets: string[]; lang: Lang; format: "json" | "text" }
  | { kind: "help" }
  | { kind: "error"; message: string };

/** 사용법 — 한국어가 기본이고 --lang en이면 영어로 낸다 */
export function scoreUsage(lang: Lang): string {
  return lang === "en"
    ? [
        "Usage: npx -y @a11ychk/mcp score <folder|file|URL>... [--text] [--lang ko|en]",
        "",
        "  A folder is scanned as one site (every HTML file inside it). Run unrelated outputs separately.",
        "  Output is JSON on stdout by default; --text prints a human-readable summary.",
        "  Progress and errors go to stderr. --lang en makes the text, labels and messages English (default: ko).",
        "  Exit codes: 0 every given target was scored, 1 some targets could not be scored (figures for the rest are still printed), 2 invalid arguments.",
      ].join("\n")
    : [
        "사용법: npx -y @a11ychk/mcp score <폴더|파일|URL>... [--text] [--lang ko|en]",
        "",
        "  폴더는 그 안의 HTML 파일을 모아 한 사이트로 검사합니다. 서로 다른 결과물은 따로 실행하세요.",
        "  기본 출력은 JSON(표준 출력)이고, --text는 사람이 읽는 요약을 냅니다.",
        "  진행 상황과 오류는 표준 오류로 냅니다.",
        "  종료 코드: 0 준 대상을 모두 잼, 1 재지 못한 대상이 있음(일부만 잰 수치는 출력함), 2 인자가 잘못됨.",
      ].join("\n");
}

export const SCORE_USAGE = scoreUsage("ko");

export function parseScoreArgs(argv: string[]): ScoreArgs {
  // 오류 문구는 --lang이 인자 어디에 있든 요청한 언어로 낸다
  const L = (ko: string, en: string) => pick(langFromArgv(argv), ko, en);
  const targets: string[] = [];
  let lang: Lang = "ko";
  let format: "json" | "text" = "json";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") return { kind: "help" };
    if (arg === "--text") {
      format = "text";
    } else if (arg === "--lang") {
      const value = argv[++i];
      if (value !== "ko" && value !== "en") {
        return { kind: "error", message: L("--lang에는 ko 또는 en을 주세요.", "--lang takes ko or en.") };
      }
      lang = value;
    } else if (arg.startsWith("-")) {
      return { kind: "error", message: L(`알 수 없는 옵션입니다: ${arg}`, `Unknown option: ${arg}`) };
    } else {
      targets.push(arg);
    }
  }

  if (targets.length === 0) {
    return {
      kind: "error",
      message: L("검사할 폴더·파일·URL을 하나 이상 주세요.", "Give at least one folder, file or URL to scan."),
    };
  }
  return { kind: "run", targets, lang, format };
}

const WEB_URL = /^https?:\/\//i;

/** 로컬 대상(경로 또는 file:// 주소)을 절대 경로로 바꾼다 */
function localPath(target: string, lang: Lang): string {
  if (!target.startsWith("file:")) return path.resolve(target);
  try {
    return fileURLToPath(target);
  } catch {
    throw new LocalPathError(pick(lang, `file:// 주소를 경로로 읽지 못했습니다: ${target}`, `Could not read the file:// address as a path: ${target}`));
  }
}

/**
 * 대상(폴더·파일·URL)을 검사할 주소 목록으로 바꾼다. 준 순서를 지키고, 폴더 안은 이름순이다.
 * 겹치는 주소는 한 번만 넣는다(파일과 그 파일이 든 폴더를 함께 준 경우).
 * @throws LocalPathError 없는 경로, HTML이 없는 폴더, HTML이 아닌 파일일 때 — 브라우저를 띄우기 전에 걸러 낸다
 */
export function resolveTargets(targets: string[], max: number, lang: Lang = "ko"): { urls: string[]; truncated: boolean } {
  const urls: string[] = [];
  let incomplete = false;
  for (const target of targets) {
    if (uniqueUrls(urls).length > max) break;
    if (WEB_URL.test(target)) {
      urls.push(target);
      continue;
    }
    const resolved = localPath(target, lang);
    let stat;
    try {
      stat = statSync(resolved);
    } catch {
      throw new LocalPathError(pick(lang, `경로가 존재하지 않습니다: ${resolved}`, `Path does not exist: ${resolved}`));
    }
    if (stat.isDirectory()) {
      // 상한보다 하나 더 모아 잘렸는지 알아낸다
      const found = collectHtmlFiles(resolved, max + 1, lang);
      urls.push(...found.urls);
      incomplete ||= found.incomplete;
    } else if (!isHtmlFile(resolved)) {
      throw new LocalPathError(
        pick(
          lang,
          `HTML 파일이 아닙니다: ${resolved} — .html·.htm 파일이나 폴더를 주세요.`,
          `Not an HTML file: ${resolved} — give a .html/.htm file or a folder.`,
        ),
      );
    } else {
      urls.push(pathToFileURL(resolved).href);
    }
  }
  const plan = planTargets(urls, max);
  return { urls: plan.targets, truncated: plan.truncated || incomplete };
}

/**
 * 명령의 종료 코드 — 0은 준 대상을 모두 쟀을 때뿐이다.
 * 일부만 잰 수치는 온전한 결과물의 수치가 아니므로, 수치를 냈어도 성공으로 치지 않는다.
 */
export function scoreExitCode(result: { scannedPages: number; failedUrls: readonly unknown[] }): 0 | 1 {
  return result.scannedPages > 0 && result.failedUrls.length === 0 ? 0 : 1;
}
