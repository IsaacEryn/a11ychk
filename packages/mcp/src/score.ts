/**
 * score_pages / score_dir / `score` 명령 구현 — 검사 결과에서 수치만 돌려준다.
 *
 * 같은 결과물을 여러 번, 여러 사람이 재어 견줄 때 쓰는 출력이다. 개선 가이드와 위반 요소의
 * 위치·HTML은 싣지 않는다(그것은 scan_* 도구의 몫). 판정은 scan_* 도구·웹 보고서·GitHub Action과
 * 같은 집계(aggregateScan + siteLevelOptions)를 쓰고, 항목별 페이지 준수율도 웹 보고서와 같은
 * core 함수(kwcagPageRates)로 낸다. 여기서 식을 따로 적으면 진입점마다 수치가 갈린다.
 */
import {
  AXE_VERSION,
  KWCAG_BY_SLUG,
  WCAG_BY_ID,
  aggregateScan,
  automatedComplianceRate,
  browserLocaleFor,
  kwcagNoLabel,
  kwcagPageRates,
  kwcagRateApplicable,
  pagesByRuleOf,
  pickLocale,
  scanUrls,
  siteLevelOptions,
  type KwcagItem,
  type KwcagStatus,
  type PageScanResult,
  type ScanSummary,
  type WcagOutcome,
} from "@a11ychk/core";
import { launchBrowser } from "./browser";
import { planTargets } from "./targets";
import { localizeFailedUrls } from "./messages";

type Lang = "ko" | "en";

export interface ScoreResult {
  /** 수치를 낸 도구 — 버전이 다르면 규칙이 달라 수치를 그대로 견줄 수 없다 */
  tool: { name: "@a11ychk/mcp"; version: string; axeVersion: string };
  scannedPages: number;
  failedUrls: { url: string; reason: string }[];
  /** 대상이 한 번에 재는 상한을 넘어 앞부분만 쟀으면 true — 나머지는 수치에 들어 있지 않다 */
  truncated: boolean;
  /** 여러 페이지를 한 사이트로 보고 사이트 수준 검사(제목 중복·내비게이션 일관성 등)를 준수율에 넣었는지 */
  siteLevelChecks: boolean;
  /** 전체 자동 검사 준수율(0~100, WCAG 성공기준 기준·모범 사례 권고 제외). 검사한 페이지가 없으면 null */
  automatedComplianceRate: number | null;
  /** 준수율의 분자·분모 — 자동으로 통과·위반이 갈린 성공기준 수 */
  criteria: { passed: number; failed: number; evaluated: number; notEvaluated: number } | null;
  /** KWCAG 2.2 검사항목 33개, 일련번호 순 */
  kwcag: {
    serial: number;
    ksNo: string;
    slug: string;
    name: string;
    status: KwcagStatus;
    autoCoverage: KwcagItem["autoCoverage"];
    violationNodes: number;
    /** 위반이 나온 페이지 수. 사이트 수준 검사에서 난 위반은 검사한 모든 페이지로 센다 */
    violatedPages: number;
    /** 항목별 페이지 준수율(0~100). 자동으로 판정하지 않은 항목과 검사한 페이지가 없을 때는 null */
    pageRate: number | null;
  }[];
  /** WCAG 2.2 A·AA 성공기준별 판정. name은 요청 언어, level은 A 또는 AA */
  wcag: { sc: string; name: string; level: string; outcome: WcagOutcome; violationNodes: number }[];
}

export interface ScoreInput {
  pages: PageScanResult[];
  summary: ScanSummary;
  failedUrls: { url: string; reason: string }[];
  siteLevelChecks: boolean;
  truncated: boolean;
  version: string;
  lang: Lang;
}

export function buildScore({
  pages,
  summary,
  failedUrls: failedUrlsRaw,
  siteLevelChecks,
  truncated,
  version,
  lang,
}: ScoreInput): ScoreResult {
  const scanned = pages.length;
  // 검사하지 못한 사유는 core 오류 문장(한국어) — 영어 요청이면 영어로 옮긴다
  const failedUrls = localizeFailedUrls(failedUrlsRaw, lang);
  const rates = kwcagPageRates(summary.kwcagMatrix, pagesByRuleOf(pages), scanned);
  const automated = summary.scores?.automated;

  const kwcag = summary.kwcagMatrix
    .flatMap((row) => {
      const item = KWCAG_BY_SLUG.get(row.itemId);
      if (!item) return [];
      const rate = rates.get(row.itemId);
      return [
        {
          serial: item.serial,
          ksNo: item.ksNo,
          slug: item.slug,
          name: pickLocale(item.name, lang),
          status: row.status,
          autoCoverage: item.autoCoverage,
          violationNodes: row.violationCount,
          violatedPages: rate?.violatedPages ?? 0,
          pageRate: kwcagRateApplicable(row.status) ? (rate?.rate ?? null) : null,
        },
      ];
    })
    .sort((a, b) => a.serial - b.serial);

  return {
    tool: { name: "@a11ychk/mcp", version, axeVersion: summary.engine.axeVersion },
    scannedPages: scanned,
    failedUrls,
    truncated,
    siteLevelChecks,
    // 검사한 페이지가 없을 때의 0은 '전부 위반'으로 읽힌다 — 잰 것이 없다는 뜻으로 비운다
    automatedComplianceRate: scanned > 0 ? automatedComplianceRate(summary) : null,
    criteria:
      scanned > 0 && automated
        ? {
            passed: automated.passed,
            failed: automated.failed,
            evaluated: automated.evaluated,
            notEvaluated: automated.notEvaluated,
          }
        : null,
    kwcag,
    wcag: summary.wcagMatrix.map((row) => {
      const criterion = WCAG_BY_ID.get(row.scId);
      return {
        sc: row.scId,
        name: criterion ? pickLocale(criterion.name, lang) : row.scId,
        level: criterion?.level ?? "?",
        outcome: row.outcome,
        violationNodes: row.violationCount,
      };
    }),
  };
}

/**
 * 영어 텍스트의 WCAG 2.2 성공기준 절 — 위반한 기준(번호·이름·수준·위반 요소 수)과 나머지 기준의 개수.
 * 자동으로 판정하지 않은 기준(자동 규칙이 없거나 확인이 필요한 것)은 사람이 확인할 기준으로 센다.
 */
function wcagSectionEn(wcag: ScoreResult["wcag"]): string[] {
  const failed = wcag.filter((w) => w.outcome === "failed");
  const count = (outcomes: WcagOutcome[]) => wcag.filter((w) => outcomes.includes(w.outcome)).length;
  const noun = (n: number) => (n === 1 ? "criterion" : "criteria");
  const lines = ["", "WCAG 2.2 success criteria:"];
  lines.push(`Failed (${failed.length}):`);
  for (const w of failed) {
    lines.push(`- ${w.sc} ${w.name} (Level ${w.level}) — ${w.violationNodes} ${w.violationNodes === 1 ? "element" : "elements"}`);
  }
  if (failed.length === 0) lines.push("- none");
  const passed = count(["passed"]);
  const notPresent = count(["notPresent"]);
  const person = count(["cannotTell", "notChecked"]);
  lines.push("");
  // 첫 줄의 "N passed"는 해당 콘텐츠가 없는 기준까지 센 값이라, 둘로 나눠 그 수와 맞춰 보인다
  lines.push(`Passed: ${passed + notPresent} ${noun(passed + notPresent)} (${passed} automatically, ${notPresent} with no applicable content)`);
  lines.push(`Not judged automatically, so a person must check: ${person} ${noun(person)}`);
  return lines;
}

export function renderScoreText(r: ScoreResult, lang: Lang): string {
  const L = (ko: string, en: string) => (lang === "en" ? en : ko);
  const lines: string[] = [];
  // 잘린 채 나온 수치를 온전한 결과물의 수치로 읽지 않게, 첫 줄 바로 다음에 둔다
  const attempted = r.scannedPages + r.failedUrls.length;
  const truncatedNote = L(
    `대상이 한 번에 재는 수를 넘어 앞 ${attempted}쪽만 쟀습니다. 나머지는 이 수치에 들어 있지 않습니다.`,
    `There were more targets than one run takes, so only the first ${attempted} were scored. The rest are not in these figures.`,
  );

  if (r.scannedPages === 0) {
    lines.push(
      L(
        "검사한 페이지가 없습니다. 아래 페이지를 모두 검사하지 못해 수치를 내지 않았습니다.",
        "No page was scanned. Every page below failed, so no figures were produced.",
      ),
    );
    if (r.truncated) lines.push(truncatedNote);
  } else {
    lines.push(
      `${L("검사 페이지", "Pages scanned")}: ${r.scannedPages} / ${L("자동 검사 준수율", "Automated compliance")}: ${r.automatedComplianceRate}%`,
    );
    if (r.truncated) lines.push(truncatedNote);
    if (r.criteria) {
      lines.push(
        L(
          `성공기준: 통과 ${r.criteria.passed}, 위반 ${r.criteria.failed} (자동으로 판정하지 않은 것 ${r.criteria.notEvaluated})`,
          `Success criteria: ${r.criteria.passed} passed, ${r.criteria.failed} failed (${r.criteria.notEvaluated} not judged automatically)`,
        ),
      );
    }

    // 영어 텍스트는 WCAG 2.2 성공기준으로만 읽히게 KWCAG 절 대신 성공기준 절을 낸다.
    // KWCAG 항목별 수치는 structuredContent.kwcag에 그대로 있다. 아래 else 쪽은 한국어 전용이다
    if (lang === "en") {
      lines.push(...wcagSectionEn(r.wcag));
    } else {
      const rated = r.kwcag.filter((k) => k.pageRate !== null);
      lines.push("");
      lines.push("KWCAG 항목별 페이지 준수율(자동으로 판정한 항목만, 위반이 없는 페이지 ÷ 검사 페이지):");
      for (const k of rated) {
        const violated = k.violatedPages > 0 ? ` — 위반 ${k.violatedPages}쪽` : "";
        // 이름은 이미 요청 언어로 골라 실었으므로 번호 레이블만 core에서 가져온다
        lines.push(`- ${kwcagNoLabel(k, lang)} ${k.name} (${k.ksNo}): ${k.pageRate}%${violated}`);
      }
      if (rated.length === 0) lines.push("- 없음");

      // 비율이 빈 까닭은 셋이다 — 섞어 세면 '확인이 필요한 항목'이 실제보다 많아 보인다
      const unrated = r.kwcag.filter((k) => k.pageRate === null);
      const notApplicable = unrated.filter((k) => k.status === "not-applicable").length;
      const noRule = unrated.filter((k) => k.status !== "not-applicable" && k.autoCoverage === "none").length;
      const needsPerson = unrated.length - notApplicable - noRule;
      lines.push("");
      lines.push("비율을 내지 않은 항목:");
      lines.push(`- 자동 규칙이 없는 항목: ${noRule}개`);
      lines.push(`- 해당하는 콘텐츠가 없는 항목: ${notApplicable}개`);
      lines.push(`- 위반이 나오지 않았지만 사람이 확인해야 하는 항목: ${needsPerson}개`);
    }

    if (r.siteLevelChecks) {
      lines.push("");
      lines.push(
        L(
          "여러 쪽을 한 사이트로 보고 사이트 수준 검사(제목 중복·내비게이션 일관성 등)를 준수율에 넣었습니다. 서로 다른 결과물은 따로 재세요.",
          "The pages were treated as one site, so site-level checks (duplicate titles, consistent navigation) count toward the rate. Score unrelated outputs separately.",
        ),
      );
    }
  }

  if (r.failedUrls.length > 0) {
    lines.push("");
    lines.push(`${L("검사하지 못한 페이지", "Pages that could not be scanned")}:`);
    for (const f of r.failedUrls) lines.push(`- ${f.url} — ${f.reason}`);
  }

  lines.push("");
  lines.push(
    L(
      `자동 검사로 낸 수치이며 준수 여부를 확정하지 않습니다. (@a11ychk/mcp ${r.tool.version}, axe-core ${r.tool.axeVersion})`,
      `These are automated figures and do not establish conformance. (@a11ychk/mcp ${r.tool.version}, axe-core ${r.tool.axeVersion})`,
    ),
  );
  return lines.join("\n");
}

export interface ScoreToolResult {
  structuredContent: ScoreResult;
  text: string;
}

export interface ScoreRunOptions {
  lang: Lang;
  /** 한 번에 잴 페이지 상한 */
  maxUrls: number;
  version: string;
  /** 호출한 쪽에서 이미 상한에 맞춰 대상을 잘랐으면 true — 결과에 그대로 싣는다 */
  truncated?: boolean;
  onProgress?: (done: number, total: number, url: string) => void;
}

/**
 * 페이지를 검사해 수치만 낸다 — 검사·집계 순서는 scan.ts의 runScanTool과 같다.
 * 겹치는 주소는 한 번만 재고, 상한을 넘는 대상은 버린 뒤 결과의 truncated로 알린다.
 */
export async function runScoreTool(urls: string[], options: ScoreRunOptions): Promise<ScoreToolResult> {
  const { lang, maxUrls, version, onProgress } = options;
  const plan = planTargets(urls, maxUrls);
  const total = plan.targets.length;
  let done = 0;
  const { pages, failedUrls, signatures } = await scanUrls(plan.targets, {
    launch: launchBrowser,
    maxUrls,
    // 검사 브라우저의 언어를 요청 언어에 맞춘다 — 언어를 협상하는 사이트가 같은 언어판으로 열린다(ko는 예전 ko-KR 그대로)
    locale: browserLocaleFor(lang),
    onResult: (url) => {
      done += 1;
      onProgress?.(done, total, url);
    },
  });

  const siteOptions = siteLevelOptions(signatures, pages.length);
  const summary = aggregateScan(pages, AXE_VERSION, siteOptions);
  const structuredContent = buildScore({
    pages,
    summary,
    failedUrls,
    // 사이트 수준 검사는 시그니처를 모은 페이지가 둘 이상일 때만 돈다(core computeSiteChecks)
    siteLevelChecks: signatures.length >= 2,
    truncated: plan.truncated || options.truncated === true,
    version,
    lang,
  });
  return { structuredContent, text: renderScoreText(structuredContent, lang) };
}
