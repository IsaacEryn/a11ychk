import { createHash } from "node:crypto";
import {
  automatedComplianceRate,
  getRuleEntry,
  kwcagItemsOf,
  isWcag22OnlyAdvisory,
  wcag22Criteria,
  localizeDiagnosis,
  pickLocale,
  type Impact,
  type ScanSummary,
} from "@a11ychk/core/catalog";

/**
 * 연동 API(/api/v1/scans/{id}) 응답 직렬화 — 순수 함수만(테스트 대상).
 * 계약은 docs/integration-api.md. 필드를 바꾸면 그 문서와 Forge 앱을 같이 고칠 것.
 */
export type ApiLang = "ko" | "en";
export type ScanStatus = "queued" | "running" | "done" | "failed";

/** 한 응답에 싣는 위반 노드 상한 — Forge 응답 크기와 Jira 이슈 수를 생각한 값. 넘으면 truncated=true */
export const MAX_VIOLATIONS_PER_RESPONSE = 1000;
/** html 조각 상한(문자) — 저장값도 이미 짧지만 응답에서 한 번 더 자른다 */
export const MAX_HTML_LENGTH = 2000;

export interface ScanRow {
  id: string;
  root_url: string;
  status: string;
  summary: unknown;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface FindingRow {
  rule_id: string;
  impact: Impact;
  tags: string[] | null;
  help_url: string | null;
  selector: string;
  html_snippet: string;
  failure_summary: string;
  page_url: string;
}

export interface ApiKwcagItem {
  slug: string;
  number: number;
  ksNo: string;
  name: string;
}

export interface ApiViolation {
  signature: string;
  pageUrl: string;
  ruleId: string;
  impact: Impact;
  level: string;
  bestPractice: boolean;
  wcag: string[];
  kwcag: ApiKwcagItem[];
  title: string;
  description: string;
  help: string;
  helpUrl: string | null;
  selector: string;
  html: string;
}

/**
 * 위반 서명 — 같은 페이지의 같은 요소에 같은 규칙이 다시 걸리면 재검사에서도 같은 값.
 * 재료는 (규칙 id, 정규화한 페이지 URL, CSS 선택자)다. html 조각은 속성 순서·텍스트 변화로 흔들려 넣지 않는다.
 * 선택자가 바뀌면(마크업 구조 변경) 다른 위반으로 본다. 형식 `v1_` + SHA-256 앞 32 hex.
 */
export function violationSignature(ruleId: string, pageUrl: string, selector: string): string {
  const material = `${ruleId}\n${normalizePageUrl(pageUrl)}\n${selector.trim()}`;
  return "v1_" + createHash("sha256").update(material, "utf8").digest("hex").slice(0, 32);
}

/** 서명용 페이지 URL 정규화 — 해시(#) 제거, 호스트 소문자(URL 파서), 경로 끝 슬래시 제거(루트 제외) */
export function normalizePageUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.replace(/\/+$/, "");
    return u.toString();
  } catch {
    return raw.trim();
  }
}

export function serializeViolation(f: FindingRow, lang: ApiLang, bestPracticeIds: ReadonlySet<string>): ApiViolation {
  const entry = getRuleEntry(f.rule_id, f.tags ?? []);
  return {
    signature: violationSignature(f.rule_id, f.page_url, f.selector),
    pageUrl: f.page_url,
    ruleId: f.rule_id,
    impact: f.impact,
    level: entry.level,
    // 영어(WCAG 2.2 기준)는 폐기된 4.1.1만 걸린 규칙을 권고로, duplicate-id-aria를 4.1.2로 낸다. 한국어는 예전 그대로
    bestPractice: bestPracticeIds.has(f.rule_id) || (lang === "en" && isWcag22OnlyAdvisory(entry)),
    wcag: lang === "en" ? wcag22Criteria(entry) : [...entry.wcag],
    kwcag: kwcagItemsOf(entry.kwcag).map((i) => ({
      slug: i.slug,
      number: i.serial,
      ksNo: i.ksNo,
      name: pickLocale(i.name, lang),
    })),
    title: pickLocale(entry.title, lang),
    // 저장된 자체 규칙 진단문은 한국어 — 영어 요청이면 core 문장 틀로 옮긴다(axe 진단문은 원래 영어)
    description: localizeDiagnosis(f.failure_summary ?? "", lang),
    help: pickLocale(entry.guide, lang),
    helpUrl: f.help_url,
    selector: f.selector,
    html: (f.html_snippet ?? "").slice(0, MAX_HTML_LENGTH),
  };
}

function rate(v: number | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function serializeSummary(summary: ScanSummary) {
  return {
    complianceRate: automatedComplianceRate(summary),
    scores: summary.scores
      ? {
          automated: rate(summary.scores.automated.rate),
          manual: rate(summary.scores.manual.rate),
          combined: rate(summary.scores.combined.rate),
        }
      : null,
    pageCount: summary.pageCount,
    scannedPageCount: summary.scannedPageCount,
    totalViolations: summary.totalViolations,
    totalViolationNodes: summary.totalViolationNodes,
    byImpact: summary.byImpact,
  };
}

/**
 * 검사 응답 본문. 끝나지 않은 검사(queued·running)는 상태만, 실패는 상태와 오류, 완료는 요약과 위반 목록.
 * findings는 완료일 때만 넘기면 된다.
 */
export function serializeScan(
  scan: ScanRow,
  findings: FindingRow[],
  opts: { lang: ApiLang; reportUrl: string },
) {
  const status = scan.status as ScanStatus;
  const base = { id: scan.id, status, url: scan.root_url, createdAt: scan.created_at };
  if (status === "queued" || status === "running") return base;
  if (status === "failed" || !scan.summary) {
    return { ...base, finishedAt: scan.finished_at, error: scan.error ?? null };
  }
  const summary = scan.summary as ScanSummary;
  const bp = new Set((summary.bestPractice ?? []).map((b) => b.ruleId));
  const truncated = findings.length > MAX_VIOLATIONS_PER_RESPONSE;
  return {
    ...base,
    // 자동 재시도로 대기열에 되돌아온 검사는 started_at에 되돌린 시각이 있다(staleRunning.ts)
    startedAt: scan.status === "queued" ? null : scan.started_at,
    finishedAt: scan.finished_at,
    reportUrl: opts.reportUrl,
    summary: serializeSummary(summary),
    violations: findings.slice(0, MAX_VIOLATIONS_PER_RESPONSE).map((f) => serializeViolation(f, opts.lang, bp)),
    violationsTruncated: truncated,
  };
}
