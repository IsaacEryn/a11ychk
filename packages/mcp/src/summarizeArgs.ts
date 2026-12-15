/**
 * `summarize` 명령의 인자 해석과 입력 읽기 — 계산(summary.ts)과 나눠 두어 따로 시험한다.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { SKIP_DIRS } from "./localFiles";
import { isScoreResult, type ScoreLike } from "./summary";

type Lang = "ko" | "en";

export type SummarizeArgs =
  | { kind: "run"; groups: { name: string | null; paths: string[] }[]; lang: Lang; format: "json" | "text" }
  | { kind: "help" }
  | { kind: "error"; message: string };

export const SUMMARIZE_USAGE = [
  "사용법: npx -y @a11ychk/mcp summarize [--group <이름>] <score 결과 파일|폴더>... [--group <이름> ...] [--text] [--lang ko|en]",
  "",
  "  score 명령이 낸 JSON을 묶음별로 모아 실행 수, 위반이 난 실행 수, 수치의 중앙값과 범위를 냅니다.",
  "  --group 뒤의 경로는 다음 --group 전까지 그 묶음에 들어갑니다. --group을 주지 않으면 묶음 하나로 봅니다.",
  "  폴더는 그 안의 score 결과를 모두 모읍니다(다른 JSON은 건너뜁니다).",
  "  기본 출력은 JSON(표준 출력)이고, --text는 사람이 읽는 표를 냅니다. 오류는 표준 오류로 냅니다.",
  "  종료 코드: 0 입력을 모두 읽었고 한 버전의 도구로 잰 결과임, 1 읽지 못한 입력이 있거나 도구 버전이 섞임, 2 인자가 잘못됨.",
].join("\n");

export function parseSummarizeArgs(argv: string[]): SummarizeArgs {
  const groups: { name: string | null; paths: string[] }[] = [];
  let current: { name: string | null; paths: string[] } | null = null;
  let lang: Lang = "ko";
  let format: "json" | "text" = "json";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") return { kind: "help" };
    if (arg === "--text") {
      format = "text";
    } else if (arg === "--lang") {
      const value = argv[++i];
      if (value !== "ko" && value !== "en") return { kind: "error", message: "--lang에는 ko 또는 en을 주세요." };
      lang = value;
    } else if (arg === "--group") {
      const name = argv[++i];
      if (name === undefined || name.startsWith("-")) return { kind: "error", message: "--group 뒤에 묶음 이름을 주세요." };
      current = groups.find((g) => g.name === name) ?? null;
      if (!current) {
        current = { name, paths: [] };
        groups.push(current);
      }
    } else if (arg.startsWith("-")) {
      return { kind: "error", message: `알 수 없는 옵션입니다: ${arg}` };
    } else {
      if (!current) {
        current = { name: null, paths: [] };
        groups.push(current);
      }
      current.paths.push(arg);
    }
  }

  if (groups.length === 0) return { kind: "error", message: "score 결과 파일이나 폴더를 하나 이상 주세요." };
  const empty = groups.find((g) => g.paths.length === 0);
  if (empty) return { kind: "error", message: `묶음 「${empty.name}」에 경로가 없습니다.` };
  return { kind: "run", groups, lang, format };
}

/** 폴더 하나에서 살펴볼 항목 수의 상한 — 실수로 큰 폴더를 주어도 끝이 나게 한다 */
const MAX_DIR_ENTRIES = 20_000;
/** score 결과는 수십 KB다. 이보다 큰 JSON은 다른 자료로 보고 읽지 않는다 */
const MAX_JSON_BYTES = 5 * 1024 * 1024;

/**
 * 폴더 안의 .json 파일을 경로순으로 모은다 — 닷파일·의존성 폴더 제외, 심링크 미추적(localFiles와 같은 규칙).
 * 순회 상한에 걸려 다 보지 못했으면 truncated로 알린다.
 */
function collectJsonFiles(dir: string, maxEntries: number): { files: string[]; truncated: boolean } {
  const found: string[] = [];
  let visited = 0;
  const walk = (current: string): void => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    const usable = entries.filter((e) => !e.name.startsWith(".") && !e.isSymbolicLink());
    for (const entry of usable) {
      if (++visited > maxEntries) return;
      if (entry.isFile() && /\.json$/i.test(entry.name)) found.push(path.join(current, entry.name));
    }
    for (const entry of usable) {
      if (visited > maxEntries) return;
      if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) walk(path.join(current, entry.name));
    }
  };
  walk(dir);
  return { files: found, truncated: visited > maxEntries };
}

/** broken은 .json인데 JSON이 아닌 파일이다 — 다른 자료(other)와 달리 잘못 남은 score 출력일 수 있다 */
type ReadResult = { ok: true; score: ScoreLike } | { ok: false; kind: "broken" | "other"; reason: string };

function readScore(file: string, size: number): ReadResult {
  if (size > MAX_JSON_BYTES) return { ok: false, kind: "other", reason: "파일이 너무 큽니다(5MB 초과)" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { ok: false, kind: "broken", reason: "JSON으로 읽지 못했습니다" };
  }
  return isScoreResult(parsed) ? { ok: true, score: parsed } : { ok: false, kind: "other", reason: "score 명령의 결과가 아닙니다" };
}

export interface ScoreInputs {
  /** 읽은 score 결과 — 경로는 준 그대로(폴더는 그 아래 경로를 이어 붙여) 남긴다 */
  runs: { path: string; score: ScoreLike }[];
  unreadable: { path: string; reason: string }[];
  /** 폴더 안에서 score 결과가 아니어서 건너뛴 JSON 파일 수 */
  skippedFiles: number;
}

/**
 * 한 묶음의 경로들에서 score 결과를 읽는다. 준 순서를 지키고, 폴더 안은 경로순이다.
 * 같은 파일은 한 번만 넣는다(파일과 그 파일이 든 폴더를 함께 준 경우).
 * 직접 준 파일은 score 결과가 아니면 읽지 못한 입력으로 남기고, 폴더 안의 다른 JSON은 수만 센다.
 * 실행 폴더에는 보통 score 결과 옆에 다른 JSON이 함께 있기 때문이다.
 * 다만 JSON으로 읽지 못한 파일은 폴더 안에서도 읽지 못한 입력으로 남긴다. 결과물이 없어 score가
 * 아무것도 내지 못한 실행은 빈 파일을 남기는데, 조용히 건너뛰면 그 실행이 빠진 것을 알 수 없다.
 */
export function collectScoreInputs(paths: string[], maxDirEntries = MAX_DIR_ENTRIES): ScoreInputs {
  const runs: ScoreInputs["runs"] = [];
  const unreadable: ScoreInputs["unreadable"] = [];
  const seen = new Set<string>();
  let skippedFiles = 0;

  const add = (file: string, score: ScoreLike) => {
    const key = path.resolve(file);
    if (seen.has(key)) return;
    seen.add(key);
    runs.push({ path: file, score });
  };

  for (const given of paths) {
    let st;
    try {
      st = statSync(given);
    } catch {
      unreadable.push({ path: given, reason: "경로가 존재하지 않습니다" });
      continue;
    }
    if (!st.isDirectory()) {
      const r = readScore(given, st.size);
      if (r.ok) add(given, r.score);
      else unreadable.push({ path: given, reason: r.reason });
      continue;
    }
    let found = 0;
    const listing = collectJsonFiles(given, maxDirEntries);
    // 일부만 모은 것을 조용히 넘기면 나머지 실행이 횟수에서 빠진 것을 알 수 없다
    if (listing.truncated) unreadable.push({ path: given, reason: "폴더 안의 항목이 너무 많아 다 읽지 못했습니다" });
    for (const file of listing.files) {
      let size;
      try {
        size = statSync(file).size;
      } catch {
        skippedFiles += 1;
        continue;
      }
      const r = readScore(file, size);
      if (r.ok) {
        found += 1;
        add(file, r.score);
      } else if (r.kind === "broken") {
        unreadable.push({ path: file, reason: r.reason });
      } else {
        skippedFiles += 1;
      }
    }
    // 결과가 없는 폴더를 조용히 넘기면 그 실행이 횟수에서 빠진 것을 알 수 없다
    if (found === 0) unreadable.push({ path: given, reason: "폴더에 score 명령의 결과가 없습니다" });
  }
  return { runs, unreadable, skippedFiles };
}
