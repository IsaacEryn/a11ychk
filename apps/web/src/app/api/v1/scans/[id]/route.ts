import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, resolveApiLocale } from "@/lib/apiError";
import { requireIntegrationKey } from "@/lib/integration/auth";
import { requireScanOwner } from "@/lib/apiAuth";
import { fetchAllRows } from "@/lib/scan/fetchAll";
import { serializeScan, type FindingRow, type ScanRow } from "@/lib/integration/serialize";

const IdSchema = z.string().uuid();

interface RawFinding extends Omit<FindingRow, "page_url"> {
  scan_pages: { url: string } | null;
}

/**
 * GET /api/v1/scans/{id} — 연동 키 소유자의 검사 상태와 결과. 계약: docs/integration-api.md
 * 남의 검사·없는 검사는 구분하지 않고 404. 언어(제목·안내)는 ?lang=en|ko, 없으면 Accept-Language.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const locale = resolveApiLocale(request);
  const auth = await requireIntegrationKey(request, locale);
  if (auth instanceof Response) return auth;
  if (!IdSchema.safeParse(id).success) return apiError(locale, "invalidRequest", 400);

  const scan = await requireScanOwner<ScanRow & { user_id: string }>(
    auth.admin,
    id,
    auth.userId,
    "id, user_id, root_url, status, summary, error, created_at, started_at, finished_at",
  );
  if (!scan) return apiError(locale, "scanNotFound", 404);

  let findings: FindingRow[] = [];
  if (scan.status === "done" && scan.summary) {
    try {
      const { data: pages, error } = await auth.admin.from("scan_pages").select("id").eq("scan_id", id);
      if (error) throw new Error(error.message);
      const pageIds = (pages ?? []).map((p) => p.id as string);
      if (pageIds.length > 0) {
        const raw = (await fetchAllRows((from, to) =>
          auth.admin
            .from("findings")
            .select("rule_id, impact, tags, help_url, selector, html_snippet, failure_summary, scan_pages(url)")
            .in("scan_page_id", pageIds)
            .order("scan_page_id")
            .order("id")
            .range(from, to),
        )) as unknown as RawFinding[];
        findings = raw.map(({ scan_pages, ...f }) => ({ ...f, page_url: scan_pages?.url ?? "" }));
      }
    } catch {
      return apiError(locale, "serverError", 500);
    }
  }

  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.a11ychk.com").replace(/\/+$/, "");
  const body = serializeScan(scan, findings, { lang: locale, reportUrl: `${site}/${locale}/scans/${scan.id}/report` });
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
