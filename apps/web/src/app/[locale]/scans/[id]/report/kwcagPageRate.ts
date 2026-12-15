import "server-only";
import { kwcagPageRates, type KwcagMatrixRow, type KwcagPageRate } from "@a11ychk/core/catalog";

export type { KwcagPageRate };

/**
 * KWCAG 항목별 페이지 준수율 — 저장된 위반 행(findings)을 규칙별 위반 페이지로 묶어 core의
 * `kwcagPageRates`에 넘긴다. 계산과 그 뜻(표준심사 지침의 항목별 준수율에 대응, 심사 결과는 아님)은
 * core 쪽 주석에 있다. MCP의 수치 출력도 같은 함수를 쓰므로 식을 여기서 따로 적지 않는다.
 */
export function computeKwcagPageRates(
  kwcagMatrix: KwcagMatrixRow[],
  findings: { rule_id: string; scan_pages: { url: string } | null }[],
  donePageCount: number,
): Map<string, KwcagPageRate> {
  const pagesByRule = new Map<string, Set<string>>();
  for (const f of findings) {
    const url = f.scan_pages?.url;
    if (!url) continue;
    const set = pagesByRule.get(f.rule_id) ?? new Set<string>();
    set.add(url);
    pagesByRule.set(f.rule_id, set);
  }
  return kwcagPageRates(kwcagMatrix, pagesByRule, donePageCount);
}
