import { describe, expect, it } from "vitest";
import { WCAG_CRITERIA, getRuleEntry, kwcagItemsOf, kwcagNoListLabel, type Impact, type WcagMatrixRow } from "@a11ychk/core/catalog";
import ko from "../messages/ko.json";
import en from "../messages/en.json";
import {
  WCAG_CSV_OUTCOME_EN,
  WCAG_CSV_OUTCOME_KO,
  esc,
  findingCsvRow,
  wcagMatrixCsvRows,
  type FindingCsvInput,
} from "../src/lib/csvExport";

const HANGUL = /[ㄱ-ㆎ가-힣]/;

/** 저장된 모양 그대로의 한국어 자체 규칙 진단문 */
const KO_DIAGNOSES = [
  "클릭 이벤트가 있으나 키보드 초점을 받지 못하는 요소입니다. tabindex와 role, 키보드 이벤트를 추가하거나 button/a로 변경하세요.",
  '대체 텍스트가 파일명("IMG_0001.jpg")입니다. 이미지의 의미를 설명하는 텍스트로 바꾸세요.',
  "320px 폭(400% 확대 상당)에서 가로 스크롤이 발생합니다(약 57px 초과). 데이터 표·지도 등 2차원 콘텐츠가 아니라면 반응형으로 개선하세요.",
  "<div> 요소의 닫는 태그가 없습니다. 닫는 태그를 누락했거나 태그 중첩 순서가 잘못되어 조기에 닫힌 것입니다.",
  "페이지마다 주 내비게이션의 링크 순서가 다릅니다. 의도된 것인지 직접 확인하세요.",
];

function finding(failure_summary: string): FindingCsvInput {
  return {
    rule_id: "image-alt",
    impact: "serious",
    tags: ["wcag2a", "wcag111"],
    help_url: "https://dequeuniversity.com/rules/axe/4.10/image-alt",
    selector: "img.logo",
    html_snippet: "<img src=\"/logo.png\">",
    failure_summary,
    scan_pages: { url: "https://example.com/" },
  };
}

/** 따옴표·쉼표를 지키는 간단한 CSV 한 줄 분해 */
function cells(row: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i]!;
    if (quoted) {
      if (c === '"' && row[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * 바꾸기 전(HEAD의 api/scans/[id]/csv/route.ts) 위반 행 조립을 그대로 옮긴 기준 구현.
 * 진단 칸은 f.failure_summary를 가공 없이 넣었다.
 */
function referenceRow(f: FindingCsvInput, lang: "ko" | "en"): string {
  const IMPACT_KO: Record<Impact, string> = { critical: "치명적", serious: "심각", moderate: "보통", minor: "경미" };
  const IMPACT_EN: Record<Impact, string> = { critical: "Critical", serious: "Serious", moderate: "Moderate", minor: "Minor" };
  const pickText = (t: { ko: string; en?: string }) => (lang === "en" && t.en ? t.en : t.ko);
  const impactLabel = lang === "en" ? IMPACT_EN : IMPACT_KO;
  const entry = getRuleEntry(f.rule_id, f.tags ?? []);
  return [
    f.scan_pages?.url ?? "",
    kwcagNoListLabel(kwcagItemsOf(entry.kwcag), lang),
    entry.wcag.join(" / "),
    pickText(entry.title),
    impactLabel[f.impact] ?? f.impact,
    f.selector,
    f.html_snippet,
    f.failure_summary,
    f.help_url ?? "",
  ]
    .map(esc)
    .join(",");
}

const AXE_SUMMARY = "Fix any of the following:\n  Element does not have an alt attribute";
const CASES: FindingCsvInput[] = [
  finding(AXE_SUMMARY),
  { ...finding(KO_DIAGNOSES[0]!), rule_id: "a11ychk:keyboard-clickable", impact: "serious", tags: ["a11ychk"], help_url: null, selector: "div.btn", html_snippet: '<div class="btn">저장, "확인"</div>' },
  { ...finding(KO_DIAGNOSES[1]!), rule_id: "a11ychk:alt-filename", impact: "moderate", tags: ["a11ychk"] },
  { ...finding(KO_DIAGNOSES[2]!), rule_id: "a11ychk:reflow", impact: "minor", tags: ["a11ychk"], scan_pages: null },
  { ...finding(""), rule_id: "color-contrast", impact: "critical", tags: ["wcag2aa", "wcag143"], scan_pages: { url: "https://예시.kr/홈" } },
  { ...finding(AXE_SUMMARY), rule_id: "unknown-rule-xyz", tags: null },
];

describe("위반 목록 CSV 행 — 바꾸기 전 구현과 비교", () => {
  it.each(CASES.map((c, i) => [i, c] as const))("한국어 행 전체가 바꾸기 전과 글자까지 같다: 사례 %i", (_i, f) => {
    expect(findingCsvRow(f, "ko")).toBe(referenceRow(f, "ko"));
  });
  it("한국어 사례에 자체 규칙(a11ychk:*)과 axe 규칙이 모두 들어 있다", () => {
    expect(CASES.some((c) => c.rule_id.startsWith("a11ychk:"))).toBe(true);
    expect(CASES.some((c) => !c.rule_id.startsWith("a11ychk:"))).toBe(true);
  });
  it.each(CASES.map((c, i) => [i, c] as const))("영어 행은 진단 칸만 달라지고 한글은 페이지·코드 칸에만 남는다: 사례 %i", (_i, f) => {
    const en = cells(findingCsvRow(f, "en"));
    const ref = cells(referenceRow(f, "en"));
    // 진단(7번 칸)만 바뀌고 나머지 칸은 기준 구현과 같다
    expect(en.filter((_, k) => k !== 7)).toEqual(ref.filter((_, k) => k !== 7));
    expect(HANGUL.test(en[7]!)).toBe(false);
    // 페이지 URL(0)·선택자(5)·코드(6)는 페이지에서 온 값이라 한글이 남을 수 있다 — 그 밖의 칸에는 없다
    for (const k of [1, 2, 3, 4, 7, 8]) expect(HANGUL.test(en[k]!), `칸 ${k}`).toBe(false);
  });
});

describe("위반 목록 CSV 행", () => {
  it.each(KO_DIAGNOSES)("한국어는 진단 칸이 저장 값 그대로: %s", (ko) => {
    expect(cells(findingCsvRow(finding(ko), "ko"))[7]).toBe(ko);
  });
  it.each(KO_DIAGNOSES)("영어는 진단 칸에 한글이 없다: %s", (ko) => {
    const diag = cells(findingCsvRow(finding(ko), "en"))[7]!;
    expect(diag.length).toBeGreaterThan(0);
    expect(HANGUL.test(diag)).toBe(false);
  });
  it("영어 행 전체에 한글이 없고(페이지·코드 값 제외 입력일 때) 칸 수는 9", () => {
    const row = findingCsvRow(finding(KO_DIAGNOSES[0]!), "en");
    expect(HANGUL.test(row)).toBe(false);
    expect(cells(row)).toHaveLength(9);
  });
  it("axe 영어 진단문은 두 언어에서 모두 그대로", () => {
    const axe = "Fix any of the following:\n  Element does not have an alt attribute";
    expect(cells(findingCsvRow(finding(axe), "en"))[7]).toBe(axe);
    expect(cells(findingCsvRow(finding(axe), "ko"))[7]).toBe(axe);
  });
  it("한국어 행의 다른 칸은 바꾸기 전 그대로(심각도 한글)", () => {
    const c = cells(findingCsvRow(finding(KO_DIAGNOSES[0]!), "ko"));
    expect(c[4]).toBe("심각");
    expect(c[0]).toBe("https://example.com/");
    expect(c[8]).toContain("image-alt");
  });
  it("esc는 쉼표·따옴표·줄바꿈을 감싼다", () => {
    expect(esc('a,"b"\n')).toBe('"a,""b""\n"');
    expect(esc(null)).toBe("");
    expect(esc(3)).toBe("3");
    expect(esc(-3)).toBe("-3");
    expect(esc('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    for (const c of ["+", "-", "@"]) expect(esc(`${c}1`)).toBe(`'${c}1`);
  });
});

describe("wcagMatrixCsvRows — WCAG 성공기준 매트릭스 CSV", () => {
  const matrix: WcagMatrixRow[] = [
    { scId: "1.1.1", outcome: "failed", violationCount: 3, ruleIds: ["image-alt", "input-image-alt"] },
    { scId: "1.4.3", outcome: "passed", violationCount: 0, ruleIds: ["color-contrast"] },
    { scId: "2.1.1", outcome: "notChecked", violationCount: 0, ruleIds: [] },
    { scId: "2.4.2", outcome: "cannotTell", violationCount: 0, ruleIds: ["document-title"] },
  ];
  const reviews = new Map([
    ["2.1.1", { outcome: "passed", note: "키보드로 모두 조작됨, \"확인\"" }],
    ["1.4.3", { outcome: "notPresent", note: "" }],
  ]);

  it("영어 요청: 머리글·값이 영어이고 한글이 없다(메모는 사용자가 쓴 글이라 예외)", () => {
    const rows = wcagMatrixCsvRows(matrix, new Map([["2.1.1", { outcome: "passed", note: "Keyboard OK" }]]), "en");
    expect(rows).toHaveLength(5);
    expect(cells(rows[0]!)).toEqual([
      "Success criterion", "Name", "Level", "Principle", "Automated result", "Violation elements", "Failing rules", "Reviewer judgement", "Note",
    ]);
    expect(cells(rows[1]!)).toEqual([
      "1.1.1", "Non-text Content", "A", "Perceivable", "Failed", "3", "image-alt / input-image-alt", "", "",
    ]);
    expect(cells(rows[3]!)).toEqual(["2.1.1", "Keyboard", "A", "Operable", "Manual check", "0", "", "Passed", "Keyboard OK"]);
    expect(rows.join("\n")).not.toMatch(HANGUL);
  });

  it("한국어 요청: 머리글·값이 한국어", () => {
    const rows = wcagMatrixCsvRows(matrix, reviews, "ko");
    expect(cells(rows[0]!)).toEqual(["성공기준", "이름", "수준", "원칙", "자동 판정", "위반 요소 수", "위반 규칙", "점검자 판정", "메모"]);
    expect(cells(rows[1]!)).toEqual(["1.1.1", "비텍스트 콘텐츠", "A", "인식의 용이성", "위반", "3", "image-alt / input-image-alt", "", ""]);
    // 유효 판정: 자동은 통과여도 점검자가 해당 없음으로 판정
    expect(cells(rows[2]!)).toEqual(["1.4.3", expect.any(String), "AA", "인식의 용이성", "통과", "0", "color-contrast", "해당 없음", ""]);
    // 메모의 쌍따옴표·쉼표는 이스케이프되어 한 칸으로 돌아온다
    expect(cells(rows[3]!)[8]).toBe('키보드로 모두 조작됨, "확인"');
  });

  it("행은 wcagMatrix 순서 그대로, 모든 행이 아홉 칸", () => {
    const rows = wcagMatrixCsvRows(matrix, new Map(), "en");
    expect(rows.slice(1).map((r) => cells(r)[0])).toEqual(matrix.map((r) => r.scId));
    for (const r of rows) expect(cells(r)).toHaveLength(9);
  });

  it("wcagMatrix가 없는 옛 검사는 머리글만", () => {
    expect(wcagMatrixCsvRows(undefined, new Map(), "en")).toHaveLength(1);
    expect(wcagMatrixCsvRows(null, new Map(), "ko")).toHaveLength(1);
    expect(wcagMatrixCsvRows([], new Map(), "ko")).toHaveLength(1);
  });

  it("카탈로그 55개 기준 모두 영어 출력에 한글이 없다", () => {
    const all: WcagMatrixRow[] = WCAG_CRITERIA.map((c) => ({ scId: c.id, outcome: "notChecked", violationCount: 0, ruleIds: [] }));
    expect(all).toHaveLength(55);
    expect(wcagMatrixCsvRows(all, new Map(), "en").join("\n")).not.toMatch(HANGUL);
  });

  it("판정 값 레이블은 보고서가 쓰는 messages와 같은 말이다", () => {
    for (const [lang, labels] of [["ko", WCAG_CSV_OUTCOME_KO], ["en", WCAG_CSV_OUTCOME_EN]] as const) {
      const m = (lang === "ko" ? ko : en).report;
      expect(labels).toEqual(m.wcag.outcome);
      for (const k of ["passed", "failed", "cannotTell", "notPresent"] as const) {
        expect(labels[k]).toBe(m.review.outcomes[k]);
      }
    }
  });

  it("ko·en 메시지에 내보내기 메뉴 키가 같은 모양으로 있다", () => {
    for (const m of [ko, en]) {
      expect(m.report.export.csvWcag).toBeTruthy();
      expect(m.report.export.descCsvWcag).toBeTruthy();
      expect(m.report.em.browserLocale).toBeTruthy();
    }
    expect(en.report.export.csvWcag).not.toMatch(HANGUL);
    expect(en.report.export.descCsvWcag).not.toMatch(HANGUL);
    expect(en.report.em.browserLocale).not.toMatch(HANGUL);
  });
});

describe("위반 목록 CSV — WCAG 2.2에서 폐기된 4.1.1", () => {
  const markup: FindingCsvInput = { ...finding(""), rule_id: "a11ychk:markup-validity", impact: "moderate", tags: ["a11ychk"] };
  const aria: FindingCsvInput = { ...finding(""), rule_id: "duplicate-id-aria", impact: "critical", tags: ["wcag2a", "wcag412"] };
  it("영어 WCAG 칸: 4.1.1만 걸린 규칙은 비고, duplicate-id-aria는 4.1.2", () => {
    expect(cells(findingCsvRow(markup, "en"))[2]).toBe("");
    expect(cells(findingCsvRow(aria, "en"))[2]).toBe("4.1.2");
  });
  it("한국어 행은 바꾸기 전과 글자까지 같다(WCAG 4.1.1 그대로)", () => {
    for (const f of [markup, aria]) {
      expect(findingCsvRow(f, "ko")).toBe(referenceRow(f, "ko"));
      expect(cells(findingCsvRow(f, "ko"))[2]).toBe("4.1.1");
    }
  });
});
