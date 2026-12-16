import { describe, expect, it } from "vitest";
import {
  RULE_CATALOG,
  WCAG22_OBSOLETE,
  getRuleEntry,
  isWcag22OnlyAdvisory,
  wcag22Criteria,
} from "../src/catalog/rules";
import { WCAG_BY_ID } from "../src/catalog/wcag";
import { bestPracticeFor, partitionAdvisory } from "../src/report/aggregate";

describe("wcag22Criteria — WCAG 2.2 기준 매핑", () => {
  it("어떤 규칙도 WCAG 2.2 매핑에 폐기된 4.1.1을 남기지 않는다", () => {
    for (const r of RULE_CATALOG) {
      for (const sc of wcag22Criteria(r)) expect(WCAG22_OBSOLETE.has(sc), `${r.ruleId} ${sc}`).toBe(false);
    }
  });

  it("duplicate-id-aria가 옮겨 간 4.1.2는 A·AA 매트릭스에 있는 성공기준이다", () => {
    expect(WCAG_BY_ID.get("4.1.2")?.level).toBe("A");
    expect(WCAG_BY_ID.has("4.1.1")).toBe(false);
  });

  it("4.1.1 규칙 네 개: duplicate-id-aria는 4.1.2(axe 태그 wcag412), 나머지는 WCAG 2.2 기준이 없다", () => {
    expect(wcag22Criteria(getRuleEntry("duplicate-id-aria"))).toEqual(["4.1.2"]);
    for (const id of ["duplicate-id-active", "a11ychk:markup-validity", "a11ychk:duplicate-id"]) {
      expect(wcag22Criteria(getRuleEntry(id))).toEqual([]);
      expect(isWcag22OnlyAdvisory(getRuleEntry(id))).toBe(true);
    }
    expect(isWcag22OnlyAdvisory(getRuleEntry("duplicate-id-aria"))).toBe(false);
  });

  it("기존 매핑(wcag·kwcag)은 그대로다 — 한국어 출력과 KWCAG 축", () => {
    for (const id of ["duplicate-id-active", "duplicate-id-aria", "a11ychk:markup-validity", "a11ychk:duplicate-id"]) {
      const e = getRuleEntry(id);
      expect(e.wcag).toEqual(["4.1.1"]);
      expect(e.kwcag).toEqual(["valid-markup"]);
    }
  });

  it("4.1.1이 없는 규칙은 기존 매핑과 같다", () => {
    for (const r of RULE_CATALOG) {
      if (r.wcag.includes("4.1.1")) continue;
      expect(wcag22Criteria(r)).toEqual(r.wcag);
    }
  });

  it("카탈로그에 없는 규칙은 axe 태그에서 4.1.1을 빼고 읽는다", () => {
    expect(wcag22Criteria(getRuleEntry("duplicate-id", ["wcag2a-obsolete", "wcag411"]))).toEqual([]);
    expect(isWcag22OnlyAdvisory(getRuleEntry("duplicate-id", ["wcag411"]))).toBe(true);
    // 태그 없이 조회한 미등재 규칙은 매핑이 비어도 '4.1.1만 걸린' 규칙이 아니다(위반을 권고로 내리지 않는다)
    expect(isWcag22OnlyAdvisory(getRuleEntry("unknown-rule"))).toBe(false);
  });
});

describe("partitionAdvisory — WCAG 2.2로만 읽는 출력", () => {
  const summary = { bestPractice: [{ ruleId: "region", count: 2 }] };
  const rules = ["region", "image-alt", "a11ychk:markup-validity", "duplicate-id-aria"].map((ruleId) => ({
    ruleId,
    entry: getRuleEntry(ruleId),
  }));

  it("기본(한국어)은 저장된 권고 목록만 따른다 — 예전 그대로", () => {
    const { violations, advisory } = partitionAdvisory(summary, rules);
    expect(advisory.map((r) => r.ruleId)).toEqual(["region"]);
    expect(violations.map((r) => r.ruleId)).toEqual(["image-alt", "a11ychk:markup-validity", "duplicate-id-aria"]);
  });

  it("wcag22Only는 4.1.1만 걸린 규칙을 권고로 돌리고, 4.1.2로 옮긴 규칙은 위반으로 둔다", () => {
    const { violations, advisory } = partitionAdvisory(summary, rules, { wcag22Only: true });
    expect(advisory.map((r) => r.ruleId)).toEqual(["region", "a11ychk:markup-validity"]);
    expect(violations.map((r) => r.ruleId)).toEqual(["image-alt", "duplicate-id-aria"]);
  });

  it("entry가 없으면 카탈로그로 판단한다", () => {
    const { advisory } = partitionAdvisory({}, [{ ruleId: "a11ychk:duplicate-id" }], { wcag22Only: true });
    expect(advisory.map((r) => r.ruleId)).toEqual(["a11ychk:duplicate-id"]);
  });
});

describe("bestPracticeFor — 보여 줄 권고 목록", () => {
  const summary = {
    bestPractice: [{ ruleId: "region", count: 2 }],
    byRule: { region: 2, "a11ychk:markup-validity": 5, "duplicate-id-aria": 1, "image-alt": 3, "unknown-x": 1 },
  };
  it("기본(한국어)은 저장값 그대로다(같은 배열)", () => {
    expect(bestPracticeFor(summary)).toBe(summary.bestPractice);
    expect(bestPracticeFor({ byRule: {} })).toEqual([]);
  });
  it("wcag22Only는 4.1.1만 걸린 규칙을 더해 개수순으로 낸다(4.1.2로 옮긴 규칙·미등재 규칙은 더하지 않는다)", () => {
    expect(bestPracticeFor(summary, { wcag22Only: true })).toEqual([
      { ruleId: "a11ychk:markup-validity", count: 5 },
      { ruleId: "region", count: 2 },
    ]);
  });
  it("더할 것이 없으면 저장값 그대로다", () => {
    const s = { bestPractice: [{ ruleId: "region", count: 2 }], byRule: { region: 2 } };
    expect(bestPracticeFor(s, { wcag22Only: true })).toBe(s.bestPractice);
  });
});
