import { describe, expect, it } from "vitest";
import type { EvaluationScope, SampleSummary } from "@a11ychk/core/catalog";
import {
  baselineForExport,
  localizeSampleForExport,
  localizeScopeForExport,
  sampleMethodForExport,
} from "../src/lib/exportLocalize";

const HANGUL = /[ㄱ-ㆎ가-힣]/;

/** 저장된 모양 그대로 — 센스리더가 들어간 옛 기본 조합과 구조화 값이 없는 옛 표본 요약 */
const scope: EvaluationScope = {
  conformanceTarget: "AA",
  accessibilitySupportBaseline: [
    "NVDA + Chrome (Windows)",
    "VoiceOver + Safari (macOS/iOS)",
    "센스리더 + Chrome (Windows)",
    "TalkBack + Chrome (Android)",
  ],
  notes: "점검 메모",
};
const legacySample: SampleSummary = {
  structuredCount: 10,
  randomCount: 1,
  processCount: 0,
  method:
    "구조 표본 10개(공통 페이지·유형별 대표 + 반복 콘텐츠 한도 비례) + 무작위 표본 1개(전체 후보에서 시드 기반 무작위 선정, WCAG-EM 2.0 Step 3.2 — 구조 표본의 10%)",
  technologies: ["HTML", "CSS"],
  randomSurfacedNewRules: [],
};
const manualSample: SampleSummary = {
  ...legacySample,
  structuredCount: 5,
  randomCount: 0,
  method: "점검자 직접 입력 표본 5개 (WCAG-EM 2.0 Step 3.1 구조 표본) — robots.txt가 허용하지 않은 2개 제외",
};

describe("평가 범위 내보내기", () => {
  it("영어는 보조기술 조합에 한글이 없고 나머지 필드는 그대로", () => {
    const out = localizeScopeForExport(scope, "en")!;
    expect(out.accessibilitySupportBaseline).toContain("Sense Reader + Chrome (Windows)");
    expect(out.accessibilitySupportBaseline.some((e) => HANGUL.test(e))).toBe(false);
    expect(out.conformanceTarget).toBe("AA");
    expect(out.notes).toBe("점검 메모"); // 사용자가 쓴 값은 건드리지 않는다
    expect(Object.keys(out)).toEqual(Object.keys(scope));
    expect(scope.accessibilitySupportBaseline).toContain("센스리더 + Chrome (Windows)"); // 원본 불변
  });
  it("한국어·범위 없음은 저장 값 그대로(같은 객체)", () => {
    expect(localizeScopeForExport(scope, "ko")).toBe(scope);
    expect(localizeScopeForExport(null, "en")).toBeNull();
    expect(localizeScopeForExport(null, "ko")).toBeNull();
  });
  it("사용자가 직접 쓴 조합은 영어에서도 그대로", () => {
    const own = { ...scope, accessibilitySupportBaseline: ["사내 스크린 리더"] };
    expect(localizeScopeForExport(own, "en")!.accessibilitySupportBaseline).toEqual(["사내 스크린 리더"]);
  });
  it("Report Tool 문자열: 한국어는 저장 값을 잇고 영어는 한글이 없다", () => {
    expect(baselineForExport(scope, "ko", "; ")).toBe(scope.accessibilitySupportBaseline.join("; "));
    expect(HANGUL.test(baselineForExport(scope, "en", "; "))).toBe(false);
    expect(baselineForExport(null, "ko", "; ")).toBe("");
    expect(baselineForExport(null, "en", "; ")).toBe("");
  });
});

describe("표본 요약 내보내기", () => {
  it.each([legacySample, manualSample])("영어는 method에 한글이 없고 나머지 필드는 그대로: %#", (sample) => {
    const out = localizeSampleForExport(sample, "en")!;
    expect(HANGUL.test(out.method)).toBe(false);
    expect(out.method.length).toBeGreaterThan(0);
    expect({ ...out, method: "" }).toEqual({ ...sample, method: "" });
    expect(HANGUL.test(sampleMethodForExport(sample, "en"))).toBe(false);
    expect(sampleMethodForExport(sample, "en")).toBe(out.method);
  });
  it.each([legacySample, manualSample])("한국어는 저장 값 그대로(구조화 값 없는 옛 검사): %#", (sample) => {
    expect(localizeSampleForExport(sample, "ko")).toEqual(sample);
    expect(sampleMethodForExport(sample, "ko")).toBe(sample.method);
  });
  it("새 검사의 methodSpec은 두 언어 모두 내보내지 않는다 — 한국어는 저장 값에서 methodSpec만 뺀 것과 같다", () => {
    const withSpec: SampleSummary = { ...legacySample, methodSpec: { kind: "crawl", structured: 10, random: 1 } };
    const { methodSpec: _m, ...stored } = withSpec;
    void _m;
    const ko = localizeSampleForExport(withSpec, "ko")!;
    expect(ko).toEqual(stored);
    expect("methodSpec" in ko).toBe(false);
    expect(Object.keys(ko)).toEqual(Object.keys(stored));
    expect(JSON.stringify(ko)).toBe(JSON.stringify(stored));
    const en = localizeSampleForExport(withSpec, "en")!;
    expect("methodSpec" in en).toBe(false);
    expect(Object.keys(en)).toEqual(Object.keys(stored));
    expect(HANGUL.test(en.method)).toBe(false);
    // 원본은 바뀌지 않는다
    expect(withSpec.methodSpec).toBeDefined();
  });
  it("표본이 없으면 그대로·빈 문자열", () => {
    expect(localizeSampleForExport(undefined, "en")).toBeUndefined();
    expect(localizeSampleForExport(null, "ko")).toBeNull();
    expect(sampleMethodForExport(undefined, "en")).toBe("");
    expect(sampleMethodForExport(null, "ko")).toBe("");
  });
});
