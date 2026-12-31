import { describe, expect, it } from "vitest";
import type { KwcagMatrixRow } from "@a11ychk/core/catalog";
import { computeKwcagPageRates } from "@/app/[locale]/scans/[id]/report/kwcagPageRate";

const row = (itemId: string, ruleIds: string[]): KwcagMatrixRow => ({
  itemId,
  status: "fail",
  violationCount: ruleIds.length,
  ruleIds,
});
const finding = (rule_id: string, url: string | null) => ({ rule_id, scan_pages: url ? { url } : null });

describe("computeKwcagPageRates — 저장된 위반 행으로 내는 항목별 페이지 준수율", () => {
  it("같은 규칙이 한 페이지에서 여러 번 걸려도 그 페이지는 한 번만 센다", () => {
    const rates = computeKwcagPageRates(
      [row("alternative-text", ["image-alt"])],
      [finding("image-alt", "/a"), finding("image-alt", "/a"), finding("image-alt", "/b")],
      4,
    );
    expect(rates.get("alternative-text")).toEqual({ violatedPages: 2, rate: 50 });
  });

  it("페이지가 빠진 위반 행은 세지 않는다", () => {
    const rates = computeKwcagPageRates([row("alternative-text", ["image-alt"])], [finding("image-alt", null)], 2);
    expect(rates.get("alternative-text")).toEqual({ violatedPages: 0, rate: 100 });
  });

  it("검사를 마친 페이지가 없으면 비율을 내지 않는다", () => {
    const rates = computeKwcagPageRates([row("alternative-text", ["image-alt"])], [], 0);
    expect(rates.get("alternative-text")).toEqual({ violatedPages: 0, rate: null });
  });
});
