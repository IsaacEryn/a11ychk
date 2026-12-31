/**
 * 진단문 문장 틀 — 한국어 출력 고정, 영어 왕복, 틀 밖 진단문 검출.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DIAGNOSES,
  CORE_MESSAGES,
  CORE_MESSAGE_FALLBACK_EN,
  DIAGNOSIS_FALLBACK_AXE_KO_EN,
  DIAGNOSIS_FALLBACK_EN,
  diagnose,
  localizeDiagnosis,
  matchDiagnosis,
  coreMessage,
  localizeCoreMessage,
  type CoreMessageId,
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
  ["reviewerConfirmed", {}, "점검자가 확인 필요 항목을 위반으로 확정했습니다. 요소 위치는 기록되지 않았습니다."],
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

/** 주석을 지운 소스 — 블록 주석, 줄 주석(주소의 // 는 남긴다) */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => (/^\s*\/\//.test(l) ? "" : l.replace(/(?<![:"'`\\])\/\/.*$/, "")))
    .join("\n");
}

/** 소스 위치(줄 번호) */
function lineOf(src: string, index: number): number {
  return src.slice(0, index).split("\n").length;
}

describe("틀 밖 한국어 진단문 검출", () => {
  const srcDir = join(__dirname, "..", "src");
  const files = listTs(srcDir).filter((p) => !p.endsWith(join("catalog", "diagnostics.ts")));

  it("failureSummary·node()에 한글 문자열을 직접 쓰지 않는다 (여러 줄에 걸친 것 포함)", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const src = stripComments(readFileSync(file, "utf8"));
      for (const m of src.matchAll(/failureSummary\s*:\s*([`"'])((?:(?!\1)[\s\S])*)\1/g)) {
        if (HANGUL.test(m[2]!)) offenders.push(`${file}:${lineOf(src, m.index!)}`);
      }
      for (const m of src.matchAll(/\bnode\([^,()]*,\s*([`"'])((?:(?!\1)[\s\S])*)\1/g)) {
        if (HANGUL.test(m[2]!)) offenders.push(`${file}:${lineOf(src, m.index!)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  // 진단문을 만드는 파일에는 한글 문자열이 아예 없어야 한다 — 변수에 담아 넘기는 식으로 틀을 비켜 가는 것도
  // 잡으려고. 예외는 페이지에 주입하는 검사 스크립트의 감지 낱말 정규식(var X = /건너뛰|…/)뿐이다.
  const PRODUCERS = ["scanner/pageChecks.ts", "scanner/customChecks.ts", "scanner/htmlValidity.ts", "report/siteChecks.ts"];
  it.each(PRODUCERS)("%s: 감지 낱말 정규식 밖에 한글이 없다", (rel) => {
    const src = stripComments(readFileSync(join(srcDir, rel), "utf8"));
    const offenders = src
      .split("\n")
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => HANGUL.test(line) && !/^\s*var [A-Z_]+\s*=\s*\//.test(line))
      .map(({ line, n }) => `${rel}:${n} ${line.trim().slice(0, 80)}`);
    expect(offenders).toEqual([]);
  });
});

/** core가 한국어 오류를 coreMessage() 틀 밖에서 던지면 영어 경로에서 사유를 옮길 수 없다 */
describe("틀 밖 한국어 오류 검출", () => {
  const srcDir = join(__dirname, "..", "src");
  // 웹 전용 경로 — 웹이 오류 코드로 i18n을 고른다(UrlGuardError.code, 접근 검사)
  const WEB_ONLY = [join("security", "urlGuard.ts"), join("access", "checkAccess.ts"), join("catalog", "diagnostics.ts")];
  const files = listTs(srcDir).filter((p) => !WEB_ONLY.some((w) => p.endsWith(w)));
  it("Error·super()에 한글 문자열을 직접 쓰지 않는다", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const src = stripComments(readFileSync(file, "utf8"));
      for (const m of src.matchAll(/(?:new\s+\w*Error|\bsuper)\(\s*([`"'])((?:(?!\1)[\s\S])*)\1/g)) {
        if (HANGUL.test(m[2]!)) offenders.push(`${file}:${lineOf(src, m.index!)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

/** 바꾸기 전(origin/main d5c959d) core가 던지던 오류 문장 */
const CORE_BEFORE: [CoreMessageId, Record<string, string | number>, string][] = [
  ["axeRunFailed", { reason: "Execution context was destroyed" }, "검사 엔진(axe-core) 실행 오류로 페이지를 검사하지 못했습니다: Execution context was destroyed"],
  ["emptyDocument", { url: "https://e.x/" }, "빈 문서 — 페이지가 로드되지 않았습니다(리다이렉트 미해결·로드 실패·차단 등): https://e.x/"],
  ["invalidUrl", { url: "nope" }, "올바르지 않은 URL: nope"],
  ["robotsDisallowed", {}, "해당 페이지는 robots.txt에서 크롤링을 허용하지 않습니다."],
  ["tooManyRedirects", { count: 10, url: "https://e.x/a" }, "리다이렉트가 10번을 넘었습니다: https://e.x/a"],
  ["redirectBadScheme", { scheme: "ftp:" }, "http(s)가 아닌 주소로 리다이렉트합니다: ftp:"],
  ["redirectUnparsable", { url: "http://[" }, "다시 해석되지 않는 주소로 리다이렉트합니다: http://["],
  ["httpError", { status: 503 }, "페이지가 오류 응답(HTTP 503)을 돌려줘 검사하지 않았습니다."],
];

describe("core 오류 문장 틀", () => {
  it("한국어는 바꾸기 전과 같고 모든 틀을 다룬다", () => {
    expect(CORE_BEFORE.map(([id]) => id).sort()).toEqual(Object.keys(CORE_MESSAGES).sort());
    for (const [id, args, ko] of CORE_BEFORE) {
      expect(coreMessage(id, args)).toBe(ko);
      expect(localizeCoreMessage(ko, "ko")).toBe(ko);
    }
  });
  it("영어로 왕복하고 한글이 없다", () => {
    for (const [id, args, ko] of CORE_BEFORE) {
      const en = localizeCoreMessage(ko, "en");
      const expected = CORE_MESSAGES[id].en.replace(/\{(\w+)\}/g, (_, k: string) => String(args[k]));
      expect(en, id).toBe(expected);
      expect(HANGUL.test(en), id).toBe(false);
    }
  });
  it("검사 실패 사유가 잘려도(첫 줄·200자) 영어로 바뀐다", () => {
    const long = coreMessage("axeRunFailed", { reason: "x".repeat(400) }).slice(0, 200);
    expect(HANGUL.test(localizeCoreMessage(long, "en"))).toBe(false);
  });
  it("한글 경로를 인용한 영어 오류는 그대로, 모르는 한국어 문장은 대체 문장으로", () => {
    const pw = "page.goto: net::ERR_FILE_NOT_FOUND at file:///Users/홍길동/site/index.html";
    expect(localizeCoreMessage(pw, "en")).toBe(pw);
    expect(localizeCoreMessage("알 수 없는 오류", "en")).toBe(CORE_MESSAGE_FALLBACK_EN);
    expect(localizeCoreMessage("Timeout 30000ms exceeded", "en")).toBe("Timeout 30000ms exceeded");
  });
});
