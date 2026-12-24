import "server-only";
import net from "node:net";
import { lookup } from "node:dns/promises";
import type { Browser } from "playwright-core";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AXE_VERSION,
  aggregateScan,
  assertPublicHost,
  assertPublicHttpUrl,
  buildSample,
  categorizePage,
  detectTechnologies,
  extractPageSignature,
  formatSampleMethod,
  fetchRobots,
  getRawSource,
  guardedFetch,
  isPrivateAddress,
  normalizeReviewRows,
  normalizeUrl,
  runAxeOnPage,
  siteLevelOptions,
  type BrowserLocale,
  type EvaluationScope,
  type Finding,
  type Impact,
  type PageScanResult,
  type PageSignature,
  type SampleMethodSpec,
  type SampleResult,
  type SampleSummary,
  type WcagLevel,
  type WcagOutcome,
} from "@a11ychk/core";
import { createAdminClient } from "@/lib/supabase/admin";
import { allPagesFailedMessage, condenseBrowserError } from "@/lib/scan/browserLaunch";
import { fetchAllRows } from "@/lib/scan/fetchAll";
import { filterPagesByRobots } from "@/lib/scan/manualRobots";
import { crawlerInitFor, scopeBrowserLocale } from "@/lib/scan/scanLocale";

const PAGE_LOAD_TIMEOUT_MS = 20_000;

/**
 * 전체 스캔 시간 예산 — **함수 진입 시각 기준**(표본 수집 포함). 라우트 maxDuration=300s를
 * 넘기면 함수가 강제 종료되어 검사가 running에 갇히므로(좀비), 그 전에 루프를 멈추고
 * '부분 결과'로 완료한다.
 *
 * 예산 검사는 배치 시작 전에만 하므로 최악의 경우 마지막 배치가 예산 직전에 시작해
 * PAGE_SCAN_TIMEOUT_MS(55s)만큼 더 돈다. 210 + 55 + 집계·정리 여유가 300s 안에 들어간다.
 * 수집 단계를 예산 밖에 두면 이 산술이 COLLECT_BUDGET_MS만큼 초과한다.
 */
const SCAN_BUDGET_MS = 210_000;

/**
 * 페이지 동시 스캔 수. 같은 origin 표본이라 한 브라우저(host-resolver 핀 공유)에
 * 컨텍스트를 N개 띄워 동시에 검사한다. 메모리(서버리스 크로미엄 + axe DOM 직렬화)가
 * 하드캡이라 기본 2 — 함수 메모리 상향 없이 3+는 ERR_INSUFFICIENT_RESOURCES 위험.
 * OOM이 보이면 A11YCHK_SCAN_CONCURRENCY=1로 재배포 없이 즉시 백오프할 수 있다(1~3 클램프).
 */
const SCAN_CONCURRENCY = Math.min(3, Math.max(1, Number(process.env.A11YCHK_SCAN_CONCURRENCY) || 2));

/** 스캔 페이지 행(오케스트레이터 내부용 경량 타입) */
type ScanPageRow = { id: string; url: string; sample_type: string | null };

/**
 * 단일 페이지 하드 타임아웃. goto(20s)·load·폰트·2패스 axe 합이 비정상적으로 길어지는
 * 페이지 하나가 전체 예산을 삼키지 않도록 캡을 둔다.
 */
const PAGE_SCAN_TIMEOUT_MS = 55_000;

/**
 * 페이지 수집(buildSample) 하드 타임아웃. sitemap·내부 링크 크롤이 느리거나 매달리는
 * 사이트에서 수집 단계가 함수 maxDuration까지 매달리면 페이지를 하나도 못 만든 채
 * 좀비(running·페이지 0건)가 된다. 개별 fetch는 15s 캡이 있지만 누적·엣지케이스를 대비해
 * 수집 전체를 캡하고, 초과 시 루트 페이지만으로 진행한다(부분 결과라도 완료 → 좀비 방지).
 */
const COLLECT_BUDGET_MS = 75_000;

/** 프라미스에 타임아웃을 건다(초과 시 reject). 원 프라미스는 race가 계속 참조하므로 미처리 거부 없음. */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * 서브리소스 요청의 내부망 접근 차단 (SSRF 심층 방어).
 * 리터럴 IP는 즉시 판정하고, 호스트네임은 DNS로 해석해 사설 대역이면 차단한다.
 * (호스트네임이 사설 IP로 해석되는 rebinding·내부 참조를 막는다)
 * 결과는 스캔 컨텍스트별 캐시로 재조회를 줄인다.
 */
async function isBlockedHost(hostname: string, cache: Map<string, boolean>): Promise<boolean> {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const cached = cache.get(host);
  if (cached !== undefined) return cached;

  let blocked: boolean;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    blocked = true;
  } else if (net.isIP(host) !== 0) {
    blocked = isPrivateAddress(host);
  } else {
    try {
      const addrs = await lookup(host, { all: true, verbatim: true });
      blocked = addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address));
    } catch {
      blocked = true; // 해석 실패 → 안전하게 차단
    }
  }
  cache.set(host, blocked);
  return blocked;
}

/** 대상 URL을 검증하고, 검증된 공개 IP를 브라우저 DNS 핀 규칙으로 굳혀 실행 */
export async function launchGuardedBrowser(targetUrl?: string): Promise<Browser> {
  const { launchBrowser, buildHostResolverRule } = await import("./browser");
  let rule: string | undefined;
  if (targetUrl) {
    try {
      const url = new URL(targetUrl);
      const host = url.hostname.replace(/^\[|\]$/g, "");
      // 리터럴 IP는 rebinding 대상이 아니므로 규칙 불필요
      if (net.isIP(host) === 0) {
        const vetted = await assertPublicHost(url);
        if (vetted[0]) rule = buildHostResolverRule(host, vetted[0].address);
      }
    } catch {
      // 검증 실패는 이후 assertPublicHttpUrl에서 처리 — 여기선 규칙 없이 진행
    }
  }
  return launchBrowser(rule);
}

/** 브라우저를 확실히 폐기 (크래시 상태여도 예외 없이) */
export async function disposeBrowser(browser: Browser | null): Promise<void> {
  if (!browser) return;
  try {
    await browser.close();
  } catch {
    // 이미 죽은 브라우저 — 무시
  }
}

interface SinglePageOutcome {
  result: PageScanResult;
  signature: PageSignature | null;
}

/**
 * 한 페이지를 스캔해 결과 + 사이트 시그니처를 반환. 컨텍스트는 항상 정리한다.
 * locale은 검사 브라우저의 언어(Accept-Language·navigator.language) — 새 검사는 요청 언어를 따르고
 * (core browserLocaleFor), 옛 검사·언어를 모르는 호출은 ko-KR이다. 호출자가 반드시 정해 넘기게 필수로 둔다.
 */
export async function scanSinglePage(browser: Browser, url: string, locale: BrowserLocale): Promise<SinglePageOutcome> {
  // 이 함수는 core scanUrls(Action·MCP)와 페이지를 여는 방식이 다르다: 서브리소스 SSRF 차단
  // route 훅, 이미지·미디어 차단, load 대기 상한 8초 + 웹폰트 대기 3초, settle 없음. 정적인
  // 페이지에서는 결과가 같았고, iframe이 늦게 붙는 동적 페이지에서만 iframe 관련 규칙이 갈릴 수 있다.
  //
  // reducedMotion을 켜지 않는 점은 scanUrls와 같다. 감속 화면이 아니라 대부분의 사용자가 보는
  // 기본 화면을 재야 하고, 이 조건이 다르면 진입점마다 판정이 갈린다. 54곳 실험에서
  // 감속은 명도 대비 보고를 뚜렷하게 줄이지도 늘리지도 않았고, 캐러셀이 있는 소수 사이트에서
  // 화면에 걸리는 슬라이드를 바꿨다(docs/architecture.md 측정 안정성). 페이드인 같은 과도 상태
  // 오탐은 runAxe가 처리한다(유한 애니메이션 종료 대기 + 2-패스 안정성 필터).
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale,
    userAgent: "Mozilla/5.0 (compatible; a11ychk-bot/0.1; +https://a11ychk.com/bot)",
  });
  const hostCache = new Map<string, boolean>();
  try {
    const page = await context.newPage();
    await page.route("**/*", async (route) => {
      const req = route.request();
      // 메모리 절약: axe는 DOM·CSS 기반이므로 무거운 리소스(이미지·미디어)는
      // 내려받지 않는다. 웹폰트는 허용 — 폴백 폰트로 측정하면 글자 크기·두께가
      // 달라져 명도 대비의 대형 텍스트 임계(3:1 vs 4.5:1) 판정이 왜곡된다.
      const type = req.resourceType();
      if (type === "image" || type === "media") return route.abort();
      // 서브리소스의 내부망 접근 차단 (SSRF 심층 방어 — 호스트네임 해석 포함)
      try {
        if (await isBlockedHost(new URL(req.url()).hostname, hostCache)) return route.abort();
      } catch {
        return route.abort();
      }
      return route.continue();
    });
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: PAGE_LOAD_TIMEOUT_MS });
    await page.waitForLoadState("load", { timeout: 8_000 }).catch(() => undefined);
    // 실제 폰트가 적용된 상태에서 측정 (로딩이 느린 사이트는 3초까지만 대기)
    await Promise.race([
      page.evaluate(() => document.fonts.ready.then(() => undefined)),
      page.waitForTimeout(3_000),
    ]).catch(() => undefined);
    // 시그니처는 뷰포트 변경(리플로우 검사) 전에 추출
    const signature = await extractPageSignature(page).catch(() => null);
    // 마크업 유효성 검사용 원본 소스 (확보 실패 시 null — 해당 검사만 생략)
    const rawHtml = await getRawSource(page.url(), response);
    const result = await runAxeOnPage(page, { rawHtml });
    return { result, signature };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** 점검자 판정을 standard별 itemId→outcome 맵으로 로드 (통합 점수용) */
async function loadReviews(
  db: SupabaseClient,
  scanId: string,
): Promise<{ wcag: Record<string, WcagOutcome>; kwcag: Record<string, WcagOutcome> }> {
  const { data } = await db.from("scan_reviews").select("standard, item_id, outcome").eq("scan_id", scanId);
  const reviews = { wcag: {} as Record<string, WcagOutcome>, kwcag: {} as Record<string, WcagOutcome> };
  for (const r of normalizeReviewRows(data)) {
    const bucket = r.standard === "kwcag" ? reviews.kwcag : reviews.wcag;
    bucket[r.item_id as string] = r.outcome as WcagOutcome;
  }
  return reviews;
}

/** 페이지 결과를 DB에 저장 (기존 findings 교체) */
async function persistPageResult(
  db: SupabaseClient,
  pageRowId: string,
  result: PageScanResult,
  signature?: PageSignature | null,
): Promise<void> {
  await db.from("findings").delete().eq("scan_page_id", pageRowId);
  if (result.violations.length > 0) {
    const findingRows = result.violations.flatMap((v) =>
      v.nodes.map((n) => ({
        scan_page_id: pageRowId,
        rule_id: v.ruleId,
        impact: v.impact,
        tags: v.tags,
        help_url: v.helpUrl,
        selector: n.selector,
        html_snippet: n.html,
        failure_summary: n.failureSummary,
      })),
    );
    const { error } = await db.from("findings").insert(findingRows);
    if (error) throw new Error(`위반 저장 실패: ${error.message}`);
  }
  const counts: Record<string, number> = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const v of result.violations) counts[v.impact] = (counts[v.impact] ?? 0) + v.nodes.length;
  // 상태 갱신 실패를 삼키면 결과는 집계에 들어갔는데 행은 실패로 남아 보고서가 어긋난다
  const { error: statusError } = await db
    .from("scan_pages")
    .update({
      status: "done",
      error: null,
      violation_counts: counts,
      passes: result.passes,
      incomplete: result.incomplete,
      scanned_at: result.scannedAt,
    })
    .eq("id", pageRowId);
  if (statusError) throw new Error(`페이지 상태 갱신 실패: ${statusError.message}`);

  // 시그니처는 별도 best-effort 업데이트 (migration 0005 미적용 시 컬럼 부재로 실패 → 무시).
  // 핵심 결과 저장을 이 부가 컬럼이 막지 않도록 분리한다.
  if (signature !== undefined) {
    await db
      .from("scan_pages")
      .update({ signature })
      .eq("id", pageRowId)
      .then(undefined, () => undefined);
  }
}

/** 검사가 연결된 도메인을 요청자가 소유 확인했는가 (도메인 미연결이면 false) */
async function isOwnerVerified(db: SupabaseClient, domainId: string | null): Promise<boolean> {
  if (!domainId) return false;
  const { data } = await db.from("domains").select("verified").eq("id", domainId).maybeSingle();
  return data?.verified === true;
}

/**
 * 도메인 설정의 제외 규칙 조회 — 오탐 관리 (migration 0023).
 * 컬럼 미적용(마이그레이션 전)·도메인 미연결이면 빈 목록으로 동작한다.
 */
async function loadDisabledRules(db: SupabaseClient, domainId: string | null): Promise<Set<string>> {
  if (!domainId) return new Set();
  try {
    const { data } = await db.from("domains").select("disabled_rules").eq("id", domainId).maybeSingle();
    const rules = (data as { disabled_rules?: unknown } | null)?.disabled_rules;
    return new Set(
      Array.isArray(rules) ? rules.filter((r): r is string => typeof r === "string").slice(0, 50) : [],
    );
  } catch {
    return new Set();
  }
}

/** 제외 규칙 적용 — 해당 규칙의 위반을 결과에서 제거 (저장·집계 전에 호출) */
function applyDisabledRules(result: PageScanResult, disabled: Set<string>): void {
  if (disabled.size === 0) return;
  result.violations = result.violations.filter((v) => !disabled.has(v.ruleId));
}

/**
 * 스캔 오케스트레이터.
 * POST /api/scans에서 after()로 호출된다 — 사용자 응답 이후 백그라운드 실행.
 * 실패해도 throw하지 않고 scans.status='failed'로 기록한다.
 */
/**
 * WCAG-EM 2.0 Step 2·3 — 검사할 페이지 표본을 정한다.
 * 점검자가 직접 페이지를 지정했으면 그 목록을 그대로 쓰고, 아니면 자동 수집한다.
 * 자동 수집은 시간 예산으로 감싸 초과 시 루트 페이지만으로 진행한다(좀비 방지).
 * robots 차단·잘못된 URL 같은 실제 오류는 그대로 던져 정상 실패시킨다.
 */
export async function buildScanSample(
  rootUrl: string,
  pageLimit: number,
  scope: EvaluationScope | null,
  ownerVerified: boolean,
  locale: BrowserLocale,
): Promise<SampleResult> {
  if (scope?.manualPages && scope.manualPages.length > 0) {
    // 직접 입력 표본도 robots.txt를 따른다 — 자동 수집만 따르던 것을 맞춤(/bot 안내와 일치).
    // 사이트 소유를 확인한 사용자는 예외: robots로 봇을 막아 둔 자기 스테이징·사내 사이트를
    // 검사하는 유일한 경로가 직접 입력이다.
    let manualPages = scope.manualPages;
    let robotsSkipped = 0;
    if (!ownerVerified) {
      const origin = new URL(rootUrl).origin;
      ({ allowed: manualPages, skipped: robotsSkipped } = filterPagesByRobots(
        scope.manualPages,
        await fetchRobots(origin),
      ));
      if (manualPages.length === 0) {
        throw new Error(
          "직접 입력한 페이지가 모두 robots.txt에서 크롤링을 허용하지 않습니다. 사이트 소유를 확인하면 robots.txt와 관계없이 검사할 수 있습니다.",
        );
      }
    }
    let technologies = ["HTML"];
    try {
      const res = await guardedFetch(rootUrl, crawlerInitFor(locale));
      if (res.ok) technologies = detectTechnologies((await res.text()).slice(0, 3_000_000));
    } catch {
      // 기술 감지 실패해도 검사는 진행
    }
    const rootNorm = normalizeUrl(rootUrl);
    const methodSpec: SampleMethodSpec = { kind: "manual", count: manualPages.length, robotsSkipped };
    return {
      pages: manualPages.map((u) => ({
        url: u,
        category: categorizePage(u, u === rootNorm),
        sampleType: "structured" as const,
      })),
      technologies,
      sampleMethod: formatSampleMethod(methodSpec, "ko"),
      methodSpec,
      source: "root-only",
    };
  }

  try {
    return await withTimeout(
      buildSample(rootUrl, {
        maxPages: pageLimit,
        // 수집한 표본과 브라우저가 검사한 화면의 언어를 맞춘다(ko-KR이면 머리글 없음 — 예전과 같다)
        fetcher: (u) => guardedFetch(u, crawlerInitFor(locale)),
        excludePatterns: scope?.excludePatterns,
      }),
      COLLECT_BUDGET_MS,
      "collect-timeout",
    );
  } catch (e) {
    if ((e as Error).message !== "collect-timeout") throw e;
    return {
      pages: [{ url: normalizeUrl(rootUrl) ?? rootUrl, category: "home", sampleType: "structured" }],
      technologies: ["HTML"],
      sampleMethod: formatSampleMethod({ kind: "timeout" }, "ko"),
      methodSpec: { kind: "timeout" },
      source: "root-only",
    };
  }
}

/** 표본 구성 결과를 보고서용 요약으로 (Step 4.3 — 무작위 표본이 드러낸 새 규칙 포함) */
function summarizeSample(
  sample: SampleResult,
  structuredRules: Set<string>,
  randomRules: Set<string>,
): SampleSummary {
  return {
    structuredCount: sample.pages.filter((p) => p.sampleType === "structured").length,
    randomCount: sample.pages.filter((p) => p.sampleType === "random").length,
    processCount: 0,
    method: sample.sampleMethod,
    methodSpec: sample.methodSpec,
    technologies: sample.technologies,
    randomSurfacedNewRules: [...randomRules].filter((r) => !structuredRules.has(r)),
    ...(sample.clusters && sample.clusters.length > 0 ? { repeatingClusters: sample.clusters } : {}),
  };
}

export async function runScan(scanId: string): Promise<void> {
  // 예산 기준점 — 표본 수집도 이 예산 안에서 소비된다(함수 강제 종료 방지)
  const runStarted = Date.now();
  const db = createAdminClient();

  const { data: scan, error: loadError } = await db.from("scans").select("*").eq("id", scanId).single();
  // queued(직접 호출) 또는 running(드레이너가 claim_scans로 이미 선점)만 진행.
  // done/failed는 재실행 방지. claim의 SKIP LOCKED + 단일 디스패치가 중복 실행을 막는다.
  if (loadError || !scan || (scan.status !== "queued" && scan.status !== "running")) return;

  // 아직 queued면(인프로세스 폴백 등) running으로 전환. 이미 running이면(claim됨) started_at 보존.
  // 전환은 status='queued' 조건부로 — 드레이너가 그 사이 claim했다면 갱신 행이 0이므로
  // 여기서 물러난다(같은 검사를 두 실행이 동시에 진행해 페이지·위반이 중복되는 것을 막는다).
  if (scan.status === "queued") {
    const { data: claimed } = await db
      .from("scans")
      .update({ status: "running", started_at: new Date().toISOString() })
      .eq("id", scanId)
      .eq("status", "queued")
      .select("id");
    if (!claimed || claimed.length === 0) return;
  }

  const scope = (scan.scope ?? null) as EvaluationScope | null;
  // 검사 브라우저 locale — 새 검사가 저장한 scope.browserLocale, 없으면(한국어·옛 검사) ko-KR
  const browserLocale = scopeBrowserLocale(scope);
  const conformanceTarget: WcagLevel | "AAA" = scope?.conformanceTarget ?? "AA";
  // 도메인 오탐 관리 — 소유자가 제외 지정한 규칙은 이번 검사부터 위반에서 뺀다
  const disabledRules = await loadDisabledRules(db, (scan.domain_id as string | null) ?? null);
  // 사이트 소유 확인 여부 — 직접 입력 표본의 robots 예외 판단(buildScanSample)
  const ownerVerified = await isOwnerVerified(db, (scan.domain_id as string | null) ?? null);

  let browser: Browser | null = null;
  try {
    // 1) WCAG-EM 2.0 Step 2·3 — 표본 구성
    const sample = await buildScanSample(scan.root_url, scan.page_limit, scope, ownerVerified, browserLocale);

    // 2) 페이지 행 생성 (표본 유형·분류 기록)
    // 좀비 회수 후 재시도(reclaimStale)로 같은 검사가 다시 여기 오면 이전 실행이 남긴
    // 페이지 행이 있다. 지우고 새로 만들어야 표본이 두 벌로 집계되지 않는다(findings는 CASCADE).
    await db.from("scan_pages").delete().eq("scan_id", scanId);
    const { data: pageRows, error: insertError } = await db
      .from("scan_pages")
      .insert(
        sample.pages.map((p) => ({
          scan_id: scanId,
          url: p.url,
          status: "pending",
          category: p.category,
          sample_type: p.sampleType,
        })),
      )
      .select("id, url, sample_type");
    if (insertError || !pageRows) throw new Error(`페이지 행 생성 실패: ${insertError?.message}`);

    // 3) 페이지 스캔 — 동시 SCAN_CONCURRENCY개(한 브라우저에 컨텍스트 N개)로 배치 처리.
    //    같은 origin 표본이라 host-resolver 핀을 공유하므로 한 브라우저로 안전하다(SSRF).
    //    메모리는 배치마다 브라우저를 닫아 리셋한다(2 동시 = ERR_INSUFFICIENT_RESOURCES 여유).
    //    구조/무작위 표본별 위반 규칙 추적(WCAG-EM 2.0 Step 4.3 — 표본 비교).
    const results: PageScanResult[] = [];
    const signatures: PageSignature[] = [];
    const structuredRules = new Set<string>();
    const randomRules = new Set<string>();

    // 시간 예산 — 초과 시 남은 페이지는 두고 부분 결과로 완료한다(강제 종료·좀비 방지)
    let budgetExceeded = false;
    const overBudget = () => Date.now() - runStarted > SCAN_BUDGET_MS;

    const pages = pageRows as ScanPageRow[];

    // 주어진 브라우저에서 한 페이지 스캔. 성공 시 결과 반영(done 기록), 실패 시 Error 반환.
    const scanRow = async (b: Browser, row: ScanPageRow): Promise<Error | null> => {
      try {
        await assertPublicHttpUrl(row.url);
        // 페이지별 하드 타임아웃 — 한 페이지가 예산을 통째로 삼키지 않게 캡
        const { result, signature } = await withTimeout(
          scanSinglePage(b, row.url, browserLocale),
          PAGE_SCAN_TIMEOUT_MS,
          `페이지 검사 시간 초과 (${Math.round(PAGE_SCAN_TIMEOUT_MS / 1000)}초)`,
        );
        applyDisabledRules(result, disabledRules);
        await persistPageResult(db, row.id, result, signature);
        results.push(result);
        if (signature) signatures.push(signature);
        const ruleTarget = row.sample_type === "random" ? randomRules : structuredRules;
        for (const v of result.violations) ruleTarget.add(v.ruleId);
        return null;
      } catch (e) {
        return e as Error;
      }
    };

    // 한 배치(≤N)를 한 브라우저로 동시 스캔. 실패한 row.id → Error 맵. 브라우저는 항상 정리.
    const runBatch = async (rows: ScanPageRow[]): Promise<Map<string, Error>> => {
      const errors = new Map<string, Error>();
      try {
        browser = await launchGuardedBrowser(rows[0].url);
        const b = browser;
        const outcomes = await Promise.all(rows.map((row) => scanRow(b, row)));
        rows.forEach((row, i) => {
          const e = outcomes[i];
          if (e) errors.set(row.id, e);
        });
      } catch (launchErr) {
        // 브라우저 실행 실패 → 배치 전체 실패(재시도 대상)
        for (const row of rows) errors.set(row.id, launchErr as Error);
      } finally {
        await disposeBrowser(browser);
        browser = null;
      }
      return errors;
    };

    // 1차 패스 — 예산 내에서 N개씩 배치. 실패 페이지는 재시도 큐로.
    const retryQueue: ScanPageRow[] = [];
    for (let i = 0; i < pages.length; i += SCAN_CONCURRENCY) {
      if (overBudget()) {
        budgetExceeded = true;
        break;
      }
      const batch = pages.slice(i, i + SCAN_CONCURRENCY);
      await db.from("scan_pages").update({ status: "running" }).in("id", batch.map((r) => r.id));
      const errs = await runBatch(batch);
      for (const row of batch) if (errs.has(row.id)) retryQueue.push(row);
    }

    // 2차 패스 — 실패 페이지 1회 재시도(깨끗한 브라우저). 재시도도 실패하면 사유 기록.
    const pageErrors: Error[] = [];
    for (let i = 0; i < retryQueue.length; i += SCAN_CONCURRENCY) {
      if (overBudget()) {
        budgetExceeded = true;
        break;
      }
      const batch = retryQueue.slice(i, i + SCAN_CONCURRENCY);
      const errs = await runBatch(batch);
      for (const row of batch) {
        const e = errs.get(row.id);
        if (e) {
          pageErrors.push(e);
          await db.from("scan_pages").update({ status: "failed", error: condenseBrowserError(e.message, 500) }).eq("id", row.id);
        }
      }
    }

    // 최종 정리 — done/failed 확정 외 남은 페이지(pending=미도달, running=예산 초과로
    // 재시도 못 함)를 실패로 표시한다(조용한 누락 방지 + 개별 재검사 버튼 노출).
    const leftoverMsg = budgetExceeded
      ? "TIMEOUT: 전체 검사 시간이 초과되어 이 페이지는 검사하지 못했습니다. 페이지별 재검사 또는 '동일 조건 재검사'로 마저 검사할 수 있습니다."
      : "검사를 완료하지 못했습니다. 다시 시도해 주세요.";
    await db
      .from("scan_pages")
      .update({ status: "failed", error: leftoverMsg })
      .eq("scan_id", scanId)
      .in("status", ["pending", "running"]);

    if (results.length === 0) {
      throw new Error(allPagesFailedMessage(pageErrors));
    }

    // 4) 집계 → 완료 (WCAG-EM 표본 요약 + 목표 수준 반영)
    const summary = aggregateScan(results, AXE_VERSION, {
      conformanceTarget,
      sample: summarizeSample(sample, structuredRules, randomRules),
      plannedPageCount: sample.pages.length,
      // 사이트 수준 검사·해당 없음 — 티저·Action·MCP도 같은 헬퍼로 넘긴다(판정 3면 일치)
      ...siteLevelOptions(signatures, results.length),
      reviews: await loadReviews(db, scanId),
    });
    // 제외 규칙이 적용됐으면 보고서에 투명하게 고지할 수 있도록 기록
    if (disabledRules.size > 0) summary.excludedRules = [...disabledRules].sort();
    await db
      .from("scans")
      // error: null — 자동 재시도(reclaimStale의 auto-retry 마커) 후 성공하면 마커를 지운다
      .update({ status: "done", summary, error: null, finished_at: new Date().toISOString() })
      .eq("id", scanId);
  } catch (error) {
    await db
      .from("scans")
      .update({
        status: "failed",
        error: truncate((error as Error).message, 500),
        finished_at: new Date().toISOString(),
      })
      .eq("id", scanId);
  } finally {
    await disposeBrowser(browser);
  }
}

/** DB에 저장된 페이지 결과(passes/incomplete/findings)에서 PageScanResult를 복원 */
async function reconstructResults(
  db: SupabaseClient,
  scanId: string,
): Promise<{
  results: PageScanResult[];
  signatures: PageSignature[];
  structuredRules: Set<string>;
  randomRules: Set<string>;
}> {
  const { data: pages } = await db
    .from("scan_pages")
    .select("id, url, status, sample_type, passes, incomplete, scanned_at")
    .eq("scan_id", scanId);
  const donePages = (pages ?? []).filter((p) => p.status === "done");

  // 시그니처는 별도 best-effort 조회 (migration 0005 미적용 시 컬럼 부재로 실패 → 빈 맵)
  const sigById = new Map<string, PageSignature>();
  const { data: sigRows } = await db
    .from("scan_pages")
    .select("id, signature")
    .eq("scan_id", scanId)
    .then((r) => r, () => ({ data: null }));
  for (const s of sigRows ?? []) {
    if (s.signature) sigById.set(s.id as string, s.signature as PageSignature);
  }

  // 페이지네이션 전량 조회 — 절단된 findings로 재집계하면 점수가 왜곡된다
  const findings = await fetchAllRows((from, to) =>
    db
      .from("findings")
      .select("scan_page_id, rule_id, impact, tags, help_url, selector, html_snippet, failure_summary")
      .in("scan_page_id", donePages.map((p) => p.id))
      .order("id")
      .range(from, to),
  );

  const byPage = new Map<string, Map<string, Finding>>();
  for (const f of findings ?? []) {
    const pageMap = byPage.get(f.scan_page_id) ?? byPage.set(f.scan_page_id, new Map()).get(f.scan_page_id)!;
    const finding =
      pageMap.get(f.rule_id) ??
      pageMap
        .set(f.rule_id, {
          ruleId: f.rule_id,
          impact: f.impact as Impact,
          tags: (f.tags as string[]) ?? [],
          helpUrl: f.help_url ?? "",
          nodes: [],
        })
        .get(f.rule_id)!;
    finding.nodes.push({ selector: f.selector, html: f.html_snippet, failureSummary: f.failure_summary });
  }

  const results: PageScanResult[] = [];
  const signatures: PageSignature[] = [];
  const structuredRules = new Set<string>();
  const randomRules = new Set<string>();
  for (const p of donePages) {
    const violations = [...(byPage.get(p.id)?.values() ?? [])];
    results.push({
      url: p.url,
      violations,
      passes: (p.passes as string[]) ?? [],
      incomplete: (p.incomplete as string[]) ?? [],
      scannedAt: p.scanned_at ?? new Date().toISOString(),
    });
    const sig = sigById.get(p.id);
    if (sig) signatures.push(sig);
    const target = p.sample_type === "random" ? randomRules : structuredRules;
    for (const v of violations) target.add(v.ruleId);
  }
  return { results, signatures, structuredRules, randomRules };
}

/** 저장된 페이지 결과 전체로 scans.summary를 다시 집계 */
export async function reaggregate(db: SupabaseClient, scanId: string): Promise<void> {
  const { data: scan } = await db.from("scans").select("*").eq("id", scanId).single();
  if (!scan) return;
  const scope = (scan.scope ?? null) as EvaluationScope | null;

  const { count: totalPages } = await db
    .from("scan_pages")
    .select("id", { count: "exact", head: true })
    .eq("scan_id", scanId);

  const { results, signatures, structuredRules, randomRules } = await reconstructResults(db, scanId);
  if (results.length === 0) return;

  const prevSample = (scan.summary as { sample?: SampleSummary } | null)?.sample;
  const sampleSummary: SampleSummary | undefined = prevSample
    ? { ...prevSample, randomSurfacedNewRules: [...randomRules].filter((r) => !structuredRules.has(r)) }
    : undefined;

  const summary = aggregateScan(results, AXE_VERSION, {
    conformanceTarget: scope?.conformanceTarget ?? "AA",
    sample: sampleSummary,
    plannedPageCount: totalPages ?? results.length,
    ...siteLevelOptions(signatures, results.length),
    reviews: await loadReviews(db, scanId),
  });
  // 검사 당시 적용된 제외 규칙 고지를 보존 (재집계는 저장된 findings 기준이라 동일 적용 상태)
  const prevExcluded = (scan.summary as { excludedRules?: string[] } | null)?.excludedRules;
  if (prevExcluded && prevExcluded.length > 0) summary.excludedRules = prevExcluded;
  await db
    .from("scans")
    .update({ status: "done", error: null, summary, finished_at: new Date().toISOString() })
    .eq("id", scanId);
}

/**
 * 실패한 단일 페이지 재검사 — 성공하면 findings를 교체하고 보고서 전체를 재집계한다.
 * 새 브라우저를 페이지 전용으로 띄워 실행 (자원 격리).
 */
export async function rescanPage(scanId: string, pageId: string): Promise<{ ok: boolean; error?: string }> {
  const db = createAdminClient();
  const { data: page } = await db
    .from("scan_pages")
    .select("id, url, status, scan_id")
    .eq("id", pageId)
    .eq("scan_id", scanId)
    .maybeSingle();
  if (!page) return { ok: false, error: "페이지를 찾을 수 없습니다." };
  if (page.status !== "failed") return { ok: false, error: "실패한 페이지만 재검사할 수 있습니다." };

  // running으로 올리지 않는다 — 함수가 강제 종료되면 되돌릴 경로가 없고(좀비 회수는
  // scans 단위로만 돈다) 재검사 버튼은 failed에만 보이므로 페이지가 영구히 갇힌다.
  // 실패 상태를 유지하다 성공 시점에 done으로 바꾼다.
  let browser: Browser | null = null;
  try {
    await assertPublicHttpUrl(page.url);
    browser = await launchGuardedBrowser(page.url);
    // 원래 검사가 저장한 브라우저 locale을 이어 쓴다(본검사와 같은 언어로 재검사 — 없으면 ko-KR)
    const { data: scanRow } = await db.from("scans").select("domain_id, scope").eq("id", scanId).maybeSingle();
    const browserLocale = scopeBrowserLocale(scanRow?.scope as object | null | undefined);
    // 본검사와 같은 페이지 하드 타임아웃 — 매달린 페이지가 함수를 강제 종료시키지 않게 캡
    const { result, signature } = await withTimeout(
      scanSinglePage(browser, page.url, browserLocale),
      PAGE_SCAN_TIMEOUT_MS,
      `페이지 검사 시간 초과 (${Math.round(PAGE_SCAN_TIMEOUT_MS / 1000)}초)`,
    );
    // 본검사와 동일한 제외 규칙 적용 (도메인 오탐 관리)
    applyDisabledRules(result, await loadDisabledRules(db, (scanRow?.domain_id as string | null) ?? null));
    await persistPageResult(db, pageId, result, signature);
    await reaggregate(db, scanId);
    return { ok: true };
  } catch (e) {
    await db
      .from("scan_pages")
      .update({ status: "failed", error: condenseBrowserError((e as Error).message, 500) })
      .eq("id", pageId);
    return { ok: false, error: "재검사에 실패했습니다. 잠시 후 다시 시도해 주세요." };
  } finally {
    await disposeBrowser(browser);
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
