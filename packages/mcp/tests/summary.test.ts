import { describe, expect, it } from "vitest";
import { aggregateScan, type Finding, type PageScanResult } from "@a11ychk/core";
import { buildScore } from "../src/score";
import {
  buildSummary,
  isScoreResult,
  renderSummaryText,
  runMetrics,
  stat,
  summaryExitCode,
  type ScoreLike,
} from "../src/summary";

type Item = [ksNo: string, status: string, violationNodes: number];

/** score 명령이 내는 JSON 가운데 요약이 읽는 필드만 흉내 낸다 */
function score(
  o: {
    rate?: number | null;
    failed?: number;
    kwcag?: Item[];
    scanned?: number;
    failedUrls?: unknown[];
    truncated?: boolean;
    version?: string;
    axe?: string;
  } = {},
): ScoreLike {
  const failed = o.failed ?? 0;
  return {
    tool: { name: "@a11ychk/mcp", version: o.version ?? "0.3.0", axeVersion: o.axe ?? "4.12.1" },
    scannedPages: o.scanned ?? 1,
    failedUrls: o.failedUrls ?? [],
    truncated: o.truncated ?? false,
    automatedComplianceRate: o.rate === undefined ? 100 : o.rate,
    criteria: { passed: 17 - failed, failed, evaluated: 17, notEvaluated: 38 },
    kwcag: (o.kwcag ?? []).map(([ksNo, status, violationNodes]) => ({
      ksNo,
      name: `항목 ${ksNo}`,
      status,
      violationNodes,
    })),
  };
}

const contrast = (nodes: number): Item => ["5.4.3", "fail", nodes];
const runs = (...scores: ScoreLike[]) => scores.map((s, i) => ({ path: `run${i + 1}.json`, score: s }));
const summarize = (groups: { name: string; runs: { path: string; score: ScoreLike }[] }[]) =>
  buildSummary({ groups, unreadable: [], skippedFiles: 0, version: "0.3.0" });

describe("isScoreResult — score 명령의 결과인지 가린다", () => {
  it("score 명령의 JSON을 알아본다", () => {
    expect(isScoreResult(score())).toBe(true);
  });

  it("다른 JSON은 score 결과가 아니다", () => {
    expect(isScoreResult({ runId: "p01", condition: "A" })).toBe(false);
    expect(isScoreResult({ ...score(), tool: { name: "other", version: "1", axeVersion: "4" } })).toBe(false);
    expect(isScoreResult({ ...score(), kwcag: undefined })).toBe(false);
    expect(isScoreResult(null)).toBe(false);
    expect(isScoreResult([])).toBe(false);
    expect(isScoreResult("score")).toBe(false);
  });
});

// score.ts가 내는 모양이 바뀌면 요약이 조용히 0을 세게 된다. 손으로 만든 흉내가 아니라 실제 결과로 한 번 맞춰 본다
describe("score 명령이 낸 결과와 맞물린다", () => {
  const finding: Finding = {
    ruleId: "image-alt",
    impact: "serious",
    tags: ["wcag2a", "wcag111"],
    helpUrl: "https://example.test/help",
    nodes: [{ selector: "img.hero", html: '<img class="hero" src="a.png">', failureSummary: "대체 텍스트 없음" }],
  };
  const pages: PageScanResult[] = [
    { url: "file:///out/a.html", violations: [finding], passes: ["html-has-lang", "document-title"], incomplete: [], scannedAt: "2026-11-25T00:00:00.000Z" },
  ];
  const result = buildScore({
    pages,
    summary: aggregateScan(pages, "4.12.1"),
    failedUrls: [],
    siteLevelChecks: false,
    truncated: false,
    version: "0.3.0",
    lang: "ko",
  });
  // 파일로 쓰였다가 다시 읽힌 것과 같게 한다
  const fromFile: unknown = JSON.parse(JSON.stringify(result));

  it("파일로 저장한 score 결과를 알아본다", () => {
    expect(isScoreResult(fromFile)).toBe(true);
  });

  it("위반한 성공기준과 검사항목을 score 결과와 같게 센다", () => {
    if (!isScoreResult(fromFile)) throw new Error("score 결과가 아님");
    const m = runMetrics(fromFile);
    expect(m).toMatchObject({
      measured: true,
      automatedComplianceRate: result.automatedComplianceRate,
      criteriaFailed: result.criteria!.failed,
      kwcagFailed: 1,
      violationNodes: 1,
      failedItems: ["5.1.1"],
      hasViolation: true,
    });
    expect(result.criteria!.failed).toBeGreaterThan(0);
  });

  it("검사항목 이름을 score 결과에서 가져온다", () => {
    if (!isScoreResult(fromFile)) throw new Error("score 결과가 아님");
    const s = buildSummary({ groups: [{ name: "나", runs: [{ path: "a.json", score: fromFile }] }], unreadable: [], skippedFiles: 0, version: "0.3.0" });
    expect(s.groups[0]!.failedItems).toEqual([{ ksNo: "5.1.1", name: "적절한 대체 텍스트 제공", runs: 1 }]);
    expect(s.measuredWith).toEqual([{ version: "0.3.0", axeVersion: result.tool.axeVersion, runs: 1 }]);
  });
});

describe("runMetrics — 실행 하나에서 견줄 값을 뽑는다", () => {
  it("위반한 검사항목 수와 위반 요소 수를 센다", () => {
    const m = runMetrics(score({ rate: 94.1, failed: 1, kwcag: [contrast(4), ["6.1.3", "fail", 2], ["7.1.1", "pass", 0]] }));
    expect(m).toMatchObject({
      measured: true,
      automatedComplianceRate: 94.1,
      criteriaFailed: 1,
      kwcagFailed: 2,
      violationNodes: 6,
      hasViolation: true,
    });
  });

  it("확인이 필요한 항목은 위반과 따로 센다", () => {
    const m = runMetrics(score({ kwcag: [["5.4.3", "review", 0], ["5.1.1", "manual", 0], ["7.1.1", "pass", 0]] }));
    expect(m).toMatchObject({ kwcagReview: 1, kwcagFailed: 0, hasViolation: false });
  });

  it("위반한 검사항목의 번호를 번호순으로 남긴다", () => {
    const m = runMetrics(score({ failed: 1, kwcag: [["6.1.3", "fail", 4], contrast(1)] }));
    expect(m.failedItems).toEqual(["5.4.3", "6.1.3"]);
  });

  // 마크업 오류 방지(8.1.1)처럼 대응하는 WCAG 성공기준이 없는 항목은 kwcag 쪽에서만 잡힌다
  it("성공기준 위반이 없어도 검사항목 위반이 있으면 위반이 난 실행이다", () => {
    const m = runMetrics(score({ rate: 100, failed: 0, kwcag: [["8.1.1", "fail", 3]] }));
    expect(m.hasViolation).toBe(true);
  });

  it("WCAG 2.2로 셀 때는 마크업 오류(8.1.1)만 난 실행을 위반으로 세지 않는다", () => {
    const m = runMetrics(score({ rate: 100, failed: 0, kwcag: [["8.1.1", "fail", 3]] }));
    expect(m.hasWcagViolation).toBe(false);
    expect(runMetrics(score({ rate: 94.1, failed: 1, kwcag: [contrast(2)] })).hasWcagViolation).toBe(true);
    // 성공기준 수치가 없는 옛 score 결과는 예전 판정을 따른다
    const old = { ...score({ kwcag: [["8.1.1", "fail", 3]] }), criteria: null };
    expect(runMetrics(old).hasWcagViolation).toBe(true);
  });

  it("재지 못한 대상이 있으면 수치를 내지 않는다", () => {
    const none = runMetrics(score({ scanned: 0, rate: null, failedUrls: [{ url: "file:///x/index.html", reason: "x" }] }));
    expect(none).toMatchObject({
      measured: false,
      automatedComplianceRate: null,
      criteriaFailed: null,
      kwcagFailed: null,
      violationNodes: null,
      kwcagReview: null,
      hasViolation: null,
      failedItems: [],
    });
    const partial = runMetrics(score({ scanned: 2, failed: 1, kwcag: [contrast(4)], failedUrls: [{ url: "u", reason: "r" }] }));
    expect(partial.measured).toBe(false);
    expect(partial.automatedComplianceRate).toBeNull();
  });

  it("앞부분만 잰 실행은 잰 것으로 치되 표시를 남긴다", () => {
    expect(runMetrics(score({ truncated: true }))).toMatchObject({ measured: true, truncated: true });
  });
});

describe("stat — 중앙값과 범위", () => {
  it("홀수 개면 가운데 값이 중앙값이다", () => {
    expect(stat([100, 88.2, 94.1])).toEqual({ median: 94.1, min: 88.2, max: 100 });
  });

  it("짝수 개면 가운데 두 값의 평균이고 부동소수점 꼬리를 남기지 않는다", () => {
    expect(stat([94.1, 94.7])).toEqual({ median: 94.4, min: 94.1, max: 94.7 });
    expect(stat([0, 1])).toEqual({ median: 0.5, min: 0, max: 1 });
  });

  it("값이 없으면 null이다", () => {
    expect(stat([])).toBeNull();
  });
});

describe("buildSummary — 묶음별 요약", () => {
  it("묶음마다 실행 수, 위반이 난 실행 수, 수치의 중앙값과 범위를 낸다", () => {
    const s = summarize([
      {
        name: "나",
        runs: runs(
          score({ rate: 100 }),
          score({ rate: 94.1, failed: 1, kwcag: [contrast(4)] }),
          score({ rate: 88.2, failed: 2, kwcag: [contrast(4), ["6.1.3", "fail", 1]] }),
        ),
      },
    ]);
    expect(s.groups[0]).toMatchObject({
      name: "나",
      runs: 3,
      measured: 3,
      runsWithViolation: 2,
      automatedComplianceRate: { median: 94.1, min: 88.2, max: 100 },
      criteriaFailed: { median: 1, min: 0, max: 2 },
      kwcagFailed: { median: 1, min: 0, max: 2 },
      violationNodes: { median: 4, min: 0, max: 5 },
      kwcagReview: { median: 0, min: 0, max: 0 },
    });
  });

  it("재지 못한 실행은 횟수에는 넣고 수치에서는 뺀다", () => {
    const s = summarize([
      { name: "다", runs: runs(score({ rate: 100 }), score({ scanned: 0, rate: null, failedUrls: [{ url: "u", reason: "r" }] })) },
    ]);
    expect(s.groups[0]).toMatchObject({
      runs: 2,
      measured: 1,
      runsWithViolation: 0,
      automatedComplianceRate: { median: 100, min: 100, max: 100 },
    });
  });

  it("잰 실행이 하나도 없으면 수치를 비운다", () => {
    const s = summarize([{ name: "다", runs: runs(score({ scanned: 0, rate: null, failedUrls: [{ url: "u", reason: "r" }] })) }]);
    expect(s.groups[0]).toMatchObject({ runs: 1, measured: 0, runsWithViolation: 0, automatedComplianceRate: null, violationNodes: null });
  });

  it("위반이 난 검사항목마다 위반이 난 실행 수를 번호순으로 센다", () => {
    const s = summarize([
      {
        name: "나",
        runs: runs(score({ failed: 1, kwcag: [["6.1.3", "fail", 1], contrast(4)] }), score({ failed: 1, kwcag: [contrast(9)] }), score()),
      },
    ]);
    expect(s.groups[0]!.failedItems).toEqual([
      { ksNo: "5.4.3", name: "항목 5.4.3", runs: 2 },
      { ksNo: "6.1.3", name: "항목 6.1.3", runs: 1 },
    ]);
  });

  it("실행마다 파일 경로와 수치를 남긴다", () => {
    const s = summarize([{ name: "나", runs: [{ path: "runs/n02/score.json", score: score({ rate: 94.1, failed: 1, kwcag: [contrast(4)] }) }] }]);
    expect(s.groups[0]!.results).toEqual([
      {
        path: "runs/n02/score.json",
        measured: true,
        truncated: false,
        scannedPages: 1,
        automatedComplianceRate: 94.1,
        criteriaFailed: 1,
        kwcagFailed: 1,
        violationNodes: 4,
        kwcagReview: 0,
        failedItems: ["5.4.3"],
        // 이 score 결과에는 성공기준 판정(wcag)이 없어 성공기준 수치는 비어 있다
        wcagViolationNodes: null,
        wcagReview: null,
        failedCriteria: null,
      },
    ]);
  });

  it("앞부분만 잰 실행의 수를 묶음마다 센다", () => {
    const s = summarize([{ name: "나", runs: runs(score({ truncated: true }), score()) }]);
    expect(s.groups[0]).toMatchObject({ measured: 2, truncated: 1 });
  });

  it("도구 버전이 하나면 견줄 수 있다고 알린다", () => {
    const s = summarize([
      { name: "가", runs: runs(score(), score()) },
      { name: "나", runs: runs(score()) },
    ]);
    expect(s.comparable).toBe(true);
    expect(s.measuredWith).toEqual([{ version: "0.3.0", axeVersion: "4.12.1", runs: 3 }]);
    expect(s.tool).toEqual({ name: "@a11ychk/mcp", version: "0.3.0" });
  });

  it("도구나 axe-core 버전이 섞이면 견줄 수 없다고 알리고 버전별 실행 수를 낸다", () => {
    const s = summarize([
      { name: "가", runs: runs(score(), score({ version: "0.4.0", axe: "4.13.0" })) },
      { name: "나", runs: runs(score()) },
    ]);
    expect(s.comparable).toBe(false);
    expect(s.measuredWith).toEqual([
      { version: "0.3.0", axeVersion: "4.12.1", runs: 2 },
      { version: "0.4.0", axeVersion: "4.13.0", runs: 1 },
    ]);
  });

  it("읽지 못한 입력과 건너뛴 파일 수를 그대로 싣는다", () => {
    const s = buildSummary({
      groups: [{ name: "나", runs: runs(score()) }],
      unreadable: [{ path: "x.json", reason: "JSON이 아닙니다" }],
      skippedFiles: 2,
      version: "0.3.0",
    });
    expect(s.unreadable).toEqual([{ path: "x.json", reason: "JSON이 아닙니다" }]);
    expect(s.skippedFiles).toBe(2);
  });
});

describe("summaryExitCode — 명령의 종료 코드", () => {
  const ok = { groups: [{ name: "나", runs: runs(score()) }], unreadable: [], skippedFiles: 0, version: "0.3.0" };

  it("입력을 모두 읽었고 도구 버전이 하나면 0이다", () => {
    expect(summaryExitCode(buildSummary(ok))).toBe(0);
  });

  it("재지 못한 실행이 있어도 요약은 성공이다 — 그 수는 표에 드러난다", () => {
    const s = summarize([{ name: "나", runs: runs(score(), score({ scanned: 0, rate: null, failedUrls: [{ url: "u", reason: "r" }] })) }]);
    expect(summaryExitCode(s)).toBe(0);
  });

  it("읽지 못한 입력이 있으면 1이다", () => {
    expect(summaryExitCode(buildSummary({ ...ok, unreadable: [{ path: "x.json", reason: "r" }] }))).toBe(1);
  });

  it("도구 버전이 섞였으면 1이다", () => {
    const s = summarize([{ name: "나", runs: runs(score(), score({ version: "0.4.0" })) }]);
    expect(summaryExitCode(s)).toBe(1);
  });

  it("읽은 결과가 하나도 없으면 1이다", () => {
    expect(summaryExitCode(summarize([{ name: "나", runs: [] }]))).toBe(1);
  });
});

describe("renderSummaryText — 사람이 읽는 표", () => {
  const two = () =>
    summarize([
      { name: "가", runs: runs(score(), score()) },
      {
        name: "나",
        runs: runs(
          score({ rate: 100 }),
          score({ rate: 94.1, failed: 1, kwcag: [contrast(4)] }),
          score({ rate: 88.2, failed: 2, kwcag: [contrast(4), ["6.1.3", "fail", 1]] }),
        ),
      },
    ]);

  it("묶음마다 한 줄로 적고, 값이 갈리면 중앙값 뒤에 범위를 적는다", () => {
    const text = renderSummaryText(two(), "ko");
    expect(text).toContain("| 묶음 | 실행 | 잰 실행 | 위반 난 실행 | 준수율(%) | 위반 성공기준 | 위반 검사항목 | 위반 요소 | 확인 필요 |");
    expect(text).toContain("| 가 | 2 | 2 | 0 | 100 | 0 | 0 | 0 | 0 |");
    expect(text).toContain("| 나 | 3 | 3 | 2 | 94.1 (88.2~100) | 1 (0~2) | 1 (0~2) | 4 (0~5) | 0 |");
  });

  it("첫 줄에 묶음 수, 실행 수와 도구 버전을 적는다", () => {
    expect(renderSummaryText(two(), "ko").split("\n")[0]).toBe("묶음 2개, 실행 5회 (@a11ychk/mcp 0.3.0, axe-core 4.12.1)");
  });

  it("위반이 난 검사항목을 묶음별로 적는다", () => {
    const text = renderSummaryText(two(), "ko");
    expect(text).toContain("- 나: 5.4.3 항목 5.4.3 2회, 6.1.3 항목 6.1.3 1회");
    expect(text).not.toContain("- 가:");
  });

  it("잰 실행이 없는 묶음은 수치 칸을 비운다", () => {
    const s = summarize([{ name: "다", runs: runs(score({ scanned: 0, rate: null, failedUrls: [{ url: "u", reason: "r" }] })) }]);
    expect(renderSummaryText(s, "ko")).toContain("| 다 | 1 | 0 | 0 | — | — | — | — | — |");
  });

  it("도구 버전이 섞였으면 표보다 먼저 견줄 수 없다고 알린다", () => {
    const s = summarize([{ name: "나", runs: runs(score(), score({ version: "0.4.0", axe: "4.13.0" })) }]);
    const lines = renderSummaryText(s, "ko").split("\n");
    expect(lines[0]).toBe("묶음 1개, 실행 2회");
    expect(lines[1]).toContain("도구 버전이 섞여 있어 그대로 견줄 수 없습니다");
    expect(lines[1]).toContain("@a11ychk/mcp 0.3.0·axe-core 4.12.1 1회");
    expect(lines[1]).toContain("@a11ychk/mcp 0.4.0·axe-core 4.13.0 1회");
  });

  it("읽지 못한 입력과 앞부분만 잰 실행을 알린다", () => {
    const s = buildSummary({
      groups: [{ name: "나", runs: runs(score({ truncated: true }), score()) }],
      unreadable: [{ path: "x.json", reason: "JSON으로 읽지 못했습니다" }],
      skippedFiles: 0,
      version: "0.3.0",
    });
    const text = renderSummaryText(s, "ko");
    expect(text).toContain("읽지 못한 입력:\n- x.json — JSON으로 읽지 못했습니다");
    expect(text).toContain("나 1회");
  });

  it("영어로도 낸다", () => {
    const text = renderSummaryText(two(), "en");
    expect(text.split("\n")[0]).toBe("2 groups, 5 runs (@a11ychk/mcp 0.3.0, axe-core 4.12.1)");
    expect(text).toContain("| Group | Runs | Measured | Runs with a violation | Automated pass rate (%) | Failed criteria | Violating elements | Needs review |");
  });

  describe("영어 요약은 WCAG 성공기준으로 견준다", () => {
    const withWcag = (failedSc: [string, number][], review: number) => {
      const base = score({ rate: 90, failed: failedSc.length });
      return {
        ...base,
        wcag: [
          ...failedSc.map(([sc, violationNodes]) => ({ sc, outcome: "failed", violationNodes })),
          ...Array.from({ length: review }, (_, i) => ({ sc: `3.9.${i}`, outcome: "notChecked", violationNodes: 0 })),
          { sc: "1.1.1", outcome: "passed", violationNodes: 0 },
        ],
      } satisfies ScoreLike;
    };
    const groups = [
      {
        name: "나",
        runs: runs(withWcag([["1.4.3", 4]], 3), withWcag([["1.4.3", 6], ["2.4.7", 1]], 3)),
      },
    ];

    it("위반 성공기준을 번호·이름·실행 수로 적고 KWCAG가 없다", () => {
      const text = renderSummaryText(summarize(groups), "en");
      expect(text).toContain("Failed criteria (runs with the violation):\n- 나: 1.4.3 Contrast (Minimum) 2 runs, 2.4.7 Focus Visible 1 run");
      expect(text).toContain("| 나 | 2 | 2 | 2 | 90 | 1.5 (1–2) | 5.5 (4–7) | 3 |");
      expect(text).not.toMatch(/KWCAG|checkpoint/i);
    });

    it("한국어 요약은 이 필드를 쓰지 않고 그대로다", () => {
      const text = renderSummaryText(summarize(groups), "ko");
      expect(text).toContain("| 묶음 | 실행 | 잰 실행 | 위반 난 실행 | 준수율(%) | 위반 성공기준 | 위반 검사항목 | 위반 요소 | 확인 필요 |");
      expect(text).not.toContain("Cannot compare");
    });

    it("성공기준 판정이 없는 옛 score 결과는 비교 불가로 알린다", () => {
      const text = renderSummaryText(summarize([{ name: "나", runs: runs(withWcag([["1.4.3", 4]], 3), score({ rate: 90, failed: 1 })) }]), "en");
      expect(text).toContain("Cannot compare: some score files have no per-criterion results (made by an older version): 나 1 run.");
      expect(text).not.toMatch(/KWCAG|checkpoint/i);
    });
  });
});

describe("영어(WCAG 2.2) 요약의 「위반이 난 실행」", () => {
  const groups = [
    {
      name: "a",
      runs: runs(score({ rate: 100, failed: 0, kwcag: [["8.1.1", "fail", 3]] }), score({ rate: 94.1, failed: 1, kwcag: [contrast(2)] })),
    },
  ];
  it("영어는 성공기준 위반만, 한국어는 예전처럼 검사항목 위반까지 센다", () => {
    const en = buildSummary({ groups, unreadable: [], skippedFiles: 0, version: "0.3.0", lang: "en" });
    const ko = buildSummary({ groups, unreadable: [], skippedFiles: 0, version: "0.3.0", lang: "ko" });
    expect(en.groups[0]?.runsWithViolation).toBe(1);
    expect(ko.groups[0]?.runsWithViolation).toBe(2);
    expect(renderSummaryText(en, "en")).toContain("map only to 4.1.1 Parsing, which WCAG 2.2 removed");
    expect(renderSummaryText(en, "en")).not.toContain("markup validity");
  });
  it("실행별 결과(results)에는 판정 필드를 싣지 않는다", () => {
    const en = buildSummary({ groups, unreadable: [], skippedFiles: 0, version: "0.3.0", lang: "en" });
    for (const r of en.groups[0]?.results ?? []) {
      expect(r).not.toHaveProperty("hasViolation");
      expect(r).not.toHaveProperty("hasWcagViolation");
    }
  });
});
