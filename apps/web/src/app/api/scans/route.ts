import { NextResponse, after } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { apiError, localizedErrorMessage, resolveApiLocale } from "@/lib/apiError";
import { createScanForUser } from "@/lib/scan/createScan";
import { prepareScanInput } from "@/lib/scan/scanInput";
import { drainQueue } from "@/lib/scan/drain";
import { MAX_PAGES_PER_SCAN } from "@/lib/quota";

// Vercel Fluid Compute — after() 콜백(스캔 실행)까지 포함한 최대 실행 시간
export const maxDuration = 300;


const CreateScanSchema = z.object({
  url: z.string().min(1).max(2000),
  /** 점검자 직접 입력 표본 (없으면 자동 수집) */
  pages: z.array(z.string().min(1).max(2000)).max(MAX_PAGES_PER_SCAN).optional(),
  /** 자동 수집 시 검사할 페이지 수 — 서버가 사용자 한도로 재클램프 */
  pageCount: z.number().int().min(1).max(MAX_PAGES_PER_SCAN).optional(),
  scope: z
    .object({
      // AAA 기준은 카탈로그에 없어 AA로 검사된다 — 받되 AA로 저장해 보고서 목표 수준이 실제와 맞게
      conformanceTarget: z
        .enum(["A", "AA", "AAA"])
        .transform((v) => (v === "AAA" ? "AA" : v))
        .optional(),
      accessibilitySupportBaseline: z.array(z.string().max(120)).max(20).optional(),
      includePatterns: z.array(z.string().max(300)).max(30).optional(),
      excludePatterns: z.array(z.string().max(300)).max(30).optional(),
      notes: z.string().max(2000).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const locale = resolveApiLocale(request);
  // 1) 인증
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return apiError(locale, "loginRequired", 401);
  }

  // 2) 입력 검증
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(locale, "invalidBody", 400);
  }
  const parsed = CreateScanSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(locale, "invalidInput", 400);
  }

  // 3) SSRF 가드 → 4) 직접 입력 표본 검증 → 5) 평가 범위 (lib/scan/scanInput — 연동 API와 공용)
  const prepared = await prepareScanInput(parsed.data, locale);
  if (!prepared.ok) {
    return apiError(locale, prepared.code, 400, prepared.params ? { params: prepared.params } : {});
  }

  const result = await createScanForUser(user.id, prepared.url, prepared.scope, {
    strictManualLimit: true,
    requestedPages: prepared.requestedPages,
  });
  if (!result.ok) {
    return NextResponse.json(
      {
        error: localizedErrorMessage(locale, result.code, result.error, result.params),
        code: result.code,
        params: result.params,
        scanId: result.scanId,
      },
      { status: result.status },
    );
  }

  // 6) 응답 반환 후 백그라운드에서 큐 드레인 — 전역 동시 상한(MAX) 내에서만 실행,
  //    초과분은 queued로 대기하다가 슬롯이 비면 자동 시작(드레인 루프).
  after(() => drainQueue());

  return NextResponse.json({ id: result.id }, { status: 202 });
}
