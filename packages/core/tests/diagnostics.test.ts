/**
 * 진단문 문장 틀 — 한국어 출력 고정, 영어 왕복, 틀 밖 진단문 검출.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DIAGNOSES,
  DIAGNOSIS_FALLBACK_AXE_KO_EN,
  DIAGNOSIS_FALLBACK_EN,
  diagnose,
  localizeDiagnosis,
  matchDiagnosis,
  type DiagnosisId,
} from "../src/catalog/diagnostics";
import { customFindingsFromSignals, type PageCheckSignals } from "../src/scanner/pageChecks";
import { checkHtmlValidity } from "../src/scanner/htmlValidity";
import { computeSiteChecks } from "../src/report/siteChecks";
import type { PageSignature } from "../src/types";

const HANGUL = /[ㄱ-ㆎ가-힣]/;

/** 틀을 쓰기 전(origin/main d5c959d) 검사 코드가 만들던 한국어 문장 — 한 글자도 바뀌면 안 된다 */
const BEFORE: [DiagnosisId, Record<string, string | number>, string][] = [
  ["keyboardClickable", {}, "클릭 이벤트가 있으나 키보드 초점을 받지 못하는 요소입니다. tabindex와 role, 키보드 이벤트를 추가하거나 button/a로 변경하세요."],
  ["altFilename", { alt: "IMG_0001.jpg" }, '대체 텍스트가 파일명("IMG_0001.jpg")입니다. 이미지의 의미를 설명하는 텍스트로 바꾸세요.'],
  ["autoplay", {}, "음소거 없이 자동 재생되는 미디어입니다. autoplay를 제거하거나 muted를 추가하고, 정지 수단을 제공하세요."],
  ["reflow", { px: 57 }, "320px 폭(400% 확대 상당)에서 가로 스크롤이 발생합니다(약 57px 초과). 데이터 표·지도 등 2차원 콘텐츠가 아니라면 반응형으로 개선하세요."],
  ["markupDuplicateAttribute", {}, "같은 속성이 한 요소에 두 번 이상 선언되었습니다. 브라우저는 첫 값만 사용하므로 나머지는 무시됩니다."],
  ["markupEofBeforeTagName", {}, "태그가 완성되지 않은 채 문서가 끝났습니다."],
  ["markupEofInTag", {}, "태그 중간에 문서가 끝났습니다. 잘린 출력이 아닌지 확인하세요."],
  ["markupMissingEndTagName", {}, "이름 없는 닫는 태그(</>)입니다. 닫으려는 요소 이름을 지정하세요."],
  ["markupSelfClosingNonVoid", {}, "빈 요소가 아닌 태그에 자기 닫음(/>)을 썼습니다. HTML에서는 무시되어 요소가 닫히지 않으므로 명시적 닫는 태그를 사용하세요."],
  ["markupOther", { code: "x-code" }, "마크업 구조 오류(x-code)가 있습니다."],
  ["markupUnclosed", { tag: "div" }, "<div> 요소의 닫는 태그가 없습니다. 닫는 태그를 누락했거나 태그 중첩 순서가 잘못되어 조기에 닫힌 것입니다."],
  ["duplicateId", { id: "main", count: 2 }, 'id "main"가 문서에서 2회 사용되었습니다. id는 문서 안에서 고유해야 합니다.'],
  ["pageTitleSame", { count: 3, title: "홈" }, '표본 3개 페이지의 제목이 모두 "홈"로 동일합니다.'],
  ["navOrderDiffers", {}, "페이지마다 주 내비게이션의 링크 순서가 다릅니다. 의도된 것인지 직접 확인하세요."],
  ["multipleWaysMissing", {}, "내비게이션 외에 검색 기능이나 사이트맵을 찾지 못했습니다. 페이지를 찾는 방법을 2가지 이상 제공하세요."],
];

describe("진단문 틀 — 한국어 출력 고정", () => {
  it("모든 틀이 바꾸기 전 문장과 같다", () => {
    expect(BEFORE.map(([id]) => id).sort()).toEqual(Object.keys(DIAGNOSES).sort());
    for (const [id, args, ko] of BEFORE) expect(diagnose(id, args)).toBe(ko);
  });
  it("ko 경로는 문장을 바꾸지 않는다", () => {
    for (const [, , ko] of BEFORE) expect(localizeDiagnosis(ko, "ko")).toBe(ko);
  });
});

describe("진단문 틀 — 영어 왕복", () => {
  const tricky = { alt: 'a"b").png', px: 12, code: "eof-x", tag: "section", id: 'q"("', count: 4, title: "Home | \"x\" (1)" };
  it("모든 틀이 왕복하고 영어에 한글이 없다", () => {
    for (const id of Object.keys(DIAGNOSES) as DiagnosisId[]) {
      const ko = diagnose(id, tricky);
      const en = localizeDiagnosis(ko, "en");
      const expected = DIAGNOSES[id].en.replace(/\{(\w+)\}/g, (_, k: string) => String((tricky as Record<string, unknown>)[k]));
      expect(en, id).toBe(expected);
      expect(HANGUL.test(en), `${id}: ${en}`).toBe(false);
      expect(HANGUL.test(DIAGNOSES[id].en), id).toBe(false);
    }
  });
  it("영어 틀과 한국어 틀의 인자 이름이 같다", () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [id, t] of Object.entries(DIAGNOSES)) expect(names(t.en), id).toEqual(names(t.ko));
  });
  it("인자의 한글(페이지 값)은 그대로 옮긴다", () => {
    expect(localizeDiagnosis(diagnose("pageTitleSame", { count: 2, title: "홈페이지" }), "en")).toBe(
      'All 2 sampled pages have the same title, "홈페이지".',
    );
  });
  it("페이지 제목에 틀 조각이 들어 있어도 인자가 넘치지 않는다", () => {
    const title = '가짜 개 페이지의 제목이 모두 "x';
    expect(localizeDiagnosis(diagnose("pageTitleSame", { count: 3, title }), "en")).toBe(
      `All 3 sampled pages have the same title, "${title}".`,
    );
  });
  it("확장이 올린 한국어 axe 진단문은 출처를 밝힌 영어 대체 문장으로", () => {
    expect(localizeDiagnosis("다음 중 하나를 해결하세요:\n  요소에 alt 속성이 없습니다", "en")).toBe(DIAGNOSIS_FALLBACK_AXE_KO_EN);
    expect(localizeDiagnosis("다음 사항을 모두 해결하세요:\n  x", "en")).toBe(DIAGNOSIS_FALLBACK_AXE_KO_EN);
    expect(localizeDiagnosis("다음 중 하나를 해결하세요:\n  x", "ko")).toBe("다음 중 하나를 해결하세요:\n  x");
  });
  it("틀에 맞지 않는 한국어는 영어 대체 문구로, 영어·axe 문장은 그대로", () => {
    expect(matchDiagnosis("알 수 없는 진단")).toBeNull();
    expect(localizeDiagnosis("알 수 없는 진단", "en")).toBe(DIAGNOSIS_FALLBACK_EN);
    const axe = "Fix any of the following:\n  Element has insufficient color contrast";
    expect(localizeDiagnosis(axe, "en")).toBe(axe);
    const axeWithPageText = 'Fix all of the following:\n  Element has a value "메뉴"';
    expect(localizeDiagnosis(axeWithPageText, "en")).toBe(axeWithPageText);
    expect(localizeDiagnosis("", "en")).toBe("");
  });
});

/** 모든 위반 분기를 부르는 신호 */
const allSignals: PageCheckSignals = {
  inlineClickNonInteractive: [{ selector: "div.x", html: "<div onclick>" }],
  focusSampled: 1,
  focusNoOutline: 1,
  focusExamples: [],
  hasMedia: true,
  altSampled: 1,
  altFilename: [{ selector: "img", html: "<img>", alt: "photo.png" }],
  altGeneric: [],
  autoplay: [{ selector: "video", html: "<video autoplay>" }],
  genericLinks: 0,
  smallTargets: [],
  targetSampled: 0,
  hasNav: false,
  skipLinkPresent: false,
  videoNoTrack: 0,
  blankNoNotice: 0,
};

function sig(over: Partial<PageSignature>): PageSignature {
  return { url: "https://e.x/", title: "Same", navLinks: ["/a", "/b", "/c"], hasSearch: false, hasSitemap: false, hasMedia: false, ...over } as PageSignature;
}

describe("검사 코드가 낸 진단문은 모두 틀을 거친다", () => {
  const summaries: string[] = [];
  for (const f of customFindingsFromSignals(allSignals).violations) for (const n of f.nodes) summaries.push(n.failureSummary);
  const html = '<!doctype html><html><head><title>t</title></head><body><div a="1" a="2"></div><b><i>x</b></i><span/>' +
    '<p id="d">1</p><p id="d">2</p><section></body></html><';
  for (const f of checkHtmlValidity(html).violations) for (const n of f.nodes) summaries.push(n.failureSummary);
  const site = computeSiteChecks([
    sig({ url: "https://e.x/1", navLinks: ["/a", "/b", "/c"] }),
    sig({ url: "https://e.x/2", navLinks: ["/c", "/b", "/a"] }),
  ]);
  for (const s of site) for (const n of s.nodes) summaries.push(n.failureSummary);

  it("여러 분기에서 진단문이 나왔다", () => {
    expect(summaries.length).toBeGreaterThanOrEqual(7);
  });
  it.each(summaries)("틀에 맞는다: %s", (text) => {
    expect(matchDiagnosis(text)).not.toBeNull();
  });
});

/** core 소스에서 failureSummary에 문자열을 바로 쓰는 곳 — diagnose()를 거쳐야 영어로 바뀐다 */
function listTs(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listTs(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("틀 밖 한국어 진단문 검출", () => {
  const srcDir = join(__dirname, "..", "src");
  const files = listTs(srcDir).filter((p) => !p.endsWith(join("catalog", "diagnostics.ts")));
  it("failureSummary에 한글 문자열을 직접 쓰지 않는다", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (/^\s*(\/\/|\*)/.test(line)) return;
        // failureSummary: "…" / `…` / '…' 또는 node(html, "…") 처럼 진단문 자리에 한글 문자열
        if (/failureSummary\s*:\s*[`"']/.test(line) && HANGUL.test(line)) offenders.push(`${file}:${i + 1}`);
        if (/\bnode\([^)]*,\s*[`"'][^`"']*[ㄱ-ㆎ가-힣]/.test(line)) offenders.push(`${file}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
