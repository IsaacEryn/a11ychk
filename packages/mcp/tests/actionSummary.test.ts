/**
 * GitHub Action 스텝 요약(action/summary.ts) — 한국어는 예전 출력과 같고, 영어에는 한글이 없다.
 *
 * action/은 npm workspaces 밖이라 자체 시험 실행기가 없다. 요약을 만드는 부분을 순수 함수(summary.ts)로 떼어
 * 두었으므로 이 패키지의 vitest가 불러와 시험한다.
 *
 * 한국어 기대값은 summary.ts로 옮기기 전의 run.ts 코드에 같은 입력을 넣어 한 번 뽑은 것이다
 * (이 값을 고칠 때는 한국어 출력이 바뀌는 것이니 의도한 변경인지 먼저 확인한다).
 * 영어 검사에서 지우는 페이지 유래 값은 helpers/langFixtures.ts에 적혀 있다(여기서는 실패한 페이지 주소의 전체 일치). 이 파일의 고정 입력은 진단문에 인용된 페이지 제목을 파이프가 든
 * "같은 | 제목"으로 두므로(표 셀 이스케이프를 보려고), 요약에서는 `같은 \\| 제목`으로 나온다. 그 값도 지운다.
 */
import { describe, expect, it } from "vitest";
import { diagnose } from "@a11ychk/core";
import { actionMessages, parseLang, renderSummaryMarkdown, type SummaryData, type SummaryEntry } from "../../../action/summary";
import { hangulLeaks } from "./helpers/langFixtures";

/** 영어 요약의 한글 조각 — 페이지 유래 값(요약에 이스케이프되어 실린 페이지 제목)을 지운 뒤 센다 */
const leaks = (markdown: string) => hangulLeaks(markdown.split('"같은 \\| 제목"').join(""));

// 카탈로그가 아니라 고정한 항목을 쓴다 — 규칙 문구가 바뀌어도 이 시험의 기대값은 흔들리지 않는다
const entry = (ko: string, en: string, wcag: string[], kwcag: string[]): SummaryEntry => ({ title: { ko, en }, wcag, kwcag });
const rule = (ruleId: string, impact: SummaryData["rules"][number]["impact"], nodes: number, e: SummaryEntry) => ({
  ruleId,
  impact,
  nodes,
  entry: e,
});

const full: SummaryData = {
  pages: 3,
  complianceRate: 71.4,
  violationNodes: 9,
  rules: [
    rule("image-alt", "critical", 3, entry("이미지에 대체 텍스트가 없습니다", "Images must have alternate text", ["1.1.1"], ["alternative-text"])),
    rule("color-contrast", "serious", 5, entry("텍스트 명도 대비가 부족합니다", "Text contrast is insufficient", ["1.4.3"], ["text-contrast"])),
    rule(
      "a11ychk:markup-validity",
      "moderate",
      1,
      entry("마크업 구조 오류가 있습니다", "The markup has structure errors", [], ["alternative-text", "text-contrast"]),
    ),
  ],
  byImpact: { critical: 3, serious: 5, moderate: 1, minor: 0 },
  siteFailures: [
    {
      ruleId: "a11ychk:page-title-unique",
      entry: entry("페이지 제목이 모두 같습니다", "All page titles are the same", ["2.4.2"], []),
      // 저장된 한국어 진단문 — 제목에 파이프가 있어 표 셀 이스케이프도 함께 본다
      failureSummary: diagnose("pageTitleSame", { count: 3, title: "같은 | 제목" }),
    },
  ],
  advisory: [rule("region", "minor", 2, entry("모든 콘텐츠가 랜드마크에 들어 있어야 합니다", "All content must be contained by landmarks", [], []))],
  needsReview: [{ ruleId: "video-caption", entry: entry("동영상 자막을 확인하세요", "Check the video captions", ["1.2.2"], []) }],
  failedUrls: [{ url: "https://example.com/missing", reason: "page.goto: net::ERR_CONNECTION_REFUSED" }],
  axeVersion: "4.12.1",
};
const siteOnly: SummaryData = {
  ...full,
  violationNodes: 0,
  rules: [],
  byImpact: { critical: 0, serious: 0, moderate: 0, minor: 0 },
  advisory: [],
  needsReview: [],
  failedUrls: [],
};
const clean: SummaryData = { ...siteOnly, siteFailures: [], complianceRate: 100 };

const KO_FULL = [
    "## A11y Check — 자동 접근성 검사 결과",
    "",
    "- 검사 페이지: 3개 / 자동 검사 준수율: **71.4%**",
    "- 위반: 규칙 3종 · 요소 9개",
    "- 심각도별 요소: 치명적 3 · 심각 5 · 보통 1 · 경미 0",
    "- 기준: WCAG 2.2 AA + KWCAG 2.2 (axe-core v4.12.1 + 자체 규칙)",
    "",
    "| 심각도 | 규칙 | 요소 수 | 기준 |",
    "|---|---|---:|---|",
    "| 치명적 (critical) | 이미지에 대체 텍스트가 없습니다 (`image-alt`) | 3 | WCAG 1.1.1 · KWCAG 검사항목 1 |",
    "| 심각 (serious) | 텍스트 명도 대비가 부족합니다 (`color-contrast`) | 5 | WCAG 1.4.3 · KWCAG 검사항목 8 |",
    "| 보통 (moderate) | 마크업 구조 오류가 있습니다 (`a11ychk:markup-validity`) | 1 | KWCAG 검사항목 1·8 |",
    "",
    "### 사이트 수준 검사",
    "",
    "검사한 페이지 여러 개를 견주어 판정한 항목입니다. 준수율에는 반영하고 실패 판정(fail-on)에는 넣지 않습니다.",
    "",
    "| 항목 | 기준 | 내용 |",
    "|---|---|---|",
    "| 페이지 제목이 모두 같습니다 (`a11ychk:page-title-unique`) | WCAG 2.4.2 | 표본 3개 페이지의 제목이 모두 \"같은 \\| 제목\"로 동일합니다. |",
    "",
    "### 모범 사례 권고",
    "",
    "WCAG 성공기준에 대응하지 않는 항목이라 준수율과 실패 판정에서 제외했습니다. 고치면 더 좋지만 적합성 여부와는 별개입니다.",
    "",
    "| 규칙 | 요소 수 |",
    "|---|---:|",
    "| 모든 콘텐츠가 랜드마크에 들어 있어야 합니다 (`region`) | 2 |",
    "",
    "### 확인 필요",
    "",
    "자동으로 위반인지 가리지 못한 항목입니다. 위반 수와 준수율, 실패 판정에 들어 있지 않으니 사람이 확인해야 합니다.",
    "",
    "- 동영상 자막을 확인하세요 (`video-caption`)",
    "",
    "### 검사하지 못한 페이지",
    "- https://example.com/missing — page.goto: net::ERR_CONNECTION_REFUSED",
    "",
    "사이트 단위 검사·수동 판정 워크플로·인증 준비 보고서는 [a11ychk.com](https://www.a11ychk.com)에서 이용할 수 있습니다.",
  ].join("\n");

const KO_SITE_ONLY = [
    "## A11y Check — 자동 접근성 검사 결과",
    "",
    "- 검사 페이지: 3개 / 자동 검사 준수율: **71.4%**",
    "- 위반: 규칙 0종 · 요소 0개",
    "- 심각도별 요소: 치명적 0 · 심각 0 · 보통 0 · 경미 0",
    "- 기준: WCAG 2.2 AA + KWCAG 2.2 (axe-core v4.12.1 + 자체 규칙)",
    "",
    "페이지별 자동 검사 위반은 없습니다. 아래 사이트 수준 검사 결과를 확인하세요.",
    "",
    "### 사이트 수준 검사",
    "",
    "검사한 페이지 여러 개를 견주어 판정한 항목입니다. 준수율에는 반영하고 실패 판정(fail-on)에는 넣지 않습니다.",
    "",
    "| 항목 | 기준 | 내용 |",
    "|---|---|---|",
    "| 페이지 제목이 모두 같습니다 (`a11ychk:page-title-unique`) | WCAG 2.4.2 | 표본 3개 페이지의 제목이 모두 \"같은 \\| 제목\"로 동일합니다. |",
    "",
    "사이트 단위 검사·수동 판정 워크플로·인증 준비 보고서는 [a11ychk.com](https://www.a11ychk.com)에서 이용할 수 있습니다.",
  ].join("\n");

const KO_CLEAN = [
    "## A11y Check — 자동 접근성 검사 결과",
    "",
    "- 검사 페이지: 3개 / 자동 검사 준수율: **100%**",
    "- 위반: 규칙 0종 · 요소 0개",
    "- 심각도별 요소: 치명적 0 · 심각 0 · 보통 0 · 경미 0",
    "- 기준: WCAG 2.2 AA + KWCAG 2.2 (axe-core v4.12.1 + 자체 규칙)",
    "",
    "자동 검사 위반이 없습니다. (자동 도구는 일부 기준만 검출합니다 — 수동 점검 병행 권장)",
    "",
    "사이트 단위 검사·수동 판정 워크플로·인증 준비 보고서는 [a11ychk.com](https://www.a11ychk.com)에서 이용할 수 있습니다.",
  ].join("\n");

describe("스텝 요약 — 한국어는 예전 출력 그대로", () => {
  it("위반·사이트 수준 검사·권고·검사하지 못한 페이지가 모두 있는 요약", () => {
    expect(renderSummaryMarkdown(full, "ko")).toBe(KO_FULL);
  });

  it("페이지별 위반은 없고 사이트 수준 검사만 실패한 요약", () => {
    expect(renderSummaryMarkdown(siteOnly, "ko")).toBe(KO_SITE_ONLY);
  });

  it("위반이 없는 요약", () => {
    expect(renderSummaryMarkdown(clean, "ko")).toBe(KO_CLEAN);
  });
});

describe("스텝 요약 — 영어", () => {
  // 실패한 주소는 페이지 유래 값이다(마스크 목록의 한글 주소 대신 여기서는 한글 경로를 하나 더 넣어 본다)
  const withKoreanFailure: SummaryData = {
    ...full,
    failedUrls: [{ url: "https://example.com/없는페이지", reason: "page.goto: net::ERR_CONNECTION_REFUSED" }],
  };

  it.each([
    ["전부 있는 요약", withKoreanFailure],
    ["사이트 수준 검사만", siteOnly],
    ["위반 없음", clean],
  ])("%s: 한글이 없다", (_label, data) => {
    expect(leaks(renderSummaryMarkdown(data, "en"))).toEqual([]);
  });

  it("자체 규칙 진단문·제목·심각도·링크가 영어다", () => {
    const md = renderSummaryMarkdown(full, "en");
    expect(md).toContain("## A11y Check — Automated accessibility scan results");
    expect(md).toContain("- Pages scanned: 3 / Automated pass rate: **71.4%**");
    expect(md).toContain("- Elements by severity: Critical 3 · Serious 5 · Moderate 1 · Minor 0");
    expect(md).toContain("- Standards: WCAG 2.2 AA (axe-core v4.12.1 + custom rules)");
    expect(md).toContain("| Critical | Images must have alternate text (`image-alt`) | 3 | WCAG 1.1.1 |");
    expect(md).toContain("| Serious | Text contrast is insufficient (`color-contrast`) | 5 | WCAG 1.4.3 |");
    // WCAG에 대응하지 않는 규칙은 기준 칸을 줄표로 적는다
    expect(md).toContain("| Moderate | The markup has structure errors (`a11ychk:markup-validity`) | 1 | — |");
    expect(md).toContain('All 3 sampled pages have the same title, "같은 \\| 제목".');
    expect(md).toContain("[a11ychk.com](https://www.a11ychk.com/en)");
  });

  it.each([
    ["전부 있는 요약", full],
    ["사이트 수준 검사만", siteOnly],
    ["위반 없음", clean],
  ])("%s: 기준을 WCAG로만 적고 KWCAG가 없다", (_label, data) => {
    expect(renderSummaryMarkdown(data, "en")).not.toMatch(/KWCAG|Checkpoint/i);
  });

  it("영어 요약에는 한국어 제목이 아니라 영어 제목을 쓴다", () => {
    const md = renderSummaryMarkdown(full, "en");
    expect(md).toContain("All page titles are the same");
    expect(md).not.toContain("페이지 제목이 모두 같습니다");
  });
});

describe("로그·주석 문구", () => {
  it("한국어는 예전과 같다", () => {
    const m = actionMessages("ko");
    expect(m.urlsEmpty()).toBe("::error::urls 입력이 비어 있습니다. 검사할 페이지 URL을 한 줄에 하나씩 지정하세요.");
    expect(m.failOnInvalid("x", ["any", "none"])).toBe('::error::fail-on 값이 올바르지 않습니다: "x" (허용: any, none)');
    expect(m.tooManyUrls(25, 20)).toBe("::warning::URL이 25개라 앞 20개만 검사합니다.");
    expect(m.allFailed()).toBe("::error::모든 URL을 검사하지 못했습니다. 위 ✗ 줄에서 URL별 사유를 확인하세요.");
    expect(m.gateExceeded("serious", 4)).toBe("::error::접근성 위반 기준(fail-on: serious) 초과 — 해당 요소 4개. 위 요약을 확인하세요.");
    expect(m.runFailedPrefix()).toBe("::error::검사 실행 실패:");
  });

  it("영어에는 한글이 없다", () => {
    const m = actionMessages("en");
    const all = [
      m.urlsEmpty(),
      m.failOnInvalid("x", ["any", "none"]),
      m.tooManyUrls(25, 20),
      m.allFailed(),
      m.gateExceeded("serious", 4),
      m.runFailedPrefix(),
    ];
    expect(hangulLeaks(all)).toEqual([]);
    expect(all.every((line) => line.startsWith("::error::") || line.startsWith("::warning::"))).toBe(true);
  });

  it("lang 입력 해석", () => {
    expect(parseLang(undefined)).toBe("ko");
    expect(parseLang("")).toBe("ko");
    expect(parseLang(" en ")).toBe("en");
    expect(parseLang("ko")).toBe("ko");
    expect(parseLang("fr")).toBeNull();
  });
});

describe("WCAG 2.2 기준 칸 — 폐기된 4.1.1", () => {
  // 실제 흐름에서 4.1.1만 걸린 규칙은 영어에서 권고로 빠지지만(run.ts의 partitionAdvisory), 표가 혼자서도 4.1.1을 싣지 않는지 본다
  const data: SummaryData = {
    ...full,
    rules: [
      rule("duplicate-id-aria", "critical", 2, { ...entry("ARIA가 참조하는 id가 중복됩니다", "IDs used in ARIA must be unique", ["4.1.1"], ["valid-markup"]), wcag22: ["4.1.2"] }),
      rule("duplicate-id-active", "serious", 1, entry("조작 가능한 요소의 id가 중복됩니다", "IDs of active elements must be unique", ["4.1.1"], ["valid-markup"])),
    ],
  };

  it("영어는 duplicate-id-aria를 4.1.2로, 4.1.1만 걸린 규칙은 줄표로 적고 4.1.1을 싣지 않는다", () => {
    const md = renderSummaryMarkdown(data, "en");
    expect(md).toContain("| IDs used in ARIA must be unique (`duplicate-id-aria`) | 2 | WCAG 4.1.2 |");
    expect(md).toContain("| IDs of active elements must be unique (`duplicate-id-active`) | 1 | — |");
    // 기준 칸(표의 줄)에는 4.1.1이 없다 — 권고 절의 까닭 설명에만 나온다
    expect(md.split("\n").filter((l) => l.startsWith("|") && l.includes("4.1.1"))).toEqual([]);
  });

  it("한국어는 예전 매핑(WCAG 4.1.1 · KWCAG) 그대로다", () => {
    const md = renderSummaryMarkdown(data, "ko");
    expect(md).toContain("(`duplicate-id-aria`) | 2 | WCAG 4.1.1 · KWCAG");
    expect(md).toContain("(`duplicate-id-active`) | 1 | WCAG 4.1.1 · KWCAG");
  });

  it("영어 권고 절은 4.1.1이 WCAG 2.2에서 빠졌다는 까닭을 적는다", () => {
    expect(renderSummaryMarkdown(full, "en")).toContain("map only to 4.1.1 Parsing, which WCAG 2.2 removed");
  });
});
