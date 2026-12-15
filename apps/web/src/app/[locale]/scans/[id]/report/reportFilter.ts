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
 * - PDF 렌더(소유자가 만든 단기 토큰): 공유 보기와 같고, 주소 std가 both일 때만 그것을 따른다.
 *   영어 기본값이 wcag라서 '둘 다' PDF를 받으려면 both를 읽어 줘야 한다. wcag·kwcag는 예전처럼
 *   읽지 않는다 — 한국어 PDF 출력을 바꾸지 않으려는 것이다(PDF가 토글 값을 따르지 않는 것은 기존 버그로 따로 다룬다)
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
  if (input.viaPdfToken && input.stdParam === "both") return "both";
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
 * PDF 요청 주소에 이어 붙일 표준 쿼리(& 포함). 보고서 렌더 쪽이 같은 언어 기본값을 쓰므로
 * 기본값과 다른 both 선택은 std로 명시한다. both 보기의 표준 순서(pref)는 both일 때만 뜻이 있다.
 * 한국어 출력은 예전과 같다: wcag·kwcag는 &std=, both는 &pref=.
 */
export function pdfStdQuery(std: ReportStd, defaultStd: ReportStd, preferred: "wcag" | "kwcag"): string {
  if (std !== "both") return `&std=${std}`;
  return defaultStd === "both" ? `&pref=${preferred}` : `&std=both&pref=${preferred}`;
}

/**
 * 표시 표준 안내 상자를 띄울지 — 언어 기본값과 다른 단일 표준 보기일 때만.
 * 한국어(기본 both)는 예전과 같다(wcag·kwcag 보기에서 띄움). 영어 기본 wcag 보기에서는
 * 'KWCAG까지 보려면 둘 다로' 안내가 늘 뜨지 않게 하고, kwcag를 고르면 띄운다.
 */
export function stdNoticeVisible(std: ReportStd, defaultStd: ReportStd, hasWcag: boolean): boolean {
  return hasWcag && std !== "both" && std !== defaultStd;
}
