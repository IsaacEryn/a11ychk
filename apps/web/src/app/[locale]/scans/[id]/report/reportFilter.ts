/**
 * 보고서 출력 범위(view) 행 가시성 판정 — 순수 함수.
 * page.tsx가 각 매트릭스 행에 data 속성으로 새기고, CSS가 즉시 필터한다(서버 재페치 없음).
 * 클라이언트 필터의 정확성을 유닛테스트로 잠그기 위해 인라인에서 분리했다.
 */
export type ReportView = "all" | "auto" | "done" | "issues";
export type WcagOutcome = "passed" | "failed" | "cannotTell" | "notChecked" | "notPresent";

/** 점검자 판정(리뷰) — 있으면 자동 판정보다 우선한다 */
export interface RowReview {
  outcome: string;
}

/**
 * WCAG 성공기준 행이 주어진 view에서 보이는지.
 * - all: 항상
 * - auto: 자동 도구가 판정한 항목만(notChecked=수동 필요 → 제외). 리뷰와 무관
 * - issues: 유효 판정(리뷰 우선)이 failed인 항목
 * - done: 리뷰가 있거나 자동으로 확정(passed/failed/cannotTell)된 항목
 */
export function wcagRowVisibleIn(view: ReportView, outcome: WcagOutcome, review: RowReview | null): boolean {
  if (view === "all") return true;
  if (view === "auto") return outcome !== "notChecked";
  const effective = (review?.outcome as WcagOutcome | undefined) ?? outcome;
  if (view === "issues") return effective === "failed";
  return review !== null || effective === "passed" || effective === "failed" || effective === "cannotTell";
}

/**
 * KWCAG 항목 행이 주어진 view에서 보이는지.
 * - all: 항상
 * - auto: 자동 판정된 항목만(manual=수동 → 제외)
 * - 리뷰가 있으면: issues는 리뷰 outcome이 failed일 때만, 그 외엔 표시
 * - 리뷰가 없으면: issues는 status=fail, done은 pass/fail/review
 */
export function kwcagRowVisibleIn(view: ReportView, status: string, review: RowReview | null): boolean {
  if (view === "all") return true;
  if (view === "auto") return status !== "manual";
  if (review) return view === "issues" ? review.outcome === "failed" : true;
  if (view === "issues") return status === "fail";
  return status === "pass" || status === "fail" || status === "review";
}

/** 행에 붙일 view 가시성 data 속성 (all은 항상 보이므로 생략). undefined면 React가 속성 미출력 */
export function wcagRowData(outcome: WcagOutcome, review: RowReview | null) {
  return {
    "data-row": "",
    "data-v-auto": wcagRowVisibleIn("auto", outcome, review) ? "" : undefined,
    "data-v-done": wcagRowVisibleIn("done", outcome, review) ? "" : undefined,
    "data-v-issues": wcagRowVisibleIn("issues", outcome, review) ? "" : undefined,
  };
}

/** 행에 붙일 view 가시성 data 속성 (KWCAG) */
export function kwcagRowData(status: string, review: RowReview | null) {
  return {
    "data-row": "",
    "data-v-auto": kwcagRowVisibleIn("auto", status, review) ? "" : undefined,
    "data-v-done": kwcagRowVisibleIn("done", status, review) ? "" : undefined,
    "data-v-issues": kwcagRowVisibleIn("issues", status, review) ? "" : undefined,
  };
}

/** 보고서 표시 표준 — both는 WCAG·KWCAG 함께, 나머지는 한쪽만 */
export type ReportStd = "both" | "wcag" | "kwcag";

/**
 * 언어별 기본 표시 표준. 영어 독자는 WCAG 2.2만으로 보고서를 읽고(KWCAG는 토글로 고른다),
 * 한국어와 그 밖의 언어는 예전처럼 둘 다 보여 준다.
 */
export function defaultReportStd(locale: string): ReportStd {
  return locale === "en" ? "wcag" : "both";
}

/**
 * 보고서가 실제로 쓸 표시 표준 — 순수 함수.
 * - WCAG 매트릭스가 없는 옛 검사는 KWCAG만(토글도 숨긴다)
 * - 소유자(canEdit): 주소 std > 언어 기본값
 * - PDF 렌더(소유자가 만든 단기 토큰): 주소에 std가 있으면 그것을 따른다(소유자가 토글로 고른 표준).
 *   없으면 예전처럼 공유 보기와 같다 — 아무것도 고르지 않고 받는 PDF는 바뀌지 않는다.
 *   PDF 링크는 소유자가 고른 경우에만 std를 붙인다(pdfStdQuery)
 * - 공유 보기: 소유자가 저장한 공개 표준 > 언어 기본값. 주소 std는 읽지 않는다(읽기 전용)
 */
export function resolveReportStd(input: {
  locale: string;
  hasWcag: boolean;
  stdParam: ReportStd | null;
  publicStd: ReportStd | null | undefined;
  canEdit: boolean;
  viaPdfToken: boolean;
}): ReportStd {
  if (!input.hasWcag) return "kwcag";
  const fallback = defaultReportStd(input.locale);
  if (input.canEdit) return input.stdParam ?? fallback;
  if (input.viaPdfToken && input.stdParam) return input.stdParam;
  return input.publicStd ?? fallback;
}

/** 주소의 std 값 읽기 — both도 받는다. 모르는 값은 null */
export function parseStdParam(raw: string | null | undefined): ReportStd | null {
  return raw === "both" || raw === "wcag" || raw === "kwcag" ? raw : null;
}

/**
 * 토글 선택을 주소의 std 쿼리로 — 언어 기본값과 같으면 null(쿼리를 지운다), 다르면 값을 남긴다.
 * 한국어(기본 both)는 예전과 같다: both를 고르면 지우고 wcag·kwcag는 남긴다.
 * 영어(기본 wcag)는 both·kwcag를 고르면 남긴다. WCAG 매트릭스가 없는 검사는 토글이 없어 항상 null.
 */
export function stdQueryValue(std: ReportStd, defaultStd: ReportStd, hasWcag: boolean): ReportStd | null {
  if (!hasWcag || std === defaultStd) return null;
  return std;
}

/**
 * PDF 요청 주소에 이어 붙일 표준 쿼리(& 포함).
 * - 소유자가 표준을 고른 경우(chosen: 주소에 std가 있었거나 토글을 눌렀다): 그 표준을 std로 명시한다.
 *   보고서 렌더가 주소 std를 따르므로 PDF가 화면에서 고른 표준과 같아진다.
 * - 고르지 않은 경우: std를 붙이지 않는다 — 렌더는 공유 보기 저장값·언어 기본값을 쓰고, 예전 PDF와 같다.
 *   한국어 기본(both)은 예전처럼 &pref=만 붙인다.
 * - WCAG 매트릭스가 없는 옛 검사(hasWcag=false)는 토글이 없고 화면이 KWCAG만이므로 예전처럼 늘 &std=kwcag.
 * both 보기의 표준 순서(pref)는 both일 때만 뜻이 있다.
 */
export function pdfStdQuery(
  std: ReportStd,
  defaultStd: ReportStd,
  preferred: "wcag" | "kwcag",
  chosen: boolean,
  hasWcag: boolean,
): string {
  if (!hasWcag) return "&std=kwcag";
  if (chosen) return std === "both" ? `&std=both&pref=${preferred}` : `&std=${std}`;
  return defaultStd === "both" ? `&pref=${preferred}` : "";
}

/**
 * PDF가 소유자 화면의 표준·출력 범위를 늘(고르지 않아도) 그대로 따를지.
 * 기본 표준이 예전 값(both)인 언어(한국어)는 아무것도 고르지 않은 PDF를 예전처럼 공유 보기 저장값으로 렌더한다.
 * 기본이 바뀐 언어(영어, wcag)는 그 저장값이 예전 기본(both)으로 남아 있을 수 있어, 따르면 화면(WCAG 단독)과
 * PDF(둘 다)가 갈린다 — 그래서 화면 값을 늘 PDF 링크에 싣는다.
 */
export function pdfFollowsScreen(defaultStd: ReportStd): boolean {
  return defaultStd !== "both";
}

/** 주소의 view 값 읽기 — all도 받는다(PDF가 '전체'를 고른 것과 안 고른 것을 가르기 위해). 모르는 값은 null */
export function parseViewParam(raw: string | null | undefined): ReportView | null {
  return raw === "all" || raw === "auto" || raw === "done" || raw === "issues" ? raw : null;
}

/**
 * 보고서가 실제로 쓸 출력 범위(view) — 순수 함수. resolveReportStd와 같은 규칙.
 * - 소유자(canEdit): 주소 view > 전체
 * - PDF 렌더(단기 토큰): 주소 view(소유자가 고른 경우에만 붙는다) > 공유 보기 저장값 > 전체
 * - 공유 보기: 공유 보기 저장값 > 전체. 주소 view는 읽지 않는다
 */
export function resolveReportView(input: {
  viewParam: ReportView | null;
  publicView: ReportView | null;
  canEdit: boolean;
  viaPdfToken: boolean;
}): ReportView {
  if (input.canEdit) return input.viewParam ?? "all";
  if (input.viaPdfToken && input.viewParam) return input.viewParam;
  return input.publicView ?? "all";
}

/** PDF 요청 주소의 view 쿼리(& 포함) — 소유자가 출력 범위를 고른 경우에만 붙인다('전체'를 고른 것도 포함) */
export function pdfViewQuery(view: ReportView, chosen: boolean): string {
  return chosen ? `&view=${view}` : "";
}

/**
 * PDF 라우트가 보고서 렌더 주소에 이어 붙일 쿼리 — 요청 쿼리에서 view·compare·std·pref만 골라 넘긴다.
 * compare는 호출 쪽에서 형식을 확인한 값만 받는다.
 */
export function pdfRenderQuery(sp: URLSearchParams, compare: string | null): string {
  const view = parseViewParam(sp.get("view"));
  const std = parseStdParam(sp.get("std"));
  const prefRaw = sp.get("pref");
  const pref = prefRaw === "wcag" || prefRaw === "kwcag" ? prefRaw : null;
  return `${view ? `&view=${view}` : ""}${compare ? `&compare=${compare}` : ""}${std ? `&std=${std}` : ""}${pref ? `&pref=${pref}` : ""}`;
}

/**
 * 표시 표준 안내 상자를 띄울지 — 언어 기본값과 다른 단일 표준 보기일 때만.
 * 한국어(기본 both)는 예전과 같다(wcag·kwcag 보기에서 띄움). 영어 기본 wcag 보기에서는
 * 'KWCAG까지 보려면 둘 다로' 안내가 늘 뜨지 않게 하고, kwcag를 고르면 띄운다.
 */
export function stdNoticeVisible(std: ReportStd, defaultStd: ReportStd, hasWcag: boolean): boolean {
  return hasWcag && std !== "both" && std !== defaultStd;
}
