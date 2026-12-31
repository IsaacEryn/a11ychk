import { describe, expect, it } from "vitest";
import { aggregateScan } from "../src/report/aggregate";
import { KWCAG_ITEMS } from "../src/catalog/kwcag";
import type { PageScanResult } from "../src/types";

function page(partial: Partial<PageScanResult>): PageScanResult {
  return {
    url: "https://example.com/",
    violations: [],
    passes: [],
    incomplete: [],
    scannedAt: new Date().toISOString(),
    ...partial,
  };
}

describe("aggregateScan", () => {
  it("빈 결과", () => {
    const s = aggregateScan([], "4.10.0");
    expect(s.totalViolations).toBe(0);
    expect(s.complianceRate).toBe(0);
    expect(s.kwcagMatrix).toHaveLength(33);
  });

  it("impact·규칙별 노드 수 집계", () => {
    const s = aggregateScan(
      [
        page({
          violations: [
            {
              ruleId: "image-alt",
              impact: "critical",
              tags: ["wcag2a", "wcag111"],
              helpUrl: "",
              nodes: [
                { selector: "img:nth-child(1)", html: "<img>", failureSummary: "" },
                { selector: "img:nth-child(2)", html: "<img>", failureSummary: "" },
              ],
            },
          ],
          passes: ["html-has-lang", "document-title"],
        }),
      ],
      "4.10.0",
    );
    expect(s.totalViolations).toBe(1);
    expect(s.totalViolationNodes).toBe(2);
    expect(s.byImpact.critical).toBe(2);
    expect(s.byRule["image-alt"]).toBe(2);
    // 통과 2규칙 / 검사 3규칙 = 66.7%
    expect(s.complianceRate).toBeCloseTo(66.7, 1);
  });

  it("모범 사례(best-practice) 위반은 준수율에 넣지 않고 bestPractice로 분리한다", () => {
    // region·heading-order 등은 WCAG 성공기준 매핑이 없어 적합성 판정에 넣지 않는다
    const s = aggregateScan(
      [
        page({
          violations: [
            {
              ruleId: "region",
              impact: "moderate",
              tags: ["cat.keyboard", "best-practice"],
              helpUrl: "",
              nodes: [{ selector: "div", html: "<div>", failureSummary: "" }],
            },
          ],
          passes: ["image-alt"],
        }),
      ],
      "4.10.0",
      { conformanceTarget: "AA" },
    );
    // 위반 수·요소는 집계되지만
    expect(s.totalViolations).toBe(1);
    // WCAG 매트릭스에는 failed 성공기준이 없어 통합 준수율이 떨어지지 않는다
    expect(s.wcagMatrix.some((r) => r.outcome === "failed")).toBe(false);
    expect(s.scores?.combined.failed).toBe(0);
    // KWCAG 축도 region(6.4.1)을 fail로 잡지 않는다 (축 간 일치)
    expect(s.kwcagMatrix.find((r) => r.itemId === "skip-repeated-blocks")?.status).not.toBe("fail");
    // 별도 권고 목록에 담긴다
    expect(s.bestPractice).toEqual([{ ruleId: "region", count: 1 }]);
  });

  it("성공기준 매핑이 있는 위반은 준수율에 반영되고 bestPractice에 없다", () => {
    const s = aggregateScan(
      [
        page({
          violations: [
            {
              ruleId: "color-contrast",
              impact: "serious",
              tags: ["wcag2aa", "wcag143"],
              helpUrl: "",
              nodes: [{ selector: "p", html: "<p>", failureSummary: "" }],
            },
          ],
        }),
      ],
      "4.10.0",
      { conformanceTarget: "AA" },
    );
    expect(s.wcagMatrix.find((r) => r.scId === "1.4.3")?.outcome).toBe("failed");
    expect(s.scores?.combined.failed).toBeGreaterThanOrEqual(1);
    expect(s.bestPractice).toBeUndefined();
  });

  it("한 페이지라도 위반이면 해당 규칙은 위반으로 집계", () => {
    const s = aggregateScan(
      [
        page({ passes: ["image-alt"] }),
        page({
          url: "https://example.com/b",
          violations: [
            {
              ruleId: "image-alt",
              impact: "critical",
              tags: [],
              helpUrl: "",
              nodes: [{ selector: "img", html: "<img>", failureSummary: "" }],
            },
          ],
        }),
      ],
      "4.10.0",
    );
    expect(s.complianceRate).toBe(0);
    const row = s.kwcagMatrix.find((r) => r.itemId === "alternative-text");
    expect(row?.status).toBe("fail");
    expect(row?.violationCount).toBe(1);
    expect(row?.ruleIds).toContain("image-alt");
  });

  it("매트릭스는 슬러그 키·공식 순서다", () => {
    const s = aggregateScan([page({})], "4.10.0");
    expect(s.kwcagMatrix.map((r) => r.itemId)).toEqual(KWCAG_ITEMS.map((i) => i.slug));
    expect(s.kwcagMatrix.slice(0, 3).map((r) => r.itemId)).toEqual([
      "alternative-text",
      "captions-for-multimedia",
      "table-structure",
    ]);
  });

  it("완전 수동 항목은 manual 상태", () => {
    const s = aggregateScan([page({})], "4.10.0");
    const auth = s.kwcagMatrix.find((r) => r.itemId === "accessible-authentication"); // 접근 가능한 인증
    expect(auth?.status).toBe("manual");
  });

  it("full 커버 항목이 통과하면 pass 상태", () => {
    const s = aggregateScan([page({ passes: ["html-has-lang"] })], "4.10.0");
    const lang = s.kwcagMatrix.find((r) => r.itemId === "language-of-page");
    expect(lang?.status).toBe("pass");
  });
});

describe("WCAG 2.2 SC 매트릭스 (WCAG-EM)", () => {
  it("AA 목표 시 A+AA 성공기준 전부 포함", () => {
    const s = aggregateScan([], "4.10.0", { conformanceTarget: "AA" });
    expect(s.wcagMatrix.length).toBe(55);
    // 자동 결과가 없으면 전부 notChecked
    expect(s.wcagMatrix.every((r) => r.outcome === "notChecked")).toBe(true);
  });

  it("A 목표 시 A 성공기준만 포함", () => {
    const s = aggregateScan([], "4.10.0", { conformanceTarget: "A" });
    expect(s.wcagMatrix.every((r) => r.scId)).toBe(true);
    expect(s.wcagMatrix.length).toBeLessThan(40);
  });

  it("위반 규칙의 SC는 failed, 통과 규칙의 SC는 passed", () => {
    const s = aggregateScan(
      [
        page({
          violations: [
            {
              ruleId: "color-contrast", // → 1.4.3
              impact: "serious",
              tags: [],
              helpUrl: "",
              nodes: [{ selector: "p", html: "<p>", failureSummary: "" }],
            },
          ],
          passes: ["html-has-lang"], // → 3.1.1
        }),
      ],
      "4.10.0",
      { conformanceTarget: "AA" },
    );
    expect(s.wcagMatrix.find((r) => r.scId === "1.4.3")?.outcome).toBe("failed");
    expect(s.wcagMatrix.find((r) => r.scId === "3.1.1")?.outcome).toBe("passed");
    // 자동 규칙이 없는 SC는 notChecked (수동 필요)
    expect(s.wcagMatrix.find((r) => r.scId === "1.2.2")?.outcome).toBe("notChecked");
  });

  it("incomplete 규칙의 SC는 cannotTell", () => {
    const s = aggregateScan([page({ incomplete: ["color-contrast"] })], "4.10.0", { conformanceTarget: "AA" });
    expect(s.wcagMatrix.find((r) => r.scId === "1.4.3")?.outcome).toBe("cannotTell");
  });

  it("사이트 검사 결과(siteChecks)를 규칙 세트로 편입해 매트릭스에 반영", () => {
    const s = aggregateScan([page({})], "4.10.0", {
      conformanceTarget: "AA",
      siteChecks: [
        { ruleId: "a11ychk:page-title-unique", outcome: "failed", count: 3, nodes: [] }, // → 2.4.2
        { ruleId: "a11ychk:multiple-ways", outcome: "passed", count: 0, nodes: [] }, // → 2.4.5
      ],
    });
    expect(s.wcagMatrix.find((r) => r.scId === "2.4.2")?.outcome).toBe("failed");
    expect(s.wcagMatrix.find((r) => r.scId === "2.4.2")?.violationCount).toBe(3);
    expect(s.wcagMatrix.find((r) => r.scId === "2.4.5")?.outcome).toBe("passed");
  });

  it("자동·수동·통합 세 준수율 계산 (점검자 판정이 통합에서 우선)", () => {
    const s = aggregateScan(
      [
        page({
          violations: [
            { ruleId: "color-contrast", impact: "serious", tags: [], helpUrl: "", nodes: [{ selector: "p", html: "<p>", failureSummary: "" }] }, // 1.4.3 fail
          ],
          passes: ["html-has-lang"], // 3.1.1 pass
        }),
      ],
      "4.10.0",
      {
        conformanceTarget: "AA",
        // 점검자가 1.4.3을 통과로 뒤집고, 자동 미확인 1.2.2를 위반으로 판정
        reviews: { wcag: { "1.4.3": "passed", "1.2.2": "failed" }, kwcag: {} },
      },
    );
    // 자동: 1통과(3.1.1) / 1위반(1.4.3)
    expect(s.scores?.automated.passed).toBe(1);
    expect(s.scores?.automated.failed).toBe(1);
    expect(s.scores?.automated.rate).toBe(50);
    // 수동: 1통과(1.4.3) / 1위반(1.2.2)
    expect(s.scores?.manual.passed).toBe(1);
    expect(s.scores?.manual.failed).toBe(1);
    // 통합: 1.4.3은 점검자 통과로, 1.2.2는 점검자 위반, 3.1.1 자동 통과 → 2통과 1위반
    expect(s.scores?.combined.passed).toBe(2);
    expect(s.scores?.combined.failed).toBe(1);
  });

  it("notPresentScs — 미디어 없으면 1.2.x는 해당 없음, KWCAG 5.2.1은 not-applicable, 자동 점수에 충족으로 반영", () => {
    const s = aggregateScan([page({ passes: ["html-has-lang"] })], "4.10.0", {
      conformanceTarget: "AA",
      notPresentScs: ["1.2.1", "1.2.2", "1.2.3", "1.2.4", "1.2.5"],
    });
    expect(s.wcagMatrix.find((r) => r.scId === "1.2.1")?.outcome).toBe("notPresent");
    expect(s.wcagMatrix.find((r) => r.scId === "1.2.5")?.outcome).toBe("notPresent");
    // 5.2.1(자막 제공)은 1.2.1~1.2.3 대응 → 해당 없음
    expect(s.kwcagMatrix.find((r) => r.itemId === "captions-for-multimedia")?.status).toBe("not-applicable");
    // 자동 점수: 3.1.1 통과 + 1.2.x 5건 해당없음 = 6건 충족
    expect(s.scores?.automated.passed).toBe(6);
  });

  it("마크업 유효성 위반은 KWCAG 8.1.1을 fail로 만든다", () => {
    const s = aggregateScan(
      [
        page({
          violations: [
            {
              ruleId: "a11ychk:markup-validity",
              impact: "moderate",
              tags: [],
              helpUrl: "",
              nodes: [{ selector: "3:5", html: "<div>", failureSummary: "닫는 태그가 없습니다." }],
            },
          ],
        }),
      ],
      "4.10.0",
    );
    const row = s.kwcagMatrix.find((r) => r.itemId === "valid-markup");
    expect(row?.status).toBe("fail");
    expect(row?.ruleIds).toContain("a11ychk:markup-validity");
  });

  it("마크업 유효성 통과는 KWCAG 8.1.1을 pass로 만든다 (id 없는 페이지 포함)", () => {
    const s = aggregateScan(
      [page({ passes: ["a11ychk:markup-validity", "a11ychk:duplicate-id"] })],
      "4.10.0",
    );
    // autoCoverage가 full이므로 자동 통과가 곧 pass
    expect(s.kwcagMatrix.find((r) => r.itemId === "valid-markup")?.status).toBe("pass");
  });

  it("sample 요약을 전달하면 summary.sample에 포함", () => {
    const s = aggregateScan([], "4.10.0", {
      sample: {
        structuredCount: 5,
        randomCount: 1,
        processCount: 0,
        method: "seeded-random",
        technologies: ["HTML", "CSS"],
        randomSurfacedNewRules: [],
      },
    });
    expect(s.sample?.structuredCount).toBe(5);
    expect(s.sample?.technologies).toContain("HTML");
  });
});

describe("WCAG 2.2 매핑 — 폐기된 4.1.1은 세지 않고, duplicate-id-aria는 4.1.2로 센다", () => {
  const violation = (ruleId: string, tags: string[]) => ({
    ruleId,
    impact: "critical" as const,
    tags,
    helpUrl: "",
    nodes: [{ selector: "#a", html: "<div id=a>", failureSummary: "" }],
  });

  it("duplicate-id-aria만 실패하면 WCAG 매트릭스 4.1.2가 실패하고 4.1.1 행은 없다", () => {
    const s = aggregateScan([page({ violations: [violation("duplicate-id-aria", ["wcag2a", "wcag412"])] })], "4.12.0");
    const row = s.wcagMatrix?.find((r) => r.scId === "4.1.2");
    expect(row?.outcome).toBe("failed");
    expect(row?.ruleIds).toEqual(["duplicate-id-aria"]);
    expect(s.wcagMatrix?.some((r) => r.scId === "4.1.1")).toBe(false);
    // KWCAG 쪽은 예전 그대로 — 마크업 오류 방지(valid-markup) 위반
    const kw = s.kwcagMatrix.find((r) => r.itemId === "valid-markup");
    expect(kw?.status).toBe("fail");
    expect(kw?.ruleIds).toEqual(["duplicate-id-aria"]);
    expect(s.bestPractice).toBeUndefined();
  });

  it("4.1.1만 걸린 규칙(마크업 오류·문서 id 중복·조작 요소 id 중복)은 어떤 WCAG 행에도 들어가지 않고 KWCAG는 그대로 실패", () => {
    for (const [ruleId, tags] of [
      ["a11ychk:markup-validity", []],
      ["a11ychk:duplicate-id", []],
      ["duplicate-id-active", ["wcag2a-obsolete", "wcag411", "deprecated"]],
      // 카탈로그에 없는 규칙이 axe 태그로 4.1.1만 달고 와도 같다
      ["duplicate-id", ["wcag2a-obsolete", "wcag411"]],
    ] as const) {
      const s = aggregateScan([page({ violations: [violation(ruleId, [...tags])] })], "4.12.0");
      expect(s.wcagMatrix?.filter((r) => r.ruleIds.includes(ruleId))).toEqual([]);
      if (ruleId !== "duplicate-id") {
        expect(s.kwcagMatrix.find((r) => r.itemId === "valid-markup")?.status).toBe("fail");
      }
      // 저장되는 권고 목록은 바뀌지 않는다(한국어 출력은 이 규칙을 위반으로 보인다)
      expect(s.bestPractice).toBeUndefined();
    }
  });
});
