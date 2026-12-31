import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WCAG22_ANCHORS, WCAG_CRITERIA } from "../src/catalog/wcag";

/**
 * WCAG 2.2 성공기준 카탈로그를 W3C 권고안 원문과 대조한다.
 * 기준표(fixtures/wcag22-w3c.json)는 https://www.w3.org/TR/2024/REC-WCAG22-20241212/ 에서
 * 각 성공기준의 제목·적합성 수준·앵커를 뽑은 것이다(2026-12-16 받음). 원문이 개정되면 기준표를 다시 뽑는다.
 */
interface Official {
  id: string;
  name: string;
  level: "A" | "AA" | "AAA" | null;
  anchor: string;
}
const official: Official[] = JSON.parse(
  readFileSync(join(__dirname, "fixtures", "wcag22-w3c.json"), "utf8"),
).criteria;
const targetLevels = official.filter((c) => c.level === "A" || c.level === "AA");

describe("WCAG 2.2 카탈로그 — W3C 원문 대조", () => {
  it("A·AA 성공기준은 원문과 같은 55개이고 번호 집합이 같다", () => {
    expect(targetLevels).toHaveLength(55);
    expect(WCAG_CRITERIA.map((c) => c.id).sort()).toEqual(targetLevels.map((c) => c.id).sort());
  });

  it("번호마다 영어 공식 명칭과 수준이 원문과 같다", () => {
    const mismatches = targetLevels.flatMap((o) => {
      const c = WCAG_CRITERIA.find((x) => x.id === o.id);
      if (!c) return [`${o.id}: 카탈로그에 없음`];
      const out: string[] = [];
      if (c.name.en !== o.name) out.push(`${o.id}: 이름 "${c.name.en}" ≠ 원문 "${o.name}"`);
      if (c.level !== o.level) out.push(`${o.id}: 수준 ${c.level} ≠ 원문 ${o.level}`);
      return out;
    });
    expect(mismatches).toEqual([]);
  });

  it("Understanding·Report Tool 앵커가 원문의 앵커와 같다", () => {
    const mismatches = targetLevels
      .filter((o) => WCAG22_ANCHORS[o.id] !== o.anchor)
      .map((o) => `${o.id}: ${WCAG22_ANCHORS[o.id]} ≠ 원문 ${o.anchor}`);
    expect(mismatches).toEqual([]);
  });

  it("4.1.1 Parsing은 2.2에서 폐기돼 원문에 수준이 없고 카탈로그에도 없다", () => {
    const parsing = official.find((c) => c.id === "4.1.1");
    expect(parsing?.level).toBeNull();
    expect(parsing?.name).toMatch(/obsolete/i);
    expect(WCAG_CRITERIA.some((c) => c.id === "4.1.1")).toBe(false);
  });
});
