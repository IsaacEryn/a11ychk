/**
 * 영어 출력에 쓰이는 카탈로그 데이터가 한국어 없이 영어로 완결되는지 고정한다.
 *
 * 규칙 가이드(guide.en)는 guide.ko와 같은 내용을 담아야 한다. 특히 고치는 방법을 보여 주는
 * 코드 예시(잘못된 예·올바른 예)가 영어 사용자에게도 같이 나가야 한다.
 */
import { describe, expect, it } from "vitest";
import { RULE_CATALOG } from "../src/catalog/rules";
import { KWCAG_ITEMS } from "../src/catalog/kwcag";
import { WCAG_CRITERIA, WCAG_PRINCIPLE_LABEL } from "../src/catalog/wcag";
import { getManualCheckItems, getManualChecksByWcag } from "../src/manual/manualChecks";

const HANGUL = /[ㄱ-ㆎ가-힣]/;
const FENCE = /^```/gm;

const titleEn = (rule: (typeof RULE_CATALOG)[number]): string => rule.title.en ?? "";
const guideEn = (rule: (typeof RULE_CATALOG)[number]): string => rule.guide.en ?? "";

/** 펜스(```) 코드 블록 개수 — 여는 줄과 닫는 줄이 짝으로 세어진다. */
function fencedBlocks(text: string): number {
  return Math.floor((text.match(FENCE)?.length ?? 0) / 2);
}

/** Rules whose English guide must ship wrong/right code examples. */
export const CODE_EXAMPLE_RULE_IDS = [
  "a11ychk:keyboard-clickable",
  "button-name",
  "nested-interactive",
  "aria-command-name",
  "image-alt",
  "a11ychk:alt-quality",
  "svg-img-alt",
  "role-img-alt",
  "input-image-alt",
  "image-redundant-alt",
  "label-content-name-mismatch",
  "link-name",
  "a11ychk:link-text",
  "color-contrast",
  "link-in-text-block",
  "a11ychk:focus-visible",
  "tabindex",
  "scrollable-region-focusable",
  "bypass",
  "a11ychk:skip-link",
  "label",
  "select-name",
  "form-field-multiple-labels",
  "label-title-only",
  "autocomplete-valid",
  "aria-input-field-name",
  "aria-dialog-name",
  "aria-hidden-focus",
  "target-size",
  "a11ychk:target-size",
  "a11ychk:reflow",
  "meta-viewport",
  "meta-viewport-large",
  "css-orientation-lock",
  "identical-links-same-purpose",
  "landmark-unique",
  "valid-lang",
  "input-button-name",
  "html-has-lang",
  "document-title",
  "heading-order",
  "page-has-heading-one",
  "landmark-one-main",
  "region",
  "list",
  "listitem",
] as const;

describe("규칙 카탈로그 영어 가이드", () => {
  it("모든 규칙에 title.en·guide.en이 있고 한글이 없다", () => {
    for (const rule of RULE_CATALOG) {
      expect(titleEn(rule).trim(), `${rule.ruleId} title.en`).not.toBe("");
      expect(guideEn(rule).trim(), `${rule.ruleId} guide.en`).not.toBe("");
      expect(HANGUL.test(titleEn(rule)), `${rule.ruleId} title.en에 한글`).toBe(false);
      expect(HANGUL.test(guideEn(rule)), `${rule.ruleId} guide.en에 한글`).toBe(false);
    }
  });

  it("코드 예시가 필요한 규칙은 카탈로그에 모두 있다", () => {
    const ids = new Set(RULE_CATALOG.map((r) => r.ruleId));
    expect(CODE_EXAMPLE_RULE_IDS.filter((id) => !ids.has(id))).toEqual([]);
  });

  it("코드 예시가 필요한 규칙의 영어 가이드에는 코드 블록이 있다", () => {
    for (const id of CODE_EXAMPLE_RULE_IDS) {
      const rule = RULE_CATALOG.find((r) => r.ruleId === id)!;
      expect(fencedBlocks(guideEn(rule)), `${id} guide.en 코드 블록`).toBeGreaterThanOrEqual(1);
    }
  });

  it("한국어 가이드에 코드 블록이 있으면 영어 가이드도 그만큼 있다", () => {
    for (const rule of RULE_CATALOG) {
      expect(fencedBlocks(guideEn(rule)), `${rule.ruleId} 코드 블록 수`).toBeGreaterThanOrEqual(fencedBlocks(rule.guide.ko));
    }
  });

  it("코드 블록의 여닫는 펜스가 짝이 맞는다", () => {
    for (const rule of RULE_CATALOG) {
      expect((guideEn(rule).match(FENCE)?.length ?? 0) % 2, `${rule.ruleId} 펜스 짝`).toBe(0);
    }
  });

  it("결과를 보증하는 표현을 쓰지 않는다", () => {
    for (const rule of RULE_CATALOG) {
      expect(guideEn(rule), `${rule.ruleId} guide.en`).not.toMatch(/\b(compliant|compliance|guarantee[sd]?|certif(y|ied|ication)|legally|ensures? compliance)\b/i);
    }
  });
});

/** ko 문자열 키를 가진 객체는 모두 한글 없는 en 문자열이 있어야 한다. */
function collectLocalizedGaps(value: unknown, path: string, out: string[], seen = new Set<unknown>()): void {
  if (value === null || typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  const obj = value as Record<string, unknown>;
  if (typeof obj.ko === "string") {
    if (typeof obj.en !== "string" || obj.en.trim() === "") out.push(`${path}: en 없음`);
    else if (HANGUL.test(obj.en)) out.push(`${path}: en에 한글`);
  }
  for (const [key, child] of Object.entries(obj)) collectLocalizedGaps(child, `${path}.${key}`, out, seen);
}

describe("카탈로그 LocalizedText 영어 완결성", () => {
  const sources: Record<string, unknown> = {
    KWCAG_ITEMS,
    WCAG_CRITERIA,
    WCAG_PRINCIPLE_LABEL,
    manualCheckItems: getManualCheckItems(),
    manualChecksByWcag: getManualChecksByWcag(),
  };

  for (const [name, data] of Object.entries(sources)) {
    it(`${name}의 모든 LocalizedText에 한글 없는 en이 있다`, () => {
      expect(JSON.stringify(data)).toContain('"ko"'); // 순회 대상이 비어 있지 않음
      const gaps: string[] = [];
      collectLocalizedGaps(data, name, gaps);
      expect(gaps).toEqual([]);
    });
  }
});
