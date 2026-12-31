/**
 * 사이트 수준 검사 (자체 구현) — 표본 여러 페이지의 시그니처를 비교해
 * 단일 페이지 도구가 못 하는 성공기준을 판정한다. 순수 함수.
 */
import type { FindingNode, PageSignature, SiteCheckOutcome } from "../types";
import { diagnose } from "../catalog/diagnostics";

function node(html: string, summary: string): FindingNode {
  return { selector: "site", html, failureSummary: summary };
}

/** 두 링크 시퀀스의 공통 항목이 같은 상대 순서인지 (일관된 내비게이션) */
function orderConsistent(a: string[], b: string[]): boolean {
  const setB = new Set(b);
  const common = a.filter((x) => setB.has(x));
  const setA = new Set(a);
  const commonB = b.filter((x) => setA.has(x));
  if (common.length < 2) return true; // 비교할 공통 항목이 적으면 판단 보류(일관으로 간주)
  return common.join("␟") === commonB.join("␟");
}

/**
 * 사이트 수준 검사가 내는 규칙 id. 여러 페이지를 견주어 내는 판정이라 위반이 어느 한 페이지에
 * 붙지 않는다 — 항목별 페이지 준수율(kwcagPageRates)이 이 목록으로 그런 위반을 가려낸다.
 * computeSiteChecks에 검사를 더하면 여기에도 넣는다(시험이 어긋남을 잡는다).
 */
export const SITE_CHECK_RULE_IDS: ReadonlySet<string> = new Set([
  "a11ychk:page-title-unique",
  "a11ychk:consistent-navigation",
  "a11ychk:multiple-ways",
]);

/** 미디어(오디오·비디오)가 없을 때 '해당 없음' 처리할 WCAG 성공기준 (A/AA의 1.2.x) */
export const MEDIA_SCS = ["1.2.1", "1.2.2", "1.2.3", "1.2.4", "1.2.5"];

/**
 * '해당 없음(notPresent)' 성공기준 계산.
 * 검사에 성공한 모든 페이지의 시그니처가 있고(부분 수집이면 판단 보류)
 * 어느 페이지에도 미디어(<video>/<audio> 또는 동영상·오디오 임베드 iframe — 기준은
 * scanner/collectSignature.ts의 MEDIA_EMBED_HOSTS 주석)가 없으면 1.2.x는 해당 콘텐츠가 없어 적용되지 않는다.
 */
export function computeNotPresentScs(signatures: PageSignature[], scannedPageCount: number): string[] {
  if (scannedPageCount === 0 || signatures.length < scannedPageCount) return [];
  if (signatures.some((s) => s.hasMedia)) return [];
  return [...MEDIA_SCS];
}

/**
 * aggregateScan에 넘길 사이트 수준 옵션 — 웹 정식 검사·티저·GitHub Action·MCP가 모두 이것을 넘긴다.
 *
 * 옵션을 넘기는 쪽과 안 넘기는 쪽이 섞이면 같은 페이지라도 자동 준수율이 갈린다(미디어 없는
 * 페이지는 1.2.x가 '해당 없음'으로 통과에 들어가므로, 위반이 있는 페이지는 넘긴 쪽이 늘 높다).
 * 시그니처는 검사에 성공한 페이지의 것만 모아 넘긴다.
 */
export function siteLevelOptions(
  signatures: PageSignature[],
  scannedPageCount: number,
): { siteChecks: SiteCheckOutcome[]; notPresentScs: string[] } {
  return {
    siteChecks: computeSiteChecks(signatures),
    notPresentScs: computeNotPresentScs(signatures, scannedPageCount),
  };
}

export function computeSiteChecks(pageSignatures: PageSignature[]): SiteCheckOutcome[] {
  const out: SiteCheckOutcome[] = [];
  // 여러 주소가 한 화면(로그인 등)으로 옮겨 가면 같은 페이지를 저와 견주게 된다 — 도착한 주소마다 하나만 본다
  const signatures = [...new Map(pageSignatures.map((s) => [s.url, s])).values()];
  if (signatures.length < 2) return out; // 사이트 수준 검사는 표본 2페이지 이상일 때만

  // ── 2.4.2 제목 유일성 ──
  const titles = signatures.map((s) => s.title).filter(Boolean);
  const uniqueTitles = new Set(titles);
  if (titles.length >= 2 && uniqueTitles.size === 1) {
    out.push({
      ruleId: "a11ychk:page-title-unique",
      outcome: "failed",
      count: titles.length,
      nodes: [node(`<title>${titles[0]}</title>`, diagnose("pageTitleSame", { count: titles.length, title: titles[0]! }))],
    });
  }

  // ── 3.2.3 일관된 내비게이션 ──
  const withNav = signatures.filter((s) => s.navLinks.length >= 2);
  if (withNav.length >= 2) {
    let inconsistent = false;
    for (let i = 1; i < withNav.length; i++) {
      if (!orderConsistent(withNav[0]!.navLinks, withNav[i]!.navLinks)) {
        inconsistent = true;
        break;
      }
    }
    out.push(
      inconsistent
        ? {
            ruleId: "a11ychk:consistent-navigation",
            outcome: "review",
            count: withNav.length,
            nodes: [node("<nav>", diagnose("navOrderDiffers"))],
          }
        : { ruleId: "a11ychk:consistent-navigation", outcome: "passed", count: 0, nodes: [] },
    );
  }

  // ── 2.4.5 여러 방법 (내비게이션 외 검색/사이트맵 존재) ──
  const hasSearch = signatures.some((s) => s.hasSearch);
  const hasSitemap = signatures.some((s) => s.hasSitemap);
  const hasNav = signatures.some((s) => s.navLinks.length >= 2);
  if (hasNav && (hasSearch || hasSitemap)) {
    out.push({ ruleId: "a11ychk:multiple-ways", outcome: "passed", count: 0, nodes: [] });
  } else if (hasNav) {
    out.push({
      ruleId: "a11ychk:multiple-ways",
      outcome: "failed",
      count: signatures.length,
      nodes: [node("<body>", diagnose("multipleWaysMissing"))],
    });
  }

  return out;
}
