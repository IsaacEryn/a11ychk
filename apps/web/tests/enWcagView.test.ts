import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../messages/en.json";

/**
 * 영어 보고서의 기본 보기(WCAG 단독)에 KWCAG가 보이지 않게 지킨다.
 * 보고서는 표시 표준을 CSS로 거른다(globals.css의 [data-std="wcag"] [data-std-item="kwcag"]·[data-block="kwcag"]).
 * 그래서 KWCAG를 그리는 줄은 그 표시가 붙은 요소 안에 있어야 한다. 새로 KWCAG를 그리면서 표시를 빠뜨리면 실패한다.
 */
const REPORT = join(__dirname, "..", "src", "app", "[locale]", "scans", "[id]", "report");
// KWCAG 블록 전체(page.tsx의 data-block="kwcag" 안에서만 쓰임)
const WHOLE_KWCAG_FILES = new Set(["KwcagMatrixSection.tsx", "CertSection.tsx"]);
// KWCAG를 그리는 신호: 번호 레이블 함수, KwcagNo 요소, JSX 안의 KWCAG 글자, kwcag가 든 번역 키
const RENDERS_KWCAG = /kwcagNoLabel\(|kwcagNoListLabel\(|<KwcagNo\b|>[^<{]*KWCAG|"[^"]*KWCAG[^"]*"|t\("[^"]*kwcag[^"]*"\)/;
const MARKED = /data-std-item="kwcag"|data-block="kwcag"/;
// 검토한 예외 — 파일:줄 내용 일부
const REVIEWED: [string, string, string][] = [
  ["sections/ManualProgressSection.tsx", 'label: s === "kwcag" ? "KWCAG 2.2"', "항목 요소에 data-std-item={x.key}가 붙는다"],
  ["page.tsx", 'kwcag: t("std.kwcag")', "표시 표준 토글의 선택지 이름 — 사용자가 KWCAG 보기를 고르는 단추"],
  ["page.tsx", 'stdNotice: { wcag: t("std.notice.wcag")', "안내 상자 — stdNoticeVisible이 언어 기본값과 다른 보기에서만 띄운다"],
];

function tsxFiles(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? tsxFiles(join(dir, d.name), `${prefix}${d.name}/`) : d.name.endsWith(".tsx") ? [`${prefix}${d.name}`] : [],
  );
}

describe("영어 기본 보기(WCAG 단독)의 KWCAG 숨김", () => {
  it("보고서에서 KWCAG를 그리는 줄은 kwcag 표시가 붙은 요소 안에 있다", () => {
    const offenders: string[] = [];
    for (const rel of tsxFiles(REPORT)) {
      if (WHOLE_KWCAG_FILES.has(rel.split("/").pop()!)) continue;
      const lines = readFileSync(join(REPORT, rel), "utf8").split("\n");
      lines.forEach((line, i) => {
        const code = line.trim();
        if (code.startsWith("//") || code.startsWith("*") || code.startsWith("import") || code.startsWith("{/*")) return;
        if (!RENDERS_KWCAG.test(line)) return;
        if (REVIEWED.some(([f, text]) => f === rel && line.includes(text))) return;
        // 같은 줄이나 위로 8줄 안에 표시가 있어야 한다(감싼 요소의 여는 태그)
        const window = lines.slice(Math.max(0, i - 8), i + 1).join("\n");
        if (!MARKED.test(window)) offenders.push(`${rel}:${i + 1} ${code}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("WCAG 단독 보기에도 보이는 영어 수동 검사 문구에 KWCAG가 없다", () => {
    const m = en.report.manual;
    for (const key of ["title", "desc", "noGuideTitle", "noGuideDesc", "howToTest", "understanding"] as const) {
      expect(String(m[key as keyof typeof m] ?? ""), key).not.toMatch(/KWCAG/);
    }
  });
});
