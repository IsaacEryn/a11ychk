/**
 * 스캔 결과 집계 — 페이지별 결과를 모아 보고서 요약(ScanSummary)을 만든다.
 * 순수 함수 — 브라우저/서버 어디서든 실행 가능.
 */
import type {
  Impact,
  KwcagMatrixRow,
  KwcagStatus,
  PageScanResult,
  SampleSummary,
  ScanScores,
  ScanSummary,
  ScoreBreakdown,
  SiteCheckOutcome,
  WcagMatrixRow,
  WcagOutcome,
} from "../types";
import type { RuleCatalogEntry } from "../types";
import { getRuleEntry, isWcag22OnlyAdvisory, wcag22Criteria } from "../catalog/rules";
import { deriveWcagReviewsFromKwcag } from "../manual/manualChecks";
import { KWCAG_ITEMS } from "../catalog/kwcag";
import { criteriaForTarget, type WcagLevel } from "../catalog/wcag";

const EMPTY_IMPACTS: Record<Impact, number> = { critical: 0, serious: 0, moderate: 0, minor: 0 };

export interface AggregateOptions {
  /** 목표 적합성 수준 (WCAG SC 매트릭스 범위) */
  conformanceTarget?: WcagLevel | "AAA";
  /** WCAG-EM 표본 요약 (있으면 summary.sample에 포함) */
  sample?: SampleSummary;
  /** 표본으로 계획된 전체 페이지 수 (성공한 pages와 다를 수 있음) */
  plannedPageCount?: number;
  /** 사이트 수준 검사 결과 (Phase C) — 규칙 세트로 편입 */
  siteChecks?: SiteCheckOutcome[];
  /** 해당 콘텐츠가 없어 적용되지 않는 성공기준 (예: 미디어 없음 → 1.2.x) */
  notPresentScs?: string[];
  /**
   * 점검자 판정 (scan_reviews) — 통합 점수 계산용. standard별 itemId→outcome.
   * kwcag 키는 항목 슬러그다(옛 a11ychk 번호로 저장된 판정도 정규화해서 받는다).
   */
  reviews?: { wcag: Record<string, WcagOutcome>; kwcag: Record<string, WcagOutcome> };
}

export function aggregateScan(
  pages: PageScanResult[],
  axeVersion: string,
  options: AggregateOptions = {},
): ScanSummary {
  const byImpact: Record<Impact, number> = { ...EMPTY_IMPACTS };
  const byRule: Record<string, number> = {};
  const failedRules = new Set<string>();
  const passedRules = new Set<string>();
  const incompleteRules = new Set<string>();
  let totalViolationNodes = 0;
  let totalViolations = 0;

  // 규칙별 axe 태그 — 카탈로그 미등재 규칙의 WCAG·KWCAG 폴백 판정에 쓴다.
  // 태그는 위반에만 실려 오므로(passes/incomplete는 규칙 id뿐) 위반 루프에서 모아 둔다.
  const ruleTags = new Map<string, string[]>();

  for (const page of pages) {
    for (const v of page.violations) {
      totalViolations += 1;
      totalViolationNodes += v.nodes.length;
      byImpact[v.impact] += v.nodes.length;
      byRule[v.ruleId] = (byRule[v.ruleId] ?? 0) + v.nodes.length;
      failedRules.add(v.ruleId);
      if (!ruleTags.has(v.ruleId)) ruleTags.set(v.ruleId, v.tags);
    }
    for (const id of page.passes) passedRules.add(id);
    for (const id of page.incomplete) incompleteRules.add(id);
  }

  // 사이트 수준 검사 결과를 규칙 세트로 편입 (Phase C)
  for (const sc of options.siteChecks ?? []) {
    if (sc.outcome === "failed") {
      failedRules.add(sc.ruleId);
      byRule[sc.ruleId] = (byRule[sc.ruleId] ?? 0) + sc.count;
    } else if (sc.outcome === "passed") {
      passedRules.add(sc.ruleId);
    } else {
      incompleteRules.add(sc.ruleId);
    }
  }

  // 통과 목록에서 위반된 규칙 제거 (한 페이지라도 위반이면 위반)
  for (const id of failedRules) passedRules.delete(id);
  for (const id of failedRules) incompleteRules.delete(id);

  // 모범 사례(best-practice) 규칙 판별 — WCAG 성공기준에 대응하지 않는(wcag 매핑이 빈) 규칙.
  // axe의 best-practice 규칙(region·heading-order·landmark-* 등)이 여기 해당한다.
  // 이들은 준수율(적합성)에 영향을 주지 않는 '권고'이므로 WCAG·KWCAG 두 축 모두에서
  // 적합성 판정(pass/fail/review)에 넣지 않고, 별도 권고 목록으로만 보고한다.
  // (WCAG 축은 wcag가 비어 자연히 제외되고, KWCAG 축은 아래 루프에서 명시적으로 건너뛴다)
  // 카탈로그 조회는 반드시 이 함수로 — 미등재 규칙은 수집해 둔 axe 태그로 WCAG를 복원해야
  // 한다. 태그 없이 조회하면 wcag가 빈 배열이 되어 실제 적합성 위반이 '권고'로 강등되고,
  // 해당 성공기준이 위반 없는 것으로(통과로) 잘못 표시된다.
  const entryCache = new Map<string, RuleCatalogEntry>();
  const entryOf = (id: string): RuleCatalogEntry => {
    let entry = entryCache.get(id);
    if (!entry) {
      entry = getRuleEntry(id, ruleTags.get(id) ?? []);
      entryCache.set(id, entry);
    }
    return entry;
  };
  const isAdvisory = (id: string): boolean => entryOf(id).wcag.length === 0;

  /**
   * 규칙 판정(위반·통과·확인필요)을 기준 축(KWCAG 항목 또는 WCAG 성공기준)으로 접는다.
   * 두 축이 같은 집계를 하고 매핑만 다르므로, 규칙→기준 매핑 함수만 바꿔 재사용한다.
   * skipAdvisory: 모범 사례 규칙을 적합성 판정에서 뺄지 (KWCAG 축에서만 명시적으로 필요 —
   * WCAG 축은 매핑이 비어 자연히 빠진다).
   */
  const foldByCriterion = (criteriaOf: (ruleId: string) => string[], skipAdvisory: boolean) => {
    const fail = new Map<string, { count: number; rules: Set<string> }>();
    for (const ruleId of failedRules) {
      if (skipAdvisory && isAdvisory(ruleId)) continue;
      for (const c of criteriaOf(ruleId)) {
        const cur = fail.get(c) ?? { count: 0, rules: new Set<string>() };
        cur.count += byRule[ruleId] ?? 0;
        cur.rules.add(ruleId);
        fail.set(c, cur);
      }
    }
    const pass = new Set<string>();
    for (const id of passedRules) {
      if (skipAdvisory && isAdvisory(id)) continue;
      for (const c of criteriaOf(id)) pass.add(c);
    }
    const review = new Set<string>();
    const reviewRules = new Map<string, Set<string>>();
    for (const id of incompleteRules) {
      if (skipAdvisory && isAdvisory(id)) continue;
      for (const c of criteriaOf(id)) {
        review.add(c);
        const set = reviewRules.get(c) ?? new Set<string>();
        set.add(id);
        reviewRules.set(c, set);
      }
    }
    return { fail, pass, review, reviewRules };
  };

  // KWCAG 매트릭스 (모범 사례 규칙은 제외 — WCAG 축과 동일 기준)
  const {
    fail: kwcagFail,
    pass: kwcagPass,
    review: kwcagReview,
    reviewRules: kwcagReviewRules,
  } = foldByCriterion((id) => entryOf(id).kwcag, true);

  const notPresentScs = new Set(options.notPresentScs ?? []);
  const kwcagMatrix: KwcagMatrixRow[] = KWCAG_ITEMS.map((item) => {
    const fail = kwcagFail.get(item.slug);
    let status: KwcagStatus;
    if (fail) status = "fail";
    else if (kwcagReview.has(item.slug)) status = "review";
    else if (item.wcag.length > 0 && item.wcag.every((sc) => notPresentScs.has(sc)) && !kwcagPass.has(item.slug))
      status = "not-applicable"; // 대응 SC의 콘텐츠가 없음 (예: 미디어 부재)
    else if (item.autoCoverage === "none") status = "manual";
    else if (kwcagPass.has(item.slug)) status = item.autoCoverage === "full" ? "pass" : "manual"; // partial은 자동 통과여도 수동 확인 필요
    else status = item.autoCoverage === "full" ? "not-applicable" : "manual";
    return {
      itemId: item.slug,
      status,
      violationCount: fail?.count ?? 0,
      ruleIds: [...(fail?.rules ?? [])],
      reviewRuleIds: [...(kwcagReviewRules.get(item.slug) ?? [])],
    };
  });

  // ── WCAG 2.2 성공기준(SC) 매트릭스 (WCAG-EM 2.0 Step 4) ──
  // 매핑은 WCAG 2.2 기준(wcag22Criteria) — 폐기된 4.1.1은 세지 않고, axe가 4.1.2로 옮긴
  // duplicate-id-aria는 4.1.2로 센다. 이미 저장된 검사의 매트릭스는 다시 계산하지 않는다.
  const {
    fail: scFail,
    pass: scPass,
    review: scReview,
    reviewRules: scReviewRules,
  } = foldByCriterion((id) => wcag22Criteria(entryOf(id)), false);

  const wcagMatrix: WcagMatrixRow[] = criteriaForTarget(options.conformanceTarget ?? "AA").map((c) => {
    const fail = scFail.get(c.id);
    let outcome: WcagOutcome;
    if (fail) outcome = "failed";
    else if (scReview.has(c.id)) outcome = "cannotTell";
    else if (scPass.has(c.id)) outcome = "passed";
    else if (notPresentScs.has(c.id)) outcome = "notPresent"; // 해당 콘텐츠 없음 (예: 미디어 부재)
    else outcome = "notChecked"; // 자동 규칙이 없거나 결과가 없는 SC → 수동 평가 필요
    return {
      scId: c.id,
      outcome,
      violationCount: fail?.count ?? 0,
      ruleIds: [...(fail?.rules ?? [])],
      reviewRuleIds: [...(scReviewRules.get(c.id) ?? [])],
    };
  });

  const checkedRuleCount = passedRules.size + failedRules.size;
  const complianceRate = checkedRuleCount === 0 ? 0 : Math.round((passedRules.size / checkedRuleCount) * 1000) / 10;

  // ── 세 가지 준수율 (WCAG-EM 2.0 Step 5.4 — 선택적 종합 점수의 자체 구현): 자동 / 수동 / 통합 ──
  const scores = computeScores(wcagMatrix, options.reviews?.wcag ?? {}, options.reviews?.kwcag ?? {});

  // 모범 사례 권고 — WCAG 성공기준에 대응하지 않는 위반(적합성 판정 미포함). 보고서에서 별도 표시.
  const bestPractice = [...failedRules]
    .filter((id) => isAdvisory(id))
    .map((id) => ({ ruleId: id, count: byRule[id] ?? 0 }))
    .sort((a, b) => b.count - a.count || a.ruleId.localeCompare(b.ruleId));

  return {
    pageCount: options.plannedPageCount ?? pages.length,
    scannedPageCount: pages.length,
    totalViolations,
    totalViolationNodes,
    byImpact,
    byRule,
    kwcagMatrix,
    wcagMatrix,
    complianceRate,
    scores,
    engine: { name: "axe-core", axeVersion },
    ...(options.sample ? { sample: options.sample } : {}),
    ...(bestPractice.length > 0 ? { bestPractice } : {}),
  };
}

/**
 * 표시용 자동 점검 준수율 — 웹·GitHub Action·MCP·확장이 모두 이 값을 써야 한다.
 *
 * summary에는 준수율이 두 가지 있다. scores.automated는 성공기준(SC) 단위이고 모범
 * 사례를 빼지만, complianceRate는 규칙 단위이고 모범 사례를 분모·분자에 그대로 넣는다.
 * 두 값은 같은 검사에서 10%포인트 넘게 갈릴 수 있으므로(모범 사례 위반만 있는 사이트는
 * 한쪽이 100%, 다른 쪽이 그보다 한참 낮다) 표시 값은 하나로 통일한다.
 * complianceRate 폴백은 scores가 없던 시절에 저장된 요약을 위한 것이다.
 */
export function automatedComplianceRate(summary: Pick<ScanSummary, "scores" | "complianceRate">): number {
  return summary.scores?.automated.rate ?? summary.complianceRate;
}

/**
 * 자동으로 가리지 못해 사람이 확인해야 하는 규칙(모범 사례 제외), 규칙 id 순.
 * 위반 0만 보이면 문제가 없다고 읽히므로 Action과 MCP가 위반과 함께 알린다.
 * wcag22Only는 KWCAG에만 걸린 규칙(마크업 오류 등)을 뺀다 — 영어 출력용.
 */
export function needsReviewRules(
  summary: Pick<ScanSummary, "wcagMatrix" | "kwcagMatrix">,
  opts: { wcag22Only?: boolean } = {},
): string[] {
  const rows = [...(summary.wcagMatrix ?? []), ...(opts.wcag22Only ? [] : summary.kwcagMatrix)];
  return [...new Set(rows.flatMap((r) => r.reviewRuleIds ?? []))].sort();
}

/**
 * 규칙 목록을 적합성 위반과 모범 사례 권고로 나눈다.
 * 세 진입점이 각자 같은 필터를 적어 두던 것을 하나로 모은 것.
 */
export function partitionAdvisory<T extends { ruleId: string; entry?: Pick<RuleCatalogEntry, "wcag" | "wcag22"> }>(
  summary: Pick<ScanSummary, "bestPractice">,
  rules: T[],
  opts: { wcag22Only?: boolean } = {},
): { violations: T[]; advisory: T[] } {
  const ids = new Set((summary.bestPractice ?? []).map((b) => b.ruleId));
  // WCAG 2.2로만 읽는 출력(영어)은 폐기된 4.1.1만 걸린 규칙도 권고로 돌린다. 한국어는 예전 그대로
  const isAdvisory = (r: T) =>
    ids.has(r.ruleId) || (opts.wcag22Only === true && isWcag22OnlyAdvisory(r.entry ?? getRuleEntry(r.ruleId)));
  return {
    violations: rules.filter((r) => !isAdvisory(r)),
    advisory: rules.filter((r) => isAdvisory(r)),
  };
}

/**
 * 보여 줄 모범 사례 권고 목록. 기본(한국어)은 저장된 summary.bestPractice 그대로다.
 * wcag22Only(WCAG 2.2로만 읽는 영어 출력)는 폐기된 4.1.1만 걸린 규칙(마크업 오류·id 중복)을 더한다 —
 * 이 규칙들은 KWCAG에서는 위반이라 저장된 목록에는 없다. 옛 검사에도 같은 규칙으로 적용된다(저장값은 그대로).
 */
export function bestPracticeFor(
  summary: Pick<ScanSummary, "bestPractice" | "byRule">,
  opts: { wcag22Only?: boolean } = {},
): { ruleId: string; count: number }[] {
  const stored = summary.bestPractice ?? [];
  if (!opts.wcag22Only) return stored;
  const ids = new Set(stored.map((b) => b.ruleId));
  const extra = Object.entries(summary.byRule ?? {})
    .filter(([id, count]) => count > 0 && !ids.has(id) && isWcag22OnlyAdvisory(getRuleEntry(id)))
    .map(([ruleId, count]) => ({ ruleId, count }));
  if (extra.length === 0) return stored;
  return [...stored, ...extra].sort((a, b) => b.count - a.count || a.ruleId.localeCompare(b.ruleId));
}

/** passed/failed 카운트로 준수율 breakdown 생성 */
function breakdown(passed: number, failed: number, total: number): ScoreBreakdown {
  const evaluated = passed + failed;
  const rate = evaluated === 0 ? 0 : Math.round((passed / evaluated) * 1000) / 10;
  return { rate, passed, failed, evaluated, notEvaluated: total - evaluated };
}

/**
 * 자동 / 수동 / 통합 준수율 계산.
 * - 자동: wcagMatrix의 passed·failed (axe + 자체 + 사이트 검사)
 * - 수동: 점검자가 판정 기입한 성공기준의 passed·failed
 * - 통합: 각 성공기준마다 점검자 판정이 있으면 그것을, 없으면 자동 판정을 사용
 *
 * kwcagReviews(선택): KWCAG 항목 슬러그(옛 번호도 받음)로 기입된 판정 — 대응 SC로 파생해 수동 판정으로
 * 소비한다. 같은 SC에 wcag 직접 판정이 있으면 직접 판정이 우선한다. (확장·KWCAG
 * 매트릭스에서 기입한 판정이 점수에 반영되지 않던 비대칭 해소) 단, 파생된 통과는 자동
 * 위반 SC에는 쓰지 않는다(아래 루프 주석).
 */
export function computeScores(
  wcagMatrix: WcagMatrixRow[],
  reviews: Record<string, WcagOutcome>,
  kwcagReviews: Record<string, WcagOutcome> = {},
): ScanScores {
  const derived = deriveWcagReviewsFromKwcag(kwcagReviews);
  const total = wcagMatrix.length;
  let autoPass = 0;
  let autoFail = 0;
  let manualPass = 0;
  let manualFail = 0;
  let combPass = 0;
  let combFail = 0;

  for (const row of wcagMatrix) {
    // notPresent(해당 없음)는 적합성 판단상 충족으로 취급 (WCAG conformance)
    if (row.outcome === "passed" || row.outcome === "notPresent") autoPass += 1;
    else if (row.outcome === "failed") autoFail += 1;

    // KWCAG 판정에서 파생된 통과·해당 없음은 자동 위반을 덮지 못한다 — 규칙의 KWCAG 매핑과
    // 항목의 SC 매핑이 어긋나는 쌍(예: label·button-name은 4.1.2 위반인데 KWCAG로는 레이블 제공·레이블과 네임,
    // 4.1.2의 KWCAG 출처는 웹 애플리케이션 접근성 준수뿐)에서 그 항목을 통과로 누르면 자동 위반 SC가 통과가 됐다.
    // 자동 위반을 뒤집는 건 그 SC에 대한 WCAG 직접 판정뿐이다.
    const der = derived[row.scId];
    const derivedUsable = !(row.outcome === "failed" && (der === "passed" || der === "notPresent"));
    const rv = reviews[row.scId] ?? (derivedUsable ? der : undefined);
    if (rv === "passed") manualPass += 1;
    else if (rv === "failed") manualFail += 1;

    // 통합: 점검자 판정 우선 (passed/failed/notPresent만 확정으로 인정)
    const finalOutcome: WcagOutcome =
      rv === "passed" || rv === "failed" || rv === "notPresent" ? rv : row.outcome;
    if (finalOutcome === "passed" || finalOutcome === "notPresent") combPass += 1;
    else if (finalOutcome === "failed") combFail += 1;
  }

  return {
    automated: breakdown(autoPass, autoFail, total),
    manual: breakdown(manualPass, manualFail, total),
    combined: breakdown(combPass, combFail, total),
    totalCriteria: total,
  };
}
