/**
 * GitHub Actions 러너 — 지정 URL들을 chromium으로 열어 자동 접근성 검사
 * (axe-core + 자체 규칙, WCAG 2.2 + KWCAG 2.2)를 실행하고, 스텝 요약(Markdown)과
 * 종료 코드로 결과를 알린다. 배포 전(사전 게시) 검사 용도.
 *
 * 실행 방식: action.yml이 esbuild로 이 파일을 번들한 뒤 node로 실행한다.
 * 입력은 GitHub Actions 규약대로 INPUT_* 환경변수로 전달된다.
 */
import { appendFileSync } from "node:fs";
import {
  AXE_VERSION,
  aggregateScan,
  automatedComplianceRate,
  browserLocaleFor,
  getRuleEntry,
  needsReviewRules,
  localizeCoreMessage,
  partitionAdvisory,
  scanUrls,
  siteLevelOptions,
  type Impact,
} from "../packages/core/src/index";
import { IMPACT_ORDER, LANG_VALUES, actionMessages, parseLang, renderSummaryMarkdown, type Lang } from "./summary";

/** 한 번의 실행에서 검사할 최대 URL 수 (CI 시간 보호) */
const MAX_URLS = 20;
const FAIL_ON_VALUES = ["any", "critical", "serious", "none"] as const;
type FailOn = (typeof FAIL_ON_VALUES)[number];

function parseUrls(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main() {
  const langRaw = process.env.INPUT_LANG;
  const parsedLang = parseLang(langRaw);
  if (parsedLang === null) {
    // 언어를 모르므로 한 줄에 두 언어로 알린다
    console.error(
      `::error::lang 값이 올바르지 않습니다 / Invalid lang value: "${(langRaw ?? "").trim()}" (허용 / allowed: ${LANG_VALUES.join(", ")})`,
    );
    process.exit(2);
  }
  const lang: Lang = parsedLang;
  const msg = actionMessages(lang);
  const urls = parseUrls(process.env.INPUT_URLS ?? "");
  const failOnRaw = (process.env.INPUT_FAIL_ON ?? "serious").trim();
  if (urls.length === 0) {
    console.error(msg.urlsEmpty());
    process.exit(2);
  }
  if (!FAIL_ON_VALUES.includes(failOnRaw as FailOn)) {
    console.error(msg.failOnInvalid(failOnRaw, FAIL_ON_VALUES));
    process.exit(2);
  }
  const failOn = failOnRaw as FailOn;
  if (urls.length > MAX_URLS) {
    console.log(msg.tooManyUrls(urls.length, MAX_URLS));
  }

  // 스캔 루프는 core와 공유 (MCP 서버도 같은 루프) — 진행 표시만 여기서 출력
  const { chromium } = await import("playwright");
  const { pages, failedUrls, signatures } = await scanUrls(urls, {
    launch: () => chromium.launch({ headless: true }),
    maxUrls: MAX_URLS,
    // 검사 브라우저의 언어를 lang 입력에 맞춘다 — 언어를 협상하는 사이트가 같은 언어판으로 열린다(ko는 예전 ko-KR 그대로)
    locale: browserLocaleFor(lang),
    onResult: (url, ok, reason) => console.log(ok ? `✓ ${url}` : `✗ ${url} — ${lang === "en" ? localizeCoreMessage(reason ?? "", lang) : reason}`),
  });

  if (pages.length === 0) {
    console.error(msg.allFailed());
    process.exit(1);
  }

  // 사이트 수준 검사(여러 페이지 비교)와 해당 없음(미디어가 없으면 1.2.x)을 웹 보고서와 같이 넘긴다.
  // 넘기지 않으면 미디어 없는 페이지의 준수율이 웹보다 늘 낮게 나온다.
  const siteOptions = siteLevelOptions(signatures, pages.length);
  const summary = aggregateScan(pages, AXE_VERSION, siteOptions);
  const siteFailures = siteOptions.siteChecks.filter((c) => c.outcome === "failed");

  // 규칙별 집계 (전체 페이지 합산, 심각도순)
  const byRule = new Map<string, { impact: Impact; nodes: number; tags: string[] }>();
  for (const p of pages) {
    for (const v of p.violations) {
      const prev = byRule.get(v.ruleId);
      byRule.set(v.ruleId, {
        impact: prev?.impact ?? v.impact,
        nodes: (prev?.nodes ?? 0) + v.nodes.length,
        tags: prev?.tags ?? v.tags,
      });
    }
  }
  const allRules = [...byRule.entries()]
    .map(([ruleId, r]) => ({ ruleId, ...r, entry: getRuleEntry(ruleId, r.tags) }))
    .sort((a, b) => IMPACT_ORDER.indexOf(a.impact) - IMPACT_ORDER.indexOf(b.impact));

  // 모범 사례(권고) 규칙 분리 — WCAG 성공기준에 대응하지 않아 적합성 판정에 넣지 않는
  // axe 규칙들(landmark-*·region·heading-order 등)이다. 어떤 규칙이 여기 해당하는지는
  // aggregateScan이 이미 골라 두므로, 웹 보고서와 판정이 어긋날 일이 없다.
  //
  // 여기서 나누지 않으면 제3자 위젯 iframe(캡차 등)의 권고 위반이 준수율을 깎고 게이트까지
  // 건드린다. 웹 보고서는 이를 '권고'로만 보고하는데 액션만 감점하던 불일치를 없앤다.
  // 영어(WCAG 2.2 기준) 결과는 WCAG 2.2에서 폐기된 4.1.1만 걸린 규칙(마크업 오류·id 중복)도 권고로 돌린다 —
  // 위반 수·fail-on에 넣지 않는다. 한국어는 KWCAG 마크업 오류 방지 위반이라 예전처럼 센다.
  const { violations: rules, advisory } = partitionAdvisory(summary, allRules, { wcag22Only: lang === "en" });

  // 준수율·심각도·게이트는 모두 적합성 대상(권고 제외)만으로 센다.
  // 준수율은 웹 보고서·MCP와 같은 값 — WCAG 성공기준 기준의 자동 점수다(사이트 수준 검사·해당 없음 포함).
  // 심각도·게이트는 페이지별 위반만 센다. 사이트 수준 검사 실패는 웹 보고서처럼 심각도에 넣지 않는다.
  const complianceRate = automatedComplianceRate(summary);
  const violationNodes = rules.reduce((n, r) => n + r.nodes, 0);
  const byImpact: Record<Impact, number> = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const r of rules) byImpact[r.impact] += r.nodes;

  // ── 스텝 요약 (Markdown) — 문구는 summary.ts에서 lang에 맞게 만든다 ──
  const markdown = renderSummaryMarkdown(
    {
      pages: pages.length,
      complianceRate,
      violationNodes,
      rules,
      byImpact,
      siteFailures: siteFailures.map((c) => ({
        ruleId: c.ruleId,
        entry: getRuleEntry(c.ruleId),
        failureSummary: c.nodes[0]?.failureSummary ?? null,
      })),
      advisory,
      needsReview: needsReviewRules(summary, { wcag22Only: lang === "en" }).map((ruleId) => ({ ruleId, entry: getRuleEntry(ruleId) })),
      failedUrls,
      axeVersion: AXE_VERSION,
    },
    lang,
  );

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown + "\n");
  }
  console.log("\n" + markdown + "\n");

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `compliance-rate=${complianceRate}\nviolation-nodes=${violationNodes}\nviolation-rules=${rules.length}\nadvisory-rules=${advisory.length}\nfailed-urls=${failedUrls.length}\n`,
    );
  }

  // ── 실패 판정 ──
  const gate =
    failOn === "none"
      ? 0
      : failOn === "any"
        ? violationNodes
        : failOn === "critical"
          ? byImpact.critical
          : byImpact.critical + byImpact.serious;
  if (gate > 0) console.error(msg.gateExceeded(failOn, gate));
  // 보지 못한 페이지에 위반이 있을 수 있으므로 통과로 끝내지 않는다. none은 알리기만 하는 설정이라 경고로 남긴다
  if (failedUrls.length > 0) console.error(msg.someFailed(failedUrls.length, pages.length + failedUrls.length, failOn === "none"));
  if (gate > 0 || (failedUrls.length > 0 && failOn !== "none")) process.exit(1);
}

main().catch((e) => {
  console.error(actionMessages(parseLang(process.env.INPUT_LANG) ?? "ko").runFailedPrefix(), (e as Error).message ?? e);
  process.exit(1);
});
