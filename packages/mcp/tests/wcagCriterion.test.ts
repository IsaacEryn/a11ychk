/**
 * wcag_criterion — WCAG 2.2 성공기준 하나의 규칙·검사 방법 조회.
 * 영어 텍스트에는 KWCAG와 한글이 없고, 한국어 텍스트에는 대응 KWCAG 줄이 있다.
 */
import { describe, expect, it } from "vitest";
import { RULE_CATALOG, WCAG_CRITERIA, understandingUrl, wcag22Criteria } from "@a11ychk/core";
import { parseSuccessCriterion, runWcagCriterionTool } from "../src/catalog";

const HANGUL = /[ㄱ-ㆎ가-힣]/;

describe("parseSuccessCriterion — 입력 형식", () => {
  it.each([
    ["1.4.3", "1.4.3"],
    ["SC 1.4.3", "1.4.3"],
    ["sc 1.4.3", "1.4.3"],
    ["SC1.4.3", "1.4.3"],
    ["WCAG 2.4.7", "2.4.7"],
    ["  2.5.8  ", "2.5.8"],
    ["1.04.3", "1.4.3"],
    ["01.4.03", "1.4.3"],
  ])("%s → %s", (input, expected) => {
    expect(parseSuccessCriterion(input)).toBe(expected);
  });

  it.each(["", "1.4", "1.4.3.1", "abc", "1,4,3", "SC", "1.4.x", "SC-1.4.3"])("%j는 형식이 틀리다", (input) => {
    expect(parseSuccessCriterion(input)).toBeNull();
  });
});

describe("wcag_criterion — 카탈로그에 있는 기준", () => {
  it("1.4.3: 이름·수준·원칙·Understanding 링크·color-contrast 규칙", () => {
    const en = runWcagCriterionTool("1.4.3", "en");
    expect(en.isError).toBe(false);
    expect(en.structuredContent).toMatchObject({
      sc: "1.4.3",
      known: true,
      status: "listed",
      name: "Contrast (Minimum)",
      level: "AA",
      principle: "Perceivable",
      understandingUrl: understandingUrl("1.4.3"),
      needsPersonCheck: true,
    });
    expect(en.structuredContent.automatedRules?.map((r) => r.ruleId)).toContain("color-contrast");
    const lines = en.text.split("\n");
    expect(lines[0]).toBe("WCAG 2.2 success criterion 1.4.3 Contrast (Minimum) — Level AA, Perceivable");
    expect(en.text).toContain("W3C Understanding: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum");
    expect(en.text).toContain("Automated rules: ");
    expect(en.text).toContain("color-contrast");
    expect(en.text).toContain("use get_fix_guide for details");
    expect(en.text).toContain("catch only part of this criterion; a person must check the rest");
    expect(en.text).toContain("a11ychk.com");
  });

  it("2.4.7: 규칙이 있어도 완전 자동 판정이라고 하지 않는다", () => {
    const en = runWcagCriterionTool("2.4.7", "en");
    expect(en.structuredContent.known).toBe(true);
    expect(en.text).toContain("a person must check the rest");
    expect(en.text).not.toMatch(/fully automat|completely automat|guarantee|ensures?/i);
  });

  it("1.2.4처럼 자동 규칙이 없는 기준은 사람이 확인해야 한다고 알린다", () => {
    const en = runWcagCriterionTool("1.2.4", "en");
    expect(en.structuredContent.automatedRules).toEqual([]);
    expect(en.text).toContain("No automated rule covers this criterion.");
    expect(en.text).toContain("A person must check it by hand.");
    expect(en.text).not.toContain("Automated rules:");
    const ko = runWcagCriterionTool("1.2.4", "ko");
    expect(ko.text).toContain("이 기준을 판정하는 자동 규칙이 없습니다.");
    expect(ko.text).toContain("사람이 직접 확인해야 합니다.");
  });

  it("규칙 목록은 규칙 카탈로그의 역매핑과 같다", () => {
    for (const c of WCAG_CRITERIA) {
      // WCAG 2.2 매핑의 역매핑 — duplicate-id-aria는 4.1.2에 나온다
      const expected = RULE_CATALOG.filter((r) => wcag22Criteria(r).includes(c.id)).map((r) => r.ruleId);
      expect(runWcagCriterionTool(c.id, "en").structuredContent.automatedRules?.map((r) => r.ruleId)).toEqual(expected);
    }
  });

  it("4.1.2에는 axe가 옮긴 duplicate-id-aria가 들어 있다", () => {
    expect(runWcagCriterionTool("4.1.2", "en").structuredContent.automatedRules?.map((r) => r.ruleId)).toContain(
      "duplicate-id-aria",
    );
  });

  it("한국어 텍스트에는 대응 KWCAG 줄이 있다", () => {
    const ko = runWcagCriterionTool("1.4.3", "ko");
    expect(ko.text.split("\n")[0]).toBe("WCAG 2.2 성공기준 1.4.3 명도 대비(최소) — 수준 AA, 인식의 용이성");
    expect(ko.text).toContain("대응 KWCAG: 검사항목 8 텍스트 콘텐츠의 명도 대비 (5.4.3)");
    expect(ko.text).toContain("자동 판정 규칙: ");
  });

  it("대응하는 KWCAG 항목이 없는 기준은 한국어에 '없음'으로 적는다", () => {
    const none = WCAG_CRITERIA.find((c) => runWcagCriterionTool(c.id, "en").structuredContent.kwcag?.length === 0);
    if (none) expect(runWcagCriterionTool(none.id, "ko").text).toContain("대응 KWCAG: 없음");
  });

  it("검사 방법은 매핑된 KWCAG 항목의 것을 요청 언어로 싣는다", () => {
    const en = runWcagCriterionTool("1.2.3", "en");
    expect(en.structuredContent.howToTest!.length).toBeGreaterThan(0);
    expect(en.text).toContain("How to test:\n- ");
    expect(runWcagCriterionTool("1.2.3", "ko").text).toContain("검사 방법:\n- ");
  });

  it("검사 방법이 없는 기준은 W3C 문서로 안내한다", () => {
    const en = runWcagCriterionTool("1.2.4", "en");
    expect(en.structuredContent.howToTest).toEqual([]);
    expect(en.text).toContain("No test method is bundled for this criterion.");
    expect(runWcagCriterionTool("1.2.4", "ko").text).toContain("이 기준에 맞춘 검사 방법은 담겨 있지 않습니다.");
  });

  it("입력 표기 SC·sc·공백을 받는다", () => {
    expect(runWcagCriterionTool("SC 1.4.3", "en").structuredContent.sc).toBe("1.4.3");
    expect(runWcagCriterionTool("sc 1.4.3", "en").structuredContent.sc).toBe("1.4.3");
  });

  it("55개 기준 모두 영어 텍스트·구조값에 KWCAG 번호·이름 글자와 한글이 없다", () => {
    expect(WCAG_CRITERIA).toHaveLength(55);
    const leaks: string[] = [];
    for (const c of WCAG_CRITERIA) {
      const r = runWcagCriterionTool(c.id, "en");
      if (/KWCAG|Checkpoint/i.test(r.text) || HANGUL.test(r.text) || HANGUL.test(JSON.stringify(r.structuredContent))) leaks.push(c.id);
    }
    expect(leaks).toEqual([]);
  });

  it("55개 기준 모두 영어 텍스트에 한국어 전용 문구가 없다", () => {
    for (const c of WCAG_CRITERIA) expect(runWcagCriterionTool(c.id, "en").text).not.toContain("KWCAG");
  });
});

describe("wcag_criterion — 카탈로그에 없는 번호", () => {
  it("4.1.1은 WCAG 2.2에서 폐기되었다고 알린다", () => {
    const en = runWcagCriterionTool("4.1.1", "en");
    expect(en.isError).toBe(false);
    expect(en.structuredContent).toMatchObject({ sc: "4.1.1", known: false, status: "obsolete" });
    expect(en.text).toContain("was removed in WCAG 2.2");
    expect(en.text).toContain("https://www.w3.org/WAI/WCAG22/quickref/");
    expect(HANGUL.test(en.text)).toBe(false);
    expect(runWcagCriterionTool("SC 4.1.1", "ko").text).toContain("WCAG 2.2에서 성공기준 4.1.1(구문 분석)은 폐기");
  });

  it("A·AA 목록에 없는 번호(AAA 등)는 이 도구가 A·AA만 다룬다고 알리고 Quick Reference를 준다", () => {
    const en = runWcagCriterionTool("1.4.6", "en");
    expect(en.isError).toBe(false);
    expect(en.structuredContent).toMatchObject({ sc: "1.4.6", known: false, status: "not-listed" });
    expect(en.text).toContain("not in the list of WCAG 2.2 Level A and AA success criteria (55)");
    expect(en.text).toContain("https://www.w3.org/WAI/WCAG22/quickref/");
    expect(en.text).not.toMatch(/KWCAG|[ㄱ-ㆎ가-힣]/);
    expect(runWcagCriterionTool("1.4.6", "ko").text).toContain("55개");
  });
});

describe("wcag_criterion — 잘못된 형식", () => {
  it.each(["abc", "1.4", "", "1.4.3.2"])("%j는 사용법과 함께 오류로 돌려준다", (input) => {
    const en = runWcagCriterionTool(input, "en");
    expect(en.isError).toBe(true);
    expect(en.structuredContent.status).toBe("invalid");
    expect(en.text).toContain("Not a success criterion number");
    expect(en.text).toContain("1.4.3");
    expect(HANGUL.test(en.text)).toBe(false);
    expect(runWcagCriterionTool(input, "ko").text).toContain("성공기준 번호 형식이 올바르지 않습니다");
  });
});
