import { getRuleEntry, kwcagItemsOf, kwcagNoListLabel, localizeDiagnosis, type Impact } from "@a11ychk/core/catalog";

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

/** CSV 필드 이스케이프 — 쌍따옴표·쉼표·줄바꿈 안전 처리 */
export function esc(v: string | number | null | undefined): string {
  const s = String(v ?? "");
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
    entry.wcag.join(" / "),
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
