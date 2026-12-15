import { NextResponse } from "next/server";
import { z } from "zod";
import {
  KWCAG_BY_SLUG,
  kwcagRateApplicable,
  normalizeKwcagMatrix,
  normalizeReviewRows,
  type Impact,
  type ScanSummary,
} from "@a11ychk/core/catalog";
import { createClient } from "@/lib/supabase/server";
import { logReportExport } from "@/lib/apiAuth";
import { fetchAllRows } from "@/lib/scan/fetchAll";
import { apiError, resolveApiLocale } from "@/lib/apiError";
import { esc, findingCsvRow, wcagMatrixCsvRows } from "@/lib/csvExport";
import { computeKwcagPageRates } from "@/app/[locale]/scans/[id]/report/kwcagPageRate";
import { computeCertReadiness } from "@/app/[locale]/scans/[id]/report/certReadiness";
import { buildEffectiveKwcagReviews, buildEffectiveWcagReviews } from "@/app/[locale]/scans/[id]/report/derivedReviews";
import type { ReviewValue } from "@/app/[locale]/scans/[id]/report/ReviewCell";

/**
 * CSV 내보내기 — 국내 실무(엑셀 보고)용.
 *   GET ?type=findings(기본)|kwcag|wcag & lang=ko(기본)|en
 * - findings: 위반 목록 전체 (페이지·항목·규칙·심각도·선택자·코드·진단)
 * - kwcag: KWCAG 33항목 매트릭스 + 페이지 준수율
 * - wcag: WCAG 2.2 성공기준 매트릭스 + 자동 판정·점검자 판정(유효 판정)·메모
 * 한글 엑셀 호환을 위해 UTF-8 BOM을 붙인다. 소유자(또는 관리자)만 접근(RLS).
 */
const IdSchema = z.string().uuid();

const STATUS_KO: Record<string, string> = {
  pass: "통과", fail: "위반", review: "확인 필요", manual: "수동 검사", "not-applicable": "해당 없음",
};
const STATUS_EN: Record<string, string> = {
  pass: "Pass", fail: "Fail", review: "Needs review", manual: "Manual check", "not-applicable": "N/A",
};

interface FindingRow {
  rule_id: string;
  impact: Impact;
  tags: string[];
  help_url: string | null;
  selector: string;
  html_snippet: string;
  failure_summary: string;
  scan_pages: { url: string } | null;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // ?lang= 우선, 없으면 Accept-Language 협상 — 에러·문서 언어 공통
  const lang = resolveApiLocale(request);
  if (!IdSchema.safeParse(id).success) {
    return apiError(lang, "invalidRequest", 400);
  }
  const sp = new URL(request.url).searchParams;
  const typeParam = sp.get("type");
  const type = typeParam === "kwcag" || typeParam === "wcag" ? typeParam : "findings";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return apiError(lang, "loginRequired", 401);

  // RLS로 소유자/관리자만 조회됨
  const { data: scan } = await supabase
    .from("scans")
    .select("id, user_id, root_url, status, summary")
    .eq("id", id)
    .maybeSingle();
  if (!scan || scan.status !== "done" || !scan.summary) {
    return apiError(lang, "reportNotReady", 404);
  }
  await logReportExport(user.id, scan, `csv:${type}`);
  const summary = scan.summary as ScanSummary;

  const { data: pages } = await supabase.from("scan_pages").select("id, status").eq("scan_id", id);
  const donePageCount = (pages ?? []).filter((p) => p.status === "done").length;
  // WCAG 매트릭스 CSV는 요약(summary.wcagMatrix)과 판정만 쓰므로 위반 행 전량 조회를 건너뛴다
  const findings: FindingRow[] =
    type === "wcag"
      ? []
      : ((await fetchAllRows((from, to) =>
          supabase
            .from("findings")
            .select("rule_id, impact, tags, help_url, selector, html_snippet, failure_summary, scan_pages(url)")
            .in("scan_page_id", (pages ?? []).map((p) => p.id))
            .order("id")
            .range(from, to),
        )) as unknown as FindingRow[]);

  /** 점검자 직접 판정(양 표준) — 유효 판정(상대 표준 파생 보충)은 호출 쪽이 만든다 */
  const loadReviewMaps = async () => {
    const directKwcag = new Map<string, ReviewValue>();
    const wcagReviews = new Map<string, ReviewValue>();
    const { data: reviewRows } = await supabase
      .from("scan_reviews")
      .select("standard, item_id, outcome, note, pages")
      .eq("scan_id", id);
    for (const r of normalizeReviewRows(reviewRows)) {
      const p = Array.isArray(r.pages) ? (r.pages as string[]) : undefined;
      (r.standard === "kwcag" ? directKwcag : wcagReviews).set(r.item_id, { outcome: r.outcome, note: r.note, pages: p });
    }
    return { directKwcag, wcagReviews };
  };

  const pickText = (t: { ko: string; en?: string }) => (lang === "en" && t.en ? t.en : t.ko);
  const rows: string[] = [];

  if (type === "findings") {
    rows.push(
      (lang === "en"
        ? ["Page URL", "KWCAG checkpoint", "WCAG SC", "Rule", "Severity", "CSS selector", "Code", "Diagnosis", "Reference"]
        : ["페이지 URL", "KWCAG 검사항목", "WCAG 성공기준", "규칙", "심각도", "CSS 선택자", "해당 코드", "자동 진단", "참고 링크"]
      ).map(esc).join(","),
    );
    for (const f of findings) rows.push(findingCsvRow(f, lang));
  } else if (type === "wcag") {
    // 행은 summary.wcagMatrix 순서 — 옛 검사(wcagMatrix 없음)는 머리글만
    const { directKwcag, wcagReviews } = await loadReviewMaps();
    rows.push(...wcagMatrixCsvRows(summary.wcagMatrix, buildEffectiveWcagReviews(wcagReviews, directKwcag), lang));
  } else {
    const statusLabel = lang === "en" ? STATUS_EN : STATUS_KO;
    const matrix = normalizeKwcagMatrix(summary.kwcagMatrix);
    const rates = computeKwcagPageRates(matrix, findings, donePageCount);
    // 점검자 판정 — 인증 준비 요약 평균이 보고서 화면과 일치하도록 동일 입력 사용.
    // WCAG 축으로 기입한 판정도 파생으로 반영되게 양 표준을 읽어 유효 판정을 만든다.
    const { directKwcag, wcagReviews } = await loadReviewMaps();
    const kwcagReviews = buildEffectiveKwcagReviews(directKwcag, wcagReviews);
    rows.push(
      (lang === "en"
        ? ["No.", "KS X OT0003 No.", "Checkpoint", "Status", "Violation elements", "Affected pages", "Page compliance rate (%)"]
        : ["번호", "KS X OT0003 번호", "검사항목", "판정", "위반 요소 수", "영향 페이지 수", "페이지 준수율(%)"]
      ).map(esc).join(","),
    );
    for (const row of matrix) {
      const item = KWCAG_BY_SLUG.get(row.itemId);
      if (!item) continue;
      const r = rates.get(row.itemId);
      const rateApplicable = kwcagRateApplicable(row.status);
      rows.push(
        [
          item.serial,
          item.ksNo,
          pickText(item.name),
          statusLabel[row.status] ?? row.status,
          row.violationCount,
          r?.violatedPages ?? 0,
          rateApplicable && r?.rate != null ? r.rate : "",
        ].map(esc).join(","),
      );
    }
    // 인증 준비 요약 — 평가 항목 평균 준수율 (보고서 화면과 동일 계산)
    const cert = computeCertReadiness(matrix, rates, kwcagReviews, donePageCount);
    if (cert.averageRate != null) {
      rows.push("");
      rows.push(
        (lang === "en"
          ? ["Average (certification readiness)", "", `${cert.evaluatedCount}/${cert.totalCount} checkpoints`, "", "", "", cert.averageRate]
          : ["평균(인증 준비 요약)", "", `${cert.evaluatedCount}/${cert.totalCount}개 항목 기준`, "", "", "", cert.averageRate]
        ).map(esc).join(","),
      );
    }
  }

  // UTF-8 BOM — 한글 엑셀이 BOM 없으면 인코딩을 잘못 추정한다
  const csv = "\uFEFF" + rows.join("\r\n") + "\r\n";
  const hostname = (() => {
    try {
      return new URL(scan.root_url as string).hostname;
    } catch {
      return "site";
    }
  })();
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="a11ychk-${type}-${hostname}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
