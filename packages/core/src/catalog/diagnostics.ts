/**
 * 자체 규칙 진단문(failureSummary) 문장 틀 — 한국어로 만들고, 출력할 때 언어에 맞게 바꾼다.
 *
 * 왜 이렇게 하나: 웹은 검사 때 만든 진단문을 scan_findings.failure_summary(text)에 그대로
 * 저장하고, 같은 검사를 한국어·영어 사용자가 함께 본다. 그래서 진단문은 지금처럼 한국어로
 * 저장하고(옛 검사·크롬 확장이 올린 결과와 같은 모양), 영어로 보여 줄 때 이 표의 한국어 틀에서
 * 만든 정규식으로 인자를 되찾아 영어 틀에 채운다. 마이그레이션이 필요 없고 옛 검사도 영어로 보인다.
 *
 * 지킬 것:
 * - 자체 규칙 진단문은 반드시 diagnose()로 만든다. 문자열을 직접 쓰면 영어 경로에서 역파싱이
 *   안 된다(core 시험이 failureSummary 직접 문자열을 잡는다).
 * - 한국어 틀을 고치면 이미 저장된 옛 문장이 역파싱되지 않는다. 고칠 때는 옛 틀을
 *   LEGACY_KO에 남긴다.
 * - 영어로 바꾸지 못한 한국어 문장은 영어 경로에서 FALLBACK_EN으로 바꾼다(한글을 내보내지 않는다).
 *
 * 순수 데이터·순수 함수 — 클라이언트 안전 엔트리(@a11ychk/core/catalog)에서 내보낸다.
 */

export interface DiagnosisTemplate {
  ko: string;
  en: string;
}

/** 진단문 문장 틀. {이름}은 인자 자리다. 키는 저장되지 않는 내부 이름이라 바꿔도 된다. */
export const DIAGNOSES = {
  // ── 페이지 검사 (scanner/pageChecks.ts) ──
  keyboardClickable: {
    ko: "클릭 이벤트가 있으나 키보드 초점을 받지 못하는 요소입니다. tabindex와 role, 키보드 이벤트를 추가하거나 button/a로 변경하세요.",
    en: "This element has a click handler but cannot receive keyboard focus. Change it to a <button> or <a> element, or add tabindex, a role, and keyboard event handlers.",
  },
  altFilename: {
    ko: '대체 텍스트가 파일명("{alt}")입니다. 이미지의 의미를 설명하는 텍스트로 바꾸세요.',
    en: 'The alt text is a file name ("{alt}"). Replace it with text that conveys what the image means.',
  },
  autoplay: {
    ko: "음소거 없이 자동 재생되는 미디어입니다. autoplay를 제거하거나 muted를 추가하고, 정지 수단을 제공하세요.",
    en: "This media plays automatically with sound. Remove autoplay or add muted, and provide a way to stop it.",
  },
  // ── 리플로우 (scanner/customChecks.ts) ──
  reflow: {
    ko: "320px 폭(400% 확대 상당)에서 가로 스크롤이 발생합니다(약 {px}px 초과). 데이터 표·지도 등 2차원 콘텐츠가 아니라면 반응형으로 개선하세요.",
    en: "Horizontal scrolling appears at a width of 320px (equivalent to 400% zoom), overflowing by about {px}px. Unless this is two-dimensional content such as a data table or map, make the layout responsive.",
  },
  // ── 마크업 유효성 (scanner/htmlValidity.ts) ──
  markupDuplicateAttribute: {
    ko: "같은 속성이 한 요소에 두 번 이상 선언되었습니다. 브라우저는 첫 값만 사용하므로 나머지는 무시됩니다.",
    en: "The same attribute is declared more than once on one element. Browsers use only the first value and ignore the rest.",
  },
  markupEofBeforeTagName: {
    ko: "태그가 완성되지 않은 채 문서가 끝났습니다.",
    en: "The document ends before the tag is complete.",
  },
  markupEofInTag: {
    ko: "태그 중간에 문서가 끝났습니다. 잘린 출력이 아닌지 확인하세요.",
    en: "The document ends in the middle of a tag. Check whether the output was truncated.",
  },
  markupMissingEndTagName: {
    ko: "이름 없는 닫는 태그(</>)입니다. 닫으려는 요소 이름을 지정하세요.",
    en: "This is an end tag without a name (</>). Specify the name of the element you want to close.",
  },
  markupSelfClosingNonVoid: {
    ko: "빈 요소가 아닌 태그에 자기 닫음(/>)을 썼습니다. HTML에서는 무시되어 요소가 닫히지 않으므로 명시적 닫는 태그를 사용하세요.",
    en: "A self-closing slash (/>) is used on a non-void element. HTML ignores it, so the element stays open. Use an explicit end tag.",
  },
  markupOther: {
    ko: "마크업 구조 오류({code})가 있습니다.",
    en: "There is a markup structure error ({code}).",
  },
  markupUnclosed: {
    ko: "<{tag}> 요소의 닫는 태그가 없습니다. 닫는 태그를 누락했거나 태그 중첩 순서가 잘못되어 조기에 닫힌 것입니다.",
    en: "The <{tag}> element has no end tag. Either the end tag is missing or the element was closed early because tags are nested in the wrong order.",
  },
  duplicateId: {
    ko: 'id "{id}"가 문서에서 {count}회 사용되었습니다. id는 문서 안에서 고유해야 합니다.',
    en: 'The id "{id}" is used {count} times in the document. Each id must be unique within the document.',
  },
  // ── 점검자가 위치 없이 위반으로 확정한 규칙 (웹 api/extension/scan) ──
  reviewerConfirmed: {
    ko: "점검자가 확인 필요 항목을 위반으로 확정했습니다. 요소 위치는 기록되지 않았습니다.",
    en: "A reviewer confirmed this needs-review item as a violation. The element's location was not recorded.",
  },
  // ── 사이트 수준 검사 (report/siteChecks.ts) ──
  pageTitleSame: {
    ko: '표본 {count}개 페이지의 제목이 모두 "{title}"로 동일합니다.',
    en: 'All {count} sampled pages have the same title, "{title}".',
  },
  navOrderDiffers: {
    ko: "페이지마다 주 내비게이션의 링크 순서가 다릅니다. 의도된 것인지 직접 확인하세요.",
    en: "The order of links in the main navigation differs from page to page. Check manually whether this is intended.",
  },
  multipleWaysMissing: {
    ko: "내비게이션 외에 검색 기능이나 사이트맵을 찾지 못했습니다. 페이지를 찾는 방법을 2가지 이상 제공하세요.",
    en: "No search function or site map was found besides the navigation. Provide at least two ways to find pages.",
  },
} as const satisfies Record<string, DiagnosisTemplate>;

export type DiagnosisId = keyof typeof DIAGNOSES;

/**
 * 예전에 쓰다 바뀐 한국어 틀 — 이미 저장된 옛 문장을 영어로 바꾸기 위해 남긴다.
 * 지금은 비어 있다. DIAGNOSES의 ko를 고치면 바꾸기 전 틀을 여기에 { ko, en }으로 옮긴다.
 */
export const LEGACY_DIAGNOSES: readonly DiagnosisTemplate[] = [];

/** 영어 경로에서 틀에 맞지 않는 한국어 진단문을 대신할 문장 */
export const DIAGNOSIS_FALLBACK_EN = "See the remediation guide for this rule for details.";

/**
 * 서버 검사(scanner/runAxe.ts)와 한국어 화면의 크롬 확장은 axe를 공식 한국어 로케일(axe-core/locales/ko.json)로
 * 돌려 그 진단문을 저장한다. 영어로 되돌릴 틀이 없으므로 영어 경로에서는 까닭을 밝힌 대체 문장을 쓴다.
 */
export const DIAGNOSIS_FALLBACK_AXE_KO_EN =
  "The detailed diagnosis from axe-core was recorded in Korean only. See the remediation guide for this rule.";

const HANGUL = /[ㄱ-ㆎ가-힣]/;

function fill(template: string, args: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in args ? String(args[key]) : whole));
}

/** 자체 규칙 진단문을 만든다 — 저장·전송되는 기준 문장은 한국어다. */
export function diagnose(id: DiagnosisId, args: Record<string, string | number> = {}): string {
  return fill(DIAGNOSES[id].ko, args);
}

interface Compiled {
  re: RegExp;
  names: string[];
  en: string;
}

function compile(t: DiagnosisTemplate): Compiled {
  const names: string[] = [];
  const src = t.ko
    .split(/(\{\w+\})/)
    .map((part) => {
      const m = /^\{(\w+)\}$/.exec(part);
      if (m) {
        names.push(m[1]!);
        // 숫자 인자는 숫자만, 나머지는 최소 일치 — 페이지 제목처럼 인자에 틀 조각이 들어와도
        // 앞 인자가 넘치게 잡히지 않게 한다
        return NUMERIC_ARGS.has(m[1]!) ? "(\\d+)" : "([\\s\\S]*?)";
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
  return { re: new RegExp(`^${src}$`), names, en: t.en };
}

/** 늘 숫자로 채우는 인자 이름 */
const NUMERIC_ARGS = new Set(["count", "px"]);

let compiled: Compiled[] | null = null;
function compiledTemplates(): Compiled[] {
  if (!compiled) compiled = [...Object.values(DIAGNOSES), ...LEGACY_DIAGNOSES].map(compile);
  return compiled;
}

/** 한국어 진단문을 틀에 맞춰 영어로 바꾼다. 맞는 틀이 없으면 null. */
export function matchDiagnosis(text: string): string | null {
  for (const c of compiledTemplates()) {
    const m = c.re.exec(text);
    if (!m) continue;
    const args: Record<string, string> = {};
    c.names.forEach((name, i) => (args[name] = m[i + 1] ?? ""));
    return fill(c.en, args);
  }
  return null;
}

/**
 * 진단문을 보여 줄 언어로 바꾼다.
 * - ko(그 밖의 로케일 포함): 그대로.
 * - en: 한글이 없으면(axe 진단문은 영어) 그대로. 한글이 있으면 틀로 바꾸고, 맞는 틀이 없으면
 *   DIAGNOSIS_FALLBACK_EN. 인자(파일명·id·페이지 제목)는 페이지에서 온 값이라 한글이 남을 수 있다.
 */
export function localizeDiagnosis(text: string, locale: string): string {
  if (locale !== "en" || !text || !HANGUL.test(text)) return text;
  // axe 진단문은 영어 문장 안에 페이지의 값(속성값·텍스트)을 인용할 수 있다 — 우리 문장이 아니다
  if (AXE_SUMMARY.test(text)) return text;
  if (AXE_SUMMARY_KO.test(text)) return DIAGNOSIS_FALLBACK_AXE_KO_EN;
  return matchDiagnosis(text) ?? DIAGNOSIS_FALLBACK_EN;
}

/** axe-core failureSummary 머리 ("Fix any of the following:" / "Fix all of the following:") */
const AXE_SUMMARY = /^Fix (?:any|all) of the following:/;
/** 같은 머리의 axe 공식 한국어 로케일 문장 (axe-core/locales/ko.json failureSummaries) */
const AXE_SUMMARY_KO = /^다음 (?:중 하나를|사항을 모두) 해결하세요:/;

// ───────────────────────── 엔진 오류 문장 ─────────────────────────

/**
 * core가 던지는 오류 문장 틀 — 검사하지 못한 페이지의 사유(scanUrls failedUrls[].reason)와
 * 표본 수집 오류로 MCP·score·Action 출력에 그대로 실린다. 진단문과 같은 방식이다: 던지는 문장은
 * 한국어 그대로 두고(웹은 오류를 분류해 i18n으로 보여 주고, 한국어 출력은 바뀌면 안 된다), 영어
 * 경로에서 localizeCoreMessage가 같은 틀로 영어 문장을 만든다.
 *
 * core에서 한국어 오류를 새로 던질 때는 여기 틀을 더하고 coreMessage()로 만든다. 직접 쓰면 core 시험이
 * 잡는다(웹 전용 경로인 security/urlGuard.ts·access/checkAccess.ts는 웹이 코드로 번역하므로 예외).
 */
export const CORE_MESSAGES = {
  axeRunFailed: {
    ko: "검사 엔진(axe-core) 실행 오류로 페이지를 검사하지 못했습니다: {reason}",
    en: "The page could not be scanned because the scan engine (axe-core) failed to run: {reason}",
  },
  emptyDocument: {
    ko: "빈 문서 — 페이지가 로드되지 않았습니다(리다이렉트 미해결·로드 실패·차단 등): {url}",
    en: "Empty document — the page did not load (unresolved redirect, load failure, blocked request, etc.): {url}",
  },
  httpError: {
    ko: "페이지가 오류 응답(HTTP {status})을 돌려줘 검사하지 않았습니다.",
    en: "The page returned an error response (HTTP {status}), so it was not scanned.",
  },
  invalidUrl: { ko: "올바르지 않은 URL: {url}", en: "Invalid URL: {url}" },
  robotsDisallowed: {
    ko: "해당 페이지는 robots.txt에서 크롤링을 허용하지 않습니다.",
    en: "robots.txt does not allow crawling this page.",
  },
  tooManyRedirects: { ko: "리다이렉트가 {count}번을 넘었습니다: {url}", en: "More than {count} redirects: {url}" },
  redirectBadScheme: {
    ko: "http(s)가 아닌 주소로 리다이렉트합니다: {scheme}",
    en: "Redirects to a non-http(s) address: {scheme}",
  },
  redirectUnparsable: {
    ko: "다시 해석되지 않는 주소로 리다이렉트합니다: {url}",
    en: "Redirects to an address that cannot be parsed again: {url}",
  },
} as const satisfies Record<string, DiagnosisTemplate>;

export type CoreMessageId = keyof typeof CORE_MESSAGES;

/** 영어 경로에서 틀을 모르는 한국어 오류 문장을 대신할 문장 */
export const CORE_MESSAGE_FALLBACK_EN = "The underlying error message is available only in Korean.";

/** core 오류 문장을 만든다 — 던지는 문장은 한국어다 */
export function coreMessage(id: CoreMessageId, args: Record<string, string | number> = {}): string {
  return fill(CORE_MESSAGES[id].ko, args);
}

let compiledCore: Compiled[] | null = null;

/**
 * 따옴표로 감싼 값, 주소(scheme://…), 경로(빗금이 든 토큰)를 지운 문장 — 영어 오류(Playwright·Node)가
 * 사용자의 한글 경로·주소를 인용한 것과 한국어 문장 자체를 가르려고 쓴다.
 */
function withoutQuotedValues(message: string): string {
  return message
    .replace(/"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”/g, " ")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, " ")
    .replace(/\S*[\\/]\S*/g, " ");
}

/**
 * 오류 문장을 보여 줄 언어로. ko는 그대로. en은 한글이 없거나 한글이 인용된 경로·주소에만 있으면
 * 그대로(Playwright·Node의 영어 오류), CORE_MESSAGES 틀에 맞으면 영어 틀로, 그 밖의 한국어 문장은
 * CORE_MESSAGE_FALLBACK_EN으로 — 영어 경로에 한글을 내보내지 않는다.
 */
export function localizeCoreMessage(message: string, locale: string): string {
  if (locale !== "en" || !message || !HANGUL.test(message)) return message;
  if (!compiledCore) compiledCore = Object.values(CORE_MESSAGES).map(compile);
  for (const c of compiledCore) {
    const m = c.re.exec(message);
    if (!m) continue;
    const args: Record<string, string> = {};
    c.names.forEach((name, i) => (args[name] = m[i + 1] ?? ""));
    return fill(c.en, args);
  }
  if (!/^\s*[\u3131-\u318E\uAC00-\uD7A3]/.test(message) && !HANGUL.test(withoutQuotedValues(message))) return message;
  return CORE_MESSAGE_FALLBACK_EN;
}
