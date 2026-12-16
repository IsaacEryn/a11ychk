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
  pdfViewQuery,
  pdfRenderQuery,
  pdfFollowsScreen,
  parseViewParam,
  resolveReportStd,
  resolveReportView,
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

  it("PDF 렌더(단기 토큰): 주소에 std가 있으면 그것을, 없으면 공유 보기와 같은 값을 쓴다", () => {
    const pdf = { ...base, canEdit: false, viaPdfToken: true };
    expect(resolveReportStd({ ...pdf, locale: "en", stdParam: "both", publicStd: "wcag" })).toBe("both");
    expect(resolveReportStd({ ...pdf, locale: "en", publicStd: "kwcag" })).toBe("kwcag");
    expect(resolveReportStd({ ...pdf, locale: "en" })).toBe("wcag");
    expect(resolveReportStd({ ...pdf, locale: "ko" })).toBe("both");
    // 소유자가 고른 표준(주소 std)을 따른다 — 예전에는 PDF가 이 선택을 무시했다
    expect(resolveReportStd({ ...pdf, locale: "ko", stdParam: "wcag" })).toBe("wcag");
    expect(resolveReportStd({ ...pdf, locale: "ko", stdParam: "kwcag", publicStd: "wcag" })).toBe("kwcag");
    expect(resolveReportStd({ ...pdf, locale: "ko", stdParam: "both", publicStd: "wcag" })).toBe("both");
    // 고르지 않았으면 공유 보기 저장값 > 언어 기본값(예전과 같다)
    expect(resolveReportStd({ ...pdf, locale: "ko", publicStd: "wcag" })).toBe("wcag");
    // WCAG 매트릭스가 없는 옛 검사는 무엇을 골라도 KWCAG만
    expect(resolveReportStd({ ...pdf, locale: "ko", hasWcag: false, stdParam: "wcag" })).toBe("kwcag");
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
  it("고르지 않았으면 std를 붙이지 않는다: 한국어는 예전처럼 &pref=만, 영어는 아무것도", () => {
    expect(pdfStdQuery("both", "both", "kwcag", false, true)).toBe("&pref=kwcag");
    expect(pdfStdQuery("both", "both", "wcag", false, true)).toBe("&pref=wcag");
    expect(pdfStdQuery("wcag", "wcag", "wcag", false, true)).toBe("");
  });

  it("WCAG 매트릭스가 없는 옛 검사는 예전처럼 늘 &std=kwcag", () => {
    for (const chosen of [true, false]) {
      expect(pdfStdQuery("kwcag", "both", "wcag", chosen, false)).toBe("&std=kwcag");
      expect(pdfStdQuery("kwcag", "wcag", "kwcag", chosen, false)).toBe("&std=kwcag");
    }
  });

  it("고른 표준은 std로 명시한다(both면 pref도)", () => {
    expect(pdfStdQuery("wcag", "both", "kwcag", true, true)).toBe("&std=wcag");
    expect(pdfStdQuery("kwcag", "both", "wcag", true, true)).toBe("&std=kwcag");
    expect(pdfStdQuery("both", "both", "kwcag", true, true)).toBe("&std=both&pref=kwcag");
    expect(pdfStdQuery("both", "wcag", "wcag", true, true)).toBe("&std=both&pref=wcag");
    expect(pdfStdQuery("wcag", "wcag", "wcag", true, true)).toBe("&std=wcag");
    expect(pdfStdQuery("kwcag", "wcag", "wcag", true, true)).toBe("&std=kwcag");
  });
});

describe("view — 출력 범위 해석과 PDF 쿼리", () => {
  it("parseViewParam: all도 받고 모르는 값은 null", () => {
    for (const v of VIEWS) expect(parseViewParam(v)).toBe(v);
    expect(parseViewParam("ALL")).toBeNull();
    expect(parseViewParam(undefined)).toBeNull();
    expect(parseViewParam("")).toBeNull();
  });

  it("소유자: 주소 view > 전체(공유 보기 저장값은 따르지 않는다)", () => {
    const owner = { canEdit: true, viaPdfToken: false };
    expect(resolveReportView({ ...owner, viewParam: null, publicView: "issues" })).toBe("all");
    expect(resolveReportView({ ...owner, viewParam: "done", publicView: "issues" })).toBe("done");
  });

  it("공유 보기: 저장값 > 전체, 주소 view는 읽지 않는다", () => {
    const shared = { canEdit: false, viaPdfToken: false };
    expect(resolveReportView({ ...shared, viewParam: "auto", publicView: "issues" })).toBe("issues");
    expect(resolveReportView({ ...shared, viewParam: "auto", publicView: null })).toBe("all");
  });

  it("PDF 렌더: 주소 view(고른 경우) > 저장값 > 전체", () => {
    const pdf = { canEdit: false, viaPdfToken: true };
    expect(resolveReportView({ ...pdf, viewParam: "auto", publicView: "issues" })).toBe("auto");
    expect(resolveReportView({ ...pdf, viewParam: "all", publicView: "issues" })).toBe("all");
    expect(resolveReportView({ ...pdf, viewParam: null, publicView: "issues" })).toBe("issues");
    expect(resolveReportView({ ...pdf, viewParam: null, publicView: null })).toBe("all");
  });

  it("pdfRenderQuery: 고른 '전체'도 렌더 주소로 넘기고, 모르는 값·형식이 틀린 값은 버린다", () => {
    expect(pdfRenderQuery(new URLSearchParams("view=all&lang=ko"), null)).toBe("&view=all");
    expect(pdfRenderQuery(new URLSearchParams("view=bogus&std=x&pref=y"), null)).toBe("");
    expect(pdfRenderQuery(new URLSearchParams("view=done&std=kwcag&pref=wcag"), "c")).toBe("&view=done&compare=c&std=kwcag&pref=wcag");
  });

  it("pdfViewQuery: 고른 경우에만 붙인다(전체를 고른 것도)", () => {
    expect(pdfViewQuery("all", false)).toBe("");
    expect(pdfViewQuery("all", true)).toBe("&view=all");
    expect(pdfViewQuery("issues", true)).toBe("&view=issues");
  });
});

/**
 * 예전 PDF 경로를 그대로 옮겨 둔 기준(8faa296 시점 ReportControls·pdf 라우트·page.tsx).
 * 한국어 사용자가 아무것도 고르지 않고 받는 PDF가 바뀌지 않았는지 이 기준과 견준다.
 */
const COMPARE_ID = "11111111-1111-4111-8111-111111111111";
function oldHref(view: ReportView, std: "both" | "wcag" | "kwcag", pref: "wcag" | "kwcag", compare: string | null) {
  const stdQ = std !== "both" ? `&std=${std}` : `&pref=${pref}`; // 한국어(기본 both)의 예전 pdfStdQuery
  return `?view=${view}&lang=ko${compare ? `&compare=${compare}` : ""}${stdQ}`;
}
function oldRenderQuery(sp: URLSearchParams, compare: string | null) {
  const viewRaw = sp.get("view");
  const view = viewRaw === "done" || viewRaw === "issues" || viewRaw === "auto" ? viewRaw : null;
  const std = parseStdParam(sp.get("std"));
  const prefRaw = sp.get("pref");
  const pref = prefRaw === "wcag" || prefRaw === "kwcag" ? prefRaw : null;
  return `${view ? `&view=${view}` : ""}${compare ? `&compare=${compare}` : ""}${std ? `&std=${std}` : ""}${pref ? `&pref=${pref}` : ""}`;
}
function oldRenderView(sp: URLSearchParams, publicView: ReportView | null): ReportView {
  return publicView ?? "all"; // 예전 page.tsx: 비소유자(PDF 토큰 포함)는 주소 view를 읽지 않았다
}
function oldRenderStd(sp: URLSearchParams, publicStd: "both" | "wcag" | "kwcag" | null, hasWcag: boolean) {
  if (!hasWcag) return "kwcag";
  if (sp.get("std") === "both") return "both";
  return publicStd ?? "both";
}

describe("한국어 기본 PDF는 예전과 같다(아무것도 고르지 않은 소유자)", () => {
  const publicStds = [null, "both", "wcag", "kwcag"] as const;
  const publicViews = [null, ...VIEWS];
  it("렌더 주소와 렌더가 쓰는 view·std가 예전 경로와 같다", () => {
    let cases = 0;
    for (const pref of ["kwcag", "wcag"] as const)
      for (const compare of [null, COMPARE_ID])
        for (const hasWcag of [true, false])
          for (const publicStd of publicStds)
            for (const publicView of publicViews) {
              // 고르지 않은 소유자의 화면 상태: view=all, std=both(한국어 기본)
              // 고르지 않은 소유자의 화면 std: 한국어 기본 both, 옛 검사는 kwcag(토글 없음)
              const screenStd = hasWcag ? "both" : "kwcag";
              const newHref =
                `?lang=ko` + pdfViewQuery("all", false) + (compare ? `&compare=${compare}` : "") +
                pdfStdQuery(screenStd, "both", pref, false, hasWcag);
              const oldSp = new URLSearchParams(oldHref("all", screenStd, pref, compare));
              const newSp = new URLSearchParams(newHref);
              expect(pdfRenderQuery(newSp, compare)).toBe(oldRenderQuery(oldSp, compare));
              const renderSp = new URLSearchParams(pdfRenderQuery(newSp, compare).slice(1));
              const oldRenderSp = new URLSearchParams(oldRenderQuery(oldSp, compare).slice(1));
              expect(
                resolveReportView({ viewParam: parseViewParam(renderSp.get("view")), publicView, canEdit: false, viaPdfToken: true }),
              ).toBe(oldRenderView(oldRenderSp, publicView));
              expect(
                resolveReportStd({ locale: "ko", hasWcag, stdParam: parseStdParam(renderSp.get("std")), publicStd, canEdit: false, viaPdfToken: true }),
              ).toBe(oldRenderStd(oldRenderSp, publicStd, hasWcag));
              // 렌더의 우선 표준(pref): 단기 토큰 렌더는 프로필 설정을 읽지 않아 주소 pref > 한국어 기본 kwcag
              expect(renderSp.get("pref") ?? "kwcag").toBe(oldRenderSp.get("pref") ?? "kwcag");
              cases++;
            }
    expect(cases).toBe(2 * 2 * 2 * 4 * 5);
  });

  it("고른 경우에는 PDF가 그 선택을 따른다(의도한 변경)", () => {
    const sp = new URLSearchParams(
      `?lang=ko` + pdfViewQuery("issues", true) + pdfStdQuery("wcag", "both", "kwcag", true, true),
    );
    const render = new URLSearchParams(pdfRenderQuery(sp, null).slice(1));
    expect(resolveReportView({ viewParam: parseViewParam(render.get("view")), publicView: null, canEdit: false, viaPdfToken: true })).toBe("issues");
    expect(
      resolveReportStd({ locale: "ko", hasWcag: true, stdParam: parseStdParam(render.get("std")), publicStd: null, canEdit: false, viaPdfToken: true }),
    ).toBe("wcag");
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

describe("영어 소유자의 PDF는 화면과 같은 표준·출력 범위를 보인다", () => {
  const publicStds = [null, "both", "wcag", "kwcag"] as const;
  const publicViews = [null, ...VIEWS];
  it("pdfFollowsScreen: 영어(기본 wcag)만 화면을 따르고, 한국어(기본 both)는 예전 규칙", () => {
    expect(pdfFollowsScreen(defaultReportStd("en"))).toBe(true);
    expect(pdfFollowsScreen(defaultReportStd("ko"))).toBe(false);
  });

  it("고르지 않았어도, 공유 보기 저장값이 무엇이든 PDF 렌더의 표준·범위가 소유자 화면과 같다", () => {
    let cases = 0;
    for (const hasWcag of [true, false])
      for (const publicStd of publicStds)
        for (const publicView of publicViews)
          for (const pref of ["wcag", "kwcag"] as const)
            for (const urlStd of [null, "both", "kwcag"] as const) {
              // 소유자 화면 상태(page.tsx → ReportControls)
              const screenStd = resolveReportStd({
                locale: "en", hasWcag, stdParam: urlStd, publicStd, canEdit: true, viaPdfToken: false,
              });
              const screenView = resolveReportView({ viewParam: null, publicView, canEdit: true, viaPdfToken: false });
              const follow = pdfFollowsScreen(defaultReportStd("en"));
              const href =
                `?lang=en` + pdfViewQuery(screenView, false || follow) +
                pdfStdQuery(screenStd, "wcag", pref, urlStd !== null || follow, hasWcag);
              const render = new URLSearchParams(pdfRenderQuery(new URLSearchParams(href), null).slice(1));
              const pdfStd = resolveReportStd({
                locale: "en", hasWcag, stdParam: parseStdParam(render.get("std")), publicStd, canEdit: false, viaPdfToken: true,
              });
              const pdfView = resolveReportView({
                viewParam: parseViewParam(render.get("view")), publicView, canEdit: false, viaPdfToken: true,
              });
              expect([pdfStd, pdfView]).toEqual([screenStd, screenView]);
              // 둘 다 보기면 소유자의 우선 표준 순서도 넘긴다
              if (pdfStd === "both") expect(render.get("pref")).toBe(pref);
              cases++;
            }
    expect(cases).toBe(2 * 4 * 5 * 2 * 3);
  });
});
