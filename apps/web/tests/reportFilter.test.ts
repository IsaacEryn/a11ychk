import { describe, it, expect } from "vitest";
import {
  stdNoticeVisible,
  wcagRowVisibleIn,
  kwcagRowVisibleIn,
  wcagRowData,
  kwcagRowData,
  defaultReportStd,
  parseStdParam,
  pdfStdQuery,
  resolveReportStd,
  stdQueryValue,
  type ReportView,
} from "../src/app/[locale]/scans/[id]/report/reportFilter";

const VIEWS: ReportView[] = ["all", "auto", "done", "issues"];

describe("wcagRowVisibleIn", () => {
  it("all 보기에서는 모든 행이 보인다", () => {
    for (const outcome of ["passed", "failed", "cannotTell", "notChecked", "notPresent"] as const) {
      expect(wcagRowVisibleIn("all", outcome, null)).toBe(true);
    }
  });

  it("auto: 자동 판정된 항목만(notChecked 제외), 리뷰와 무관", () => {
    expect(wcagRowVisibleIn("auto", "passed", null)).toBe(true);
    expect(wcagRowVisibleIn("auto", "failed", null)).toBe(true);
    expect(wcagRowVisibleIn("auto", "cannotTell", null)).toBe(true);
    expect(wcagRowVisibleIn("auto", "notPresent", null)).toBe(true);
    expect(wcagRowVisibleIn("auto", "notChecked", null)).toBe(false);
    // 리뷰가 있어도 auto는 자동 outcome 기준
    expect(wcagRowVisibleIn("auto", "notChecked", { outcome: "failed" })).toBe(false);
  });

  it("issues: 유효 판정이 failed인 항목 (리뷰가 자동을 덮어씀)", () => {
    expect(wcagRowVisibleIn("issues", "failed", null)).toBe(true);
    expect(wcagRowVisibleIn("issues", "passed", null)).toBe(false);
    // 리뷰가 failed로 덮으면 표시
    expect(wcagRowVisibleIn("issues", "passed", { outcome: "failed" })).toBe(true);
    // 리뷰가 passed로 덮으면 숨김 (자동은 failed였어도)
    expect(wcagRowVisibleIn("issues", "failed", { outcome: "passed" })).toBe(false);
  });

  it("done: 리뷰가 있거나 자동 확정(passed/failed/cannotTell)된 항목", () => {
    expect(wcagRowVisibleIn("done", "passed", null)).toBe(true);
    expect(wcagRowVisibleIn("done", "failed", null)).toBe(true);
    expect(wcagRowVisibleIn("done", "cannotTell", null)).toBe(true);
    expect(wcagRowVisibleIn("done", "notChecked", null)).toBe(false);
    expect(wcagRowVisibleIn("done", "notPresent", null)).toBe(false);
    // 리뷰가 있으면 미확정이라도 표시
    expect(wcagRowVisibleIn("done", "notChecked", { outcome: "failed" })).toBe(true);
  });
});

describe("kwcagRowVisibleIn", () => {
  it("all 보기에서는 모든 행이 보인다", () => {
    for (const status of ["pass", "fail", "review", "manual", "not-applicable"]) {
      expect(kwcagRowVisibleIn("all", status, null)).toBe(true);
    }
  });

  it("auto: 자동 판정된 항목만(manual 제외)", () => {
    expect(kwcagRowVisibleIn("auto", "pass", null)).toBe(true);
    expect(kwcagRowVisibleIn("auto", "fail", null)).toBe(true);
    expect(kwcagRowVisibleIn("auto", "review", null)).toBe(true);
    expect(kwcagRowVisibleIn("auto", "manual", null)).toBe(false);
  });

  it("리뷰 없음 — issues: fail만, done: pass/fail/review", () => {
    expect(kwcagRowVisibleIn("issues", "fail", null)).toBe(true);
    expect(kwcagRowVisibleIn("issues", "pass", null)).toBe(false);
    expect(kwcagRowVisibleIn("issues", "manual", null)).toBe(false);
    expect(kwcagRowVisibleIn("done", "pass", null)).toBe(true);
    expect(kwcagRowVisibleIn("done", "fail", null)).toBe(true);
    expect(kwcagRowVisibleIn("done", "review", null)).toBe(true);
    expect(kwcagRowVisibleIn("done", "manual", null)).toBe(false);
    expect(kwcagRowVisibleIn("done", "not-applicable", null)).toBe(false);
  });

  it("리뷰 있음 — issues는 리뷰 failed일 때만, done은 항상 표시", () => {
    expect(kwcagRowVisibleIn("issues", "manual", { outcome: "failed" })).toBe(true);
    expect(kwcagRowVisibleIn("issues", "manual", { outcome: "passed" })).toBe(false);
    expect(kwcagRowVisibleIn("done", "manual", { outcome: "passed" })).toBe(true);
    expect(kwcagRowVisibleIn("auto", "manual", { outcome: "failed" })).toBe(false); // auto는 리뷰 무관
  });
});

describe("wcagRowData / kwcagRowData — data 속성 직렬화", () => {
  it("data-row는 항상 빈 문자열, all 전용 속성은 없음", () => {
    const d = wcagRowData("failed", null);
    expect(d["data-row"]).toBe("");
    // failed는 auto·done·issues 전부 해당 → 속성이 빈 문자열로 존재
    expect(d["data-v-auto"]).toBe("");
    expect(d["data-v-done"]).toBe("");
    expect(d["data-v-issues"]).toBe("");
  });

  it("보이지 않는 view의 속성은 undefined (React가 속성 미출력)", () => {
    // passed 행: auto·done엔 보이나 issues엔 안 보임
    const d = wcagRowData("passed", null);
    expect(d["data-v-auto"]).toBe("");
    expect(d["data-v-done"]).toBe("");
    expect(d["data-v-issues"]).toBeUndefined();
  });

  it("kwcag manual 행: 리뷰 없으면 auto/done/issues 전부 미표시", () => {
    const d = kwcagRowData("manual", null);
    expect(d["data-row"]).toBe("");
    expect(d["data-v-auto"]).toBeUndefined();
    expect(d["data-v-done"]).toBeUndefined();
    expect(d["data-v-issues"]).toBeUndefined();
  });

  it("data 속성이 브라우저 실측(all=88·auto=28·done=22 필터)과 같은 규칙을 따른다", () => {
    // 각 view에서 보이는지 = 해당 data-v-* 속성이 정의됨과 동치
    for (const view of VIEWS.filter((v) => v !== "all")) {
      const outcome = "cannotTell";
      const visible = wcagRowVisibleIn(view, outcome, null);
      const attr = wcagRowData(outcome, null)[`data-v-${view}` as "data-v-auto"];
      expect(visible).toBe(attr === "");
    }
  });
});

describe("defaultReportStd — 언어별 기본 표시 표준", () => {
  it("영어는 WCAG 단독, 한국어와 그 밖은 둘 다", () => {
    expect(defaultReportStd("en")).toBe("wcag");
    expect(defaultReportStd("ko")).toBe("both");
    expect(defaultReportStd("fr")).toBe("both");
  });
});

describe("parseStdParam — 주소의 std", () => {
  it("both도 받고, 모르는 값은 null", () => {
    expect(parseStdParam("both")).toBe("both");
    expect(parseStdParam("wcag")).toBe("wcag");
    expect(parseStdParam("kwcag")).toBe("kwcag");
    expect(parseStdParam("x")).toBeNull();
    expect(parseStdParam(undefined)).toBeNull();
    expect(parseStdParam(null)).toBeNull();
  });
});

describe("resolveReportStd — 표시 표준 우선순위", () => {
  const base = { hasWcag: true, stdParam: null, publicStd: null, canEdit: true, viaPdfToken: false } as const;

  it("WCAG 매트릭스가 없는 옛 검사는 언어·주소와 무관하게 kwcag", () => {
    for (const locale of ["ko", "en"]) {
      expect(resolveReportStd({ ...base, locale, hasWcag: false, stdParam: "both" })).toBe("kwcag");
    }
  });

  it("소유자: 주소 std(both 포함) > 언어 기본값", () => {
    expect(resolveReportStd({ ...base, locale: "ko" })).toBe("both");
    expect(resolveReportStd({ ...base, locale: "en" })).toBe("wcag");
    expect(resolveReportStd({ ...base, locale: "en", stdParam: "both" })).toBe("both");
    expect(resolveReportStd({ ...base, locale: "en", stdParam: "kwcag" })).toBe("kwcag");
    expect(resolveReportStd({ ...base, locale: "ko", stdParam: "wcag" })).toBe("wcag");
    // 소유자 화면은 공개 보기 저장값을 따르지 않는다(미리보기)
    expect(resolveReportStd({ ...base, locale: "en", publicStd: "both" })).toBe("wcag");
  });

  it("공유 보기: 소유자가 저장한 값 > 언어 기본값, 주소 std는 읽지 않는다", () => {
    const shared = { ...base, canEdit: false };
    expect(resolveReportStd({ ...shared, locale: "en", publicStd: "both" })).toBe("both");
    expect(resolveReportStd({ ...shared, locale: "ko", publicStd: "wcag" })).toBe("wcag");
    expect(resolveReportStd({ ...shared, locale: "en" })).toBe("wcag");
    expect(resolveReportStd({ ...shared, locale: "ko" })).toBe("both");
    expect(resolveReportStd({ ...shared, locale: "en", stdParam: "both" })).toBe("wcag");
  });

  it("PDF 렌더(단기 토큰): 주소 std가 both일 때만 따르고, 나머지는 공유 보기와 같다", () => {
    const pdf = { ...base, canEdit: false, viaPdfToken: true };
    expect(resolveReportStd({ ...pdf, locale: "en", stdParam: "both", publicStd: "wcag" })).toBe("both");
    expect(resolveReportStd({ ...pdf, locale: "en", publicStd: "kwcag" })).toBe("kwcag");
    expect(resolveReportStd({ ...pdf, locale: "en" })).toBe("wcag");
    expect(resolveReportStd({ ...pdf, locale: "ko" })).toBe("both");
    // 한국어 PDF는 예전과 같다: wcag·kwcag 주소 값은 읽지 않고 저장값·기본값(both)을 쓴다
    expect(resolveReportStd({ ...pdf, locale: "ko", stdParam: "wcag" })).toBe("both");
    expect(resolveReportStd({ ...pdf, locale: "ko", stdParam: "kwcag", publicStd: "wcag" })).toBe("wcag");
  });
});

describe("stdQueryValue — 토글 → 주소의 std", () => {
  it("한국어(기본 both)는 예전과 같다: both면 지우고 나머지는 남긴다", () => {
    expect(stdQueryValue("both", "both", true)).toBeNull();
    expect(stdQueryValue("wcag", "both", true)).toBe("wcag");
    expect(stdQueryValue("kwcag", "both", true)).toBe("kwcag");
  });

  it("영어(기본 wcag)는 기본값이면 지우고, both·kwcag는 남긴다", () => {
    expect(stdQueryValue("wcag", "wcag", true)).toBeNull();
    expect(stdQueryValue("both", "wcag", true)).toBe("both");
    expect(stdQueryValue("kwcag", "wcag", true)).toBe("kwcag");
  });

  it("WCAG 매트릭스가 없는 검사는 토글이 없어 항상 지운다", () => {
    expect(stdQueryValue("kwcag", "both", false)).toBeNull();
    expect(stdQueryValue("kwcag", "wcag", false)).toBeNull();
  });
});

describe("pdfStdQuery — PDF 요청의 표준 쿼리", () => {
  it("한국어 출력은 예전과 같다: wcag·kwcag는 std, both는 pref", () => {
    expect(pdfStdQuery("wcag", "both", "kwcag")).toBe("&std=wcag");
    expect(pdfStdQuery("kwcag", "both", "wcag")).toBe("&std=kwcag");
    expect(pdfStdQuery("both", "both", "kwcag")).toBe("&pref=kwcag");
  });

  it("영어는 둘 다를 std=both로 명시해 PDF에 반영한다", () => {
    expect(pdfStdQuery("both", "wcag", "wcag")).toBe("&std=both&pref=wcag");
    expect(pdfStdQuery("wcag", "wcag", "wcag")).toBe("&std=wcag");
    expect(pdfStdQuery("kwcag", "wcag", "wcag")).toBe("&std=kwcag");
  });
});

describe("stdNoticeVisible — 표시 표준 안내 상자", () => {
  it("한국어(기본 both)는 예전처럼 wcag·kwcag 보기에서 띄운다", () => {
    expect(stdNoticeVisible("both", "both", true)).toBe(false);
    expect(stdNoticeVisible("wcag", "both", true)).toBe(true);
    expect(stdNoticeVisible("kwcag", "both", true)).toBe(true);
  });
  it("영어 기본 wcag 보기에서는 띄우지 않고, kwcag를 고르면 띄운다", () => {
    expect(stdNoticeVisible("wcag", "wcag", true)).toBe(false);
    expect(stdNoticeVisible("both", "wcag", true)).toBe(false);
    expect(stdNoticeVisible("kwcag", "wcag", true)).toBe(true);
  });
  it("WCAG 매트릭스가 없는 옛 검사는 띄우지 않는다", () => {
    expect(stdNoticeVisible("kwcag", "both", false)).toBe(false);
  });
});
