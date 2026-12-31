import { describe, expect, it } from "vitest";
import { kwcagPageRates, kwcagRateApplicable, pagePassRate, pagesByRuleOf } from "../src/report/kwcagPageRate";
import type { Finding, KwcagMatrixRow, PageScanResult } from "../src/types";

const row = (itemId: string, ruleIds: string[], status: KwcagMatrixRow["status"] = "fail"): KwcagMatrixRow => ({
  itemId,
  status,
  violationCount: ruleIds.length,
  ruleIds,
});

const pages = (entries: Record<string, string[]>) =>
  new Map(Object.entries(entries).map(([ruleId, urls]) => [ruleId, new Set(urls)]));

describe("kwcagPageRates — 항목별 페이지 준수율", () => {
  it("항목의 규칙을 위반한 페이지를 빼고 남은 페이지의 비율을 낸다", () => {
    const rates = kwcagPageRates([row("alternative-text", ["image-alt"])], pages({ "image-alt": ["/a", "/b"] }), 4);
    expect(rates.get("alternative-text")).toEqual({ violatedPages: 2, rate: 50 });
  });

  it("한 항목의 규칙 여럿이 같은 페이지에서 걸려도 그 페이지는 한 번만 센다", () => {
    const rates = kwcagPageRates(
      [row("alternative-text", ["image-alt", "input-image-alt"])],
      pages({ "image-alt": ["/a"], "input-image-alt": ["/a", "/b"] }),
      4,
    );
    expect(rates.get("alternative-text")).toEqual({ violatedPages: 2, rate: 50 });
  });

  it("위반이 없는 항목은 100이다", () => {
    const rates = kwcagPageRates([row("page-title", [], "pass")], pages({ "image-alt": ["/a"] }), 3);
    expect(rates.get("page-title")).toEqual({ violatedPages: 0, rate: 100 });
  });

  it("소수 첫째 자리까지 반올림한다", () => {
    const rates = kwcagPageRates([row("alternative-text", ["image-alt"])], pages({ "image-alt": ["/a"] }), 3);
    expect(rates.get("alternative-text")?.rate).toBe(66.7);
  });

  it("95%에 못 미치는 값을 95로 반올림하지 않는다", () => {
    expect(pagePassRate(1999, 100)).toBe(94.9); // 94.997…%
    expect(pagePassRate(20, 1)).toBe(95);
    expect(pagePassRate(4, 9)).toBe(0);
  });

  it("검사를 마친 페이지가 없으면 비율을 내지 않는다", () => {
    const rates = kwcagPageRates([row("alternative-text", ["image-alt"])], pages({}), 0);
    expect(rates.get("alternative-text")).toEqual({ violatedPages: 0, rate: null });
  });

  // 제목이 모두 같다는 위반은 어느 한 페이지에 붙지 않는다. 페이지에 붙은 위반만 세면
  // 판정은 위반인데 비율은 100이 된다
  it("사이트 수준 검사에서 난 위반은 검사한 모든 페이지의 위반으로 센다", () => {
    const rates = kwcagPageRates(
      [row("page-frame-and-content-titles", ["a11ychk:page-title-unique"])],
      pages({}),
      3,
    );
    expect(rates.get("page-frame-and-content-titles")).toEqual({ violatedPages: 3, rate: 0 });
  });

  it("사이트 수준 위반과 페이지 위반이 함께 있어도 검사한 페이지 수를 넘겨 세지 않는다", () => {
    const rates = kwcagPageRates(
      [row("page-frame-and-content-titles", ["a11ychk:page-title-unique", "document-title"])],
      pages({ "document-title": ["/a"] }),
      3,
    );
    expect(rates.get("page-frame-and-content-titles")).toEqual({ violatedPages: 3, rate: 0 });
  });

  it("사이트 수준 위반이어도 검사를 마친 페이지가 없으면 비율을 내지 않는다", () => {
    const rates = kwcagPageRates(
      [row("page-frame-and-content-titles", ["a11ychk:page-title-unique"])],
      pages({}),
      0,
    );
    expect(rates.get("page-frame-and-content-titles")).toEqual({ violatedPages: 0, rate: null });
  });
});

describe("pagesByRuleOf — 검사 결과에서 규칙별 위반 페이지를 모은다", () => {
  const finding = (ruleId: string): Finding => ({ ruleId, impact: "serious", tags: [], helpUrl: "", nodes: [] });
  const page = (url: string, ruleIds: string[]): PageScanResult => ({
    url,
    violations: ruleIds.map(finding),
    passes: [],
    incomplete: [],
    scannedAt: "2026-11-25T00:00:00.000Z",
  });

  it("규칙마다 위반이 나온 페이지를 모은다", () => {
    const map = pagesByRuleOf([page("/a", ["image-alt", "label"]), page("/b", ["image-alt"]), page("/c", [])]);
    expect(map.get("image-alt")?.size).toBe(2);
    expect(map.get("label")?.size).toBe(1);
    expect(map.has("color-contrast")).toBe(false);
  });

  it("한 페이지에서 같은 규칙이 두 번 실려 와도 그 페이지는 한 번만 센다", () => {
    const map = pagesByRuleOf([page("/a", ["image-alt", "image-alt"])]);
    expect(map.get("image-alt")?.size).toBe(1);
  });

  // 주소로 묶으면 위반 페이지는 하나로 줄고 검사 페이지는 둘로 남아 비율이 실제보다 높게 나온다.
  // 주소가 겹치는 경우: 같은 주소를 두 번 준 때, 서로 다른 주소가 같은 곳으로 리다이렉트된 때
  it("주소가 같은 페이지가 둘이어도 페이지마다 따로 센다", () => {
    const dup = [page("/a", ["image-alt"]), page("/a", ["image-alt"])];
    const rates = kwcagPageRates([row("alternative-text", ["image-alt"])], pagesByRuleOf(dup), dup.length);
    expect(rates.get("alternative-text")).toEqual({ violatedPages: 2, rate: 0 });
  });
});

describe("kwcagRateApplicable — 비율을 보여도 되는 판정", () => {
  it("자동으로 판정이 난 항목(통과·위반)만 비율을 보인다", () => {
    expect(kwcagRateApplicable("pass")).toBe(true);
    expect(kwcagRateApplicable("fail")).toBe(true);
  });

  it("확인이 필요하거나 자동 규칙이 없거나 해당 없는 항목은 비율을 보이지 않는다", () => {
    expect(kwcagRateApplicable("review")).toBe(false);
    expect(kwcagRateApplicable("manual")).toBe(false);
    expect(kwcagRateApplicable("not-applicable")).toBe(false);
  });
});
