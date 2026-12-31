import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import ko from "../messages/ko.json";
import { leadText } from "../src/lib/leadText";

const t = createTranslator({ locale: "en", messages: en, namespace: "report" });
const tk = createTranslator({ locale: "ko", messages: ko, namespace: "report" });

describe("영어 보고서의 단수·복수", () => {
  it("하나일 때 단수로 쓴다", () => {
    expect(t("priority.stats", { nodes: 1, pages: 1 })).toBe("1 element · 1 page affected");
    expect(t("violations.nodes", { count: 1 })).toBe("1 element");
    expect(t("violations.affectedPages", { count: 1 })).toBe("1 affected page");
    expect(t("inline.fixSummary", { count: 1 })).toBe("How to fix (1 rule)");
    expect(t("inline.reviewSummary", { count: 1 })).toBe("How to verify (1 rule)");
  });
  it("여럿일 때 복수로 쓴다", () => {
    expect(t("priority.stats", { nodes: 12, pages: 3 })).toBe("12 elements · 3 pages affected");
    expect(t("violations.nodes", { count: 2 })).toBe("2 elements");
    expect(t("violations.affectedPages", { count: 2 })).toBe("2 affected pages");
  });
  it("한국어 문구는 그대로다", () => {
    expect(tk("priority.stats", { nodes: 1, pages: 1 })).toContain("1");
  });
});

describe("leadText — 우선 수정 권고의 한 줄 요약", () => {
  const GUIDE =
    "Some <div> or <span> elements have an onclick but can't receive keyboard focus, so keyboard users can't activate them. Use a <button> where you can. If you can't, provide tabindex=\"0\", a role and keyboard events together.";

  it("짧으면 그대로 둔다", () => expect(leadText("Add alt text.", 160)).toBe("Add alt text."));
  it("한도 안의 마지막 문장까지만 보여 준다", () => {
    expect(leadText(GUIDE, 160)).toBe(GUIDE.slice(0, GUIDE.indexOf(" If you can't")));
  });
  it("한도 안에서 끝나는 문장이 없으면 낱말 사이에서 자르고 줄임표를 붙인다", () => {
    const out = leadText("word ".repeat(60).trim(), 42);
    expect(out).toBe(`${"word ".repeat(8).trim()}…`);
    expect(out.length).toBeLessThanOrEqual(42);
  });
  it("띄어쓰기가 없어도 한도를 지킨다", () => expect(leadText("가".repeat(200), 160)).toBe(`${"가".repeat(159)}…`));
  it("한국어 문장 끝도 알아본다", () => {
    const s = `${"가나다라 ".repeat(20)}합니다. ${"마바사 ".repeat(30)}`;
    expect(leadText(s, 160).endsWith("합니다.")).toBe(true);
  });
});
