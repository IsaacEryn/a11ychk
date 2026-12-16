import "server-only";
import {
  UrlGuardError,
  assertPublicHttpUrl,
  defaultBaseline,
  isSameOrigin,
  normalizeUrl,
} from "@a11ychk/core";
import type { ApiErrorCode } from "@/lib/apiError";
import { browserLocalePatch, type StoredScope } from "@/lib/scan/scanLocale";

/** 검사 생성 요청(검증을 마친 body) — 웹 검사 폼(/api/scans)과 연동 API(/api/v1/scans)가 같이 쓴다 */
export interface ScanRequestInput {
  url: string;
  /** 점검자 직접 입력 표본 (없으면 자동 수집) */
  pages?: string[];
  /** 자동 수집 시 검사할 페이지 수 — 서버가 사용자 한도로 재클램프 */
  pageCount?: number;
  scope?: {
    conformanceTarget?: "A" | "AA";
    accessibilitySupportBaseline?: string[];
    includePatterns?: string[];
    excludePatterns?: string[];
    notes?: string;
  };
}

export type PreparedScan =
  | { ok: true; url: URL; scope: StoredScope; requestedPages?: number }
  | { ok: false; code: ApiErrorCode; params?: Record<string, string | number> };

/**
 * 검사 생성 전 공통 처리 — SSRF 가드(형식+DNS) → 직접 입력 표본 검증(정규화·같은 origin·중복 제거) →
 * WCAG-EM 2.0 Step 1 평가 범위(미입력 시 기본값). 실패는 apiError 코드로 돌려준다.
 * locale은 요청 언어다. 보조기술 조합 기본값(en이면 영어, 그 밖과 미지정은 한국어)과 검사 브라우저 locale을
 * 고른다. 브라우저 locale은 en일 때만 scope.browserLocale에 en-US로 저장하고, 한국어·미지정은 키를 두지 않는다
 * (ko 검사의 scope는 예전과 같다). 재검사는 저장된 scope를 그대로 쓰므로 같은 locale로 이어진다.
 */
export async function prepareScanInput(input: ScanRequestInput, locale?: string): Promise<PreparedScan> {
  let url: URL;
  try {
    url = await assertPublicHttpUrl(input.url);
  } catch (e) {
    // UrlGuardError.code → i18n 코드 (invalid-url → url_invalid_url) — 전 코드가 MESSAGES에 등재됨
    const code = (e instanceof UrlGuardError ? `url_${e.code.replaceAll("-", "_")}` : "urlUnknown") as ApiErrorCode;
    return { ok: false, code };
  }

  let manualPages: string[] | undefined;
  if (input.pages && input.pages.length > 0) {
    const seen = new Set<string>();
    for (const raw of input.pages) {
      const normalized = normalizeUrl(raw);
      if (!normalized || !isSameOrigin(normalized, url.origin)) {
        return { ok: false, code: "pageOtherDomain", params: { url: raw } };
      }
      seen.add(normalized);
    }
    manualPages = [...seen];
    if (manualPages.length === 0) {
      return { ok: false, code: "pagesEmpty" };
    }
  }

  const scope: StoredScope = {
    conformanceTarget: input.scope?.conformanceTarget ?? "AA",
    accessibilitySupportBaseline: input.scope?.accessibilitySupportBaseline?.length
      ? input.scope.accessibilitySupportBaseline
      : defaultBaseline(locale ?? "ko"),
    includePatterns: input.scope?.includePatterns,
    excludePatterns: input.scope?.excludePatterns,
    manualPages,
    notes: input.scope?.notes,
    ...browserLocalePatch(locale),
  };

  // 자동 수집일 때만 페이지 수 선택 반영 (직접 입력 표본은 배열 길이가 곧 페이지 수)
  return { ok: true, url, scope, requestedPages: manualPages ? undefined : input.pageCount };
}

/**
 * 쿼리로 lang=en을 명시했을 때만 "en" — 연동 API(v1)가 기본 보조기술 조합을 고를 때 쓴다.
 * Accept-Language는 보지 않는다: 서버 라이브러리가 en을 기본으로 보내는 기존 연동 클라이언트의 검사 범위를
 * 바꾸지 않으려고.
 */
export function explicitEnglishQuery(request: Request): "en" | undefined {
  return new URL(request.url).searchParams.get("lang") === "en" ? "en" : undefined;
}
