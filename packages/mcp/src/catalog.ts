/**
 * 카탈로그 조회 도구 — 브라우저 없이 즉답한다.
 * get_fix_guide: axe/자체 규칙 하나의 한국어 개선 가이드와 이중 매핑
 * kwcag_checkpoint: KWCAG 2.2 검사항목 하나의 검사 방법과 자동 판정 규칙(역매핑)
 * wcag_criterion: WCAG 2.2 성공기준 하나의 자동 판정 규칙(역매핑)과 검사 방법
 */
import {
  KWCAG_ITEMS,
  KWCAG_PRINCIPLE_LABEL,
  RULE_BY_ID,
  RULE_CATALOG,
  WCAG_BY_ID,
  WCAG_PRINCIPLE_LABEL,
  getRuleEntry,
  kwcagItemsOf,
  kwcagLabel,
  kwcagNoListLabel,
  pickLocale,
  resolveKwcagInput,
  understandingUrl,
  isWcag22OnlyAdvisory,
  wcag22Criteria,
  type KwcagInputMatch,
} from "@a11ychk/core";
import { footer } from "./funnel";

export interface FixGuideResult {
  structuredContent: {
    ruleId: string;
    known: boolean;
    title: string;
    level: string;
    wcag: string[];
    kwcag: string[];
    guide: string;
  };
  text: string;
}

export function runFixGuideTool(ruleId: string, lang: "ko" | "en"): FixGuideResult {
  const known = RULE_BY_ID.has(ruleId);
  const entry = getRuleEntry(ruleId);
  const kwItems = kwcagItemsOf(entry.kwcag);
  const structuredContent = {
    ruleId,
    known,
    title: pickLocale(entry.title, lang),
    level: entry.level,
    // 영어는 WCAG 2.2 기준 매핑(폐기된 4.1.1 제외, duplicate-id-aria는 4.1.2). 한국어는 예전 매핑 그대로
    wcag: lang === "en" ? wcag22Criteria(entry) : entry.wcag,
    // KWCAG는 공식 번호(KS X OT0003:2022)로 내보낸다
    kwcag: kwItems.map((i) => i.ksNo),
    guide: pickLocale(entry.guide, lang),
  };
  const L = (ko: string, en: string) => (lang === "en" ? en : ko);
  // 영어 텍스트는 WCAG 2.2 기준으로만 읽히게 KWCAG 번호를 싣지 않는다(structuredContent.kwcag에는 그대로 있다)
  const refs = [
    structuredContent.wcag.length ? `WCAG ${structuredContent.wcag.join(", ")}` : null,
    lang !== "en" && kwItems.length ? `KWCAG ${kwcagNoListLabel(kwItems, lang)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const lines = [
    `${structuredContent.title} (\`${ruleId}\`${refs ? `, ${refs}` : ""})`,
    "",
    structuredContent.guide,
  ];
  if (lang === "en" && isWcag22OnlyAdvisory(entry)) {
    lines.push("");
    lines.push(
      "Under WCAG 2.2 this is a best-practice advisory, not a violation: it maps only to 4.1.1 Parsing, which WCAG 2.2 removed.",
    );
  }
  if (!known) {
    lines.push("");
    lines.push(L("카탈로그에 등재되지 않은 규칙이라 일반 안내만 제공합니다.", "This rule is not in the catalog; only generic guidance is available."));
  }
  return { structuredContent, text: lines.join("\n") };
}

export interface KwcagCheckpointResult {
  structuredContent: {
    /** KS X OT0003:2022 검사항목 번호 */
    id: string;
    /** 웹 접근성 품질인증 심사 일련번호 1~33 */
    serial: number;
    slug: string;
    name: string;
    principle: string;
    wcag: { id: string; name: string; level: string; understandingUrl: string | null }[];
    autoCoverage: string;
    howToTest: string | null;
    automatedRules: { ruleId: string; title: string }[];
    /** 입력한 번호의 옛 a11ychk 뜻이 달랐거나 옛 번호로 찾았을 때의 안내 */
    legacyNote: string | null;
  };
  text: string;
}

/** 검사항목 입력 해석 — 슬러그, 일련번호(1~33), 공식 번호, 옛 a11ychk 번호(7.4.x) */
export function resolveKwcagItem(input: string): KwcagInputMatch | null {
  return resolveKwcagInput(input);
}

function legacyNoteOf(match: KwcagInputMatch, lang: "ko" | "en"): string | null {
  const { item, legacy } = match;
  if (!legacy) return null;
  if (legacy.item === item) {
    return lang === "en"
      ? `Note: found by the old a11ychk number (${legacy.id}) used through a11ychk MCP 0.1.6. Its KS X OT0003:2022 number is ${item.ksNo}, checkpoint ${item.serial}.`
      : `참고: a11ychk MCP 0.1.6까지 쓰던 옛 번호(${legacy.id})로 찾은 항목입니다. 공식 번호는 ${item.ksNo}, 검사항목 ${item.serial}번입니다.`;
  }
  return lang === "en"
    ? `Note: through a11ychk MCP 0.1.6, ${legacy.id} referred to "${pickLocale(legacy.item.name, "en")}" (now ${legacy.item.ksNo}, checkpoint ${legacy.item.serial}). This result is the checkpoint numbered ${legacy.id} in KS X OT0003:2022.`
    : `참고: a11ychk MCP 0.1.6까지 쓰던 옛 번호(${legacy.id})는 「${legacy.item.name.ko}」 항목을 가리켰습니다. 그 항목의 공식 번호는 ${legacy.item.ksNo}, 검사항목 ${legacy.item.serial}번입니다. 이 결과는 공식 번호 ${legacy.id}의 항목입니다.`;
}

export function runKwcagCheckpointTool(match: KwcagInputMatch, lang: "ko" | "en"): KwcagCheckpointResult {
  const { item } = match;
  const L = (ko: string, en: string) => (lang === "en" ? en : ko);
  const rules = RULE_CATALOG.filter((r) => r.kwcag.includes(item.slug));
  const structuredContent = {
    id: item.ksNo,
    serial: item.serial,
    slug: item.slug,
    name: pickLocale(item.name, lang),
    principle: KWCAG_PRINCIPLE_LABEL[item.principle][lang === "en" ? "en" : "ko"],
    wcag: item.wcag.map((scId) => {
      const c = WCAG_BY_ID.get(scId);
      return {
        id: scId,
        name: c ? pickLocale(c.name, lang) : scId,
        level: c?.level ?? "?",
        understandingUrl: understandingUrl(scId) ?? null,
      };
    }),
    autoCoverage: item.autoCoverage,
    howToTest: item.howToTest ? pickLocale(item.howToTest, lang) : null,
    automatedRules: rules.map((r) => ({ ruleId: r.ruleId, title: pickLocale(r.title, lang) })),
    legacyNote: legacyNoteOf(match, lang),
  };

  const coverageNote = {
    full: L("자동 검사만으로 판정할 수 있는 항목입니다.", "Automation can decide this checkpoint."),
    partial: L("자동 검사가 일부를 잡고, 나머지는 사람이 확인해야 합니다.", "Automation covers part of it; the rest needs a person."),
    none: L("자동 판정이 불가능해 사람이 직접 확인해야 합니다.", "Automation cannot decide this checkpoint."),
  }[item.autoCoverage];

  const lines = [
    `KWCAG 2.2 ${kwcagLabel(item, lang)} (${item.ksNo}) — ${structuredContent.principle}`,
    `${L("대응 WCAG", "Maps to WCAG")}: ${structuredContent.wcag.map((w) => `${w.id}(${w.level})`).join(", ") || L("없음(국내 고유 항목)", "none (Korea-specific)")}`,
    coverageNote,
  ];
  if (structuredContent.legacyNote) {
    lines.push("");
    lines.push(structuredContent.legacyNote);
  }
  if (structuredContent.howToTest) {
    lines.push("");
    lines.push(`${L("검사 방법", "How to test")}: ${structuredContent.howToTest}`);
  }
  if (rules.length > 0) {
    lines.push("");
    lines.push(
      `${L("자동 판정 규칙", "Automated rules")}: ${rules.map((r) => r.ruleId).join(", ")} — ${L("상세는 get_fix_guide로 조회", "use get_fix_guide for details")}`,
    );
  }
  lines.push("");
  lines.push(footer(lang, "catalog"));
  return { structuredContent, text: lines.join("\n") };
}

export interface WcagCriterionResult {
  structuredContent: {
    /** 입력을 정규화한 성공기준 번호 — 형식이 틀렸으면 입력 그대로 */
    sc: string;
    /** 이 도구의 목록(WCAG 2.2 A·AA 55개)에 있는 기준이면 true */
    known: boolean;
    /** 목록에 없는 까닭 — 4.1.1은 WCAG 2.2에서 폐기, 그 밖은 A·AA 목록에 없음(AAA 등) */
    status: "listed" | "obsolete" | "not-listed" | "invalid";
    name?: string;
    level?: string;
    principle?: string;
    understandingUrl?: string | null;
    /** 이 기준을 자동으로 판정하는 규칙 */
    automatedRules?: { ruleId: string; title: string }[];
    /** 규칙이 잡지 못하는 부분은 사람이 확인해야 한다 — 자동 판정만으로 끝나는 기준은 없다고 본다 */
    needsPersonCheck?: boolean;
    /** 이 기준에 대응하는 KWCAG 2.2 검사항목 */
    kwcag?: { id: string; serial: number; name: string }[];
    /** 매핑된 검사항목의 검사 방법(요청 언어, 중복 제거) */
    howToTest?: string[];
  };
  text: string;
  /** 형식이 틀린 입력 — 서버가 오류 결과로 돌려준다 */
  isError: boolean;
}

/** W3C Quick Reference — A·AA 밖의 기준(AAA 등)을 찾아보게 안내한다 */
const WCAG22_QUICKREF = "https://www.w3.org/WAI/WCAG22/quickref/";

/**
 * 성공기준 입력을 번호로 정규화한다 — "1.4.3", "SC 1.4.3", "sc1.4.3", "WCAG 1.4.3"을 받는다.
 * 형식이 맞지 않으면 null.
 */
export function parseSuccessCriterion(input: string): string | null {
  const m = /^(?:wcag\s*)?(?:sc\s*)?(\d{1,2})\.(\d{1,2})\.(\d{1,2})$/i.exec(input.trim());
  // 마디의 앞자리 0은 뗀다("1.04.3" → "1.4.3") — 남겨 두면 A·AA 목록에 없는 번호로 오해한다
  return m ? [m[1], m[2], m[3]].map((x) => String(Number(x))).join(".") : null;
}

export function runWcagCriterionTool(input: string, lang: "ko" | "en"): WcagCriterionResult {
  const L = (ko: string, en: string) => (lang === "en" ? en : ko);
  const sc = parseSuccessCriterion(input);
  const shown = JSON.stringify(input.trim().slice(0, 60));

  if (sc === null) {
    return {
      structuredContent: { sc: input.trim().slice(0, 60), known: false, status: "invalid" },
      text: L(
        `성공기준 번호 형식이 올바르지 않습니다: ${shown} — 1.4.3처럼 지정해 주세요("SC 1.4.3"도 받습니다).`,
        `Not a success criterion number: ${shown} — give it as in 1.4.3 ("SC 1.4.3" also works).`,
      ),
      isError: true,
    };
  }

  const criterion = WCAG_BY_ID.get(sc);
  if (!criterion) {
    const obsolete = sc === "4.1.1";
    const lines = [
      obsolete
        ? L(
            "WCAG 2.2에서 성공기준 4.1.1(구문 분석)은 폐기되어 더는 기준이 아닙니다. 이 도구의 목록에도 없습니다.",
            "Success criterion 4.1.1 (Parsing) was removed in WCAG 2.2, so it is no longer a requirement and is not in this tool's list.",
          )
        : L(
            `${sc}는 이 도구가 다루는 WCAG 2.2 A·AA 성공기준(55개) 목록에 없습니다. AAA 기준이거나 없는 번호일 수 있습니다.`,
            `${sc} is not in the list of WCAG 2.2 Level A and AA success criteria (55) that this tool covers. It may be a Level AAA criterion or not exist.`,
          ),
      `${L("전체 목록", "Full list")}: ${WCAG22_QUICKREF}`,
    ];
    return {
      structuredContent: { sc, known: false, status: obsolete ? "obsolete" : "not-listed" },
      text: lines.join("\n"),
      isError: false,
    };
  }

  // WCAG 2.2 성공기준 조회라 WCAG 2.2 매핑으로 찾는다(duplicate-id-aria는 4.1.2에 나온다)
  const rules = RULE_CATALOG.filter((r) => wcag22Criteria(r).includes(sc));
  const kwItems = KWCAG_ITEMS.filter((i) => i.wcag.includes(sc));
  const howToTest = [
    ...new Set(kwItems.flatMap((i) => (i.howToTest ? [pickLocale(i.howToTest, lang)] : []))),
  ];
  const structuredContent = {
    sc,
    known: true,
    status: "listed" as const,
    name: pickLocale(criterion.name, lang),
    level: criterion.level,
    principle: pickLocale(WCAG_PRINCIPLE_LABEL[criterion.principle], lang),
    understandingUrl: understandingUrl(sc) ?? null,
    automatedRules: rules.map((r) => ({ ruleId: r.ruleId, title: pickLocale(r.title, lang) })),
    needsPersonCheck: true,
    kwcag: kwItems.map((i) => ({ id: i.ksNo, serial: i.serial, name: pickLocale(i.name, lang) })),
    howToTest,
  };

  const lines = [
    `WCAG 2.2 ${L("성공기준", "success criterion")} ${sc} ${structuredContent.name} — ${L("수준", "Level")} ${criterion.level}, ${structuredContent.principle}`,
    `W3C Understanding: ${structuredContent.understandingUrl}`,
  ];
  // 한국어에만 대응 KWCAG를 싣는다 — 영어 텍스트는 WCAG 2.2 기준으로만 읽힌다
  if (lang !== "en") {
    lines.push(
      `대응 KWCAG: ${kwItems.length > 0 ? kwItems.map((i) => `${kwcagLabel(i, lang)} (${i.ksNo})`).join(", ") : "없음"}`,
    );
  }
  lines.push(
    rules.length > 0
      ? `${L("자동 판정 규칙", "Automated rules")}: ${rules.map((r) => r.ruleId).join(", ")} — ${L("상세는 get_fix_guide로 조회", "use get_fix_guide for details")}`
      : L("이 기준을 판정하는 자동 규칙이 없습니다.", "No automated rule covers this criterion."),
  );
  lines.push(
    rules.length > 0
      ? L(
          "자동 규칙은 이 기준의 일부만 잡습니다. 나머지는 사람이 확인해야 합니다.",
          "The automated rules catch only part of this criterion; a person must check the rest.",
        )
      : L("사람이 직접 확인해야 합니다.", "A person must check it by hand."),
  );
  if (howToTest.length > 0) {
    lines.push("");
    lines.push(`${L("검사 방법", "How to test")}:`);
    for (const t of howToTest) lines.push(`- ${t}`);
  } else {
    // 대응하는 검사항목에 검사 방법이 없으면 W3C 문서로 안내한다
    lines.push("");
    lines.push(
      L(
        "이 기준에 맞춘 검사 방법은 담겨 있지 않습니다. 위 W3C Understanding 문서의 검사 절차를 따르세요.",
        "No test method is bundled for this criterion. Follow the testing procedures in the W3C Understanding document above.",
      ),
    );
  }
  lines.push("");
  lines.push(footer(lang, "catalog"));
  return { structuredContent, text: lines.join("\n"), isError: false };
}
