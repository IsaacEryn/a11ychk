/**
 * 한국어(기본) 도구 결과가 언어 지원을 넣기 전과 같은지 전체 일치로 본다.
 *
 * golden/ko-output.json은 이 변경 전의 코드(git HEAD의 src/scan.ts·sample.ts·score.ts)에 같은 입력을
 * 넣어 뽑은 값이다: runScanTool·runCrawlSampleTool은 검사·표본 수집 부분(scanUrls·buildSample)만 같은
 * 값으로 바꿔 돌렸고, buildScore·renderScoreText는 그대로 불렀다. 이 파일을 고칠 때는 한국어 출력이
 * 바뀌는 것이니 의도한 변경인지 먼저 확인한다.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AXE_VERSION, aggregateScan, siteLevelOptions, type SampleResult } from "@a11ychk/core";
import { buildCrawlResult } from "../src/sample";
import { buildScanResult } from "../src/scan";
import { buildScore, renderScoreText } from "../src/score";
import { FAILED_URLS, KOREAN_PAGES, KOREAN_SIGNATURES } from "./helpers/langFixtures";

const golden = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "golden", "ko-output.json"), "utf8"));

const crawlSample: SampleResult = {
  pages: [
    { url: "https://example.com/", category: "home", sampleType: "structured" },
    { url: "https://example.com/blog/a", category: "content", sampleType: "structured", isRepeating: true },
    { url: "https://example.com/contact", category: "contact", sampleType: "random" },
  ],
  technologies: ["HTML", "React"],
  sampleMethod: "구조 표본 2개(후보가 적어 무작위 표본 없음)",
  methodSpec: { kind: "crawl", structured: 2, random: 1 },
  source: "sitemap",
};

describe("한국어 결과 — 변경 전 출력과 전체 일치", () => {
  it("scan 도구: text와 structuredContent", () => {
    const r = buildScanResult({ pages: KOREAN_PAGES, failedUrls: FAILED_URLS, signatures: KOREAN_SIGNATURES }, "ko", "https://example.com/");
    expect(r.text).toBe(golden.scan.text);
    expect(JSON.parse(JSON.stringify(r.structuredContent))).toEqual(golden.scan.structuredContent);
  });

  it("crawl_sample: text와 structuredContent", () => {
    const r = buildCrawlResult(crawlSample, "ko", "https://example.com/");
    expect(r.text).toBe(golden.crawl.text);
    expect(JSON.parse(JSON.stringify(r.structuredContent))).toEqual(golden.crawl.structuredContent);
  });

  it("score 도구: 수치와 요약문", () => {
    const summary = aggregateScan(KOREAN_PAGES, AXE_VERSION, siteLevelOptions(KOREAN_SIGNATURES, 2));
    const score = buildScore({
      pages: KOREAN_PAGES,
      summary,
      failedUrls: FAILED_URLS,
      siteLevelChecks: true,
      truncated: true,
      version: "0.0.0",
      lang: "ko",
    });
    expect(JSON.parse(JSON.stringify(score))).toEqual(golden.score);
    expect(renderScoreText(score, "ko")).toBe(golden.scoreText);
  });
});
