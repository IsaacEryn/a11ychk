import { describe, expect, it } from "vitest";
import type { Response } from "playwright-core";
import { getRuleEntry } from "../src/catalog/rules";
import { aggregateScan, needsReviewRules, partitionAdvisory } from "../src/report/aggregate";
import { computeSiteChecks } from "../src/report/siteChecks";
import { HttpStatusError, assertPageResponse } from "../src/scanner/httpError";
import { decodeHtml } from "../src/scanner/rawSource";
import type { PageScanResult, PageSignature } from "../src/types";

const response = (status: number) => ({ status: () => status }) as Response;

describe("assertPageResponse", () => {
  it.each([400, 403, 404, 429, 500, 503])("%i 응답은 검사할 페이지로 보지 않는다", (status) => {
    expect(() => assertPageResponse(response(status))).toThrow(HttpStatusError);
  });
  it("정상 응답과 응답이 없는 로컬 파일은 지나간다", () => {
    expect(() => assertPageResponse(response(200))).not.toThrow();
    expect(() => assertPageResponse(response(304))).not.toThrow();
    expect(() => assertPageResponse(null)).not.toThrow();
  });
});

describe("decodeHtml", () => {
  // "가" = B0 A1, "나" = B3 AA (EUC-KR)
  const euckr = (head: string) => new Uint8Array([...Buffer.from(`${head}<p id="`), 0xb0, 0xa1, ...Buffer.from('"></p><p id="'), 0xb3, 0xaa, ...Buffer.from('"></p>')]);
  it("응답 머리글이나 meta에 적힌 인코딩으로 푼다", () => {
    expect(decodeHtml(euckr(""), "text/html; charset=EUC-KR")).toBe('<p id="가"></p><p id="나"></p>');
    expect(decodeHtml(euckr('<meta charset="euc-kr">'))).toContain('id="가"></p><p id="나"');
    expect(decodeHtml(euckr('<meta http-equiv="Content-Type" content="text/html; charset=euc-kr">'))).toContain('id="나"');
  });
  it("표시가 없거나 모르는 이름이면 UTF-8로 푼다", () => {
    expect(decodeHtml(new TextEncoder().encode("한글"))).toBe("한글");
    expect(decodeHtml(new TextEncoder().encode("한글"), "text/html; charset=nope-1")).toBe("한글");
  });
});

describe("computeSiteChecks — 같은 주소로 옮겨 간 페이지", () => {
  const login = { url: "https://e.x/login", title: "로그인", navLinks: [] } as unknown as PageSignature;
  it("한 화면을 저 자신과 견주어 제목이 같다고 하지 않는다", () => {
    expect(computeSiteChecks([login, { ...login }, { ...login }]).filter((o) => o.outcome === "failed")).toEqual([]);
  });
});

describe("모범 사례 규칙", () => {
  it.each([
    "scope-attr-valid", "empty-table-header", "tabindex", "accesskeys", "skip-link",
    "empty-heading", "aria-dialog-name", "aria-text", "aria-treeitem-name", "presentation-role-conflict",
  ])("%s는 성공기준에 걸지 않고 권고로 둔다", (id) => {
    const entry = getRuleEntry(id);
    expect(entry.wcag).toEqual([]);
    const violation = { ruleId: id, impact: "moderate", nodes: [{ selector: "p", html: "<p>" }] };
    const summary = aggregateScan([{ url: "https://e.x/", violations: [violation], passes: [], incomplete: [] } as unknown as PageScanResult], "4");
    expect(partitionAdvisory(summary, [violation])).toEqual({ violations: [], advisory: [violation] });
  });
});

describe("needsReviewRules", () => {
  const row = (reviewRuleIds?: string[]) => ({ reviewRuleIds }) as never;
  it("두 매트릭스의 규칙을 겹치지 않게 모으고, 영어용은 KWCAG에만 걸린 것을 뺀다", () => {
    const summary = { wcagMatrix: [row(["color-contrast"]), row()], kwcagMatrix: [row(["color-contrast", "a11ychk:duplicate-id"])] };
    expect(needsReviewRules(summary)).toEqual(["a11ychk:duplicate-id", "color-contrast"]);
    expect(needsReviewRules(summary, { wcag22Only: true })).toEqual(["color-contrast"]);
  });
});
