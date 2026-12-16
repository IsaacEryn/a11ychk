import { describe, expect, it } from "vitest";
import { aggregateScan, automatedComplianceRate, type Finding, type PageScanResult } from "@a11ychk/core";
import { buildScore, renderScoreText } from "../src/score";

const finding = (ruleId: string, tags: string[]): Finding => ({
  ruleId,
  impact: "serious",
  tags,
  helpUrl: "https://example.test/help",
  nodes: [{ selector: "img.hero", html: '<img class="hero" src="a.png">', failureSummary: "대체 텍스트 없음" }],
});

const page = (url: string, violations: Finding[], passes: string[]): PageScanResult => ({
  url,
  violations,
  passes,
  incomplete: [],
  scannedAt: "2026-11-25T00:00:00.000Z",
});

// 두 쪽 가운데 한 쪽에만 대체 텍스트 위반이 있고, 기본 언어 표시는 두 쪽 다 통과한 결과
const pages = [
  page("file:///out/a.html", [finding("image-alt", ["wcag2a", "wcag111"])], ["html-has-lang", "document-title"]),
  page("file:///out/b.html", [], ["html-has-lang", "document-title", "image-alt"]),
];
const summary = aggregateScan(pages, "4.10.3");
const input = {
  pages,
  summary,
  failedUrls: [],
  siteLevelChecks: true,
  truncated: false,
  version: "0.3.0",
  lang: "ko" as const,
};

describe("buildScore — 검사 결과에서 수치만 뽑는다", () => {
  it("전체 자동 점검 준수율은 다른 도구가 내는 값과 같다", () => {
    expect(buildScore(input).automatedComplianceRate).toBe(automatedComplianceRate(summary));
  });

  it("KWCAG 검사항목 33개를 일련번호 순서로 싣는다", () => {
    const { kwcag } = buildScore(input);
    expect(kwcag).toHaveLength(33);
    expect(kwcag.map((k) => k.serial)).toEqual(Array.from({ length: 33 }, (_, i) => i + 1));
    expect(kwcag[0]).toMatchObject({ ksNo: "5.1.1", slug: "alternative-text", name: "적절한 대체 텍스트 제공" });
  });

  it("위반이 나온 항목은 위반한 페이지 수와 페이지 준수율을 싣는다", () => {
    const alt = buildScore(input).kwcag.find((k) => k.slug === "alternative-text");
    expect(alt).toMatchObject({ status: "fail", violationNodes: 1, violatedPages: 1, pageRate: 50 });
  });

  it("자동으로 통과까지 판정하는 항목은 위반이 없으면 100이다", () => {
    const lang = buildScore(input).kwcag.find((k) => k.slug === "language-of-page");
    expect(lang).toMatchObject({ status: "pass", autoCoverage: "full", violatedPages: 0, pageRate: 100 });
  });

  it("자동 규칙이 없는 항목은 비율을 비워 둔다", () => {
    const item = buildScore(input).kwcag.find((k) => k.slug === "clear-instructions");
    expect(item).toMatchObject({ status: "manual", autoCoverage: "none", pageRate: null });
  });

  it("WCAG 성공기준별 판정을 싣는다", () => {
    const { wcag } = buildScore(input);
    expect(wcag.find((w) => w.sc === "1.1.1")).toEqual({ sc: "1.1.1", name: "비텍스트 콘텐츠", level: "A", outcome: "failed", violationNodes: 1 });
    expect(wcag.find((w) => w.sc === "3.1.1")).toEqual({ sc: "3.1.1", name: "페이지 언어", level: "A", outcome: "passed", violationNodes: 0 });
  });

  it("영어로 요청하면 성공기준 이름을 영어로 싣는다", () => {
    const { wcag } = buildScore({ ...input, lang: "en" });
    expect(wcag.find((w) => w.sc === "1.4.3")).toMatchObject({ name: "Contrast (Minimum)", level: "AA" });
  });

  it("영어로 요청하면 성공기준 이름을 영어로 싣는다", () => {
    const { wcag } = buildScore({ ...input, lang: "en" });
    expect(wcag.find((w) => w.sc === "1.4.3")).toMatchObject({ name: "Contrast (Minimum)", level: "AA" });
  });

  it("검사 조건(도구 버전·axe 버전·페이지 수)을 함께 싣는다", () => {
    const r = buildScore(input);
    expect(r.tool).toEqual({ name: "@a11ychk/mcp", version: "0.3.0", axeVersion: "4.10.3" });
    expect(r.scannedPages).toBe(2);
    expect(r.siteLevelChecks).toBe(true);
  });

  it("개선 가이드나 위반 요소의 위치·HTML은 싣지 않는다", () => {
    const json = JSON.stringify(buildScore(input));
    expect(json).not.toContain("guide");
    expect(json).not.toContain("img.hero");
    expect(json).not.toContain("대체 텍스트 없음");
    expect(json).not.toContain("example.test/help");
  });

  it("검사한 페이지가 없으면 준수율을 0이 아니라 빈 값으로 낸다", () => {
    const failedUrls = [{ url: "file:///out/a.html", reason: "열지 못함" }];
    const r = buildScore({ ...input, pages: [], summary: aggregateScan([], "4.10.3"), failedUrls, siteLevelChecks: false });
    expect(r.automatedComplianceRate).toBeNull();
    expect(r.kwcag.every((k) => k.pageRate === null)).toBe(true);
    expect(r.failedUrls).toEqual(failedUrls);
  });

  it("영어로 요청하면 항목 이름을 영어로 싣는다", () => {
    expect(buildScore({ ...input, lang: "en" }).kwcag[0]!.name).toBe("Appropriate alternative text");
  });

  // 판정은 위반인데 비율이 100이면 수치만 보는 사람은 지킨 것으로 읽는다
  it("사이트 수준 검사로만 위반이 난 항목은 모든 페이지의 위반으로 싣는다", () => {
    const sameTitle = [
      page("file:///out/a.html", [], ["html-has-lang", "document-title"]),
      page("file:///out/b.html", [], ["html-has-lang", "document-title"]),
    ];
    const siteSummary = aggregateScan(sameTitle, "4.10.3", {
      siteChecks: [{ ruleId: "a11ychk:page-title-unique", outcome: "failed", count: 2, nodes: [] }],
    });
    const title = buildScore({ ...input, pages: sameTitle, summary: siteSummary }).kwcag.find(
      (k) => k.slug === "page-frame-and-content-titles",
    );
    expect(title).toMatchObject({ status: "fail", violatedPages: 2, pageRate: 0 });
  });

  it("대상이 상한을 넘어 앞부분만 쟀는지를 싣는다", () => {
    expect(buildScore(input).truncated).toBe(false);
    expect(buildScore({ ...input, truncated: true }).truncated).toBe(true);
  });
});

describe("renderScoreText — 사람이 읽는 수치 요약", () => {
  it("첫 줄에 검사 페이지 수와 전체 준수율을 둔다", () => {
    const r = buildScore(input);
    expect(renderScoreText(r, "ko").split("\n")[0]).toBe(
      `검사 페이지: 2 / 자동 검사 준수율: ${r.automatedComplianceRate}%`,
    );
  });

  it("비율을 낸 항목만 한 줄씩 적는다", () => {
    const text = renderScoreText(buildScore(input), "ko");
    expect(text).toContain("- 검사항목 1 적절한 대체 텍스트 제공 (5.1.1): 50% — 위반 1쪽");
    expect(text).toContain("- 검사항목 25 기본 언어 표시 (7.1.1): 100%");
    expect(text).not.toContain("명확한 지시사항 제공 (5.3.3):");
  });

  it("비율을 내지 않은 항목은 까닭별로 개수를 적는다", () => {
    // 33항목 = 비율을 낸 2(대체 텍스트 위반, 기본 언어 통과) + 자동 규칙 없음 12
    //        + 해당 콘텐츠 없음 1(마크업 오류 방지 — 결과가 없는 전부 자동 항목) + 사람 확인 18
    const text = renderScoreText(buildScore(input), "ko");
    expect(text).toContain("자동 규칙이 없는 항목: 12개");
    expect(text).toContain("해당하는 콘텐츠가 없는 항목: 1개");
    expect(text).toContain("위반이 나오지 않았지만 사람이 확인해야 하는 항목: 18개");
  });

  it("여러 쪽을 한 사이트로 보고 검사했음을 알린다", () => {
    expect(renderScoreText(buildScore(input), "ko")).toContain("사이트 수준 검사");
    expect(renderScoreText(buildScore({ ...input, siteLevelChecks: false }), "ko")).not.toContain("사이트 수준 검사");
  });

  // 잘린 채 나온 수치를 온전한 결과물의 수치로 읽으면 안 된다
  it("대상이 상한을 넘어 앞부분만 쟀으면 몇 쪽만 쟀는지 알린다", () => {
    expect(renderScoreText(buildScore({ ...input, truncated: true }), "ko")).toContain("앞 2쪽만 쟀습니다");
    expect(renderScoreText(buildScore({ ...input, truncated: true, lang: "en" }), "en")).toContain(
      "only the first 2 were scored",
    );
    expect(renderScoreText(buildScore(input), "ko")).not.toContain("쪽만 쟀습니다");
  });

  it("검사한 페이지가 없으면 준수율 대신 검사하지 못했다는 안내를 앞세운다", () => {
    const failedUrls = [{ url: "file:///out/a.html", reason: "열지 못함" }];
    const r = buildScore({ ...input, pages: [], summary: aggregateScan([], "4.10.3"), failedUrls, siteLevelChecks: false });
    const text = renderScoreText(r, "ko");
    expect(text.split("\n")[0]).toContain("검사한 페이지가 없습니다");
    expect(text).not.toContain("자동 검사 준수율");
    expect(text).toContain("file:///out/a.html — 열지 못함");
  });

  it("자동 검사 수치이지 준수 판정이 아님을 밝히고, 개선 안내나 서비스 링크는 붙이지 않는다", () => {
    const text = renderScoreText(buildScore(input), "ko");
    expect(text).toContain("자동 검사로 낸 수치");
    expect(text).not.toContain("guide");
    expect(text).not.toContain("a11ychk.com");
  });

  it("영어 요약도 같은 짜임이다", () => {
    const r = buildScore({ ...input, lang: "en" });
    const text = renderScoreText(r, "en");
    expect(text.split("\n")[0]).toBe(`Pages scanned: 2 / Automated compliance: ${r.automatedComplianceRate}%`);
  });

  describe("영어 텍스트는 WCAG 2.2 성공기준으로만 읽힌다", () => {
    const en = () => renderScoreText(buildScore({ ...input, lang: "en" }), "en");

    it("KWCAG와 한글이 없다", () => {
      const text = en();
      expect(text).not.toMatch(/KWCAG|Checkpoint/i);
      expect(text).not.toMatch(/[ㄱ-ㆎ가-힣]/);
    });

    it("위반한 기준은 번호·이름·수준·위반 요소 수로, 나머지는 개수로 적는다", () => {
      const text = en();
      expect(text).toContain("WCAG 2.2 success criteria:");
      expect(text).toContain("Failed (1):");
      expect(text).toContain("- 1.1.1 Non-text Content (Level A) — 1 element");
      const { wcag } = buildScore({ ...input, lang: "en" });
      const n = (o: string[]) => wcag.filter((w) => o.includes(w.outcome)).length;
      const noun = (count: number) => (count === 1 ? "criterion" : "criteria");
      const passedAll = n(["passed", "notPresent"]);
      expect(text).toContain(
        `Passed: ${passedAll} ${noun(passedAll)} (${n(["passed"])} automatically, ${n(["notPresent"])} with no applicable content)`,
      );
      // 첫 줄 "Success criteria: N passed"와 같은 수여야 한다(해당 콘텐츠 없음도 통과로 센다)
      expect(text).toMatch(new RegExp(`Success criteria: ${passedAll} passed`));
      expect(text).toContain(`Not judged automatically, so a person must check: ${n(["cannotTell", "notChecked"])} criteria`);
      // 위반 1개와 세 묶음이 55개 전체를 이룬다
      expect(1 + n(["passed"]) + n(["notPresent"]) + n(["cannotTell", "notChecked"])).toBe(wcag.length);
    });

    it("위반한 기준이 없으면 없다고 적는다", () => {
      const clean = [page("file:///out/a.html", [], ["html-has-lang"])];
      const r = buildScore({ ...input, pages: clean, summary: aggregateScan(clean, "4.10.3"), lang: "en" });
      expect(renderScoreText(r, "en")).toContain("Failed (0):\n- none");
    });

    it("structuredContent의 KWCAG 항목은 그대로 둔다", () => {
      expect(buildScore({ ...input, lang: "en" }).kwcag).toHaveLength(33);
    });

    it("한국어 텍스트에는 WCAG 성공기준 절이 없고 KWCAG 절이 그대로 있다", () => {
      const ko = renderScoreText(buildScore(input), "ko");
      expect(ko).toContain("KWCAG 항목별 페이지 준수율");
      expect(ko).not.toContain("success criteria:");
    });
  });
});
