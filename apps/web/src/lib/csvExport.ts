import {
  WCAG_BY_ID,
  WCAG_PRINCIPLE_LABEL,
  getRuleEntry,
  kwcagItemsOf,
  wcag22Criteria,
  kwcagNoListLabel,
  localizeDiagnosis,
  type Impact,
  type WcagMatrixRow,
} from "@a11ychk/core/catalog";

const IMPACT_KO: Record<Impact, string> = { critical: "치명적", serious: "심각", moderate: "보통", minor: "경미" };
const IMPACT_EN: Record<Impact, string> = { critical: "Critical", serious: "Serious", moderate: "Moderate", minor: "Minor" };

export interface FindingCsvInput {
  rule_id: string;
  impact: Impact;
  tags: string[] | null;
  help_url: string | null;
  selector: string;
  html_snippet: string;
  failure_summary: string;
  scan_pages: { url: string } | null;
}

/**
 * CSV 필드 이스케이프 — 쌍따옴표·쉼표·줄바꿈 안전 처리.
 * 글이 =·+·-·@로 시작하면 엑셀이 수식으로 읽는다. 검사한 페이지에서 온 값이 들어가므로 작은따옴표를 앞에 붙여
 * 글로 읽히게 한다(숫자는 그대로).
 */
export function esc(v: string | number | null | undefined): string {
  const raw = String(v ?? "");
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/**
 * 위반 목록 CSV의 한 행. 진단 칸은 저장된 한국어 진단문을 영어 요청이면 영어로 바꾼다
 * (한국어는 저장 값 그대로).
 */
export function findingCsvRow(f: FindingCsvInput, lang: string): string {
  const entry = getRuleEntry(f.rule_id, f.tags ?? []);
  const impactLabel = lang === "en" ? IMPACT_EN : IMPACT_KO;
  const title = lang === "en" && entry.title.en ? entry.title.en : entry.title.ko;
  return [
    f.scan_pages?.url ?? "",
    kwcagNoListLabel(kwcagItemsOf(entry.kwcag), lang),
    // 영어는 WCAG 2.2 기준(폐기된 4.1.1 제외, duplicate-id-aria는 4.1.2). 한국어는 예전 매핑 그대로
    (lang === "en" ? wcag22Criteria(entry) : entry.wcag).join(" / "),
    title,
    impactLabel[f.impact] ?? f.impact,
    f.selector,
    f.html_snippet,
    localizeDiagnosis(f.failure_summary, lang),
    f.help_url ?? "",
  ]
    .map(esc)
    .join(",");
}

/**
 * WCAG 성공기준 매트릭스 CSV(?type=wcag) — 보고서의 WCAG 매트릭스와 같은 행·같은 판정.
 *
 * 행은 summary.wcagMatrix 순서(목표 수준의 성공기준)이고, 점검자 판정은 유효 판정(WCAG 직접 판정 >
 * KWCAG에서 파생)을 받아 보고서 화면과 같은 값을 낸다. 머리글·판정 값은 요청 언어(한국어면 한국어, 영어면 영어)이고,
 * 페이지에서 온 값은 없다. 메모는 점검자가 쓴 글이라 그대로 둔다. wcagMatrix가 없는 옛 검사는 머리글만 낸다.
 * 판정 값 레이블은 보고서(report.wcag.outcome·report.review.outcomes)와 같은 말이고, 시험이 messages와 맞춰 본다.
 */
export const WCAG_CSV_OUTCOME_KO: Record<string, string> = {
  passed: "통과",
  failed: "위반",
  cannotTell: "확인 필요",
  notChecked: "수동 검사",
  notPresent: "해당 없음",
};
export const WCAG_CSV_OUTCOME_EN: Record<string, string> = {
  passed: "Passed",
  failed: "Failed",
  cannotTell: "Cannot tell",
  notChecked: "Manual check",
  notPresent: "Not present",
};

/** 점검자 판정(유효 판정)의 한 항목 — 파생 판정은 note가 빈 문자열 */
export interface WcagCsvReview {
  outcome: string;
  note: string;
}

export function wcagMatrixCsvRows(
  matrix: readonly WcagMatrixRow[] | null | undefined,
  reviews: ReadonlyMap<string, WcagCsvReview>,
  lang: string,
): string[] {
  const en = lang === "en";
  const outcomeLabel = en ? WCAG_CSV_OUTCOME_EN : WCAG_CSV_OUTCOME_KO;
  const header = en
    ? ["Success criterion", "Name", "Level", "Principle", "Automated result", "Violation elements", "Failing rules", "Reviewer judgement", "Note"]
    : ["성공기준", "이름", "수준", "원칙", "자동 판정", "위반 요소 수", "위반 규칙", "점검자 판정", "메모"];
  const rows = [header.map(esc).join(",")];
  for (const row of matrix ?? []) {
    const sc = WCAG_BY_ID.get(row.scId);
    const review = reviews.get(row.scId);
    rows.push(
      [
        row.scId,
        sc ? (en ? sc.name.en : sc.name.ko) : "",
        sc?.level ?? "",
        sc ? WCAG_PRINCIPLE_LABEL[sc.principle][en ? "en" : "ko"] : "",
        outcomeLabel[row.outcome] ?? row.outcome,
        row.violationCount,
        row.ruleIds.join(" / "),
        review ? (outcomeLabel[review.outcome] ?? review.outcome) : "",
        review?.note ?? "",
      ]
        .map(esc)
        .join(","),
    );
  }
  return rows;
}
