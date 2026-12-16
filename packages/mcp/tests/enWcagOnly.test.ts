/**
 * 영어(lang "en") 결과 텍스트는 WCAG 2.2 기준으로만 읽힌다 — KWCAG 글자가 없다.
 * structuredContent의 kwcag 필드는 기존 소비자를 위해 그대로 둔다(여기서 보지 않는다).
 * kwcag_checkpoint는 KWCAG 항목을 조회하는 도구라 이 검사에서 뺀다.
 */
import { describe, expect, it } from "vitest";
import { AXE_VERSION, RULE_CATALOG, aggregateScan, siteLevelOptions, type SampleResult } from "@a11ychk/core";
import { runFixGuideTool } from "../src/catalog";
import { buildCrawlResult } from "../src/sample";
import { buildScanResult } from "../src/scan";
import { buildScore, renderScoreText } from "../src/score";
import { FAILED_URLS, KOREAN_PAGES, KOREAN_SIGNATURES } from "./helpers/langFixtures";

const NO_KWCAG = /KWCAG|Checkpoints?\b/;

describe("영어 텍스트에 KWCAG가 없다", () => {
  it("scan_* 텍스트 — 기준 칸은 WCAG만", () => {
    const r = buildScanResult({ pages: KOREAN_PAGES, failedUrls: FAILED_URLS, signatures: KOREAN_SIGNATURES }, "en", "https://example.com/");
    expect(r.text).toContain("WCAG ");
    expect(r.text).not.toMatch(NO_KWCAG);
    // 구조화 값은 그대로 — 기존 소비자의 kwcag 필드가 남아 있다
    expect(r.structuredContent.violations.some((v) => v.kwcag.length > 0)).toBe(true);
  });

  it("scan_* 한국어 텍스트는 KWCAG를 그대로 싣는다", () => {
    const r = buildScanResult({ pages: KOREAN_PAGES, failedUrls: FAILED_URLS, signatures: KOREAN_SIGNATURES }, "ko", "https://example.com/");
    expect(r.text).toContain("KWCAG 검사항목");
  });

  it("score_* 텍스트", () => {
    const summary = aggregateScan(KOREAN_PAGES, AXE_VERSION, siteLevelOptions(KOREAN_SIGNATURES, 2));
    const score = buildScore({ pages: KOREAN_PAGES, summary, failedUrls: FAILED_URLS, siteLevelChecks: true, truncated: true, version: "0.0.0", lang: "en" });
    expect(renderScoreText(score, "en")).not.toMatch(NO_KWCAG);
  });

  it("crawl_sample 텍스트", () => {
    const sample: SampleResult = {
      pages: [{ url: "https://example.com/", category: "home", sampleType: "structured" }],
      technologies: [],
      sampleMethod: "x",
      methodSpec: { kind: "crawl", structured: 1, random: 0 },
      source: "sitemap",
    };
    expect(buildCrawlResult(sample, "en", "https://example.com/").text).not.toMatch(NO_KWCAG);
    expect(buildCrawlResult(sample, "ko", "https://example.com/").text).toContain("KWCAG 33항목 매트릭스");
  });

  it("get_fix_guide 텍스트 — 카탈로그의 모든 규칙", () => {
    const leaks = RULE_CATALOG.filter((r) => NO_KWCAG.test(runFixGuideTool(r.ruleId, "en").text)).map((r) => r.ruleId);
    expect(leaks).toEqual([]);
    expect(NO_KWCAG.test(runFixGuideTool("no-such-rule", "en").text)).toBe(false);
  });

  it("get_fix_guide의 structuredContent.kwcag와 한국어 텍스트는 그대로다", () => {
    const en = runFixGuideTool("color-contrast", "en");
    expect(en.structuredContent.kwcag).toEqual(["5.4.3"]);
    expect(runFixGuideTool("color-contrast", "ko").text).toContain("KWCAG 검사항목 8");
  });
});
