/**
 * axe 공식 한국어 로케일(axe-core/locales/ko.json)에 빠진 문장을 채운다.
 *
 * 공식 번역은 새 검사와 문장을 따라오지 못한다. axe는 로케일을 합칠 때 fail 묶음을 통째로 바꾸므로, 번역에
 * 없는 실패 문장은 영어로도 남지 않고 엉뚱한 기본 문장으로 바뀐다. 나머지 빈칸은 영어가 그대로 나온다.
 * 서버 검사(runAxe.ts)와 크롬 확장이 같은 로케일을 쓴다. axe를 올려 새 문장이 생기면
 * tests/axeKoLocale.test.ts가 빠진 것을 알린다.
 */
type Messages = string | Record<string, string>;
interface CheckLocale {
  pass?: Messages;
  fail?: Messages;
  incomplete?: Messages;
}
interface AxeLocale {
  checks?: Record<string, CheckLocale>;
  [key: string]: unknown;
}

const TARGET_SIZE = "${data.width}px × ${data.height}px, 최소 ${data.minSize}px × ${data.minSize}px 필요";
const TARGET_GAP = "안전하게 누를 수 있는 지름이 ${data.closestOffset}px로, 최소 ${data.minOffset}px보다 작습니다.";
const spacing = (property: string): CheckLocale => ({
  fail: {
    default: `style 어트리뷰트의 ${property}에는 !important를 쓰지 않거나 \${data.minValue}em 이상으로 지정해야 합니다(현재 \${data.value}em).`,
    omitted: `style 어트리뷰트의 ${property}에는 !important를 쓰지 않거나 \${data.minValue}em 이상으로 지정해야 합니다(현재 \${data.value}em). 관련 노드로 적은 것 말고도 영향을 받는 텍스트 엘리먼트가 더 있습니다.`,
  },
  incomplete: `style 어트리뷰트의 ${property}가 최솟값을 만족하는지 확인할 수 없습니다.`,
});

export const AXE_KO_SUPPLEMENT: Record<string, CheckLocale> = {
  "aria-allowed-attr": {
    fail: { caseSensitive: "다음 ARIA 어트리뷰트는 대소문자를 구분하므로 값을 소문자로 써야 합니다: ${data.values}" },
    incomplete: {
      default: "이 엘리먼트에서 ARIA 어트리뷰트가 무시되어도 문제가 없는지 확인하세요: ${data.values}",
      caseSensitive: "다음 ARIA 어트리뷰트는 값의 대소문자를 구분하므로 보조 기술이 제대로 처리하지 못할 수 있습니다: ${data.values}",
    },
  },
  "aria-allowed-attr-elm": {
    fail: {
      singular: "${data.nodeName} 엘리먼트에는 이 ARIA 어트리뷰트를 쓸 수 없습니다: ${data.values}",
      plural: "${data.nodeName} 엘리먼트에는 이 ARIA 어트리뷰트들을 쓸 수 없습니다: ${data.values}",
    },
  },
  "aria-busy": { fail: '로딩 표시를 보여 주는 동안 엘리먼트가 aria-busy="true"를 사용합니다.' },
  "aria-conditional-attr": {
    fail: {
      checkbox: 'aria-checked를 지우거나 실제 체크박스 상태에 맞게 "${data.checkState}"로 지정하세요.',
      radio: 'aria-checked를 지우거나 실제 라디오 버튼 상태에 맞게 "${data.checkState}"로 지정하세요.',
      rowSingular: "이 어트리뷰트는 treegrid의 행에서만 지원되고 ${data.ownerRole}에서는 지원되지 않습니다: ${data.invalidAttrs}",
      rowPlural: "이 어트리뷰트들은 treegrid의 행에서만 지원되고 ${data.ownerRole}에서는 지원되지 않습니다: ${data.invalidAttrs}",
    },
  },
  "aria-errormessage": {
    fail: { unsupported: "aria-errormessage에 id를 여러 개 쓰는 방식은 보조 기술에서 널리 지원되지 않습니다." },
  },
  "aria-no-deprecated-attr": {
    incomplete: {
      singular: "폐기된 어트리뷰트이므로 쓰지 않아야 합니다: ${data.values}",
      plural: "폐기된 어트리뷰트들이므로 쓰지 않아야 합니다: ${data.values}",
    },
  },
  "aria-prohibited-attr": {
    incomplete: {
      visibleLabelSingular:
        "${data.prohibited} 어트리뷰트는 제대로 지원되지 않지만, aria-labelledby가 가리키는 엘리먼트가 화면에 보입니다. 레이블이 없어도 되는지 확인하세요.",
      visibleLabelPlural:
        "${data.prohibited} 어트리뷰트들은 제대로 지원되지 않지만, aria-labelledby가 가리키는 엘리먼트가 화면에 보입니다. 레이블이 없어도 되는지 확인하세요.",
      unresolvedLabel:
        "${data.prohibited} 어트리뷰트는 제대로 지원되지 않고, 가리키는 엘리먼트도 없습니다. 레이블이 없어도 되는지 확인하세요.",
    },
  },
  "aria-required-children": {
    fail: {
      unallowed: "허용되지 않는 하위 항목이 있습니다: ${data.values}",
      unallowedPresentational: "프레젠테이션 역할의 하위 항목이 있지만 다음 때문에 무시할 수 없습니다: ${data.values}",
      "aria-busy-fail":
        '허용되지 않는 하위 항목이 있습니다: ${data.values}. aria-busy="true"를 써도 허용되지 않는 역할(role)의 하위 항목은 둘 수 없습니다.',
    },
  },
  "aria-valid-attr-value": {
    incomplete: {
      noIdShadow:
        "ARIA 어트리뷰트가 가리키는 id가 페이지에 없거나 다른 shadow DOM 트리 안에 있습니다: ${data.needsReview}",
      empty: "값이 비어 있어 ARIA 어트리뷰트가 무시됩니다: ${data.needsReview}",
      controlsWithinPopup:
        "aria-haspopup과 함께 쓴 aria-controls가 가리키는 id가 페이지에 있는지 확인할 수 없습니다: ${data.needsReview}",
    },
  },
  "autocomplete-valid": {
    incomplete: "autocomplete 어트리뷰트의 값이 표준에 없습니다. 대신 쓸 수 있는 표준 값이 있는지 확인하세요.",
  },
  "braille-label-equivalent": {
    fail: "접근 가능한 텍스트가 없는 엘리먼트에 aria-braillelabel이 사용되었습니다.",
    incomplete: "접근 가능한 텍스트를 계산할 수 없습니다.",
  },
  "braille-roledescription-equivalent": {
    fail: {
      noRoleDescription: "aria-roledescription이 없는 엘리먼트에 aria-brailleroledescription이 사용되었습니다.",
      emptyRoleDescription: "aria-roledescription이 비어 있는 엘리먼트에 aria-brailleroledescription이 사용되었습니다.",
    },
  },
  "color-contrast": {
    incomplete: {
      complexTextShadows: "텍스트 그림자가 복잡해 엘리먼트의 명도 대비를 확인할 수 없습니다.",
      emptyValue: "엘리먼트에 값이 없습니다. 값을 입력한 상태에서 명도 대비를 확인하세요.",
      colorParse: "색상 문자열 ${data.colorParse}을(를) 해석할 수 없습니다.",
    },
  },
  "color-contrast-enhanced": {
    incomplete: {
      emptyValue: "엘리먼트에 값이 없습니다. 값을 입력한 상태에서 명도 대비를 확인하세요.",
      colorParse: "색상 문자열 ${data.colorParse}을(를) 해석할 수 없습니다.",
    },
  },
  "error-occurred": { incomplete: "axe 실행 중 오류가 났습니다. 이 유형의 문제는 직접 확인하세요." },
  "focusable-content": {
    incomplete: "tabindex가 음수인 엘리먼트가 키보드 초점을 받아 영역을 스크롤할 수 있는지 확인하세요.",
  },
  "focusable-disabled": { incomplete: "초점을 받은 엘리먼트가 초점을 곧바로 다른 곳으로 옮기는지 확인하세요." },
  "focusable-not-tabbable": { incomplete: "초점을 받은 엘리먼트가 초점을 곧바로 다른 곳으로 옮기는지 확인하세요." },
  "important-letter-spacing": spacing("letter-spacing"),
  "important-line-height": spacing("line-height"),
  "important-word-spacing": spacing("word-spacing"),
  "label-content-name-mismatch": {
    incomplete: {
      default: "눈에 보이는 텍스트가 접근 가능한 이름에 포함되는지 자동으로 확정할 수 없습니다. 두 텍스트를 비교하세요.",
      valueText: "엘리먼트 안의 텍스트가 레이블이 아니라 값일 수 있습니다.",
    },
  },
  "link-in-text-block-style": {
    fail: "링크를 주변 텍스트와 구별할 스타일(밑줄 등)이 없습니다.",
    incomplete: {
      default: "링크를 가까운 텍스트와 구별할 스타일이 필요한지 확인하세요.",
      pseudoContent: "링크의 가상 엘리먼트 스타일만으로 주변 텍스트와 충분히 구별되는지 확인하세요.",
    },
  },
  listitem: { incomplete: '목록 항목의 상위 엘리먼트가 <ul>, <ol> 또는 role="list"인지 확인할 수 없습니다.' },
  "meta-refresh-no-exceptions": { fail: "<meta> 태그가 정해진 시간 뒤에 페이지를 강제로 새로 고칩니다." },
  "only-dlitems": { incomplete: "dl 엘리먼트가 허용된 직속 자식만 가지고 있는지 확인할 수 없습니다." },
  "only-listitems": { incomplete: "목록 엘리먼트가 허용된 직속 자식만 가지고 있는지 확인할 수 없습니다." },
  "presentational-role": {
    fail: {
      iframe:
        '프레젠테이션 역할을 가진 ${data.nodeName} 엘리먼트에 "title" 어트리뷰트를 쓰면 스크린 리더마다 다르게 동작합니다.',
    },
  },
  "same-caption-summary": { incomplete: "<table> 엘리먼트에 caption이 있는지 확인할 수 없습니다." },
  "target-offset": {
    fail: `가장 가까운 대상과의 간격이 부족합니다. ${TARGET_GAP}`,
    incomplete: {
      default: `tabindex가 음수인 엘리먼트와 가장 가까운 대상의 간격이 부족합니다. ${TARGET_GAP} 이 엘리먼트가 누르는 대상인지 확인하세요.`,
      nonTabbableNeighbor: `가장 가까운 대상과의 간격이 부족합니다. ${TARGET_GAP} 옆에 있는 엘리먼트가 누르는 대상인지 확인하세요.`,
      tooManyRects: "겹친 엘리먼트가 너무 많아 대상의 크기를 확인할 수 없습니다.",
    },
  },
  "target-size": {
    fail: {
      default: `대상의 크기가 부족합니다(${TARGET_SIZE}).`,
      partiallyObscured: `대상의 일부가 가려져 크기가 부족합니다(가장 좁은 공간 ${TARGET_SIZE}).`,
    },
    incomplete: {
      default: `tabindex가 음수인 엘리먼트의 크기가 부족합니다(${TARGET_SIZE}). 이 엘리먼트가 누르는 대상인지 확인하세요.`,
      contentOverflow: "콘텐츠가 넘쳐 엘리먼트의 크기를 정확히 확인할 수 없습니다.",
      partiallyObscured: `tabindex가 음수인 엘리먼트의 일부가 가려져 크기가 부족합니다(가장 좁은 공간 ${TARGET_SIZE}). 이 엘리먼트가 누르는 대상인지 확인하세요.`,
      partiallyObscuredNonTabbable: `tabindex가 음수인 옆 엘리먼트에 일부가 가려져 대상의 크기가 부족합니다(가장 좁은 공간 ${TARGET_SIZE}). 옆 엘리먼트가 누르는 대상인지 확인하세요.`,
      tooManyRects: "겹친 엘리먼트가 너무 많아 대상의 크기를 확인할 수 없습니다.",
    },
  },
};

function mergeMessages(base: Messages | undefined, extra: Messages | undefined): Messages | undefined {
  if (extra === undefined) return base;
  if (typeof base === "object" && typeof extra === "object") return { ...base, ...extra };
  return extra;
}

/** 공식 한국어 로케일에 빠진 문장을 더한 로케일. 원본은 바꾸지 않는다 */
export function completeAxeKoLocale<T extends object>(official: T): T {
  const base = official as AxeLocale;
  const checks: Record<string, CheckLocale> = { ...base.checks };
  for (const [id, extra] of Object.entries(AXE_KO_SUPPLEMENT)) {
    const own = checks[id] ?? {};
    const merged: CheckLocale = { ...own };
    for (const kind of ["pass", "fail", "incomplete"] as const) {
      const m = mergeMessages(own[kind], extra[kind]);
      if (m !== undefined) merged[kind] = m;
    }
    checks[id] = merged;
  }
  return { ...base, checks } as T;
}
