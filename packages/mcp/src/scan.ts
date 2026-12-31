/**
 * scan_page / scan_pages 구현.
 *
 * 판정은 웹 보고서·GitHub Action과 같은 기준을 쓴다: aggregateScan이 골라 주는
 * 모범 사례(bestPractice, WCAG 성공기준에 대응하지 않는 axe 규칙)를 준수율과 위반
 * 집계에서 빼고 권고로만 보고하고, 사이트 수준 검사·해당 없음(siteLevelOptions)을
 * 웹과 같이 넘긴다. 세 진입점의 점수가 어긋나면 안 된다.
 */
import {
  AXE_VERSION,
  AI_FIX_MAX_NODES_PER_RULE,
  KWCAG_BY_KSNO,
  aggregateScan,
  automatedComplianceRate,
  browserLocaleFor,
  getRuleEntry,
  groupViolationsForAiFix,
  kwcagItemsOf,
  kwcagNoListLabel,
  localizeDiagnosis,
  needsReviewRules,
  partitionAdvisory,
  pickLocale,
  scanUrls,
  siteLevelOptions,
  wcag22Criteria,
  type Impact,
  type PageScanResult,
  type PageSignature,
} from "@a11ychk/core";
import { browserSource, launchBrowser } from "./browser";
import { footer } from "./funnel";
import { localizeFailedUrls } from "./messages";

const IMPACT_ORDER: Impact[] = ["critical", "serious", "moderate", "minor"];
/** html 스니펫 표시 상한 — 원본 전량을 결과에 싣지 않는다 (컨텍스트 보호) */
const MAX_HTML_CHARS = 300;

export interface ScanToolResult {
  structuredContent: {
    scannedPages: number;
    failedUrls: { url: string; reason: string }[];
    complianceRate: number;
    violationNodes: number;
    violationRules: number;
    advisoryRules: number;
    browser: "chromium" | "chrome";
    violations: {
      ruleId: string;
      title: string;
      impact: Impact;
      wcag: string[];
      kwcag: string[];
      helpUrl: string | null;
      guide: string;
      totalNodes: number;
      nodes: { pageUrl: string | null; selector: string; html: string; failureSummary: string | null }[];
    }[];
    advisory: { ruleId: string; title: string; totalNodes: number }[];
    /** 여러 페이지를 견주어 실패로 판정한 사이트 수준 검사 — 준수율에 들어간다(scan_pages·scan_dir에서만 나온다) */
    siteCheckFailures: { ruleId: string; title: string; wcag: string[] }[];
    /** 자동으로 위반인지 가리지 못해 사람이 확인해야 하는 규칙 — 위반 수와 준수율에 들어 있지 않다 */
    needsReview: { ruleId: string; title: string }[];
  };
  text: string;
}

const clip = (s: string) => (s.length > MAX_HTML_CHARS ? `${s.slice(0, MAX_HTML_CHARS)}…` : s);

/** 검사 루프(scanUrls)가 돌려준 값 — 판정·집계·문구 만들기는 브라우저 없이 시험할 수 있게 이 값만 받는다 */
export interface ScanRaw {
  pages: PageScanResult[];
  failedUrls: { url: string; reason: string }[];
  signatures: PageSignature[];
}

export async function runScanTool(
  urls: string[],
  lang: "ko" | "en",
  maxUrls: number,
  onProgress?: (done: number, total: number, url: string) => void,
): Promise<ScanToolResult> {
  const total = Math.min(urls.length, maxUrls);
  let done = 0;
  const raw = await scanUrls(urls, {
    launch: launchBrowser,
    maxUrls,
    // 검사 브라우저의 언어를 요청 언어에 맞춘다 — 언어를 협상하는 사이트가 같은 언어판으로 열린다(ko는 예전 ko-KR 그대로)
    locale: browserLocaleFor(lang),
    onResult: (url) => {
      done += 1;
      onProgress?.(done, total, url);
    },
  });
  return buildScanResult(raw, lang, urls[0]);
}

/**
 * 검사 결과를 판정·집계해 도구 결과(structuredContent + text)로 만든다 — 브라우저를 쓰지 않는 순수 부분.
 * lang이 en이면 제목·가이드·진단문(failureSummary)·문구가 모두 영어다. 페이지에서 온 값(html·selector·
 * pageUrl)은 그대로 둔다.
 */
export function buildScanResult(raw: ScanRaw, lang: "ko" | "en", rootUrl?: string): ScanToolResult {
  const { pages, signatures } = raw;
  // 검사하지 못한 사유는 core 오류 문장(한국어) — 영어 요청이면 영어로 옮긴다
  const failedUrls = localizeFailedUrls(raw.failedUrls, lang);
  // 사이트 수준 검사·해당 없음(미디어가 없으면 1.2.x)을 웹 보고서와 같이 넘긴다 — 빼면 준수율이 웹보다 낮게 나온다
  const siteOptions = siteLevelOptions(signatures, pages.length);
  const summary = aggregateScan(pages, AXE_VERSION, siteOptions);

  const allGroups = groupViolationsForAiFix(pages)
    .map((g) => ({ ...g, entry: getRuleEntry(g.ruleId, g.tags) }))
    .sort((a, b) => IMPACT_ORDER.indexOf(a.impact) - IMPACT_ORDER.indexOf(b.impact));
  // 권고 분리·준수율 선택은 core 헬퍼로 — 웹·액션·확장과 같은 값을 쓰기 위한 단일 원천
  // 영어(WCAG 2.2 기준)는 폐기된 4.1.1만 걸린 규칙(마크업 오류·id 중복)도 권고로 돌린다. 한국어는 예전 그대로
  const { violations: violationGroups, advisory: advisoryGroups } = partitionAdvisory(summary, allGroups, {
    wcag22Only: lang === "en",
  });
  const wcagOf = (e: { wcag: string[]; wcag22?: string[] }) => (lang === "en" ? wcag22Criteria(e) : e.wcag);

  const violationNodes = violationGroups.reduce((n, g) => n + g.nodes.length, 0);
  const complianceRate = automatedComplianceRate(summary);

  const structuredContent: ScanToolResult["structuredContent"] = {
    scannedPages: pages.length,
    failedUrls,
    complianceRate,
    violationNodes,
    violationRules: violationGroups.length,
    advisoryRules: advisoryGroups.length,
    browser: browserSource,
    violations: violationGroups.map((g) => ({
      ruleId: g.ruleId,
      title: pickLocale(g.entry.title, lang),
      impact: g.impact,
      wcag: wcagOf(g.entry),
      kwcag: kwcagItemsOf(g.entry.kwcag).map((i) => i.ksNo),
      helpUrl: g.helpUrl,
      guide: pickLocale(g.entry.guide, lang),
      totalNodes: g.nodes.length,
      nodes: g.nodes.slice(0, AI_FIX_MAX_NODES_PER_RULE).map((n) => ({
        pageUrl: n.pageUrl,
        selector: n.selector,
        html: clip(n.html),
        // 자체 규칙 진단문은 검사할 때 한국어로 만들어 두므로 보여 줄 언어로 바꾼다(ko는 그대로)
        failureSummary: n.failureSummary === null ? null : localizeDiagnosis(n.failureSummary, lang),
      })),
    })),
    advisory: advisoryGroups.map((g) => ({
      ruleId: g.ruleId,
      title: pickLocale(g.entry.title, lang),
      totalNodes: g.nodes.length,
    })),
    siteCheckFailures: siteOptions.siteChecks
      .filter((c) => c.outcome === "failed")
      .map((c) => {
        const entry = getRuleEntry(c.ruleId);
        return { ruleId: c.ruleId, title: pickLocale(entry.title, lang), wcag: wcagOf(entry) };
      }),
    needsReview: needsReviewRules(summary, { wcag22Only: lang === "en" }).map((ruleId) => ({
      ruleId,
      title: pickLocale(getRuleEntry(ruleId).title, lang),
    })),
  };

  return { structuredContent, text: renderText(structuredContent, lang, rootUrl) };
}

export function renderText(r: ScanToolResult["structuredContent"], lang: "ko" | "en", rootUrl?: string): string {
  const L = (ko: string, en: string) => (lang === "en" ? en : ko);
  const lines: string[] = [];
  if (r.scannedPages === 0) {
    // 준수율·위반 0을 먼저 보이면 '문제 없음'으로 읽힌다 — 검사 자체가 안 됐음을 앞세운다
    lines.push(
      L(
        "검사한 페이지가 없습니다. 아래 페이지를 모두 검사하지 못했으므로 위반 0은 '문제 없음'이 아닙니다.",
        "No page was scanned. Every page below failed, so zero violations does not mean no issues.",
      ),
    );
  } else {
    lines.push(
      `${L("검사 페이지", "Pages scanned")}: ${r.scannedPages} / ${L("자동 검사 준수율", "Automated pass rate")}: ${r.complianceRate}%`,
    );
    lines.push(
      `${L("위반", "Violations")}: ${r.violationRules}${L("종의 규칙, 요소 ", r.violationRules === 1 ? " rule, " : " rules, ")}${r.violationNodes}${L("개", r.violationNodes === 1 ? " element" : " elements")}` +
        (r.advisoryRules > 0 ? ` (${L("모범 사례 권고", "best-practice advisories")}: ${r.advisoryRules})` : ""),
    );
  }
  for (const v of r.violations) {
    lines.push("");
    const kwItems = v.kwcag.map((no) => KWCAG_BY_KSNO.get(no)).filter((i): i is NonNullable<typeof i> => !!i);
    // 영어 텍스트는 WCAG 2.2 기준만 싣는다(structuredContent.kwcag에는 그대로 있다)
    const refs = [
      v.wcag.length ? `WCAG ${v.wcag.join(", ")}` : null,
      lang !== "en" && kwItems.length ? `KWCAG ${kwcagNoListLabel(kwItems, lang)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    lines.push(`- ${v.title} (\`${v.ruleId}\`, ${v.impact}${refs ? `, ${refs}` : ""}) — ${v.totalNodes}${L("곳", v.totalNodes === 1 ? " node" : " nodes")}`);
    const first = v.nodes[0];
    if (first) lines.push(`  ${L("예", "e.g.")}: ${first.pageUrl ?? "?"} → \`${first.selector}\``);
  }
  if (r.siteCheckFailures.length > 0) {
    lines.push("");
    lines.push(
      L(
        "사이트 수준 검사(여러 페이지 비교, 준수율에 반영):",
        "Site-level checks (compared across pages, counted in the pass rate):",
      ),
    );
    for (const c of r.siteCheckFailures) lines.push(`- ${c.title} (\`${c.ruleId}\`, WCAG ${c.wcag.join(", ")})`);
  }
  if (r.needsReview.length > 0) {
    lines.push("");
    lines.push(
      L(
        "확인 필요(자동으로 가리지 못함, 위반 수와 준수율에 미반영 — 직접 확인하세요):",
        "Needs review (the scan could not decide; not in the violation count or the pass rate — check these by hand):",
      ),
    );
    for (const n of r.needsReview) lines.push(`- ${n.title} (\`${n.ruleId}\`)`);
  }
  if (r.advisory.length > 0) {
    lines.push("");
    lines.push(
      `${L("모범 사례 권고(준수율 미반영)", "Best-practice advisories (not counted)")}: ` +
        r.advisory.map((a) => `${a.ruleId}(${a.totalNodes})`).join(", "),
    );
  }
  if (r.failedUrls.length > 0) {
    lines.push("");
    lines.push(`${L("검사하지 못한 페이지", "Pages that could not be scanned")}:`);
    for (const f of r.failedUrls) lines.push(`- ${f.url} — ${f.reason}`);
  }
  lines.push("");
  lines.push(
    L(
      "각 위반의 guide 필드에 한국어 수정 방법이 있습니다. 수정 후 같은 도구로 재검사해 확인하세요.",
      "Each violation carries remediation guidance in its guide field. Re-scan with this tool after fixing.",
    ),
  );
  lines.push("");
  lines.push(footer(lang, "scan", rootUrl));
  return lines.join("\n");
}
