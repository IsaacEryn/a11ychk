/**
 * 언어 시험용 공용 값 — 한국어 페이지에서 나온 검사 결과와, 영어 출력에서 걸러 낼 페이지 유래 값.
 *
 * 영어 출력에는 한글이 한 글자도 없어야 한다. 단 페이지에서 온 값은 우리가 번역할 수 없으므로
 * 아래 두 가지에 한해서만 한글 검사에서 뺀다. 흔한 낱말을 아무 데서나 지우지 않는다.
 * 1) 구조화 값(structuredContent)의 페이지 유래 필드 — PAGE_FIELDS의 키(html·selector·pageUrl·url)는 통째로 건너뛴다.
 * 2) 문장(text·요약문) 안에서는 페이지 유래 값이 놓이는 모양 그대로만 지운다.
 *    - 페이지 주소: PAGE_URLS(전체 일치)
 *    - 선택자: 백틱으로 감싼 PAGE_SELECTORS (예: `div.버튼`)
 *    - 진단문에 따옴표로 인용된 페이지 값: QUOTED_ARGS (따옴표 포함, 예: "로고.png", "메뉴", "같은 제목")
 */
import { diagnose, type Finding, type PageScanResult, type PageSignature } from "@a11ychk/core";

export const HANGUL = /[ㄱ-ㆎ가-힣]/;

/** 구조화 값에서 통째로 건너뛰는 페이지 유래 필드 */
export const PAGE_FIELDS = new Set(["html", "selector", "pageUrl", "url"]);

/** 문장 안에서 지우는 페이지 주소 */
export const PAGE_URLS = ["https://example.com/홈", "https://example.com/소개", "https://example.com/없는페이지"];

/** 문장 안에서 백틱에 싸인 채 나오는 선택자 */
export const PAGE_SELECTORS = ["div.버튼", "img.로고", "#메뉴"];

/** 진단문이 따옴표로 인용하는 페이지 값(따옴표 포함) — 파일명 alt, 중복 id, 페이지 제목 */
export const QUOTED_ARGS = ['"로고.png"', '"메뉴"', '"같은 제목"'];

/** 문장에서 페이지 유래 값을 위 모양 그대로만 지운다 */
export function masked(text: string): string {
  const values = [...PAGE_URLS, ...PAGE_SELECTORS.map((v) => `\`${v}\``), ...QUOTED_ARGS];
  return values.sort((a, b) => b.length - a.length).reduce((s, v) => s.split(v).join(""), text);
}

/**
 * 값 안의 한글 조각을 돌려준다. 객체는 필드별로 훑으며 PAGE_FIELDS 키는 건너뛰고, 문자열은 masked()를 거친다.
 * 실패 메시지에서 어디가 샜는지 보이게 조각을 돌려준다.
 */
export function hangulLeaks(value: unknown): string[] {
  if (typeof value === "string") return masked(value).match(/[ㄱ-ㆎ가-힣]+/g) ?? [];
  if (Array.isArray(value)) return value.flatMap(hangulLeaks);
  if (value && typeof value === "object") {
    return Object.entries(value)
      .filter(([key]) => !PAGE_FIELDS.has(key))
      .flatMap(([, v]) => hangulLeaks(v));
  }
  return [];
}

const finding = (ruleId: string, impact: Finding["impact"], tags: string[], nodes: Finding["nodes"]): Finding => ({
  ruleId,
  impact,
  tags,
  helpUrl: "https://example.test/help",
  nodes,
});

const AXE_SUMMARY = "Fix any of the following:\n  Element does not have an alt attribute";

function page(url: string, violations: Finding[]): PageScanResult {
  return { url, violations, passes: ["html-has-lang", "document-title"], incomplete: [], scannedAt: "2026-12-16T00:00:00.000Z" };
}

/** 한국어 페이지 두 쪽 — 자체 규칙은 한국어 진단문(diagnose)이 저장된 채로 들어온다 */
export const KOREAN_PAGES: PageScanResult[] = [
  page("https://example.com/홈", [
    finding("image-alt", "critical", ["wcag2a", "wcag111"], [
      { selector: "img.로고", html: '<img src="사진.png">', failureSummary: AXE_SUMMARY },
    ]),
    finding("a11ychk:keyboard-clickable", "serious", [], [
      { selector: "div.버튼", html: '<div onclick="저장()">저장</div>', failureSummary: diagnose("keyboardClickable") },
    ]),
    finding("a11ychk:alt-quality", "serious", [], [
      { selector: "img.로고", html: '<img src="로고.png" alt="로고.png">', failureSummary: diagnose("altFilename", { alt: "로고.png" }) },
    ]),
    finding("a11ychk:duplicate-id", "moderate", [], [
      { selector: "#메뉴", html: '<p id="메뉴">메뉴</p>', failureSummary: diagnose("duplicateId", { id: "메뉴", count: 2 }) },
    ]),
    // 모범 사례 권고(준수율 제외)로 갈라지는 규칙
    finding("region", "moderate", ["best-practice"], [
      { selector: "div.버튼", html: '<div onclick="저장()">저장</div>', failureSummary: AXE_SUMMARY },
    ]),
  ]),
  page("https://example.com/소개", []),
];

const signature = (url: string): PageSignature => ({
  url,
  title: "같은 제목",
  navLinks: [],
  hasSearch: false,
  hasSitemap: false,
  hasMedia: false,
});

/** 제목이 같은 두 쪽 — 사이트 수준 검사(제목 유일성)가 한국어 진단문으로 실패한다 */
export const KOREAN_SIGNATURES: PageSignature[] = [signature("https://example.com/홈"), signature("https://example.com/소개")];

export const FAILED_URLS = [{ url: "https://example.com/없는페이지", reason: "page.goto: net::ERR_CONNECTION_REFUSED" }];
