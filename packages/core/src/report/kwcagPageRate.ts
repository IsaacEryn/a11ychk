/**
 * KWCAG 항목별 페이지 준수율 — 표준심사 지침(2024. 12.)의 항목별 준수율(준수한 페이지 수 ÷
 * 심사 대상 페이지 수, 합격 기준은 33개의 검사 항목 모두 95% 이상)에 대응하는 값.
 * 자동 검사 결과로만 내므로 심사 결과가 아니다. 심사는 지침의 심사페이지 선정 대상에 따라
 * 페이지를 선정하고, 공통 영역의 같은 오류는 한 페이지만 감점한다. 표시할 때 이 점을 안내할 것.
 *
 * rate = (검사 완료 페이지 수 − 해당 항목 위반이 발견된 페이지 수) / 검사 완료 페이지 수
 * 사이트 수준 검사에서 난 위반은 검사 완료 페이지 모두의 위반으로 센다.
 *
 * 웹 보고서·CSV와 MCP의 수치 출력이 같은 값을 내도록 계산을 여기 한 곳에 둔다. 입력은
 * 저장 형태(웹의 findings 행)나 검사 결과(PageScanResult)에 묶이지 않게 규칙별 위반
 * 페이지 집합으로 받는다.
 */
import type { KwcagMatrixRow, KwcagStatus, PageScanResult } from "../types";
import { SITE_CHECK_RULE_IDS } from "./siteChecks";

export interface KwcagPageRate {
  violatedPages: number;
  /** 0~100 (%). 검사 완료 페이지가 없으면 null */
  rate: number | null;
}

/**
 * 규칙 id → 그 규칙의 위반이 나온 페이지. 집합의 값은 페이지를 가르는 식별자면 된다
 * (웹은 저장된 페이지 주소, `pagesByRuleOf`는 검사 순번).
 */
export type PagesByRule = ReadonlyMap<string, ReadonlySet<string>>;

/**
 * 준수한 페이지의 비율(%, 소수 첫째 자리). 합격 기준 95%에 못 미치는 값이 반올림으로 95가 되지 않게
 * 그 사이의 값은 94.9로 내린다.
 */
export function pagePassRate(pageCount: number, violatedPages: number): number {
  const passed = Math.max(0, pageCount - violatedPages);
  const rate = Math.round((passed / pageCount) * 1000) / 10;
  return rate >= 95 && passed * 100 < pageCount * 95 ? 94.9 : rate;
}

export function kwcagPageRates(
  kwcagMatrix: KwcagMatrixRow[],
  pagesByRule: PagesByRule,
  donePageCount: number,
): Map<string, KwcagPageRate> {
  const out = new Map<string, KwcagPageRate>();
  for (const row of kwcagMatrix) {
    const violated = new Set<string>();
    let siteLevel = false;
    for (const ruleId of row.ruleIds) {
      if (SITE_CHECK_RULE_IDS.has(ruleId)) siteLevel = true;
      for (const page of pagesByRule.get(ruleId) ?? []) violated.add(page);
    }
    // 사이트 수준 검사에서 난 위반(제목이 모두 같음 등)은 어느 한 페이지에 붙지 않고 검사한 모든
    // 페이지에 걸린다. 페이지에 붙은 위반만 세면 판정은 위반인데 비율은 100이 된다.
    const violatedPages = siteLevel ? donePageCount : violated.size;
    const rate = donePageCount > 0 ? pagePassRate(donePageCount, violatedPages) : null;
    out.set(row.itemId, { violatedPages, rate });
  }
  return out;
}

/**
 * 검사 결과(페이지 목록)에서 규칙별 위반 페이지를 모은다.
 *
 * 페이지는 주소가 아니라 목록의 순번으로 가른다. 주소로 가르면 주소가 같은 페이지 둘(같은 주소를
 * 두 번 검사했거나, 서로 다른 주소가 같은 곳으로 리다이렉트된 경우)이 위반 쪽에서만 하나로 합쳐져,
 * 검사 페이지 수로 나눈 비율이 실제보다 높게 나온다.
 */
export function pagesByRuleOf(pages: PageScanResult[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  pages.forEach((page, index) => {
    for (const finding of page.violations) {
      const set = out.get(finding.ruleId) ?? new Set<string>();
      set.add(String(index));
      out.set(finding.ruleId, set);
    }
  });
  return out;
}

/**
 * 비율을 보여도 되는 판정인지 — 자동으로 판정이 난 항목(통과·위반)만 해당한다.
 * 확인 필요, 자동 규칙이 없는 항목(manual), 해당 없는 항목은 위반 페이지가 0이라 계산하면 100이 나오는데,
 * 그 100은 지켰다는 뜻이 아니다.
 */
export function kwcagRateApplicable(status: KwcagStatus): boolean {
  return status === "pass" || status === "fail";
}
