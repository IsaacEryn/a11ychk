/**
 * 검사하지 못한 페이지의 사유 — core가 한국어로 던지는 문장(빈 문서, axe 실행 오류)이 MCP scan·score와
 * Action 요약의 영어 출력에 그대로 실리지 않는지 본다. 한국어 출력에서는 사유가 그대로다.
 *
 * 사유는 core의 coreMessage()로 만든다 — 실제로 scanUrls가 failedUrls[].reason에 넣는 문장과 같다.
 * core에 새 한국어 오류 문장이 틀 밖에서 생기면 core 시험(diagnostics.test.ts)이 먼저 잡는다.
 */
import { describe, expect, it } from "vitest";
import { AXE_VERSION, aggregateScan, coreMessage, siteLevelOptions } from "@a11ychk/core";
import { renderSummaryMarkdown, type SummaryData } from "../../../action/summary";
import { buildScanResult } from "../src/scan";
import { buildScore, renderScoreText } from "../src/score";
import { KOREAN_PAGES, KOREAN_SIGNATURES, hangulLeaks } from "./helpers/langFixtures";

const FAILED = [
  { url: "https://example.com/empty", reason: coreMessage("emptyDocument", { url: "https://example.com/empty" }) },
  {
    url: "https://example.com/refresh",
    reason: coreMessage("axeRunFailed", { reason: "Execution context was destroyed, most likely because of a navigation" }),
  },
  // Playwright의 영어 오류가 사용자의 한글 경로를 인용한 경우 — 영어 문장이므로 그대로 둔다
  { url: "file:///tmp/site/a.html", reason: "page.goto: net::ERR_FILE_NOT_FOUND at file:///Users/홍길동/a.html" },
];
const KO_REASONS = FAILED.map((f) => f.reason);

/** 한글 검사 — 사유 안에서 인용된 경로(사용자 값)만 뺀다 */
const leaks = (value: unknown) => hangulLeaks(JSON.parse(JSON.stringify(value).split("file:///Users/홍길동/a.html").join("")));

describe("검사하지 못한 페이지 사유 — MCP scan", () => {
  const raw = { pages: KOREAN_PAGES, failedUrls: FAILED, signatures: KOREAN_SIGNATURES };
  it("영어 결과(text·structuredContent)에 한글이 없고 영어 사유가 나온다", () => {
    const en = buildScanResult(raw, "en", "https://example.com/");
    expect(leaks(en.text)).toEqual([]);
    expect(leaks(en.structuredContent.failedUrls)).toEqual([]);
    expect(en.text).toContain("Empty document — the page did not load");
    expect(en.text).toContain("the scan engine (axe-core) failed to run: Execution context was destroyed");
    expect(en.structuredContent.failedUrls[2]!.reason).toBe(FAILED[2]!.reason);
  });
  it("한국어 결과의 사유는 그대로다", () => {
    const ko = buildScanResult(raw, "ko", "https://example.com/");
    expect(ko.structuredContent.failedUrls.map((f) => f.reason)).toEqual(KO_REASONS);
    for (const r of KO_REASONS) expect(ko.text).toContain(r);
  });
});

describe("검사하지 못한 페이지 사유 — MCP score", () => {
  const summary = aggregateScan(KOREAN_PAGES, AXE_VERSION, siteLevelOptions(KOREAN_SIGNATURES, 2));
  const input = { pages: KOREAN_PAGES, summary, failedUrls: FAILED, siteLevelChecks: true, truncated: false, version: "0.0.0" };
  it("영어 수치 결과와 요약문에 사유 한글이 없다", () => {
    const r = buildScore({ ...input, lang: "en" });
    expect(leaks(r.failedUrls)).toEqual([]);
    const text = renderScoreText(r, "en");
    const failedSection = text.slice(text.indexOf(FAILED[0]!.url));
    expect(leaks(failedSection)).toEqual([]);
  });
  it("한국어는 사유 그대로", () => {
    expect(buildScore({ ...input, lang: "ko" }).failedUrls.map((f) => f.reason)).toEqual(KO_REASONS);
  });
});

describe("검사하지 못한 페이지 사유 — Action 요약", () => {
  const data: SummaryData = {
    pages: 1,
    complianceRate: 100,
    violationNodes: 0,
    rules: [],
    byImpact: { critical: 0, serious: 0, moderate: 0, minor: 0 },
    siteFailures: [],
    advisory: [],
    needsReview: [],
    failedUrls: FAILED,
    axeVersion: "4.12.1",
  };
  it("영어 요약에 한글이 없다", () => {
    const md = renderSummaryMarkdown(data, "en");
    expect(leaks(md)).toEqual([]);
    expect(md).toContain("- https://example.com/empty — Empty document — the page did not load");
  });
  it("한국어 요약의 사유는 그대로다", () => {
    const md = renderSummaryMarkdown(data, "ko");
    for (const f of FAILED) expect(md).toContain(`- ${f.url} — ${f.reason}`);
  });
});
