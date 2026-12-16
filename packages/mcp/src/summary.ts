/**
 * `summarize` 명령의 계산 — `score` 명령이 낸 JSON 여러 개를 묶음별로 모아 견줄 값을 낸다.
 *
 * 같은 결과물을 여러 번 만들어 재면 실행마다 수치가 갈린다. 한 번 잰 값끼리 견주면 우연을 차이로
 * 읽게 되므로, 묶음(조건)마다 실행 수와 위반이 난 실행 수, 수치의 중앙값과 범위를 함께 낸다.
 * 여기서는 검사를 하지 않는다. 판정과 수치는 `score`가 이미 낸 것을 읽기만 하고, 파일을 읽는 일은
 * summarizeArgs.ts가 맡는다.
 */
import { KWCAG_BY_KSNO, WCAG_BY_ID, pickLocale } from "@a11ychk/core";
import { scoreExitCode } from "./scoreArgs";

type Lang = "ko" | "en";

/** `score` 결과 가운데 요약이 읽는 필드 — 다른 버전이 낸 파일도 받으려고 ScoreResult보다 느슨하게 둔다 */
export interface ScoreLike {
  tool: { name: string; version: string; axeVersion: string };
  scannedPages: number;
  failedUrls: unknown[];
  truncated?: boolean;
  automatedComplianceRate: number | null;
  criteria: { failed: number; [key: string]: unknown } | null;
  kwcag: { ksNo: string; name: string; status: string; violationNodes: number }[];
  /** 성공기준별 판정 — 0.3.x까지의 score 결과에는 없다(영어 요약의 성공기준 수치를 낼 수 없다) */
  wcag?: { sc: string; outcome: string; violationNodes: number }[];
}

export function isScoreResult(value: unknown): value is ScoreLike {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  const tool = v.tool as Record<string, unknown> | null | undefined;
  return (
    typeof tool === "object" &&
    tool !== null &&
    tool.name === "@a11ychk/mcp" &&
    typeof tool.version === "string" &&
    typeof tool.axeVersion === "string" &&
    typeof v.scannedPages === "number" &&
    Array.isArray(v.failedUrls) &&
    Array.isArray(v.kwcag)
  );
}

export interface RunMetrics {
  /** 준 대상을 모두 잰 실행인지 — `score`가 종료 코드 0으로 끝난 조건과 같다. 아니면 아래 수치는 null이다 */
  measured: boolean;
  /** 대상이 한 번에 재는 수를 넘어 앞부분만 잰 실행 */
  truncated: boolean;
  scannedPages: number;
  automatedComplianceRate: number | null;
  /** 위반한 WCAG 성공기준 수 */
  criteriaFailed: number | null;
  /** 위반한 KWCAG 검사항목 수 */
  kwcagFailed: number | null;
  /** 검사항목별 위반 요소 수를 더한 값 — 한 요소가 여러 항목에 걸리면 항목마다 센다 */
  violationNodes: number | null;
  /** 자동으로 가리지 못해 사람이 확인해야 하는 검사항목 수 */
  kwcagReview: number | null;
  /** 위반한 검사항목의 번호, 번호순 */
  failedItems: string[];
  /** 성공기준별 위반 요소 수를 더한 값 — 한 요소가 여러 기준에 걸리면 기준마다 센다. score 결과에 wcag가 없으면 null */
  wcagViolationNodes: number | null;
  /** 자동으로 판정하지 않아 사람이 확인해야 하는 성공기준 수(확인 필요 + 자동 규칙 없음). wcag가 없으면 null */
  wcagReview: number | null;
  /** 위반한 성공기준의 번호, 번호순. wcag가 없으면 null */
  failedCriteria: string[] | null;
  hasViolation: boolean | null;
  /**
   * WCAG 2.2 성공기준을 하나라도 위반했는지 — 영어(WCAG 2.2 기준) 요약의 「위반이 난 실행」.
   * 폐기된 4.1.1만 걸린 마크업 오류·id 중복은 세지 않는다. 성공기준 수치가 없는 옛 score 결과는 hasViolation과 같다
   */
  hasWcagViolation: boolean | null;
}

const HANGUL = /[ㄱ-ㆎ가-힣]/;

/**
 * 영어 요약에 실을 검사항목 이름. score JSON은 기본 언어(ko)로 잰 것일 수 있어 이름이 한국어이므로,
 * 영어에서는 번호로 카탈로그의 영어 이름을 찾는다. 카탈로그에 없고 이름이 한국어면 번호만 적는다.
 * 한국어 요약은 score JSON의 이름을 그대로 쓴다.
 */
export function checkpointName(ksNo: string, name: string, lang: Lang): string {
  if (lang !== "en") return name;
  const fromCatalog = KWCAG_BY_KSNO.get(ksNo)?.name.en;
  if (fromCatalog && !HANGUL.test(fromCatalog)) return fromCatalog;
  return HANGUL.test(name) || name === "" ? `Checkpoint ${ksNo}` : name;
}

const ksKey = (ksNo: string) => ksNo.split(".").map((part) => Number(part) || 0);

function byKsNo(a: string, b: string): number {
  const ka = ksKey(a);
  const kb = ksKey(b);
  for (let i = 0; i < Math.max(ka.length, kb.length); i++) {
    const diff = (ka[i] ?? 0) - (kb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function runMetrics(score: ScoreLike): RunMetrics {
  const base = { truncated: score.truncated === true, scannedPages: score.scannedPages };
  // 일부만 잰 수치는 온전한 결과물의 수치가 아니므로 요약에 넣지 않는다
  if (scoreExitCode(score) !== 0) {
    return {
      ...base,
      measured: false,
      automatedComplianceRate: null,
      criteriaFailed: null,
      kwcagFailed: null,
      violationNodes: null,
      kwcagReview: null,
      failedItems: [],
      wcagViolationNodes: null,
      wcagReview: null,
      failedCriteria: null,
      hasViolation: null,
      hasWcagViolation: null,
    };
  }
  const failed = score.kwcag.filter((k) => k.status === "fail");
  const criteriaFailed = score.criteria?.failed ?? 0;
  return {
    ...base,
    measured: true,
    automatedComplianceRate: score.automatedComplianceRate,
    criteriaFailed,
    kwcagFailed: failed.length,
    violationNodes: score.kwcag.reduce((sum, k) => sum + (k.violationNodes || 0), 0),
    kwcagReview: score.kwcag.filter((k) => k.status === "review").length,
    failedItems: failed.map((k) => k.ksNo).sort(byKsNo),
    wcagViolationNodes: score.wcag ? score.wcag.reduce((sum, w) => sum + (w.violationNodes || 0), 0) : null,
    wcagReview: score.wcag ? score.wcag.filter((w) => w.outcome === "cannotTell" || w.outcome === "notChecked").length : null,
    failedCriteria: score.wcag ? score.wcag.filter((w) => w.outcome === "failed").map((w) => w.sc).sort(byKsNo) : null,
    // 마크업 오류 방지처럼 대응하는 WCAG 성공기준이 없는 항목의 위반은 검사항목 쪽에서만 잡힌다
    hasViolation: criteriaFailed > 0 || failed.length > 0,
    hasWcagViolation: score.criteria ? criteriaFailed > 0 : failed.length > 0,
  };
}

export interface Stat {
  median: number;
  min: number;
  max: number;
}

export function stat(values: number[]): Stat | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  // 두 값의 평균에 생기는 부동소수점 꼬리(94.39999…)를 지운다. 준수율은 소수 첫째 자리까지라 둘째 자리면 넉넉하다
  return { median: Math.round(median * 100) / 100, min: sorted[0]!, max: sorted[sorted.length - 1]! };
}

export type RunRow = Omit<RunMetrics, "hasViolation" | "hasWcagViolation"> & { path: string };

export interface GroupSummary {
  name: string;
  /** 읽은 score 결과의 수 */
  runs: number;
  /** 준 대상을 모두 잰 실행의 수 — 아래 수치는 이 실행들로만 낸다 */
  measured: number;
  /** 앞부분만 잰 실행의 수 */
  truncated: number;
  /** 잰 실행 가운데 위반이 하나라도 난 실행의 수 */
  runsWithViolation: number;
  automatedComplianceRate: Stat | null;
  criteriaFailed: Stat | null;
  kwcagFailed: Stat | null;
  violationNodes: Stat | null;
  kwcagReview: Stat | null;
  /** 위반이 난 검사항목과 그 항목을 위반한 실행의 수, 번호순 */
  failedItems: { ksNo: string; name: string; runs: number }[];
  /** 성공기준별 위반 요소 수(wcag가 있는 실행만) */
  wcagViolationNodes: Stat | null;
  /** 사람이 확인해야 하는 성공기준 수(wcag가 있는 실행만) */
  wcagReview: Stat | null;
  /** 위반이 난 성공기준과 그 기준을 위반한 실행의 수, 번호순. 이름은 요청 언어 */
  failedCriteria: { sc: string; name: string; runs: number }[];
  /** 잰 실행 가운데 성공기준 판정(wcag)이 없는 실행의 수 — 옛 score 결과라 성공기준 수치를 낼 수 없다 */
  wcagMissing: number;
  /** 실행별 수치 — 어느 파일이 어느 묶음에 들어갔는지 남긴다 */
  results: RunRow[];
}

export interface SummaryResult {
  /** 요약을 낸 도구 */
  tool: { name: "@a11ychk/mcp"; version: string };
  /** 모든 실행을 같은 버전의 도구와 axe-core로 쟀으면 true. 버전이 다르면 규칙이 달라 그대로 견줄 수 없다 */
  comparable: boolean;
  /** 실행을 잰 도구 버전과 그 버전으로 잰 실행 수 */
  measuredWith: { version: string; axeVersion: string; runs: number }[];
  groups: GroupSummary[];
  /** 읽지 못한 입력 — 없는 경로, JSON이 아닌 파일, score 결과가 아닌 파일, 결과가 없는 폴더 */
  unreadable: { path: string; reason: string }[];
  /** 폴더 안에서 score 결과가 아니어서 건너뛴 JSON 파일 수 */
  skippedFiles: number;
}

export interface SummaryInput {
  groups: { name: string; runs: { path: string; score: ScoreLike }[] }[];
  unreadable: { path: string; reason: string }[];
  skippedFiles: number;
  version: string;
  /** 이름을 실을 언어(기본 ko) — en이면 검사항목 이름을 카탈로그의 영어 이름으로 바꾼다 */
  lang?: Lang;
}

const NUMERIC = [
  "automatedComplianceRate",
  "criteriaFailed",
  "kwcagFailed",
  "violationNodes",
  "kwcagReview",
  "wcagViolationNodes",
  "wcagReview",
] as const;

/** 성공기준 이름 — 번호로 카탈로그에서 요청 언어의 이름을 찾는다. 카탈로그에 없으면 번호만 */
function criterionName(sc: string, lang: Lang): string {
  const c = WCAG_BY_ID.get(sc);
  return c ? pickLocale(c.name, lang) : "";
}

function summarizeGroup(name: string, runs: { path: string; score: ScoreLike }[], lang: Lang): GroupSummary {
  const metrics = runs.map((r) => ({ path: r.path, score: r.score, m: runMetrics(r.score) }));
  const measured = metrics.filter((x) => x.m.measured);

  const failedItems = new Map<string, { ksNo: string; name: string; runs: number }>();
  for (const { score, m } of measured) {
    for (const ksNo of m.failedItems) {
      const entry = failedItems.get(ksNo) ?? {
        ksNo,
        name: checkpointName(ksNo, score.kwcag.find((k) => k.ksNo === ksNo)?.name ?? "", lang),
        runs: 0,
      };
      entry.runs += 1;
      failedItems.set(ksNo, entry);
    }
  }

  const failedCriteria = new Map<string, { sc: string; name: string; runs: number }>();
  for (const { m } of measured) {
    for (const sc of m.failedCriteria ?? []) {
      const entry = failedCriteria.get(sc) ?? { sc, name: criterionName(sc, lang), runs: 0 };
      entry.runs += 1;
      failedCriteria.set(sc, entry);
    }
  }

  const stats = Object.fromEntries(
    NUMERIC.map((key) => [key, stat(measured.map((x) => x.m[key]).filter((v): v is number => typeof v === "number"))]),
  ) as Record<(typeof NUMERIC)[number], Stat | null>;

  return {
    name,
    runs: runs.length,
    measured: measured.length,
    truncated: metrics.filter((x) => x.m.truncated).length,
    // 영어는 WCAG 2.2 성공기준 위반만, 한국어는 예전처럼 검사항목 위반까지 센다
    runsWithViolation: measured.filter((x) => (lang === "en" ? x.m.hasWcagViolation : x.m.hasViolation)).length,
    ...stats,
    failedItems: [...failedItems.values()].sort((a, b) => byKsNo(a.ksNo, b.ksNo)),
    failedCriteria: [...failedCriteria.values()].sort((a, b) => byKsNo(a.sc, b.sc)),
    wcagMissing: measured.filter((x) => x.m.failedCriteria === null).length,
    results: metrics.map(({ path, m }) => {
      const { hasViolation: _omit, hasWcagViolation: _omitWcag, ...row } = m;
      return { path, ...row };
    }),
  };
}

export function buildSummary({ groups, unreadable, skippedFiles, version, lang = "ko" }: SummaryInput): SummaryResult {
  const measuredWith: SummaryResult["measuredWith"] = [];
  for (const { score } of groups.flatMap((g) => g.runs)) {
    const { version: v, axeVersion } = score.tool;
    const entry = measuredWith.find((t) => t.version === v && t.axeVersion === axeVersion);
    if (entry) entry.runs += 1;
    else measuredWith.push({ version: v, axeVersion, runs: 1 });
  }
  return {
    tool: { name: "@a11ychk/mcp", version },
    comparable: measuredWith.length <= 1,
    measuredWith,
    groups: groups.map((g) => summarizeGroup(g.name, g.runs, lang)),
    unreadable,
    skippedFiles,
  };
}

/**
 * 명령의 종료 코드 — 0은 준 입력을 모두 읽었고 한 버전의 도구로 잰 결과일 때뿐이다.
 * 재지 못한 실행이 섞여 있는 것은 실패가 아니다. 화면이 만들어지지 않은 실행도 실험의 결과이고,
 * 그 수는 묶음의 「잰 실행」에 드러난다.
 */
export function summaryExitCode(s: SummaryResult): 0 | 1 {
  const runs = s.groups.reduce((sum, g) => sum + g.runs, 0);
  return runs > 0 && s.unreadable.length === 0 && s.comparable ? 0 : 1;
}

export function renderSummaryText(s: SummaryResult, lang: Lang): string {
  const L = (ko: string, en: string) => (lang === "en" ? en : ko);
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const times = (n: number) => L(`${n}회`, count(n, "run", "runs"));
  const dash = L("~", "–");
  const span = (st: Stat | null) =>
    st === null ? "—" : st.min === st.max ? `${st.median}` : `${st.median} (${st.min}${dash}${st.max})`;

  const totalRuns = s.groups.reduce((sum, g) => sum + g.runs, 0);
  const head = L(
    `묶음 ${s.groups.length}개, 실행 ${totalRuns}회`,
    `${count(s.groups.length, "group", "groups")}, ${count(totalRuns, "run", "runs")}`,
  );
  const lines: string[] = [];
  const versionOf = (t: SummaryResult["measuredWith"][number]) => `@a11ychk/mcp ${t.version}`;
  if (s.comparable) {
    const only = s.measuredWith[0];
    lines.push(only ? `${head} (${versionOf(only)}, axe-core ${only.axeVersion})` : head);
  } else {
    // 버전이 섞인 채 낸 수치를 그대로 견주지 않게, 표보다 먼저 알린다
    const mixed = s.measuredWith.map((t) => `${versionOf(t)}·axe-core ${t.axeVersion} ${times(t.runs)}`).join(", ");
    lines.push(head);
    lines.push(
      L(
        `도구 버전이 섞여 있어 그대로 견줄 수 없습니다: ${mixed}. 규칙은 버전마다 달라지므로 한 버전으로 다시 재세요.`,
        `The runs were scored with different tool versions and cannot be compared as they are: ${mixed}. Rules change between versions, so score them again with one version.`,
      ),
    );
  }

  lines.push("");
  if (lang === "en") {
    // 영어 요약은 WCAG 2.2 성공기준으로만 견준다. 위반 요소·확인 필요 수도 score 결과의 성공기준 판정(wcag)에서 읽는다
    lines.push("| Group | Runs | Measured | Runs with a violation | Automated pass rate (%) | Failed criteria | Violating elements | Needs review |");
    lines.push("|---|---|---|---|---|---|---|---|");
    for (const g of s.groups) {
      lines.push(
        `| ${g.name} | ${g.runs} | ${g.measured} | ${g.runsWithViolation} | ${span(g.automatedComplianceRate)} | ${span(g.criteriaFailed)} | ${span(g.wcagViolationNodes)} | ${span(g.wcagReview)} |`,
      );
    }
  } else {
    lines.push("| 묶음 | 실행 | 잰 실행 | 위반 난 실행 | 준수율(%) | 위반 성공기준 | 위반 검사항목 | 위반 요소 | 확인 필요 |");
    lines.push("|---|---|---|---|---|---|---|---|---|");
    for (const g of s.groups) {
      lines.push(
        `| ${g.name} | ${g.runs} | ${g.measured} | ${g.runsWithViolation} | ${span(g.automatedComplianceRate)} | ${span(g.criteriaFailed)} | ${span(g.kwcagFailed)} | ${span(g.violationNodes)} | ${span(g.kwcagReview)} |`,
      );
    }
  }
  lines.push("");
  lines.push(
    L(
      "값은 중앙값(최소~최대)이고, 실행마다 같으면 하나만 적습니다. 수치는 「잰 실행」(준 대상을 모두 잰 실행)으로만 냅니다.",
      "Values are the median (min–max); a single value means every run agreed. Figures come only from measured runs, where every target was scored.",
    ),
  );
  if (lang === "en") {
    // 영어의 「위반이 난 실행」은 WCAG 2.2 성공기준 위반만 센다 — 마크업 오류가 빠지는 까닭을 밝혀 둔다
    lines.push(
      "“Runs with a violation” counts runs that failed at least one WCAG 2.2 success criterion. Markup and duplicate-id checks map only to 4.1.1 Parsing, which WCAG 2.2 removed, so they are not counted.",
    );
  }

  if (lang === "en") {
    const withCriteria = s.groups.filter((g) => g.failedCriteria.length > 0);
    if (withCriteria.length > 0) {
      lines.push("");
      lines.push("Failed criteria (runs with the violation):");
      for (const g of withCriteria) {
        // 이름은 그릴 때의 언어로 다시 찾는다 — 한국어로 만든 요약을 영어로 그려도 한글이 없게
        const items = g.failedCriteria.map((f) => `${f.sc} ${criterionName(f.sc, lang)} ${times(f.runs)}`.replace(/\s+/g, " ")).join(", ");
        lines.push(`- ${g.name}: ${items}`);
      }
    }
    // 옛 score 결과는 성공기준 판정이 없어 위 수치를 낼 수 없다 — 빈 칸을 '위반 없음'으로 읽지 않게 알린다
    const missing = s.groups.filter((g) => g.wcagMissing > 0);
    if (missing.length > 0) {
      const where = missing.map((g) => `${g.name} ${times(g.wcagMissing)}`).join(", ");
      lines.push("");
      lines.push(
        `Cannot compare: some score files have no per-criterion results (made by an older version): ${where}. Their violating elements and needs-review figures are left out, and failed criteria are listed only for the other runs. Score them again to include them.`,
      );
    }
  } else {
    const withFailures = s.groups.filter((g) => g.failedItems.length > 0);
    if (withFailures.length > 0) {
      lines.push("");
      lines.push("위반이 난 검사항목(위반이 난 실행 수):");
      for (const g of withFailures) {
        const items = g.failedItems.map((f) => `${f.ksNo} ${checkpointName(f.ksNo, f.name, lang)} ${times(f.runs)}`.replace(/\s+/g, " ")).join(", ");
        lines.push(`- ${g.name}: ${items}`);
      }
    }
  }

  const truncated = s.groups.filter((g) => g.truncated > 0);
  if (truncated.length > 0) {
    const where = truncated.map((g) => `${g.name} ${times(g.truncated)}`).join(", ");
    lines.push("");
    lines.push(
      L(
        `대상이 많아 앞부분만 잰 실행이 있습니다: ${where}. 그 실행의 수치는 결과물 전체의 것이 아닙니다.`,
        `Some runs scored only the first targets: ${where}. Their figures do not cover the whole output.`,
      ),
    );
  }

  if (s.unreadable.length > 0) {
    lines.push("");
    lines.push(L("읽지 못한 입력:", "Inputs that could not be read:"));
    for (const u of s.unreadable) lines.push(`- ${u.path} — ${u.reason}`);
  }
  if (s.skippedFiles > 0) {
    lines.push("");
    lines.push(
      L(
        `폴더 안의 다른 JSON 파일 ${s.skippedFiles}개는 score 결과가 아니어서 건너뛰었습니다.`,
        `${count(s.skippedFiles, "other JSON file", "other JSON files")} in the folders ${s.skippedFiles === 1 ? "was" : "were"} skipped because ${s.skippedFiles === 1 ? "it is not a score result" : "they are not score results"}.`,
      ),
    );
  }

  lines.push("");
  lines.push(L("자동 검사로 낸 수치이며 준수 여부를 확정하지 않습니다.", "These are automated figures and do not establish conformance."));
  return lines.join("\n");
}
