/**
 * 검사 브라우저의 locale이 요청 언어를 따르는지 — 도구가 core에 넘기는 값을 가로채 본다.
 * ko·미지정은 예전 고정값 ko-KR이고 표본 수집 머리글이 없다. en은 en-US와 Accept-Language 머리글이다.
 */
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  scanUrls: vi.fn(),
  buildSample: vi.fn(),
  localFetch: vi.fn(),
}));

vi.mock("@a11ychk/core", async (importOriginal) => {
  const original = await importOriginal<typeof import("@a11ychk/core")>();
  return { ...original, scanUrls: mocks.scanUrls, buildSample: mocks.buildSample, localFetch: mocks.localFetch };
});

import { runCrawlSampleTool } from "../src/sample";
import { runScanTool } from "../src/scan";
import { runScoreTool } from "../src/score";

const emptyScan = { pages: [], failedUrls: [], signatures: [] };
const emptySample = {
  pages: [],
  technologies: [],
  sampleMethod: "",
  methodSpec: { kind: "crawl", structured: 0, random: 0 },
  source: "sitemap",
};

describe("scan_* — 검사 브라우저 locale", () => {
  it.each([
    ["ko", "ko-KR"],
    ["en", "en-US"],
  ] as const)("lang %s → %s", async (lang, locale) => {
    mocks.scanUrls.mockResolvedValue(emptyScan);
    await runScanTool(["https://example.com/"], lang, 1);
    expect(mocks.scanUrls.mock.calls.at(-1)![1]).toMatchObject({ locale });
  });
});

describe("score_* — 검사 브라우저 locale", () => {
  it.each([
    ["ko", "ko-KR"],
    ["en", "en-US"],
  ] as const)("lang %s → %s", async (lang, locale) => {
    mocks.scanUrls.mockResolvedValue(emptyScan);
    await runScoreTool(["https://example.com/"], { lang, maxUrls: 10, version: "0.0.0" });
    expect(mocks.scanUrls.mock.calls.at(-1)![1]).toMatchObject({ locale });
  });
});

describe("crawl_sample — 표본 수집 머리글", () => {
  it("en은 Accept-Language en-US를 보낸다", async () => {
    mocks.buildSample.mockResolvedValue(emptySample);
    mocks.localFetch.mockResolvedValue(new Response(""));
    await runCrawlSampleTool("https://example.com/", undefined, "en");
    const fetcher = mocks.buildSample.mock.calls.at(-1)![1].fetcher as (u: string) => Promise<Response>;
    await fetcher("https://example.com/sitemap.xml");
    expect(mocks.localFetch).toHaveBeenLastCalledWith("https://example.com/sitemap.xml", { headers: { "accept-language": "en-US" } });
  });

  it("ko는 머리글을 더하지 않는다(예전과 같다)", async () => {
    mocks.buildSample.mockResolvedValue(emptySample);
    mocks.localFetch.mockResolvedValue(new Response(""));
    await runCrawlSampleTool("https://example.com/", undefined, "ko");
    const fetcher = mocks.buildSample.mock.calls.at(-1)![1].fetcher as (u: string) => Promise<Response>;
    await fetcher("https://example.com/");
    expect(mocks.localFetch).toHaveBeenLastCalledWith("https://example.com/", { headers: {} });
  });
});
