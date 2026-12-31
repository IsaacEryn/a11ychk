import { NextResponse, after } from "next/server";
import { z } from "zod";
import { apiError, isApiErrorCode, resolveApiLocale } from "@/lib/apiError";
import { requireIntegrationKey } from "@/lib/integration/auth";
import { createScanForUser } from "@/lib/scan/createScan";
import { explicitEnglishQuery, prepareScanInput } from "@/lib/scan/scanInput";
import { drainQueue } from "@/lib/scan/drain";
import { MAX_PAGES_PER_SCAN } from "@/lib/quota";

// 응답 뒤 after()로 큐 드레인(검사 실행)까지 이어지므로 /api/scans와 같은 상한
export const maxDuration = 300;

/** 연동 API 검사 생성 — 웹 폼보다 좁게 받는다(평가 범위는 기본값) */
const CreateScanSchema = z.object({
  url: z.string().min(1).max(2000),
  pages: z.array(z.string().min(1).max(2000)).max(MAX_PAGES_PER_SCAN).optional(),
  pageCount: z.number().int().min(1).max(MAX_PAGES_PER_SCAN).optional(),
});

/**
 * POST /api/v1/scans — 연동 키 소유자 명의로 검사를 만든다. 계약: docs/integration-api.md
 * 흐름은 웹 검사 폼(/api/scans)과 같다: 입력 검증 → SSRF 가드·표본 검증(prepareScanInput) →
 * 생성 정책(createScanForUser: 차단·한도·동시 실행) → after(drainQueue).
 */
export async function POST(request: Request) {
  const locale = resolveApiLocale(request);
  const auth = await requireIntegrationKey(request, locale);
  if (auth instanceof Response) return auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(locale, "invalidBody", 400);
  }
  const parsed = CreateScanSchema.safeParse(body);
  if (!parsed.success) return apiError(locale, "invalidInput", 400);

  // 기본 보조기술 조합은 ?lang=en을 명시한 요청만 영어권 기본값으로 — Accept-Language만 보내는 기존
  // 연동 클라이언트(서버 라이브러리가 en을 기본으로 보내는 경우 포함)의 검사 범위는 바꾸지 않는다
  const prepared = await prepareScanInput(parsed.data, explicitEnglishQuery(request));
  if (!prepared.ok) {
    return apiError(locale, prepared.code, 400, prepared.params ? { params: prepared.params } : {});
  }

  const result = await createScanForUser(auth.userId, prepared.url, prepared.scope, {
    strictManualLimit: true,
    requestedPages: prepared.requestedPages,
  });
  if (!result.ok) {
    const code = isApiErrorCode(result.code) ? result.code : "createFailed";
    return apiError(locale, code, result.status, {
      ...(result.params ? { params: result.params } : {}),
      ...(result.scanId ? { extra: { scanId: result.scanId } } : {}),
    });
  }

  after(() => drainQueue());
  return NextResponse.json({ id: result.id, status: "queued" }, { status: 202 });
}
