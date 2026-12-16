/**
 * 표본 방법 문장·보조기술 기본값 — 한국어 문장 고정, 영어에 한글 없음, 옛 검사 되살리기.
 */
import { describe, expect, it } from "vitest";
import { formatSampleMethod, localizeSampleSummaryMethod, specFromLegacySample } from "../src/catalog/sampleMethod";
import { DEFAULT_BASELINE_KO, defaultBaseline, localizeBaseline } from "../src/catalog/baseline";
import type { SampleMethodSpec } from "../src/types";

const HANGUL = /[ㄱ-ㆎ가-힣]/;
const clusters = [{ templateKey: "/blog/{slug}", sampled: 2, total: 40 }];

/** 구조화 전(origin/main d5c959d) buildSample·runScan이 만들던 문장 */
const BEFORE: [SampleMethodSpec, string][] = [
  [
    { kind: "crawl", structured: 10, random: 1, clusters },
    "구조 표본 10개(공통 페이지·유형별 대표 + 반복 콘텐츠 한도 비례) + 무작위 표본 1개(전체 후보에서 시드 기반 무작위 선정, WCAG-EM 2.0 Step 3.2 — 구조 표본의 10%) — 반복 콘텐츠 1종(/blog/{slug} 2/40)",
  ],
  [{ kind: "crawl", structured: 3, random: 0 }, "구조 표본 3개(후보가 적어 무작위 표본 없음)"],
  [{ kind: "manual", count: 5, robotsSkipped: 0 }, "점검자 직접 입력 표본 5개 (WCAG-EM 2.0 Step 3.1 구조 표본)"],
  [{ kind: "manual", count: 5, robotsSkipped: 2 }, "점검자 직접 입력 표본 5개 (WCAG-EM 2.0 Step 3.1 구조 표본) — robots.txt가 허용하지 않은 2개 제외"],
  [{ kind: "timeout" }, "페이지 수집이 지연되어 루트 페이지만 검사했습니다(부분 결과)."],
];

describe("표본 방법 문장", () => {
  it.each(BEFORE)("한국어는 바꾸기 전과 같다: %j", (spec, ko) => {
    expect(formatSampleMethod(spec, "ko")).toBe(ko);
  });
  it.each(BEFORE)("영어에 한글이 없다: %j", (spec) => {
    expect(HANGUL.test(formatSampleMethod(spec, "en"))).toBe(false);
  });
  it("옛 검사(구조화 값 없음)도 영어로 되살린다", () => {
    for (const [spec, ko] of BEFORE) {
      const structuredCount = spec.kind === "crawl" ? spec.structured : spec.kind === "manual" ? spec.count : 1;
      const randomCount = spec.kind === "crawl" ? spec.random : 0;
      const legacy = { method: ko, structuredCount, randomCount, repeatingClusters: spec.kind === "crawl" ? spec.clusters : undefined };
      expect(specFromLegacySample(legacy)).toEqual(spec);
      expect(localizeSampleSummaryMethod(legacy, "en")).toBe(formatSampleMethod(spec, "en"));
      expect(localizeSampleSummaryMethod(legacy, "ko")).toBe(ko);
    }
  });
  it("영어는 1이면 단수로 쓴다", () => {
    expect(formatSampleMethod({ kind: "crawl", structured: 1, random: 0 }, "en")).toBe(
      "1 structured page (too few candidates for a random sample)",
    );
    expect(formatSampleMethod({ kind: "crawl", structured: 10, random: 1 }, "en")).toContain("+ 1 random page (");
    expect(formatSampleMethod({ kind: "manual", count: 1, robotsSkipped: 1 }, "en")).toBe(
      "1 page entered by the evaluator (WCAG-EM 2.0 Step 3.1 structured sample) — 1 excluded because robots.txt disallows it",
    );
  });
  it("모르는 한국어 문장도 영어 경로에서는 한글 없이", () => {
    const out = localizeSampleSummaryMethod({ method: "알 수 없는 방법", structuredCount: 4, randomCount: 1 }, "en");
    expect(HANGUL.test(out)).toBe(false);
  });
});

describe("보조기술 기본값", () => {
  it("한국어 기본값은 그대로", () => {
    expect(defaultBaseline("ko")).toEqual([
      "NVDA + Chrome (Windows)",
      "VoiceOver + Safari (macOS/iOS)",
      "센스리더 + Chrome (Windows)",
      "TalkBack + Chrome (Android)",
    ]);
  });
  it("영어 기본값과 영어 표시에 한글이 없다", () => {
    for (const e of defaultBaseline("en")) expect(HANGUL.test(e)).toBe(false);
    for (const e of localizeBaseline(DEFAULT_BASELINE_KO, "en")) expect(HANGUL.test(e), e).toBe(false);
  });
  it("한국어 표시는 저장 값 그대로, 모르는 값은 손대지 않는다", () => {
    expect(localizeBaseline(DEFAULT_BASELINE_KO, "ko")).toEqual([...DEFAULT_BASELINE_KO]);
    expect(localizeBaseline(["Custom AT"], "en")).toEqual(["Custom AT"]);
    expect(localizeBaseline(null, "en")).toEqual([]);
  });
});
