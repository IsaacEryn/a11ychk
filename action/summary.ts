/**
 * 스텝 요약(Markdown)과 로그·주석 문구 — run.ts에서 떼어 낸 순수 부분.
 *
 * 브라우저 없이 시험할 수 있도록 집계가 끝난 값만 받는다(packages/mcp/tests/actionSummary.test.ts).
 * lang이 ko면 예전 출력과 글자 하나 다르지 않다. en이면 라벨·안내·제목·진단문이 모두 영어다.
 * 페이지에서 온 값(URL·진단문에 인용된 페이지 제목)은 언어와 무관하게 그대로 둔다. 검사하지 못한 사유는
 * core가 만든 문장이라 localizeCoreMessage로 옮긴다(영어 오류가 인용한 경로·주소는 그대로).
 */
import {
  kwcagItemsOf,
  kwcagNoListLabel,
  localizeCoreMessage,
  localizeDiagnosis,
  pickLocale,
  wcag22Criteria,
  type Impact,
  type LocalizedText,
} from "../packages/core/src/index";

export type Lang = "ko" | "en";
export const LANG_VALUES = ["ko", "en"] as const;

export const IMPACT_ORDER: Impact[] = ["critical", "serious", "moderate", "minor"];

const IMPACT_LABEL: Record<Lang, Record<Impact, string>> = {
  ko: {
    critical: "치명적 (critical)",
    serious: "심각 (serious)",
    moderate: "보통 (moderate)",
    minor: "경미 (minor)",
  },
  en: {
    critical: "Critical",
    serious: "Serious",
    moderate: "Moderate",
    minor: "Minor",
  },
};

/** 규칙 항목에서 요약이 쓰는 필드 — 카탈로그의 RuleEntry가 이 모양을 만족한다 */
export interface SummaryEntry {
  title: LocalizedText;
  wcag: string[];
  /** WCAG 2.2 기준 매핑을 따로 둔 규칙만(duplicate-id-aria → 4.1.2) — 카탈로그 항목을 그대로 넘기면 들어 있다 */
  wcag22?: string[];
  kwcag: string[];
}

export interface SummaryRule {
  ruleId: string;
  impact: Impact;
  nodes: number;
  entry: SummaryEntry;
}

export interface SummaryData {
  /** 검사한 페이지 수 */
  pages: number;
  complianceRate: number;
  violationNodes: number;
  /** 위반 규칙(권고 제외), 심각도순 */
  rules: SummaryRule[];
  byImpact: Record<Impact, number>;
  /** 실패로 판정한 사이트 수준 검사 */
  siteFailures: { ruleId: string; entry: SummaryEntry; failureSummary: string | null }[];
  /** 모범 사례 권고 규칙 */
  advisory: SummaryRule[];
  /** 자동으로 가리지 못해 사람이 확인해야 하는 규칙 */
  needsReview: { ruleId: string; entry: SummaryEntry }[];
  failedUrls: { url: string; reason: string }[];
  axeVersion: string;
}

const pick = (lang: Lang, ko: string, en: string): string => (lang === "en" ? en : ko);

/** 서비스 링크 — 한국어 요약은 예전 그대로 루트 주소를 건다 */
const SITE_LINK: Record<Lang, string> = { ko: "https://www.a11ychk.com", en: "https://www.a11ychk.com/en" };

export function renderSummaryMarkdown(data: SummaryData, lang: Lang): string {
  const L = (ko: string, en: string) => pick(lang, ko, en);
  // 영어 기준 칸은 WCAG 2.2 매핑(폐기된 4.1.1 제외, duplicate-id-aria는 4.1.2). 한국어는 예전 매핑 그대로
  const wcagOf = (e: { wcag: string[]; wcag22?: string[] }) => (lang === "en" ? wcag22Criteria(e) : e.wcag);
  const { rules, siteFailures, advisory, failedUrls } = data;
  const impactLabel = IMPACT_LABEL[lang];

  const md: string[] = [];
  md.push(L("## A11y Check — 자동 접근성 검사 결과", "## A11y Check — Automated accessibility scan results"));
  md.push("");
  md.push(
    L(
      `- 검사 페이지: ${data.pages}개 / 자동 검사 준수율: **${data.complianceRate}%**`,
      `- Pages scanned: ${data.pages} / Automated pass rate: **${data.complianceRate}%**`,
    ),
  );
  md.push(
    L(
      `- 위반: 규칙 ${rules.length}종 · 요소 ${data.violationNodes}개`,
      `- Violations: ${rules.length} ${rules.length === 1 ? "rule" : "rules"} · ${data.violationNodes} ${data.violationNodes === 1 ? "element" : "elements"}`,
    ),
  );
  md.push(
    `- ${L("심각도별 요소", "Elements by severity")}: ${IMPACT_ORDER.map((k) => `${impactLabel[k].split(" ")[0]} ${data.byImpact[k]}`).join(" · ")}`,
  );
  md.push(
    L(
      `- 기준: WCAG 2.2 AA + KWCAG 2.2 (axe-core v${data.axeVersion} + 자체 규칙)`,
      // 영어 요약은 WCAG 2.2 기준으로만 읽힌다
      `- Standards: WCAG 2.2 AA (axe-core v${data.axeVersion} + custom rules)`,
    ),
  );
  md.push("");
  if (rules.length > 0) {
    md.push(L("| 심각도 | 규칙 | 요소 수 | 기준 |", "| Severity | Rule | Elements | Criteria |"));
    md.push("|---|---|---:|---|");
    for (const r of rules) {
      const refs = [
        wcagOf(r.entry).length ? `WCAG ${wcagOf(r.entry).join(", ")}` : "",
        // 영어 요약의 기준 칸은 WCAG만 싣는다. 한국어는 예전 그대로 KWCAG를 함께 싣는다
        lang !== "en" && r.entry.kwcag.length ? `KWCAG ${kwcagNoListLabel(kwcagItemsOf(r.entry.kwcag), lang)}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      // 영어 요약은 WCAG에 대응하지 않는 규칙의 기준 칸을 비워 두지 않고 줄표로 적는다
      const cell = refs === "" && lang === "en" ? "—" : refs;
      md.push(`| ${impactLabel[r.impact]} | ${pickLocale(r.entry.title, lang)} (\`${r.ruleId}\`) | ${r.nodes} | ${cell} |`);
    }
  } else if (siteFailures.length > 0) {
    md.push(
      L(
        "페이지별 자동 검사 위반은 없습니다. 아래 사이트 수준 검사 결과를 확인하세요.",
        "There are no per-page automated violations. See the site-level check results below.",
      ),
    );
  } else {
    md.push(
      L(
        "자동 검사 위반이 없습니다. (자동 도구는 일부 기준만 검출합니다 — 수동 점검 병행 권장)",
        "No automated violations. (Automated tools detect only some criteria — manual review is recommended as well.)",
      ),
    );
  }
  if (siteFailures.length > 0) {
    md.push("");
    md.push(L("### 사이트 수준 검사", "### Site-level checks"));
    md.push("");
    md.push(
      L(
        "검사한 페이지 여러 개를 견주어 판정한 항목입니다. 준수율에는 반영하고 실패 판정(fail-on)에는 넣지 않습니다.",
        "These items are judged by comparing several of the scanned pages. They count toward the automated pass rate but not toward the failure gate (fail-on).",
      ),
    );
    md.push("");
    md.push(L("| 항목 | 기준 | 내용 |", "| Check | Criteria | Details |"));
    md.push("|---|---|---|");
    for (const c of siteFailures) {
      // 자체 규칙 진단문은 검사할 때 한국어로 만들어 두므로 보여 줄 언어로 바꾼다(ko는 그대로)
      const note = localizeDiagnosis(c.failureSummary ?? "", lang).replace(/\|/g, "\\|").replace(/\s+/g, " ");
      md.push(`| ${pickLocale(c.entry.title, lang)} (\`${c.ruleId}\`) | WCAG ${wcagOf(c.entry).join(", ")} | ${note} |`);
    }
  }
  if (advisory.length > 0) {
    md.push("");
    md.push(L("### 모범 사례 권고", "### Best-practice advisories"));
    md.push("");
    md.push(
      L(
        "WCAG 성공기준에 대응하지 않는 항목이라 준수율과 실패 판정에서 제외했습니다. 고치면 더 좋지만 적합성 여부와는 별개입니다.",
        "These items do not map to a WCAG 2.2 success criterion, so they are excluded from the automated pass rate and the failure gate. This includes markup and duplicate-id checks that map only to 4.1.1 Parsing, which WCAG 2.2 removed. Fixing them is worthwhile, but it is separate from whether the page conforms.",
      ),
    );
    md.push("");
    md.push(L("| 규칙 | 요소 수 |", "| Rule | Elements |"));
    md.push("|---|---:|");
    for (const r of advisory) md.push(`| ${pickLocale(r.entry.title, lang)} (\`${r.ruleId}\`) | ${r.nodes} |`);
  }
  if (data.needsReview.length > 0) {
    md.push("");
    md.push(L("### 확인 필요", "### Needs review"));
    md.push("");
    md.push(
      L(
        "자동으로 위반인지 가리지 못한 항목입니다. 위반 수와 준수율, 실패 판정에 들어 있지 않으니 사람이 확인해야 합니다.",
        "The scan could not tell whether these are violations. They are not in the violation count, the pass rate or the failure gate, so a person must check them.",
      ),
    );
    md.push("");
    for (const r of data.needsReview) md.push(`- ${pickLocale(r.entry.title, lang)} (\`${r.ruleId}\`)`);
  }
  if (failedUrls.length > 0) {
    md.push("");
    md.push(L("### 검사하지 못한 페이지", "### Pages that could not be scanned"));
    for (const f of failedUrls) md.push(`- ${f.url} — ${localizeCoreMessage(f.reason, lang)}`);
  }
  md.push("");
  md.push(
    L(
      `사이트 단위 검사·수동 판정 워크플로·인증 준비 보고서는 [a11ychk.com](${SITE_LINK.ko})에서 이용할 수 있습니다.`,
      `Site-wide scans, the manual review workflow and certification-readiness reports are available at [a11ychk.com](${SITE_LINK.en}).`,
    ),
  );
  return md.join("\n");
}

/** 로그·주석(`::error::`·`::warning::`·진행 줄) 문구 — 한국어는 예전과 같다 */
export function actionMessages(lang: Lang) {
  const L = (ko: string, en: string) => pick(lang, ko, en);
  return {
    urlsEmpty: () =>
      L(
        "::error::urls 입력이 비어 있습니다. 검사할 페이지 URL을 한 줄에 하나씩 지정하세요.",
        "::error::The urls input is empty. List the page URLs to scan, one per line.",
      ),
    failOnInvalid: (value: string, allowed: readonly string[]) =>
      L(
        `::error::fail-on 값이 올바르지 않습니다: "${value}" (허용: ${allowed.join(", ")})`,
        `::error::Invalid fail-on value: "${value}" (allowed: ${allowed.join(", ")})`,
      ),
    tooManyUrls: (given: number, max: number) =>
      L(`::warning::URL이 ${given}개라 앞 ${max}개만 검사합니다.`, `::warning::${given} URLs were given, so only the first ${max} are scanned.`),
    allFailed: () =>
      L(
        "::error::모든 URL을 검사하지 못했습니다. 위 ✗ 줄에서 URL별 사유를 확인하세요.",
        "::error::None of the URLs could be scanned. Check the ✗ lines above for the reason for each URL.",
      ),
    someFailed: (failed: number, total: number, warnOnly: boolean) =>
      (warnOnly ? "::warning::" : "::error::") +
      L(
        `URL ${total}개 가운데 ${failed}개를 검사하지 못했습니다. 위 ✗ 줄에서 사유를 확인하세요.`,
        `${failed} of ${total} URLs could not be scanned. Check the ✗ lines above for the reasons.`,
      ),
    gateExceeded: (failOn: string, gate: number) =>
      L(
        `::error::접근성 위반 기준(fail-on: ${failOn}) 초과 — 해당 요소 ${gate}개. 위 요약을 확인하세요.`,
        `::error::Accessibility violations exceed the fail-on threshold (fail-on: ${failOn}) — ${gate} matching ${gate === 1 ? "element" : "elements"}. See the summary above.`,
      ),
    /** console.error(prefix, message)로 부른다 — 예전 두 인자 호출과 같은 출력이다 */
    runFailedPrefix: () => L("::error::검사 실행 실패:", "::error::Scan failed:"),
  };
}

/** lang 입력을 읽는다. 비어 있으면 ko, 허용 값이 아니면 null */
export function parseLang(raw: string | undefined): Lang | null {
  const value = (raw ?? "").trim();
  if (value === "") return "ko";
  return (LANG_VALUES as readonly string[]).includes(value) ? (value as Lang) : null;
}
