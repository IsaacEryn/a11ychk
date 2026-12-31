/**
 * axe-core 규칙 카탈로그.
 *
 * 각 axe 규칙을 WCAG 2.2 성공기준과 KWCAG 2.2 검사항목에 매핑하고,
 * 한국어 제목·개선 가이드(코드 예시 포함)를 제공한다.
 * 오픈소스 기여를 가장 환영하는 영역 — 가이드 개선 PR을 환영합니다.
 *
 * 카탈로그에 없는 규칙이 검출되면 getRuleEntry()가 안전한 기본 항목을 생성한다.
 */
import type { RuleCatalogEntry } from "../types";

export const RULE_CATALOG: RuleCatalogEntry[] = [
  // ───────── 대체 텍스트 (WCAG 1.1.1 / KWCAG 검사항목 1) ─────────
  {
    ruleId: "image-alt",
    wcag: ["1.1.1"],
    kwcag: ["alternative-text"],
    level: "A",
    title: { ko: "이미지에 대체 텍스트가 없습니다", en: "Images must have alternative text" },
    guide: {
      ko: "모든 `<img>` 요소에는 이미지의 의미를 전달하는 `alt` 속성이 필요합니다. 스크린 리더 사용자는 alt가 없으면 파일명을 듣거나 이미지의 존재조차 알 수 없습니다.\n\n```html\n<!-- 잘못된 예 -->\n<img src=\"chart.png\">\n\n<!-- 올바른 예: 의미 있는 이미지 -->\n<img src=\"chart.png\" alt=\"2026년 분기별 매출 그래프: 1분기 대비 4분기 32% 증가\">\n\n<!-- 올바른 예: 장식용 이미지는 빈 alt -->\n<img src=\"divider.png\" alt=\"\">\n```\n\n장식 목적의 이미지는 `alt=\"\"`(빈 값)로 지정해 스크린 리더가 건너뛰게 하세요. CSS background-image로 옮기는 것도 방법입니다.",
      en: "Every `<img>` element needs an `alt` attribute that conveys the meaning of the image. Without alt, screen reader users may hear the file name, or may not learn the image exists at all.\n\n```html\n<!-- Wrong -->\n<img src=\"chart.png\">\n\n<!-- Right: a meaningful image -->\n<img src=\"chart.png\" alt=\"Quarterly sales chart for 2026: Q4 is 32% higher than Q1\">\n\n<!-- Right: a decorative image gets an empty alt -->\n<img src=\"divider.png\" alt=\"\">\n```\n\nMark purely decorative images with `alt=\"\"` (an empty value) so screen readers skip them. Moving them into a CSS background-image also works.",
    },
  },
  {
    ruleId: "input-image-alt",
    wcag: ["1.1.1", "4.1.2"],
    kwcag: ["alternative-text"],
    level: "A",
    title: { ko: "이미지 버튼에 대체 텍스트가 없습니다", en: "Image buttons must have alternate text" },
    guide: {
      ko: "`<input type=\"image\">`는 버튼 기능을 하므로 그 기능을 설명하는 `alt`가 필수입니다.\n\n```html\n<input type=\"image\" src=\"search.png\" alt=\"검색\">\n```",
      en: "`<input type=\"image\">` works as a button, so it needs an `alt` that describes what the button does.\n\n```html\n<!-- Wrong -->\n<input type=\"image\" src=\"search.png\">\n\n<!-- Right -->\n<input type=\"image\" src=\"search.png\" alt=\"Search\">\n```",
    },
  },
  {
    ruleId: "area-alt",
    wcag: ["1.1.1", "2.4.4"],
    kwcag: ["alternative-text"],
    level: "A",
    title: { ko: "이미지 맵 영역에 대체 텍스트가 없습니다", en: "Image map areas must have alternate text" },
    guide: {
      ko: "이미지 맵의 각 `<area>`는 링크 역할을 하므로 목적지를 설명하는 `alt`가 필요합니다.\n\n```html\n<area shape=\"rect\" coords=\"...\" href=\"/seoul\" alt=\"서울 지역 안내\">\n```",
      en: "Each `<area>` in an image map works as a link, so it needs an `alt` that describes where the link goes.\n\n```html\n<area shape=\"rect\" coords=\"...\" href=\"/seoul\" alt=\"Information for the Seoul region\">\n```",
    },
  },
  {
    ruleId: "object-alt",
    wcag: ["1.1.1"],
    kwcag: ["alternative-text"],
    level: "A",
    title: { ko: "object 요소에 대체 콘텐츠가 없습니다", en: "Object elements must have alternate text" },
    guide: {
      ko: "`<object>` 안에 대체 텍스트를 넣거나 `aria-label`을 제공하세요.\n\n```html\n<object data=\"map.svg\" type=\"image/svg+xml\">회사 위치 약도: 지하철 2호선 강남역 3번 출구 도보 5분</object>\n```",
      en: "Put alternative text inside the `<object>` element, or provide an `aria-label`.\n\n```html\n<object data=\"map.svg\" type=\"image/svg+xml\">Map to our office: a 5-minute walk from Exit 3 of Gangnam Station (Line 2)</object>\n```",
    },
  },
  {
    ruleId: "svg-img-alt",
    wcag: ["1.1.1"],
    kwcag: ["alternative-text"],
    level: "A",
    title: { ko: "img 역할의 SVG에 접근 가능한 이름이 없습니다", en: "SVG images must have an accessible name" },
    guide: {
      ko: "`role=\"img\"`인 SVG에는 `<title>` 요소나 `aria-label`로 이름을 제공하세요.\n\n```html\n<svg role=\"img\" aria-label=\"별점 5점 만점에 4점\">…</svg>\n```",
      en: "Give an SVG that has `role=\"img\"` a name, either with a `<title>` element or with `aria-label`.\n\n```html\n<!-- Wrong -->\n<svg role=\"img\">…</svg>\n\n<!-- Right -->\n<svg role=\"img\" aria-label=\"Rated 4 out of 5 stars\">…</svg>\n```",
    },
  },
  {
    ruleId: "role-img-alt",
    wcag: ["1.1.1"],
    kwcag: ["alternative-text"],
    level: "A",
    title: { ko: "role=img 요소에 대체 텍스트가 없습니다", en: "Elements with role img must have alternate text" },
    guide: {
      ko: "`role=\"img\"`를 지정한 요소에는 `aria-label` 또는 `aria-labelledby`로 이미지의 의미를 제공해야 합니다.",
      en: "An element with `role=\"img\"` must carry the meaning of the image in its `aria-label` or `aria-labelledby`.\n\n```html\n<!-- Wrong -->\n<div role=\"img\">★★★★☆</div>\n\n<!-- Right -->\n<div role=\"img\" aria-label=\"Rated 4 out of 5 stars\">★★★★☆</div>\n```",
    },
  },
  {
    ruleId: "image-redundant-alt",
    wcag: [],
    kwcag: ["alternative-text"],
    level: "BP",
    title: { ko: "이미지 대체 텍스트가 주변 텍스트와 중복됩니다", en: "Alt text duplicates nearby text" },
    guide: {
      ko: "이미지 바로 옆에 같은 텍스트가 있으면 스크린 리더가 같은 내용을 두 번 읽습니다. 이 경우 이미지는 `alt=\"\"`로 처리하세요.",
      en: "When the same text sits right next to an image, a screen reader reads it twice. In that case, give the image an empty `alt=\"\"`.\n\n```html\n<!-- Wrong: the alt repeats the adjacent link text -->\n<a href=\"/report\"><img src=\"report.png\" alt=\"Annual report\"> Annual report</a>\n\n<!-- Right -->\n<a href=\"/report\"><img src=\"report.png\" alt=\"\"> Annual report</a>\n```",
    },
  },
  {
    ruleId: "server-side-image-map",
    wcag: ["2.1.1"],
    kwcag: ["alternative-text", "keyboard-accessible"],
    level: "A",
    title: { ko: "서버 사이드 이미지 맵을 사용하고 있습니다", en: "Server-side image maps are not accessible" },
    guide: {
      ko: "`<img ismap>` 서버 사이드 이미지 맵은 키보드로 사용할 수 없습니다. 클라이언트 사이드 이미지 맵(`<map>`+`<area>`)이나 일반 링크 목록으로 대체하세요.",
      en: "Server-side image maps (`<img ismap>`) can't be operated with a keyboard. Replace them with a client-side image map (`<map>` + `<area>`) or a plain list of links.",
    },
  },

  // ───────── 멀티미디어 (KWCAG 검사항목 2) ─────────
  {
    ruleId: "video-caption",
    wcag: ["1.2.2"],
    kwcag: ["captions-for-multimedia"],
    level: "A",
    title: { ko: "동영상에 자막이 없습니다", en: "Video elements must have captions" },
    guide: {
      ko: "`<video>`에는 `<track kind=\"captions\">`로 자막을 제공해야 합니다.\n\n```html\n<video controls>\n  <source src=\"lecture.mp4\" type=\"video/mp4\">\n  <track kind=\"captions\" src=\"lecture-ko.vtt\" srclang=\"ko\" label=\"한국어\">\n</video>\n```\n\n자막 파일(WebVTT)이 없다면 대본(원고)이라도 페이지에 함께 제공하세요.",
      en: "A `<video>` must provide captions through `<track kind=\"captions\">`.\n\n```html\n<video controls>\n  <source src=\"lecture.mp4\" type=\"video/mp4\">\n  <track kind=\"captions\" src=\"lecture-en.vtt\" srclang=\"en\" label=\"English\">\n</video>\n```\n\nIf you don't have a caption file (WebVTT) yet, at least publish a transcript on the page alongside the video.",
    },
  },
  {
    ruleId: "audio-caption",
    wcag: ["1.2.1"],
    kwcag: ["captions-for-multimedia"],
    level: "A",
    title: { ko: "오디오에 자막·대본이 없습니다", en: "Audio elements must have captions or transcript" },
    guide: {
      ko: "`<audio>` 콘텐츠에는 대본(transcript) 또는 자막 트랙을 제공해야 청각장애 사용자가 내용을 알 수 있습니다.",
      en: "`<audio>` content needs a transcript or a caption track so that deaf and hard-of-hearing users can get the content.",
    },
  },
  {
    ruleId: "no-autoplay-audio",
    wcag: ["1.4.2"],
    kwcag: ["no-auto-play"],
    level: "A",
    title: { ko: "소리가 3초 이상 자동 재생됩니다", en: "Audio must not autoplay for more than 3 seconds" },
    guide: {
      ko: "자동 재생되는 소리는 스크린 리더 음성과 겹쳐 페이지 이용을 방해합니다. `autoplay`를 제거하거나, 불가피하면 3초 이내로 제한하고 콘텐츠 최상단에 정지/음소거 버튼을 제공하세요.\n\n```html\n<!-- 권장: 자동 재생 제거 -->\n<video controls muted>…</video>\n```",
      en: "Audio that plays automatically overlaps with screen reader speech and gets in the way of using the page. Remove `autoplay`. If you can't, limit the sound to 3 seconds or less and put a pause or mute button at the very top of the content.\n\n```html\n<!-- Recommended: no autoplay -->\n<video controls muted>…</video>\n```",
    },
  },

  // ───────── 색·대비 (KWCAG 검사항목 6·8) ─────────
  {
    ruleId: "color-contrast",
    wcag: ["1.4.3"],
    kwcag: ["text-contrast"],
    level: "AA",
    title: { ko: "텍스트와 배경의 명도 대비가 부족합니다", en: "Text must have sufficient color contrast" },
    guide: {
      ko: "일반 텍스트는 배경과 **4.5:1** 이상, 큰 텍스트(24px 이상 또는 굵은 18.7px 이상)는 **3:1** 이상의 명도 대비가 필요합니다. 저시력 사용자와 밝은 야외 환경의 사용자가 텍스트를 읽을 수 있게 합니다.\n\n```css\n/* 잘못된 예: 흰 배경에 연회색 텍스트 (2.3:1) */\ncolor: #aaaaaa; background: #ffffff;\n\n/* 올바른 예 (7.0:1) */\ncolor: #595959; background: #ffffff;\n```\n\n브랜드 색을 유지해야 한다면 텍스트 크기를 키우거나 배경을 어둡게/밝게 조정하세요.",
      en: "Normal text needs a contrast ratio of at least **4.5:1** against its background, and large text (24px or larger, or bold text of 18.7px or larger) needs at least **3:1**. This keeps text readable for people with low vision and for anyone reading in bright light outdoors.\n\n```css\n/* Wrong: light gray text on a white background (2.3:1) */\ncolor: #aaaaaa; background: #ffffff;\n\n/* Right (7.0:1) */\ncolor: #595959; background: #ffffff;\n```\n\nIf you need to keep a brand color, make the text larger or adjust the background lighter or darker instead.",
    },
  },
  {
    ruleId: "color-contrast-enhanced",
    wcag: ["1.4.6"],
    kwcag: ["text-contrast"],
    level: "BP",
    title: { ko: "향상된 명도 대비(AAA) 기준에 미달합니다", en: "Text does not meet enhanced (AAA) contrast" },
    guide: {
      ko: "AAA 수준(7:1)은 필수 기준은 아니지만, 본문 텍스트가 이 수준을 충족하면 더 많은 저시력 사용자가 편하게 읽을 수 있습니다.",
      en: "The AAA level (7:1) isn't a required criterion, but when body text meets it, more people with low vision can read comfortably.",
    },
  },
  {
    ruleId: "link-in-text-block",
    wcag: ["1.4.1"],
    kwcag: ["content-not-relying-on-color-alone"],
    level: "A",
    title: { ko: "본문 속 링크가 색으로만 구분됩니다", en: "Links must be distinguishable without relying on color" },
    guide: {
      ko: "본문 안의 링크가 색상 차이로만 구분되면 색각 이상 사용자가 링크를 인지할 수 없습니다. 밑줄을 유지하거나, 색상 대비 3:1 이상 + 호버/포커스 시 밑줄 등 추가 단서를 제공하세요.\n\n```css\np a { text-decoration: underline; }\n```",
      en: "When links inside body text are told apart only by color, people with color vision deficiency can't tell they are links. Keep the underline, or make sure the link color has at least 3:1 contrast with the surrounding text and add another cue, such as an underline on hover and focus.\n\n```css\n/* Wrong: the link differs from the text only by color */\np a { text-decoration: none; }\n\n/* Right */\np a { text-decoration: underline; }\n```",
    },
  },

  // ───────── 표·구조 (KWCAG 검사항목 3·4) ─────────
  {
    ruleId: "th-has-data-cells",
    wcag: ["1.3.1"],
    kwcag: ["table-structure"],
    level: "A",
    title: { ko: "제목 셀(th)에 연결된 데이터 셀이 없습니다", en: "Table headers must refer to data cells" },
    guide: {
      ko: "`<th>`가 실제 데이터 셀과 연결되지 않으면 스크린 리더가 표를 잘못 안내합니다. 표 구조를 점검하고 불필요한 th를 제거하거나 데이터를 채우세요.",
      en: "If a `<th>` isn't connected to real data cells, screen readers announce the table incorrectly. Check the table structure, then remove the unneeded `th` or fill in the data.",
    },
  },
  {
    ruleId: "td-headers-attr",
    wcag: ["1.3.1"],
    kwcag: ["table-structure"],
    level: "A",
    title: { ko: "td의 headers 속성이 잘못된 셀을 참조합니다", en: "td headers attribute must reference cells in the same table" },
    guide: {
      ko: "`headers` 속성은 같은 표 안에 있는 `<th>`의 id만 참조해야 합니다. 복잡한 표는 `scope` 속성 사용이 더 단순하고 안전합니다.\n\n```html\n<th scope=\"col\">이름</th>\n<th scope=\"row\">1분기</th>\n```",
      en: "The `headers` attribute may only reference the ids of `<th>` cells in the same table. For complex tables, the `scope` attribute is simpler and safer.\n\n```html\n<th scope=\"col\">Name</th>\n<th scope=\"row\">Q1</th>\n```",
    },
  },
  {
    ruleId: "scope-attr-valid",
    wcag: [],
    kwcag: ["table-structure"],
    level: "BP",
    title: { ko: "scope 속성 값이 올바르지 않습니다", en: "scope attribute must be used correctly" },
    guide: {
      ko: "`scope`는 `<th>`에서만 `col | row | colgroup | rowgroup` 값으로 사용해야 합니다.",
      en: "Use `scope` only on `<th>`, and only with the values `col`, `row`, `colgroup` or `rowgroup`.",
    },
  },
  {
    ruleId: "empty-table-header",
    wcag: [],
    kwcag: ["table-structure"],
    level: "BP",
    title: { ko: "표의 제목 셀이 비어 있습니다", en: "Table header cells should not be empty" },
    guide: {
      ko: "빈 `<th>`는 스크린 리더 사용자가 열/행의 의미를 알 수 없게 합니다. 제목 텍스트를 채우거나 제목이 필요 없으면 `<td>`로 바꾸세요.",
      en: "An empty `<th>` leaves screen reader users unable to tell what a column or row means. Fill in the header text, or change the cell to a `<td>` if it doesn't need a header.",
    },
  },
  {
    ruleId: "table-duplicate-name",
    wcag: [],
    kwcag: ["table-structure"],
    level: "BP",
    title: { ko: "표의 caption과 summary가 중복됩니다", en: "Table caption and summary should differ" },
    guide: {
      ko: "caption(표 제목)과 summary(구조 요약)에 같은 내용이 들어가면 중복 안내됩니다. 서로 다른 정보를 담거나 summary를 제거하세요.",
      en: "If the caption (the table's title) and the summary (a description of its structure) contain the same text, the information is announced twice. Give them different information, or remove the summary.",
    },
  },
  {
    ruleId: "list",
    wcag: ["1.3.1"],
    kwcag: ["meaningful-sequence"],
    level: "A",
    title: { ko: "목록(ul/ol) 안에 잘못된 요소가 있습니다", en: "Lists must only contain li elements" },
    guide: {
      ko: "`<ul>`/`<ol>`의 직계 자식은 `<li>`(및 script/template)만 허용됩니다. 다른 요소가 있으면 스크린 리더의 목록 탐색(항목 수 안내 등)이 깨집니다.\n\n```html\n<!-- 잘못된 예 -->\n<ul><div class=\"item\">…</div></ul>\n<!-- 올바른 예 -->\n<ul><li class=\"item\">…</li></ul>\n```",
      en: "The only direct children allowed in a `<ul>` or `<ol>` are `<li>` (plus script and template elements). Anything else breaks list navigation in screen readers, such as announcing the number of items.\n\n```html\n<!-- Wrong -->\n<ul><div class=\"item\">…</div></ul>\n<!-- Right -->\n<ul><li class=\"item\">…</li></ul>\n```",
    },
  },
  {
    ruleId: "listitem",
    wcag: ["1.3.1"],
    kwcag: ["meaningful-sequence"],
    level: "A",
    title: { ko: "li가 목록 요소 밖에 있습니다", en: "li must be contained in ul or ol" },
    guide: {
      ko: "`<li>`는 반드시 `<ul>`, `<ol>` 또는 `role=\"list\"` 요소의 자식이어야 합니다.",
      en: "An `<li>` must be a child of a `<ul>`, an `<ol>`, or an element with `role=\"list\"`.\n\n```html\n<!-- Wrong -->\n<div><li>Home</li></div>\n<!-- Right -->\n<ul><li>Home</li></ul>\n```",
    },
  },
  {
    ruleId: "definition-list",
    wcag: ["1.3.1"],
    kwcag: ["meaningful-sequence"],
    level: "A",
    title: { ko: "정의 목록(dl)의 구조가 올바르지 않습니다", en: "dl must be structured correctly" },
    guide: {
      ko: "`<dl>`은 `<dt>`(용어)와 `<dd>`(설명)의 짝으로만 구성해야 합니다.",
      en: "A `<dl>` may only contain pairs of `<dt>` (the term) and `<dd>` (the description).",
    },
  },
  {
    ruleId: "dlitem",
    wcag: ["1.3.1"],
    kwcag: ["meaningful-sequence"],
    level: "A",
    title: { ko: "dt/dd가 dl 밖에 있습니다", en: "dt and dd must be inside a dl" },
    guide: {
      ko: "`<dt>`와 `<dd>`는 반드시 `<dl>` 안에서 사용하세요.",
      en: "Use `<dt>` and `<dd>` only inside a `<dl>`.",
    },
  },
  {
    ruleId: "p-as-heading",
    wcag: ["1.3.1"],
    kwcag: ["meaningful-sequence", "page-frame-and-content-titles"],
    level: "A",
    title: { ko: "굵은 p 요소를 제목처럼 사용하고 있습니다", en: "Styled p elements must not be used as headings" },
    guide: {
      ko: "볼드·큰 글씨 `<p>`는 시각적으로만 제목입니다. 스크린 리더 사용자가 제목 단위로 탐색할 수 있도록 `<h2>`~`<h6>` 요소를 사용하세요.\n\n```html\n<!-- 잘못된 예 -->\n<p style=\"font-weight:bold;font-size:20px\">서비스 안내</p>\n<!-- 올바른 예 -->\n<h2>서비스 안내</h2>\n```",
      en: "A bold or large `<p>` is a heading only visually. Use `<h2>` to `<h6>` elements so that screen reader users can navigate by heading.\n\n```html\n<!-- Wrong -->\n<p style=\"font-weight:bold;font-size:20px\">Our services</p>\n<!-- Right -->\n<h2>Our services</h2>\n```",
    },
  },

  // ───────── 키보드·초점 (KWCAG 검사항목 10~13) ─────────
  {
    ruleId: "scrollable-region-focusable",
    wcag: ["2.1.1"],
    kwcag: ["keyboard-accessible"],
    level: "A",
    title: { ko: "스크롤 영역에 키보드로 접근할 수 없습니다", en: "Scrollable regions must be keyboard accessible" },
    guide: {
      ko: "내부 스크롤이 있는 영역은 키보드 사용자가 스크롤할 수 있어야 합니다. 영역에 `tabindex=\"0\"`과 적절한 role, 접근 가능한 이름을 부여하세요.\n\n```html\n<div class=\"code-block\" tabindex=\"0\" role=\"region\" aria-label=\"코드 예시\">…</div>\n```",
      en: "An area with its own scrollbar must be scrollable by keyboard users. Give it `tabindex=\"0\"`, a suitable role and an accessible name.\n\n```html\n<!-- Wrong: keyboard users can't reach or scroll this area -->\n<div class=\"code-block\" style=\"overflow: auto; max-height: 200px\">…</div>\n\n<!-- Right -->\n<div class=\"code-block\" tabindex=\"0\" role=\"region\" aria-label=\"Code example\" style=\"overflow: auto; max-height: 200px\">…</div>\n```",
    },
  },
  {
    ruleId: "frame-focusable-content",
    wcag: ["2.1.1"],
    kwcag: ["keyboard-accessible"],
    level: "A",
    title: { ko: "tabindex=-1인 프레임 안에 초점 가능한 콘텐츠가 있습니다", en: "Frames with focusable content must not have tabindex=-1" },
    guide: {
      ko: "`tabindex=\"-1\"`이 지정된 `<iframe>` 내부의 링크·버튼에는 키보드로 도달할 수 없습니다. tabindex를 제거하세요.",
      en: "Links and buttons inside an `<iframe>` that has `tabindex=\"-1\"` can't be reached with the keyboard. Remove the tabindex.",
    },
  },
  {
    ruleId: "nested-interactive",
    wcag: ["4.1.2"],
    kwcag: ["keyboard-accessible", "aria-accessibility"],
    level: "A",
    title: { ko: "인터랙티브 요소가 중첩되어 있습니다", en: "Interactive controls must not be nested" },
    guide: {
      ko: "버튼 안의 링크처럼 조작 요소가 중첩되면 스크린 리더와 키보드 동작이 예측 불가능해집니다. 하나의 요소로 합치거나 형제 요소로 분리하세요.\n\n```html\n<!-- 잘못된 예 -->\n<button><a href=\"/detail\">자세히</a></button>\n<!-- 올바른 예 -->\n<a class=\"button-style\" href=\"/detail\">자세히</a>\n```",
      en: "When interactive elements are nested, such as a link inside a button, screen reader and keyboard behavior becomes unpredictable. Merge them into one element, or separate them as siblings.\n\n```html\n<!-- Wrong -->\n<button><a href=\"/detail\">Details</a></button>\n<!-- Right -->\n<a class=\"button-style\" href=\"/detail\">Details</a>\n```",
    },
  },
  {
    ruleId: "tabindex",
    wcag: [],
    kwcag: ["focus-order-and-visibility"],
    level: "BP",
    title: { ko: "tabindex에 양수 값을 사용하고 있습니다", en: "Avoid positive tabindex values" },
    guide: {
      ko: "`tabindex=\"1\"` 이상 값은 초점 순서를 마크업 순서와 다르게 만들어 유지보수와 예측을 어렵게 합니다. `0`(초점 가능) 또는 `-1`(스크립트 초점용)만 사용하고, 순서는 DOM 순서로 제어하세요.",
      en: "A `tabindex` of 1 or higher makes the focus order differ from the markup order, which makes the page hard to maintain and hard to predict. Use only `0` (focusable) or `-1` (focusable by script), and control the order through the order of elements in the DOM.\n\n```html\n<!-- Wrong: positive values override the natural order -->\n<input type=\"text\" tabindex=\"2\">\n<input type=\"text\" tabindex=\"1\">\n\n<!-- Right: DOM order decides the focus order -->\n<input type=\"text\">\n<input type=\"text\">\n```",
    },
  },
  {
    ruleId: "accesskeys",
    wcag: [],
    kwcag: ["character-key-shortcuts"],
    level: "BP",
    title: { ko: "accesskey 값이 중복되었습니다", en: "accesskey values must be unique" },
    guide: {
      ko: "중복된 `accesskey`는 어떤 요소가 실행될지 예측할 수 없게 합니다. 값을 고유하게 하거나, 보조기기 단축키와 충돌하기 쉬우므로 accesskey 자체를 제거하는 것을 권장합니다.",
      en: "Duplicate `accesskey` values make it impossible to predict which element will run. Make each value unique, or better, remove accesskey altogether, because it easily collides with assistive technology shortcuts.",
    },
  },

  // ───────── 시간제한·움직임 (KWCAG 검사항목 14~16) ─────────
  {
    ruleId: "meta-refresh",
    wcag: ["2.2.1"],
    kwcag: ["adjustable-time-limits"],
    level: "A",
    title: { ko: "meta refresh로 페이지가 자동 새로고침/이동됩니다", en: "Timed refresh must not exist" },
    guide: {
      ko: "`<meta http-equiv=\"refresh\">`는 사용자가 읽는 도중 페이지를 강제로 바꿉니다. 서버 리다이렉트(301/302)를 사용하거나, 새로고침이 꼭 필요하면 사용자가 제어할 수 있는 버튼으로 제공하세요.",
      en: "`<meta http-equiv=\"refresh\">` changes the page on its own while the user is still reading. Use a server redirect (301/302) instead, or, if a refresh is truly needed, offer it as a button the user controls.",
    },
  },
  {
    ruleId: "blink",
    wcag: ["2.2.2"],
    kwcag: ["pause-stop-hide", "no-flashing-content"],
    level: "A",
    title: { ko: "blink 요소를 사용하고 있습니다", en: "blink elements are not allowed" },
    guide: {
      ko: "`<blink>`는 폐기된 요소이며 깜빡임은 주의력 결핍·광과민성 사용자에게 심각한 방해가 됩니다. 제거하세요.",
      en: "`<blink>` is an obsolete element, and blinking is a serious distraction for people with attention difficulties or photosensitivity. Remove it.",
    },
  },
  {
    ruleId: "marquee",
    wcag: ["2.2.2"],
    kwcag: ["pause-stop-hide"],
    level: "A",
    title: { ko: "marquee 요소를 사용하고 있습니다", en: "marquee elements are not allowed" },
    guide: {
      ko: "`<marquee>`는 폐기된 요소이며 흐르는 텍스트는 정지할 수 없어 저시력·인지 장애 사용자가 읽을 수 없습니다. 정적 텍스트나 정지 버튼이 있는 CSS 애니메이션으로 대체하세요.",
      en: "`<marquee>` is an obsolete element, and scrolling text can't be stopped, so people with low vision or cognitive disabilities can't read it. Replace it with static text, or with a CSS animation that has a pause button.",
    },
  },

  // ───────── 탐색·제목·링크 (KWCAG 검사항목 17~20) ─────────
  {
    ruleId: "bypass",
    wcag: ["2.4.1"],
    kwcag: ["skip-repeated-blocks"],
    level: "A",
    title: { ko: "반복 영역을 건너뛸 수단이 없습니다", en: "Page must have a means to bypass repeated blocks" },
    guide: {
      ko: "키보드·스크린 리더 사용자가 모든 페이지에서 GNB 메뉴를 다 지나야 본문에 도달하지 않도록, 첫 번째 초점으로 '본문 바로가기' 링크를 제공하세요.\n\n```html\n<body>\n  <a href=\"#main\" class=\"skip-link\">본문 바로가기</a>\n  …\n  <main id=\"main\" tabindex=\"-1\">…</main>\n</body>\n```\n\n```css\n.skip-link { position: absolute; left: -9999px; }\n.skip-link:focus { left: 8px; top: 8px; }\n```",
      en: "Give keyboard and screen reader users a \"Skip to main content\" link as the first focusable element, so they don't have to go through the whole main navigation on every page before they reach the content.\n\n```html\n<body>\n  <a href=\"#main\" class=\"skip-link\">Skip to main content</a>\n  …\n  <main id=\"main\" tabindex=\"-1\">…</main>\n</body>\n```\n\n```css\n.skip-link { position: absolute; left: -9999px; }\n.skip-link:focus { left: 8px; top: 8px; }\n```",
    },
  },
  {
    ruleId: "skip-link",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "건너뛰기 링크의 대상이 존재하지 않습니다", en: "Skip link target must exist and be focusable" },
    guide: {
      ko: "건너뛰기 링크의 href가 가리키는 id가 실제로 존재하고 초점을 받을 수 있어야 합니다. 대상 요소에 `tabindex=\"-1\"`을 추가하면 안전합니다.",
      en: "The id that the skip link's `href` points to must exist and be able to receive focus. Adding `tabindex=\"-1\"` to the target element is a safe way to do this.\n\n```html\n<!-- Wrong: no element has id=\"main\" -->\n<a href=\"#main\" class=\"skip-link\">Skip to main content</a>\n<main>…</main>\n\n<!-- Right -->\n<a href=\"#main\" class=\"skip-link\">Skip to main content</a>\n<main id=\"main\" tabindex=\"-1\">…</main>\n```",
    },
  },
  {
    ruleId: "document-title",
    wcag: ["2.4.2"],
    kwcag: ["page-frame-and-content-titles"],
    level: "A",
    title: { ko: "문서에 title이 없습니다", en: "Documents must have a title" },
    guide: {
      ko: "`<title>`은 스크린 리더가 페이지 진입 시 가장 먼저 읽는 정보이며 탭 전환·북마크에서 페이지를 식별하는 수단입니다. 페이지 내용을 구체적으로 설명하는 고유한 제목을 제공하세요.\n\n```html\n<title>검사 결과 보고서 - A11y Check</title>\n```",
      en: "The `<title>` is the first thing a screen reader announces when a page loads, and it is how people tell pages apart when switching tabs or looking through bookmarks. Give every page a unique title that describes its content specifically.\n\n```html\n<!-- Wrong -->\n<title></title>\n\n<!-- Right -->\n<title>Scan Report - A11y Check</title>\n```",
    },
  },
  {
    ruleId: "frame-title",
    wcag: ["4.1.2"],
    kwcag: ["page-frame-and-content-titles"],
    level: "A",
    title: { ko: "iframe에 title이 없습니다", en: "Frames must have a title attribute" },
    guide: {
      ko: "스크린 리더는 title 없는 iframe을 \"프레임\"이라고만 읽어 내용물을 알 수 없습니다.\n\n```html\n<iframe src=\"map.html\" title=\"오시는 길 지도\"></iframe>\n```",
      en: "Without a title, a screen reader announces an iframe only as \"frame\", so users can't tell what it contains.\n\n```html\n<iframe src=\"map.html\" title=\"Map to our office\"></iframe>\n```",
    },
  },
  {
    ruleId: "frame-title-unique",
    wcag: ["4.1.2"],
    kwcag: ["page-frame-and-content-titles"],
    level: "A",
    title: { ko: "iframe title이 중복됩니다", en: "Frame titles should be unique" },
    guide: {
      ko: "한 페이지에 같은 title의 iframe이 여러 개면 구별할 수 없습니다. 각 프레임의 내용을 반영한 고유한 title을 지정하세요.",
      en: "When several iframes on a page share the same title, users can't tell them apart. Give each frame a unique title that reflects its content.",
    },
  },
  {
    ruleId: "link-name",
    wcag: ["2.4.4", "4.1.2"],
    kwcag: ["meaningful-link-text"],
    level: "A",
    title: { ko: "링크에 인식 가능한 텍스트가 없습니다", en: "Links must have discernible text" },
    guide: {
      ko: "아이콘만 있는 링크, 빈 링크는 스크린 리더가 \"링크\"라고만 읽습니다. 텍스트를 넣거나 `aria-label`을 제공하세요.\n\n```html\n<!-- 잘못된 예 -->\n<a href=\"/cart\"><svg>…</svg></a>\n<!-- 올바른 예 -->\n<a href=\"/cart\" aria-label=\"장바구니\"><svg aria-hidden=\"true\">…</svg></a>\n```",
      en: "A link that holds only an icon, or an empty link, is announced by a screen reader as just \"link\". Add text, or provide an `aria-label`.\n\n```html\n<!-- Wrong -->\n<a href=\"/cart\"><svg>…</svg></a>\n<!-- Right -->\n<a href=\"/cart\" aria-label=\"Cart\"><svg aria-hidden=\"true\">…</svg></a>\n```",
    },
  },
  {
    ruleId: "identical-links-same-purpose",
    wcag: [],
    kwcag: ["meaningful-link-text"],
    level: "BP",
    title: { ko: "같은 이름의 링크가 서로 다른 곳으로 이동합니다", en: "Identical link names should serve the same purpose" },
    guide: {
      ko: "같은 텍스트(예: \"자세히 보기\")의 링크가 서로 다른 목적지를 가지면 스크린 리더의 링크 목록에서 구별할 수 없습니다. 각 링크에 대상이 드러나는 텍스트 또는 aria-label을 부여하세요 (예: \"공지사항 자세히 보기\").",
      en: "When links with the same text (for example, \"Read more\") go to different destinations, users can't tell them apart in a screen reader's list of links. Give each link text or an `aria-label` that shows its target (for example, \"Read more about announcements\").\n\n```html\n<!-- Wrong -->\n<a href=\"/news\">Read more</a>\n<a href=\"/events\">Read more</a>\n\n<!-- Right -->\n<a href=\"/news\" aria-label=\"Read more about announcements\">Read more</a>\n<a href=\"/events\" aria-label=\"Read more about events\">Read more</a>\n```",
    },
  },
  {
    ruleId: "heading-order",
    wcag: [],
    kwcag: ["page-frame-and-content-titles", "meaningful-sequence"],
    level: "BP",
    title: { ko: "제목 레벨이 건너뛰어졌습니다", en: "Heading levels should only increase by one" },
    guide: {
      ko: "h1 다음에 h3가 오는 식으로 레벨을 건너뛰면 스크린 리더 사용자가 문서 구조를 파악하기 어렵습니다. 제목은 계층 순서대로(h1→h2→h3) 사용하고, 크기는 CSS로 조정하세요.",
      en: "If heading levels are skipped, such as an h3 right after an h1, screen reader users have trouble understanding the structure of the document. Use headings in hierarchical order (h1, then h2, then h3), and adjust their size with CSS.\n\n```html\n<!-- Wrong: jumps from h1 to h3 -->\n<h1>Help center</h1>\n<h3>Account settings</h3>\n\n<!-- Right -->\n<h1>Help center</h1>\n<h2>Account settings</h2>\n```",
    },
  },
  {
    ruleId: "empty-heading",
    wcag: [],
    kwcag: ["page-frame-and-content-titles"],
    level: "BP",
    title: { ko: "제목 요소가 비어 있습니다", en: "Headings should not be empty" },
    guide: {
      ko: "빈 제목은 스크린 리더의 제목 탐색을 방해합니다. 텍스트를 채우거나 요소를 제거하세요.",
      en: "An empty heading gets in the way of heading navigation in screen readers. Fill in the text, or remove the element.",
    },
  },
  {
    ruleId: "page-has-heading-one",
    wcag: [],
    kwcag: ["page-frame-and-content-titles"],
    level: "BP",
    title: { ko: "페이지에 h1 제목이 없습니다", en: "Page should contain a level-one heading" },
    guide: {
      ko: "h1은 페이지의 주제를 알려주는 최상위 제목입니다. 페이지마다 내용을 대표하는 h1을 하나 제공하세요.",
      en: "The h1 is the top-level heading that tells people what the page is about. Give each page one h1 that represents its content.\n\n```html\n<!-- Wrong: no h1 on the page -->\n<h2>Pricing</h2>\n\n<!-- Right -->\n<h1>Pricing</h1>\n```",
    },
  },

  // ───────── 포인터·레이블과 네임 (KWCAG 검사항목 21~24) ─────────
  {
    ruleId: "target-size",
    wcag: ["2.5.8"],
    kwcag: ["target-size"],
    level: "AA",
    title: { ko: "터치·클릭 대상 크기가 너무 작습니다", en: "Touch targets must have sufficient size" },
    guide: {
      ko: "조작 요소는 최소 **24×24 CSS px** 크기이거나 인접 요소와 충분한 간격이 있어야 합니다. 손떨림이 있는 사용자, 모바일 사용자가 잘못 누르는 것을 방지합니다.\n\n```css\n.icon-button { min-width: 24px; min-height: 24px; padding: 8px; }\n```",
      en: "Interactive elements must be at least **24×24 CSS px**, or have enough spacing from neighboring targets. This helps people with hand tremors and mobile users avoid pressing the wrong target.\n\n```css\n/* Wrong: a 16px target with no spacing around it */\n.icon-button { width: 16px; height: 16px; }\n\n/* Right */\n.icon-button { min-width: 24px; min-height: 24px; padding: 8px; }\n```",
    },
  },
  {
    ruleId: "label-content-name-mismatch",
    wcag: ["2.5.3"],
    kwcag: ["label-in-name"],
    level: "A",
    title: { ko: "화면에 보이는 레이블이 접근 가능한 이름에 포함되지 않습니다", en: "Visible label must be part of the accessible name" },
    guide: {
      ko: "버튼에 \"검색\"이 보이는데 `aria-label=\"찾기\"`로 지정하면 음성 인식 사용자가 \"검색 클릭\"이라고 말해도 동작하지 않습니다. 접근 가능한 이름이 보이는 텍스트로 시작하도록 맞추세요.\n\n```html\n<!-- 잘못된 예 -->\n<button aria-label=\"찾기\">검색</button>\n<!-- 올바른 예 -->\n<button aria-label=\"검색 (전체 게시글 대상)\">검색</button>\n```",
      en: "If a button shows the text \"Search\" but has `aria-label=\"Find\"`, a voice control user who says \"click Search\" gets no response. Make the accessible name start with the visible text.\n\n```html\n<!-- Wrong -->\n<button aria-label=\"Find\">Search</button>\n<!-- Right -->\n<button aria-label=\"Search (all posts)\">Search</button>\n```",
    },
  },

  // ───────── 언어 (KWCAG 검사항목 25) ─────────
  {
    ruleId: "html-has-lang",
    wcag: ["3.1.1"],
    kwcag: ["language-of-page"],
    level: "A",
    title: { ko: "html 요소에 lang 속성이 없습니다", en: "html element must have a lang attribute" },
    guide: {
      ko: "`lang`이 없으면 스크린 리더가 어떤 언어 엔진으로 읽을지 알 수 없어 한국어를 영어 발음으로 읽는 등의 문제가 생깁니다.\n\n```html\n<html lang=\"ko\">\n```",
      en: "Without `lang`, a screen reader can't tell which language engine to use, and may read text with the wrong pronunciation, such as reading Korean with English pronunciation.\n\n```html\n<!-- Wrong -->\n<html>\n\n<!-- Right -->\n<html lang=\"en\">\n```",
    },
  },
  {
    ruleId: "html-lang-valid",
    wcag: ["3.1.1"],
    kwcag: ["language-of-page"],
    level: "A",
    title: { ko: "html lang 속성 값이 올바르지 않습니다", en: "html lang attribute must be valid" },
    guide: {
      ko: "`lang` 값은 유효한 BCP 47 언어 코드여야 합니다 (한국어: `ko`, 영어: `en`).",
      en: "The `lang` value must be a valid BCP 47 language code (for example, `ko` for Korean and `en` for English).",
    },
  },
  {
    ruleId: "html-xml-lang-mismatch",
    wcag: ["3.1.1"],
    kwcag: ["language-of-page"],
    level: "A",
    title: { ko: "lang과 xml:lang 값이 서로 다릅니다", en: "lang and xml:lang must match" },
    guide: {
      ko: "두 속성이 다른 언어를 가리키면 보조기기 동작이 갈립니다. 같은 값으로 통일하세요.",
      en: "If the two attributes point to different languages, assistive technologies behave inconsistently. Make them the same value.",
    },
  },
  {
    ruleId: "valid-lang",
    wcag: ["3.1.2"],
    kwcag: ["language-of-page"],
    level: "AA",
    title: { ko: "부분 콘텐츠의 lang 값이 올바르지 않습니다", en: "lang attribute values must be valid" },
    guide: {
      ko: "본문 중 외국어 구간에 지정한 `lang` 값이 유효한 언어 코드인지 확인하세요.\n\n```html\n<p>이 기능은 <span lang=\"en\">Progressive Enhancement</span> 방식입니다.</p>\n```",
      en: "Check that the `lang` value you set on a foreign-language passage within the body is a valid language code.\n\n```html\n<!-- Wrong -->\n<p>Our newsletter is called <span lang=\"french\">Le Courrier</span>.</p>\n<!-- Right -->\n<p>Our newsletter is called <span lang=\"fr\">Le Courrier</span>.</p>\n```",
    },
  },

  // ───────── 서식·레이블 (KWCAG 검사항목 29) ─────────
  {
    ruleId: "label",
    wcag: ["4.1.2"],
    kwcag: ["labels-for-inputs"],
    level: "A",
    title: { ko: "입력 서식에 레이블이 없습니다", en: "Form elements must have labels" },
    guide: {
      ko: "레이블 없는 입력 필드는 스크린 리더가 \"편집창\"이라고만 읽어 무엇을 입력해야 할지 알 수 없습니다.\n\n```html\n<!-- 권장: label 요소 연결 -->\n<label for=\"email\">이메일</label>\n<input id=\"email\" type=\"email\" autocomplete=\"email\">\n\n<!-- 시각적 레이블을 둘 수 없는 경우 -->\n<input type=\"search\" aria-label=\"사이트 검색\">\n```\n\n`placeholder`는 입력을 시작하면 사라지므로 레이블 대용이 될 수 없습니다.",
      en: "An input field without a label is announced by a screen reader only as \"edit text\", so users can't tell what to type.\n\n```html\n<!-- Wrong: the field has no label at all -->\n<input type=\"email\" id=\"email\">\n\n<!-- Recommended: connect a label element -->\n<label for=\"email\">Email</label>\n<input id=\"email\" type=\"email\" autocomplete=\"email\">\n\n<!-- When a visible label isn't possible -->\n<input type=\"search\" aria-label=\"Search the site\">\n```\n\nA `placeholder` disappears as soon as the user starts typing, so it can't stand in for a label, even though automated checks accept it as an accessible name.",
    },
  },
  {
    ruleId: "select-name",
    wcag: ["4.1.2"],
    kwcag: ["labels-for-inputs"],
    level: "A",
    title: { ko: "select 요소에 접근 가능한 이름이 없습니다", en: "Select elements must have an accessible name" },
    guide: {
      ko: "`<select>`에도 `<label>` 또는 `aria-label`로 이름을 제공해야 합니다.",
      en: "A `<select>` also needs a name, provided through a `<label>` or an `aria-label`.\n\n```html\n<!-- Wrong -->\n<select id=\"country\">…</select>\n\n<!-- Right -->\n<label for=\"country\">Country</label>\n<select id=\"country\">…</select>\n```",
    },
  },
  {
    ruleId: "label-title-only",
    wcag: [],
    kwcag: ["labels-for-inputs"],
    level: "BP",
    title: { ko: "title 속성만으로 레이블을 제공하고 있습니다", en: "Form elements should have a visible label" },
    guide: {
      ko: "`title` 속성은 마우스 오버 시에만 보이고 일부 보조기기는 읽지 않습니다. 눈에 보이는 `<label>`을 제공하세요.",
      en: "The `title` attribute is visible only on mouse hover, and some assistive technologies don't read it. Provide a visible `<label>`.\n\n```html\n<!-- Wrong -->\n<input type=\"text\" name=\"q\" title=\"Search\">\n\n<!-- Right -->\n<label for=\"q\">Search</label>\n<input type=\"text\" id=\"q\" name=\"q\">\n```",
    },
  },
  {
    ruleId: "form-field-multiple-labels",
    wcag: ["3.3.2"],
    kwcag: ["labels-for-inputs"],
    level: "A",
    title: { ko: "하나의 입력에 여러 label이 연결되었습니다", en: "Form fields should not have multiple labels" },
    guide: {
      ko: "여러 label이 연결되면 보조기기마다 읽는 내용이 달라집니다. label은 하나만 연결하고 부가 설명은 `aria-describedby`로 제공하세요.",
      en: "When several labels are connected to one field, different assistive technologies read different things. Connect only one label, and provide extra explanation with `aria-describedby`.\n\n```html\n<!-- Wrong: two labels for one field -->\n<label for=\"pw\">Password</label>\n<label for=\"pw\">At least 8 characters</label>\n<input id=\"pw\" type=\"password\">\n\n<!-- Right -->\n<label for=\"pw\">Password</label>\n<input id=\"pw\" type=\"password\" aria-describedby=\"pw-hint\">\n<p id=\"pw-hint\">At least 8 characters</p>\n```",
    },
  },
  {
    ruleId: "autocomplete-valid",
    wcag: ["1.3.5"],
    kwcag: ["redundant-entry"],
    level: "AA",
    title: { ko: "autocomplete 속성 값이 올바르지 않습니다", en: "autocomplete attribute must be valid" },
    guide: {
      ko: "사용자 정보를 수집하는 입력에는 표준 `autocomplete` 값을 지정해 브라우저·보조기기가 자동 입력을 도울 수 있게 하세요. 반복 입력 부담을 줄여줍니다.\n\n```html\n<input type=\"text\" name=\"name\" autocomplete=\"name\">\n<input type=\"tel\" name=\"phone\" autocomplete=\"tel\">\n```",
      en: "For inputs that collect user information, set a standard `autocomplete` value so browsers and assistive technologies can help fill them in. It reduces the burden of typing the same information again and again.\n\n```html\n<!-- Wrong: not a valid autocomplete token -->\n<input type=\"text\" name=\"name\" autocomplete=\"full-name\">\n\n<!-- Right -->\n<input type=\"text\" name=\"name\" autocomplete=\"name\">\n<input type=\"tel\" name=\"phone\" autocomplete=\"tel\">\n```",
    },
  },

  // ───────── 버튼·컨트롤 이름 (KWCAG 검사항목 29 / 33) ─────────
  {
    ruleId: "button-name",
    wcag: ["4.1.2"],
    kwcag: ["labels-for-inputs", "label-in-name"],
    level: "A",
    title: { ko: "버튼에 인식 가능한 텍스트가 없습니다", en: "Buttons must have discernible text" },
    guide: {
      ko: "아이콘만 있는 버튼은 스크린 리더가 \"버튼\"이라고만 읽습니다.\n\n```html\n<!-- 잘못된 예 -->\n<button><svg>…</svg></button>\n<!-- 올바른 예 -->\n<button aria-label=\"메뉴 열기\"><svg aria-hidden=\"true\">…</svg></button>\n```",
      en: "A button that contains only an icon is announced by a screen reader as just \"button\".\n\n```html\n<!-- Wrong -->\n<button><svg>…</svg></button>\n<!-- Right -->\n<button aria-label=\"Open menu\"><svg aria-hidden=\"true\">…</svg></button>\n```",
    },
  },
  {
    ruleId: "input-button-name",
    wcag: ["4.1.2"],
    kwcag: ["labels-for-inputs"],
    level: "A",
    title: { ko: "input 버튼에 텍스트가 없습니다", en: "Input buttons must have discernible text" },
    guide: {
      ko: "`<input type=\"button|submit|reset\">`에는 `value` 속성으로 버튼 이름을 제공하세요.\n\n```html\n<input type=\"submit\" value=\"신청하기\">\n```",
      en: "Provide the name of an `<input type=\"button|submit|reset\">` through its `value` attribute.\n\n```html\n<!-- Wrong: an empty value leaves the button without a name -->\n<input type=\"submit\" value=\"\">\n\n<!-- Right -->\n<input type=\"submit\" value=\"Apply\">\n```",
    },
  },
  {
    ruleId: "summary-name",
    wcag: ["4.1.2"],
    kwcag: ["labels-for-inputs"],
    level: "A",
    title: { ko: "summary 요소에 접근 가능한 이름이 없습니다", en: "summary elements must have an accessible name" },
    guide: {
      ko: "접기/펼치기(`<details>`)의 `<summary>`에 무엇이 펼쳐지는지 알 수 있는 텍스트를 제공하세요.",
      en: "Give the `<summary>` of a disclosure widget (`<details>`) text that tells users what will expand.",
    },
  },

  // ───────── 마크업 유효성 (KWCAG 검사항목 32) ─────────
  {
    ruleId: "duplicate-id-active",
    wcag: ["4.1.1"],
    kwcag: ["valid-markup"],
    level: "A",
    title: { ko: "조작 가능한 요소의 id가 중복됩니다", en: "IDs of active elements must be unique" },
    guide: {
      ko: "id가 중복되면 label 연결, aria 참조, 스크립트가 잘못된 요소를 가리킵니다. 모든 id를 고유하게 만드세요.",
      en: "When an id is duplicated, label associations, ARIA references and scripts can point to the wrong element. Make every id unique.",
    },
  },
  {
    ruleId: "duplicate-id-aria",
    wcag: ["4.1.1"],
    // WCAG 2.2에서 4.1.1이 폐기된 뒤 axe는 이 규칙을 4.1.2(wcag412)로 분류한다
    wcag22: ["4.1.2"],
    kwcag: ["valid-markup"],
    level: "A",
    title: { ko: "ARIA가 참조하는 id가 중복됩니다", en: "IDs used in ARIA must be unique" },
    guide: {
      ko: "`aria-labelledby` 등이 참조하는 id가 중복되면 보조기기가 어떤 요소를 읽을지 보장되지 않습니다. id를 고유하게 만드세요.",
      en: "When the id referenced by `aria-labelledby` or a similar attribute is duplicated, assistive technologies may read the wrong element. Make the id unique.",
    },
  },

  // ───────── ARIA (KWCAG 검사항목 33) ─────────
  {
    ruleId: "aria-allowed-attr",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "해당 role에 허용되지 않는 ARIA 속성이 있습니다", en: "ARIA attributes must be allowed for the element's role" },
    guide: {
      ko: "요소의 role이 지원하지 않는 aria-* 속성은 무시되거나 오동작합니다. WAI-ARIA 명세에서 해당 role이 지원하는 속성인지 확인하고 제거·수정하세요.",
      en: "An `aria-*` attribute that the element's role doesn't support is ignored or behaves unexpectedly. Check in the WAI-ARIA specification whether the role supports the attribute, and remove or fix it.",
    },
  },
  {
    ruleId: "aria-required-attr",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "role에 필수인 ARIA 속성이 누락되었습니다", en: "Required ARIA attributes must be provided" },
    guide: {
      ko: "예: `role=\"checkbox\"`에는 `aria-checked`가 필수입니다. 해당 role의 필수 속성을 추가하세요.\n\n```html\n<div role=\"checkbox\" aria-checked=\"false\" tabindex=\"0\">약관 동의</div>\n```",
      en: "For example, `role=\"checkbox\"` requires `aria-checked`. Add the attributes that the role requires.\n\n```html\n<div role=\"checkbox\" aria-checked=\"false\" tabindex=\"0\">I agree to the terms</div>\n```",
    },
  },
  {
    ruleId: "aria-required-children",
    wcag: ["1.3.1"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "role에 필수인 자식 요소가 없습니다", en: "Certain ARIA roles must contain particular children" },
    guide: {
      ko: "예: `role=\"list\"`는 `role=\"listitem\"` 자식이, `role=\"tablist\"`는 `role=\"tab\"` 자식이 필요합니다. 구조를 명세대로 맞추세요.",
      en: "For example, `role=\"list\"` needs children with `role=\"listitem\"`, and `role=\"tablist\"` needs children with `role=\"tab\"`. Fix the structure to match the specification.",
    },
  },
  {
    ruleId: "aria-required-parent",
    wcag: ["1.3.1"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "role에 필수인 부모 요소가 없습니다", en: "Certain ARIA roles must be contained by particular parents" },
    guide: {
      ko: "예: `role=\"tab\"`은 `role=\"tablist\"` 안에, `role=\"option\"`은 `role=\"listbox\"` 안에 있어야 합니다.",
      en: "For example, `role=\"tab\"` must be inside `role=\"tablist\"`, and `role=\"option\"` must be inside `role=\"listbox\"`.",
    },
  },
  {
    ruleId: "aria-roles",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "존재하지 않는 role 값을 사용하고 있습니다", en: "ARIA roles must be valid" },
    guide: {
      ko: "오타이거나 폐기된 role은 무시됩니다. WAI-ARIA 명세의 유효한 role 이름인지 확인하세요.",
      en: "A misspelled or obsolete role is ignored. Check that the role is a valid name in the WAI-ARIA specification.",
    },
  },
  {
    ruleId: "aria-valid-attr",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "존재하지 않는 ARIA 속성을 사용하고 있습니다", en: "ARIA attributes must be valid names" },
    guide: {
      ko: "`aria-lable`처럼 오타가 난 속성은 조용히 무시되어 접근성이 제공되지 않습니다. 속성 이름을 확인하세요.",
      en: "A misspelled attribute such as `aria-lable` is silently ignored, so no accessibility information is provided. Check the attribute name.",
    },
  },
  {
    ruleId: "aria-valid-attr-value",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "ARIA 속성 값이 올바르지 않습니다", en: "ARIA attributes must have valid values" },
    guide: {
      ko: "예: `aria-hidden=\"yes\"`(잘못) → `aria-hidden=\"true\"`, 존재하지 않는 id를 참조하는 `aria-labelledby` 등. 명세에 맞는 값·실존하는 id인지 확인하세요.",
      en: "For example, change `aria-hidden=\"yes\"` (wrong) to `aria-hidden=\"true\"`, and fix an `aria-labelledby` that references an id that doesn't exist. Check that values match the specification and that referenced ids exist.",
    },
  },
  {
    ruleId: "aria-hidden-body",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "body에 aria-hidden이 지정되어 있습니다", en: "aria-hidden must not be on the document body" },
    guide: {
      ko: "`<body aria-hidden=\"true\">`는 페이지 전체를 보조기기에서 숨깁니다. 제거하세요.",
      en: "`<body aria-hidden=\"true\">` hides the whole page from assistive technologies. Remove it.",
    },
  },
  {
    ruleId: "aria-hidden-focus",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "aria-hidden 요소 안에 초점 가능한 요소가 있습니다", en: "aria-hidden elements must not contain focusable elements" },
    guide: {
      ko: "보조기기에는 숨겨졌지만 Tab으로는 도달 가능한 '유령 초점'이 생깁니다. 내부 초점 요소에 `tabindex=\"-1\"`을 주거나 `inert` 속성을 사용하세요.\n\n```html\n<div aria-hidden=\"true\" inert>…</div>\n```",
      en: "This creates \"ghost focus\": content is hidden from assistive technologies but can still be reached with the Tab key. Give the focusable elements inside `tabindex=\"-1\"`, or use the `inert` attribute.\n\n```html\n<!-- Wrong: hidden from screen readers, but Tab still reaches the button -->\n<div aria-hidden=\"true\"><button>Close</button></div>\n\n<!-- Right -->\n<div aria-hidden=\"true\" inert><button>Close</button></div>\n```",
    },
  },
  {
    ruleId: "aria-input-field-name",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility", "labels-for-inputs"],
    level: "A",
    title: { ko: "ARIA 입력 필드에 접근 가능한 이름이 없습니다", en: "ARIA input fields must have an accessible name" },
    guide: {
      ko: "`role=\"textbox\"`, `role=\"combobox\"` 등 커스텀 입력 위젯에 `aria-label` 또는 `aria-labelledby`로 이름을 제공하세요.",
      en: "Give custom input widgets such as `role=\"textbox\"` and `role=\"combobox\"` a name through `aria-label` or `aria-labelledby`. A native `<input>` with a `<label>` is usually the better choice.\n\n```html\n<!-- Wrong -->\n<div role=\"textbox\" contenteditable=\"true\"></div>\n\n<!-- Right -->\n<div role=\"textbox\" contenteditable=\"true\" aria-label=\"Comment\"></div>\n```",
    },
  },
  {
    ruleId: "aria-toggle-field-name",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility", "labels-for-inputs"],
    level: "A",
    title: { ko: "ARIA 토글 필드에 접근 가능한 이름이 없습니다", en: "ARIA toggle fields must have an accessible name" },
    guide: {
      ko: "`role=\"checkbox\"`, `role=\"switch\"` 등 토글 위젯에 이름을 제공하세요.",
      en: "Give toggle widgets such as `role=\"checkbox\"` and `role=\"switch\"` a name.",
    },
  },
  {
    ruleId: "aria-command-name",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "ARIA 버튼·링크·메뉴항목에 이름이 없습니다", en: "ARIA commands must have an accessible name" },
    guide: {
      ko: "`role=\"button|link|menuitem\"` 요소에 텍스트 또는 aria-label을 제공하세요.",
      en: "Give elements with `role=\"button|link|menuitem\"` text or an `aria-label`. A role changes only what the element is announced as, not how it behaves, so a native `<button>` is the better choice because it already supports the keyboard.\n\n```html\n<!-- Wrong -->\n<div role=\"button\" tabindex=\"0\"><svg>…</svg></div>\n\n<!-- Right: a native button -->\n<button type=\"button\" aria-label=\"Close\"><svg aria-hidden=\"true\">…</svg></button>\n\n<!-- Also passes this rule, but the div still needs Enter and Space handling -->\n<div role=\"button\" tabindex=\"0\" aria-label=\"Close\"><svg aria-hidden=\"true\">…</svg></div>\n```",
    },
  },
  {
    ruleId: "aria-meter-name",
    wcag: ["1.1.1"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "meter 요소에 접근 가능한 이름이 없습니다", en: "ARIA meter nodes must have an accessible name" },
    guide: { ko: "`role=\"meter\"`가 무엇을 측정하는지 aria-label로 알려주세요 (예: \"저장 공간 사용량\").", en: "Use an `aria-label` to tell users what a `role=\"meter\"` measures (for example, \"Storage used\")." },
  },
  {
    ruleId: "aria-progressbar-name",
    wcag: ["1.1.1"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "진행 표시줄에 접근 가능한 이름이 없습니다", en: "ARIA progressbar nodes must have an accessible name" },
    guide: { ko: "`role=\"progressbar\"`가 어떤 작업의 진행률인지 aria-label로 알려주세요 (예: \"파일 업로드 진행률\").", en: "Use an `aria-label` to tell users which task a `role=\"progressbar\"` tracks (for example, \"File upload progress\")." },
  },
  {
    ruleId: "aria-tooltip-name",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "툴팁 요소에 접근 가능한 이름이 없습니다", en: "ARIA tooltip nodes must have an accessible name" },
    guide: { ko: "`role=\"tooltip\"` 요소에 내용 텍스트를 제공하세요.", en: "Give a `role=\"tooltip\"` element text content." },
  },
  {
    ruleId: "aria-tab-name",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "탭에 접근 가능한 이름이 없습니다", en: "ARIA tab nodes must have an accessible name" },
    guide: {
      ko: "`role=\"tab\"` 요소는 어떤 탭인지 이름이 있어야 스크린 리더가 \"공지사항 탭, 1/3\"처럼 읽어 줍니다. 탭 안에 텍스트를 넣거나 `aria-label`로 이름을 지정하세요.\n\n```html\n<div role=\"tablist\">\n  <button role=\"tab\" aria-selected=\"true\" aria-controls=\"panel-notice\">공지사항</button>\n  <button role=\"tab\" aria-selected=\"false\" aria-controls=\"panel-faq\">자주 묻는 질문</button>\n</div>\n```",
      en: "A `role=\"tab\"` element needs a name so that a screen reader can announce it as, for example, \"Notices tab, 1 of 3\". Put text inside the tab, or give it a name with `aria-label`.\n\n```html\n<div role=\"tablist\">\n  <button role=\"tab\" aria-selected=\"true\" aria-controls=\"panel-notice\">Notices</button>\n  <button role=\"tab\" aria-selected=\"false\" aria-controls=\"panel-faq\">FAQ</button>\n</div>\n```",
    },
  },
  {
    ruleId: "aria-dialog-name",
    wcag: [],
    kwcag: ["aria-accessibility"],
    level: "BP",
    title: { ko: "다이얼로그에 접근 가능한 이름이 없습니다", en: "ARIA dialog nodes must have an accessible name" },
    guide: {
      ko: "모달이 열릴 때 스크린 리더가 무슨 창인지 알 수 있도록 `aria-labelledby`로 제목과 연결하세요.\n\n```html\n<div role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"dlg-title\">\n  <h2 id=\"dlg-title\">회원 탈퇴 확인</h2>\n</div>\n```",
      en: "So that a screen reader can tell users what kind of window opened when a modal appears, connect the modal to its heading with `aria-labelledby`.\n\n```html\n<!-- Wrong: the dialog has no name -->\n<div role=\"dialog\" aria-modal=\"true\">\n  <h2>Confirm account deletion</h2>\n</div>\n\n<!-- Right -->\n<div role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"dlg-title\">\n  <h2 id=\"dlg-title\">Confirm account deletion</h2>\n</div>\n```",
    },
  },
  {
    ruleId: "aria-text",
    wcag: [],
    kwcag: ["aria-accessibility"],
    level: "BP",
    title: { ko: "role=text 안에 초점 가능한 요소가 있습니다", en: "role=text must not contain focusable descendants" },
    guide: { ko: "`role=\"text\"`는 자식의 의미를 모두 제거합니다. 내부에 링크·버튼이 있다면 role을 제거하세요.", en: "`role=\"text\"` strips the meaning from all of its children. If it contains a link or a button, remove the role." },
  },
  {
    ruleId: "aria-treeitem-name",
    wcag: [],
    kwcag: ["aria-accessibility"],
    level: "BP",
    title: { ko: "트리 항목에 접근 가능한 이름이 없습니다", en: "ARIA treeitem nodes must have an accessible name" },
    guide: { ko: "`role=\"treeitem\"` 요소에 텍스트 또는 aria-label을 제공하세요.", en: "Give `role=\"treeitem\"` elements text or an `aria-label`." },
  },
  {
    ruleId: "aria-conditional-attr",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "요소 상태와 맞지 않는 ARIA 속성이 있습니다", en: "ARIA attributes must be used as specified for the element's state" },
    guide: { ko: "예: 네이티브 `<input type=\"checkbox\">`에 `aria-checked`를 중복 지정하면 실제 상태와 어긋날 수 있습니다. 네이티브 상태를 그대로 쓰고 중복 ARIA를 제거하세요.", en: "For example, adding `aria-checked` to a native `<input type=\"checkbox\">` can make it disagree with the real state. Rely on the native state and remove the duplicate ARIA." },
  },
  {
    ruleId: "aria-deprecated-role",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "폐기된 ARIA role을 사용하고 있습니다", en: "Deprecated ARIA roles must not be used" },
    guide: { ko: "`directory` 등 폐기된 role은 최신 명세의 대체 role로 교체하세요.", en: "Replace an obsolete role such as `directory` with the substitute role in the current specification." },
  },
  {
    ruleId: "aria-prohibited-attr",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "해당 요소에 금지된 ARIA 속성이 있습니다", en: "ARIA attributes must not be prohibited for the role" },
    guide: { ko: "예: 일반 `<div>`(role 없음)에는 `aria-label`이 효과가 없습니다. 적절한 role을 부여하거나 다른 방식으로 이름을 제공하세요.", en: "For example, `aria-label` has no effect on a plain `<div>` (which has no role). Give it a suitable role, or provide the name another way." },
  },
  {
    ruleId: "aria-braille-equivalent",
    wcag: ["4.1.2"],
    kwcag: ["aria-accessibility"],
    level: "A",
    title: { ko: "점자 레이블에 대응하는 일반 레이블이 없습니다", en: "aria-braille attributes require a non-braille equivalent" },
    guide: { ko: "`aria-braillelabel`을 쓰려면 일반 `aria-label`(또는 접근 가능한 이름)이 먼저 있어야 합니다.", en: "To use `aria-braillelabel`, a regular `aria-label` (or another accessible name) must be present first." },
  },
  {
    ruleId: "presentation-role-conflict",
    wcag: [],
    kwcag: ["aria-accessibility"],
    level: "BP",
    title: { ko: "presentation role이 다른 속성과 충돌합니다", en: "presentation role conflicts with other attributes" },
    guide: { ko: "`role=\"presentation\"`(또는 none) 요소에 tabindex나 aria 속성이 있으면 role이 무시됩니다. 장식용이면 다른 속성을 제거하고, 의미가 있다면 presentation role을 제거하세요.", en: "If an element with `role=\"presentation\"` (or `role=\"none\"`) also has `tabindex` or ARIA attributes, the role is ignored. If the element is decorative, remove the other attributes. If it carries meaning, remove the presentation role." },
  },
  {
    ruleId: "aria-allowed-role",
    wcag: [],
    kwcag: ["aria-accessibility"],
    level: "BP",
    title: { ko: "요소에 허용되지 않는 role이 지정되었습니다", en: "ARIA role should be appropriate for the element" },
    guide: { ko: "예: `<li role=\"button\">`처럼 요소 의미와 어긋나는 role은 혼란을 만듭니다. 가능하면 시맨틱 요소(`<button>`)를 직접 사용하세요.", en: "A role that conflicts with the element's meaning, such as `<li role=\"button\">`, causes confusion. Where possible, use the semantic element (`<button>`) directly." },
  },

  // ───────── 뷰포트·기타 ─────────
  {
    ruleId: "meta-viewport",
    wcag: ["1.4.4"],
    kwcag: [],
    level: "AA",
    title: { ko: "화면 확대(줌)가 차단되어 있습니다", en: "Zooming must not be disabled" },
    guide: {
      ko: "`user-scalable=no` 또는 `maximum-scale=1`은 저시력 사용자의 화면 확대를 막습니다.\n\n```html\n<!-- 잘못된 예 -->\n<meta name=\"viewport\" content=\"width=device-width, user-scalable=no\">\n<!-- 올바른 예 -->\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n```",
      en: "`user-scalable=no` or `maximum-scale=1` stops people with low vision from zooming the screen.\n\n```html\n<!-- Wrong -->\n<meta name=\"viewport\" content=\"width=device-width, user-scalable=no\">\n<!-- Right -->\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n```",
    },
  },
  {
    ruleId: "meta-viewport-large",
    wcag: [],
    kwcag: [],
    level: "BP",
    title: { ko: "충분한 배율(5배)까지 확대할 수 없습니다", en: "Users should be able to zoom up to 500%" },
    guide: { ko: "maximum-scale을 5 이상으로 허용해 저시력 사용자가 충분히 확대할 수 있게 하세요.", en: "Allow `maximum-scale` of 5 or more so that people with low vision can zoom in enough. The simplest way is to leave `maximum-scale` out.\n\n```html\n<!-- Wrong: zoom is capped at 2x -->\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, maximum-scale=2\">\n<!-- Right -->\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n```" },
  },
  {
    ruleId: "css-orientation-lock",
    wcag: ["1.3.4"],
    kwcag: [],
    level: "AA",
    title: { ko: "화면 방향이 세로 또는 가로로 고정되어 있습니다", en: "Content must not be locked to one orientation" },
    guide: { ko: "CSS로 특정 방향에서만 콘텐츠를 표시하면 거치대에 기기를 고정한 사용자가 이용할 수 없습니다. 가로·세로 모두 지원하세요.", en: "Displaying content in only one orientation with CSS makes the page unusable for people who keep their device fixed in a mount. Support both landscape and portrait.\n\n```css\n/* Wrong: rotates the page to force portrait in landscape */\n@media (orientation: landscape) {\n  body { transform: rotate(-90deg); }\n}\n\n/* Right: adapt the layout to either orientation */\n@media (orientation: landscape) {\n  .gallery { grid-template-columns: repeat(4, 1fr); }\n}\n```" },
  },
  {
    ruleId: "avoid-inline-spacing",
    wcag: ["1.4.12"],
    kwcag: [],
    level: "AA",
    title: { ko: "인라인 스타일이 텍스트 간격 조정을 막습니다", en: "Inline text spacing must be adjustable" },
    guide: { ko: "`style` 속성에 `!important`로 지정된 letter-spacing/line-height 등은 사용자의 가독성 스타일 재정의를 막습니다. 인라인 `!important`를 제거하세요.", en: "Text spacing such as letter-spacing or line-height set with `!important` in a `style` attribute stops users from overriding it with their own readability styles. Remove the inline `!important`." },
  },
  {
    ruleId: "region",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "랜드마크에 포함되지 않은 콘텐츠가 있습니다", en: "All content should be contained by landmarks" },
    guide: {
      ko: "모든 콘텐츠를 `<header>`, `<nav>`, `<main>`, `<footer>` 등 랜드마크 영역 안에 배치하면 스크린 리더 사용자가 영역 단위로 빠르게 이동할 수 있습니다.",
      en: "When all content is placed inside landmark regions such as `<header>`, `<nav>`, `<main>` and `<footer>`, screen reader users can jump quickly from region to region.\n\n```html\n<!-- Wrong: content outside any landmark -->\n<div class=\"top-bar\">…</div>\n<div class=\"content\">…</div>\n\n<!-- Right -->\n<header>…</header>\n<nav aria-label=\"Main\">…</nav>\n<main>…</main>\n<footer>…</footer>\n```",
    },
  },
  {
    ruleId: "landmark-one-main",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "main 랜드마크가 없거나 여러 개입니다", en: "Page should have exactly one main landmark" },
    guide: { ko: "페이지의 핵심 콘텐츠를 감싸는 `<main>`을 정확히 하나 제공하세요.", en: "Provide exactly one `<main>` that wraps the core content of the page.\n\n```html\n<!-- Wrong: no main landmark -->\n<div class=\"content\">…</div>\n\n<!-- Right -->\n<main>…</main>\n```" },
  },
  {
    ruleId: "landmark-unique",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "같은 종류의 랜드마크를 구별할 수 없습니다", en: "Landmarks should be unique" },
    guide: { ko: "`<nav>`가 여러 개면 `aria-label`로 구별하세요 (예: \"주 메뉴\", \"페이지 내 목차\").", en: "When there are several `<nav>` elements, tell them apart with `aria-label` (for example, \"Main menu\" and \"On this page\").\n\n```html\n<nav aria-label=\"Main menu\">…</nav>\n<nav aria-label=\"On this page\">…</nav>\n```" },
  },
  {
    ruleId: "landmark-no-duplicate-banner",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "banner 랜드마크가 여러 개입니다", en: "Page should not have more than one banner landmark" },
    guide: { ko: "최상위 `<header>`(banner)는 페이지에 하나만 두세요.", en: "Keep only one top-level `<header>` (banner) on the page." },
  },
  {
    ruleId: "landmark-no-duplicate-contentinfo",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "contentinfo 랜드마크가 여러 개입니다", en: "Page should not have more than one contentinfo landmark" },
    guide: { ko: "최상위 `<footer>`(contentinfo)는 페이지에 하나만 두세요.", en: "Keep only one top-level `<footer>` (contentinfo) on the page." },
  },
  {
    ruleId: "landmark-no-duplicate-main",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "main 랜드마크가 여러 개입니다", en: "Page should not have more than one main landmark" },
    guide: { ko: "핵심 콘텐츠 영역인 `<main>`은 페이지에 하나만 두세요. 여러 개면 스크린 리더 사용자가 어디가 본문인지 판단할 수 없습니다.", en: "Keep only one `<main>`, the core content area, on the page. With several, screen reader users can't tell which is the main content." },
  },
  {
    ruleId: "landmark-main-is-top-level",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "main 랜드마크가 다른 랜드마크 안에 있습니다", en: "Main landmark should not be contained in another landmark" },
    guide: { ko: "`<main>`은 `<header>`·`<nav>`·`<aside>` 같은 다른 랜드마크 안이 아니라 최상위에 두세요. 중첩되면 영역 단위 이동에서 본문을 건너뛰게 됩니다.", en: "Put `<main>` at the top level, not inside another landmark such as `<header>`, `<nav>` or `<aside>`. When it is nested, moving by region makes users skip the main content." },
  },
  {
    ruleId: "landmark-banner-is-top-level",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "banner 랜드마크가 다른 랜드마크 안에 있습니다", en: "Banner landmark should not be contained in another landmark" },
    guide: { ko: "사이트 머리말인 `<header>`(banner)는 최상위에 두세요. `<main>`이나 `<article>` 안의 `<header>`는 banner가 아니라 그 구역의 머리말입니다.", en: "Put the site header, the `<header>` (banner), at the top level. A `<header>` inside `<main>` or `<article>` isn't a banner; it is the header of that section." },
  },
  {
    ruleId: "landmark-contentinfo-is-top-level",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "contentinfo 랜드마크가 다른 랜드마크 안에 있습니다", en: "Contentinfo landmark should not be contained in another landmark" },
    guide: { ko: "사이트 꼬리말인 `<footer>`(contentinfo)는 최상위에 두세요. 다른 랜드마크 안에 있으면 꼬리말로 인식되지 않습니다.", en: "Put the site footer, the `<footer>` (contentinfo), at the top level. If it sits inside another landmark, it isn't recognized as the footer." },
  },
  {
    ruleId: "duplicate-banner",
    wcag: [],
    kwcag: ["skip-repeated-blocks"],
    level: "BP",
    title: { ko: "banner 영역이 중복되었습니다", en: "Banner landmark duplicated" },
    guide: { ko: "최상위 header는 하나만 유지하세요.", en: "Keep only one top-level header." },
  },
  {
    ruleId: "frame-tested",
    wcag: [],
    kwcag: [],
    level: "BP",
    title: { ko: "iframe 내부는 검사되지 않았습니다", en: "Frames were not tested" },
    guide: { ko: "iframe 내부 문서는 이번 자동 검사 범위에 포함되지 않았습니다. 프레임 내부 페이지를 별도로 검사하세요.", en: "The document inside the iframe wasn't included in this automated scan. Scan the page inside the frame separately." },
  },

  // ───────── A11y Check 자체 규칙 (axe 미커버 SC 보완) ─────────
  {
    ruleId: "a11ychk:reflow",
    wcag: ["1.4.10"],
    kwcag: [],
    level: "AA",
    title: { ko: "320px 폭에서 가로 스크롤이 발생합니다", en: "Horizontal scrolling occurs at 320px width" },
    guide: {
      ko: "화면을 400%까지 확대(320 CSS px 폭 상당)해도 가로 스크롤 없이 콘텐츠가 다시 배치(리플로우)되어야 합니다. 저시력 사용자가 확대해서 볼 때 좌우로 스크롤하지 않게 하기 위함입니다.\n\n```css\n/* 고정 폭 대신 반응형 단위 사용 */\n.container { max-width: 100%; }\nimg, table, pre { max-width: 100%; }\n```\n\n데이터 표·지도처럼 2차원 배치가 본질적으로 필요한 콘텐츠는 예외입니다.",
      en: "Content must reflow without horizontal scrolling even when the screen is zoomed to 400% (equivalent to a width of 320 CSS px). This keeps people with low vision from having to scroll left and right when they zoom in.\n\n```css\n/* Wrong: a fixed width forces horizontal scrolling */\n.container { width: 960px; }\n\n/* Right: use responsive units instead of fixed widths */\n.container { max-width: 100%; }\nimg, table, pre { max-width: 100%; }\n```\n\nContent that inherently needs two-dimensional layout, such as data tables and maps, is an exception.",
    },
  },
  {
    ruleId: "a11ychk:keyboard-clickable",
    wcag: ["2.1.1"],
    kwcag: ["keyboard-accessible"],
    level: "A",
    title: { ko: "클릭은 되지만 키보드로 조작할 수 없는 요소가 있습니다", en: "Clickable element is not keyboard operable" },
    guide: {
      ko: "`onclick`이 붙었지만 키보드 초점을 받지 못하는 `<div>`·`<span>` 등이 있습니다. 키보드 사용자가 실행할 수 없습니다. 가능하면 `<button>`을 쓰고, 불가피하면 `tabindex=\"0\"`·`role`·키보드 이벤트를 함께 제공하세요.\n\n```html\n<!-- 잘못된 예 -->\n<div onclick=\"submit()\">전송</div>\n<!-- 올바른 예 -->\n<button type=\"button\" onclick=\"submit()\">전송</button>\n```",
      en: "Some `<div>` or `<span>` elements have an `onclick` but can't receive keyboard focus, so keyboard users can't activate them. Use a `<button>` where you can. If you can't, provide `tabindex=\"0\"`, a `role` and keyboard events together.\n\n```html\n<!-- Wrong -->\n<div onclick=\"submit()\">Send</div>\n<!-- Right -->\n<button type=\"button\" onclick=\"submit()\">Send</button>\n\n<!-- If a button really isn't possible -->\n<div role=\"button\" tabindex=\"0\" onclick=\"submit()\"\n     onkeydown=\"if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); submit(); }\">Send</div>\n```",
    },
  },
  {
    ruleId: "a11ychk:focus-visible",
    wcag: ["2.4.7"],
    kwcag: ["focus-order-and-visibility"],
    level: "AA",
    title: { ko: "키보드 초점 표시가 보이지 않을 수 있습니다", en: "Keyboard focus indicator may not be visible" },
    guide: {
      ko: "키보드로 초점을 옮겼을 때 어떤 요소에 있는지 시각적으로 보여야 합니다. `outline: none`으로 기본 표시를 제거하고 대체 스타일을 주지 않으면 키보드 사용자가 위치를 알 수 없습니다.\n\n```css\n/* outline을 없앴다면 반드시 대체 표시 제공 */\na:focus-visible, button:focus-visible {\n  outline: 3px solid #0b5d54;\n  outline-offset: 2px;\n}\n```\n\n실제로 Tab 키로 이동하며 초점 표시가 뚜렷한지 확인하세요.",
      en: "When keyboard focus moves, it must be visible which element has it. If you remove the default indicator with `outline: none` and don't provide a replacement style, keyboard users can't tell where they are.\n\n```css\n/* If you remove the outline, always provide a replacement indicator */\na:focus-visible, button:focus-visible {\n  outline: 3px solid #0b5d54;\n  outline-offset: 2px;\n}\n```\n\nMove through the page with the Tab key and check that the focus indicator is clearly visible.",
    },
  },
  {
    ruleId: "a11ychk:page-title-unique",
    wcag: ["2.4.2"],
    kwcag: ["page-frame-and-content-titles"],
    level: "A",
    title: { ko: "여러 페이지의 제목이 모두 동일합니다", en: "Multiple pages share the same title" },
    guide: {
      ko: "표본으로 검사한 여러 페이지의 `<title>`이 전부 같습니다. 각 페이지는 내용을 구분할 수 있는 고유한 제목을 가져야 합니다(예: \"회사소개 - OO대학교\", \"입학안내 - OO대학교\"). 스크린 리더·탭·북마크에서 페이지를 식별하는 핵심 정보입니다.",
      en: "The `<title>` is the same on all of the sampled pages. Each page needs a unique title that tells its content apart (for example, \"About Us - Example University\" and \"Admissions - Example University\"). It is the key information for identifying a page in screen readers, tabs and bookmarks.",
    },
  },
  {
    ruleId: "a11ychk:consistent-navigation",
    wcag: ["3.2.3"],
    kwcag: [],
    level: "AA",
    title: { ko: "페이지마다 내비게이션 순서가 다릅니다", en: "Navigation order differs across pages" },
    guide: {
      ko: "여러 페이지에서 반복되는 내비게이션(주 메뉴 등)은 상대적 순서를 일관되게 유지해야 합니다. 페이지마다 메뉴 순서가 바뀌면 사용자가 예측하기 어렵습니다. 공통 레이아웃/템플릿으로 내비게이션을 렌더링하세요.",
      en: "Navigation that repeats across pages, such as the main menu, must keep the same relative order. If the menu order changes from page to page, users can't predict where things are. Render the navigation from a shared layout or template.",
    },
  },
  {
    ruleId: "a11ychk:multiple-ways",
    wcag: ["2.4.5"],
    kwcag: [],
    level: "AA",
    title: { ko: "페이지를 찾는 방법이 하나뿐입니다", en: "Only one way to locate pages" },
    guide: {
      ko: "사이트 내에서 페이지를 찾는 방법이 두 가지 이상 제공되어야 합니다(예: 주 메뉴 + 검색, 또는 메뉴 + 사이트맵). 표본에서 내비게이션 외에 검색·사이트맵을 찾지 못했습니다. 검색 기능이나 사이트맵 링크를 제공하세요.",
      en: "The site must offer two or more ways to find pages (for example, main menu plus search, or menu plus sitemap). The scan found no search or sitemap in the sample besides the navigation. Provide a search feature or a link to a sitemap.",
    },
  },
  {
    ruleId: "a11ychk:alt-quality",
    wcag: ["1.1.1"],
    kwcag: ["alternative-text"],
    level: "A",
    title: { ko: "대체 텍스트가 파일명이거나 의미 없는 값입니다", en: "Alt text is a filename or meaningless value" },
    guide: {
      ko: "대체 텍스트는 '있는 것'만으로는 부족하고 이미지의 의미를 전달해야 합니다. 파일명(예: `photo01.jpg`)이나 \"이미지\"·\"사진\" 같은 일반어는 스크린 리더 사용자에게 아무 정보도 주지 못합니다(WCAG 실패 사례 F30).\n\n```html\n<!-- 잘못된 예 -->\n<img src=\"chart.png\" alt=\"chart.png\">\n<img src=\"banner.jpg\" alt=\"이미지\">\n<!-- 올바른 예 -->\n<img src=\"chart.png\" alt=\"2025년 분기별 매출 추이 — 4분기 32% 증가\">\n```\n\n장식 목적의 이미지라면 `alt=\"\"`(빈 값)로 두어 스크린 리더가 건너뛰게 하세요.",
      en: "Having alternative text isn't enough; it must convey the meaning of the image. A file name (for example, `photo01.jpg`) or a generic word such as \"image\" or \"photo\" gives screen reader users no information (WCAG Failure F30).\n\n```html\n<!-- Wrong -->\n<img src=\"chart.png\" alt=\"chart.png\">\n<img src=\"banner.jpg\" alt=\"image\">\n<!-- Right -->\n<img src=\"chart.png\" alt=\"Quarterly sales trend for 2025: Q4 up 32%\">\n```\n\nIf the image is decorative, leave `alt=\"\"` (an empty value) so that screen readers skip it.",
    },
  },
  {
    ruleId: "a11ychk:autoplay",
    wcag: ["1.4.2"],
    kwcag: ["no-auto-play"],
    level: "A",
    title: { ko: "소리가 자동으로 재생됩니다", en: "Audio plays automatically" },
    guide: {
      ko: "페이지 진입 시 3초 이상 소리가 자동 재생되면 스크린 리더 음성과 겹쳐 사용자가 페이지를 이용할 수 없습니다. `autoplay`를 제거하는 것이 가장 좋고, 유지해야 한다면 `muted`를 함께 지정하고 화면 앞부분에 정지/음량 조절 수단을 제공하세요.\n\n```html\n<!-- 잘못된 예 -->\n<video autoplay src=\"intro.mp4\"></video>\n<!-- 개선 예 -->\n<video autoplay muted playsinline src=\"intro.mp4\"></video>\n```",
      en: "If sound plays automatically for more than 3 seconds when the page loads, it overlaps with screen reader speech and users can't use the page. Removing `autoplay` is best. If you must keep it, add `muted` and provide a way to pause or adjust the volume near the top of the page.\n\n```html\n<!-- Wrong -->\n<video autoplay src=\"intro.mp4\"></video>\n<!-- Better -->\n<video autoplay muted playsinline src=\"intro.mp4\"></video>\n```",
    },
  },
  {
    ruleId: "a11ychk:link-text",
    wcag: ["2.4.4"],
    kwcag: ["meaningful-link-text"],
    level: "A",
    title: { ko: "링크 텍스트만으로 목적을 알기 어렵습니다", en: "Link text may not describe its purpose" },
    guide: {
      ko: "\"여기\", \"더보기\", \"클릭\" 같은 일반어 링크가 발견되었습니다. 링크 목록만 훑어 듣는 스크린 리더 사용자는 무엇에 대한 링크인지 알 수 없습니다. 주변 문장·목록 항목에서 목적을 알 수 있으면 통과이므로 직접 확인하세요.\n\n개선 방법: 링크 텍스트 자체를 구체적으로 바꾸거나(\"채용 공고 더보기\"), 시각 디자인을 유지해야 하면 `aria-label`이나 숨김 텍스트로 보완하세요.\n\n```html\n<a href=\"/jobs\">더보기<span class=\"sr-only\"> — 채용 공고</span></a>\n```",
      en: "Links with generic wording such as \"here\", \"more\" or \"click\" were found. Screen reader users who skim only the list of links can't tell what each link is about. If the purpose is clear from the surrounding sentence or list item, it passes, so check this by hand.\n\nTo fix it, make the link text itself specific (\"More about job openings\"). If you need to keep the visual design, supplement it with an `aria-label` or visually hidden text.\n\n```html\n<!-- Wrong -->\n<a href=\"/jobs\">Click here</a>\n\n<!-- Right -->\n<a href=\"/jobs\">Read more<span class=\"sr-only\"> about job openings</span></a>\n```",
    },
  },
  {
    ruleId: "a11ychk:target-size",
    wcag: ["2.5.8"],
    kwcag: ["target-size"],
    level: "AA",
    title: { ko: "클릭·터치 대상이 24×24px보다 작습니다", en: "Target smaller than 24×24 px" },
    guide: {
      ko: "버튼·링크 등 조작 대상은 최소 24×24 CSS px이어야 합니다(WCAG 2.2 신설). 작은 대상은 손떨림이 있거나 터치 기기를 쓰는 사용자가 누르기 어렵습니다. 단, 주변에 충분한 간격(24px 원 안에 다른 타깃이 없음)이 있거나 문장 속 인라인 링크면 예외이므로 직접 확인하세요.\n\n```css\n.icon-button { min-width: 24px; min-height: 24px; }\n/* 시각 크기를 못 키우면 히트 영역만 확장 */\n.icon-button { position: relative; }\n.icon-button::after { content: \"\"; position: absolute; inset: -6px; }\n```",
      en: "Interactive targets such as buttons and links must be at least 24×24 CSS px (new in WCAG 2.2). Small targets are hard to press for people with hand tremors or on touch devices. There are exceptions, so check by hand: the target has enough spacing (a 24px-diameter circle centered on it doesn't intersect another target or the circle of another undersized target), or it is an inline link inside a sentence.\n\n```css\n/* Wrong */\n.icon-button { width: 16px; height: 16px; }\n\n/* Right */\n.icon-button { min-width: 24px; min-height: 24px; }\n/* If you can't enlarge the visible size, expand only the hit area */\n.icon-button { position: relative; }\n.icon-button::after { content: \"\"; position: absolute; inset: -6px; }\n```",
    },
  },
  {
    ruleId: "a11ychk:skip-link",
    wcag: ["2.4.1"],
    kwcag: ["skip-repeated-blocks"],
    level: "A",
    title: { ko: "반복 영역을 건너뛰는 링크가 없습니다", en: "No skip-to-content link found" },
    guide: {
      ko: "메뉴 등 여러 페이지에서 반복되는 영역을 건너뛰고 본문으로 바로 이동하는 링크가 필요합니다. 키보드·스크린 리더 사용자가 매 페이지에서 메뉴를 모두 지나치지 않도록 합니다. 페이지 최상단에 본문(main)으로 가는 링크를 두세요.\n\n```html\n<body>\n  <a href=\"#main\" class=\"skip-link\">본문 바로가기</a>\n  <nav>…</nav>\n  <main id=\"main\">…</main>\n```\n\n```css\n/* 평소 숨겼다가 초점 시 표시 */\n.skip-link { position:absolute; left:-9999px; }\n.skip-link:focus { left:8px; top:8px; }\n```\n\n건너뛰기 링크가 있는데 감지되지 않았을 수 있으니 직접 확인하세요.",
      en: "You need a link that skips repeated areas such as menus and jumps straight to the main content. It keeps keyboard and screen reader users from having to go through the whole menu on every page. Put a link to the main content (main) at the very top of the page.\n\n```html\n<body>\n  <a href=\"#main\" class=\"skip-link\">Skip to main content</a>\n  <nav>…</nav>\n  <main id=\"main\">…</main>\n```\n\n```css\n/* Hidden normally, shown on focus */\n.skip-link { position: absolute; left: -9999px; }\n.skip-link:focus { left: 8px; top: 8px; }\n```\n\nA skip link may exist but not have been detected, so check by hand.",
    },
  },
  {
    ruleId: "a11ychk:captions-track",
    wcag: ["1.2.2"],
    kwcag: ["captions-for-multimedia"],
    level: "A",
    title: { ko: "동영상에 자막 트랙이 없습니다", en: "Video has no captions track" },
    guide: {
      ko: "소리가 있는 동영상에는 청각장애 사용자를 위한 자막이 필요합니다. `<video>`에 `<track kind=\"captions\">`를 추가하세요. 이미 별도(하드/외부) 자막이 있다면 통과이므로 직접 확인하세요.\n\n```html\n<video controls>\n  <source src=\"intro.mp4\" type=\"video/mp4\">\n  <track kind=\"captions\" src=\"intro.ko.vtt\" srclang=\"ko\" label=\"한국어\" default>\n</video>\n```",
      en: "A video with sound needs captions for deaf and hard-of-hearing users. Add `<track kind=\"captions\">` to the `<video>`. If separate (open or external) captions already exist, it passes, so check by hand.\n\n```html\n<video controls>\n  <source src=\"intro.mp4\" type=\"video/mp4\">\n  <track kind=\"captions\" src=\"intro.en.vtt\" srclang=\"en\" label=\"English\" default>\n</video>\n```",
    },
  },
  {
    ruleId: "a11ychk:markup-validity",
    wcag: ["4.1.1"],
    kwcag: ["valid-markup"],
    level: "A",
    title: { ko: "마크업 구조 오류가 있습니다", en: "Markup has structural errors" },
    guide: {
      ko: "원본 HTML에서 요소 열고 닫음·중첩·속성 선언 오류가 발견되었습니다. 브라우저는 오류를 임의로 복구해 렌더링하지만, 복구 결과가 브라우저·보조기기마다 다를 수 있어 스크린 리더가 콘텐츠를 잘못 읽는 원인이 됩니다. 위치는 원본 소스의 `행:열`로 표시됩니다.\n\n주요 유형:\n- 닫는 태그 누락 또는 잘못된 중첩(먼저 연 요소를 나중에 닫아야 함)\n- 한 요소에 같은 속성을 두 번 선언\n- 빈 요소가 아닌 태그의 자기 닫음(`<div/>`) — HTML에서는 무시되어 요소가 닫히지 않습니다\n\n```html\n<!-- 잘못된 예 -->\n<b><i>강조</b></i>\n<div class=\"a\" class=\"b\">중복 속성</div>\n<!-- 올바른 예 -->\n<b><i>강조</i></b>\n<div class=\"a b\">병합</div>\n```",
      en: "The scan found errors in the original HTML: unclosed or mis-nested elements and invalid attribute declarations. Browsers repair errors on their own when rendering, but the repaired result can differ between browsers and assistive technologies, which can make screen readers read the content incorrectly. Locations are shown as `line:column` in the original source.\n\nMain types:\n- A missing closing tag or wrong nesting (the element opened first must be closed last)\n- The same attribute declared twice on one element\n- A self-closing tag on a non-void element (`<div/>`), which HTML ignores, so the element is not closed\n\n```html\n<!-- Wrong -->\n<b><i>Emphasis</b></i>\n<div class=\"a\" class=\"b\">Duplicate attribute</div>\n<!-- Right -->\n<b><i>Emphasis</i></b>\n<div class=\"a b\">Merged</div>\n```",
    },
  },
  {
    ruleId: "a11ychk:duplicate-id",
    wcag: ["4.1.1"],
    kwcag: ["valid-markup"],
    level: "A",
    title: { ko: "문서 안에서 id가 중복됩니다", en: "Duplicate ids in the document" },
    guide: {
      ko: "id는 문서 안에서 고유해야 합니다. 중복되면 `label for`·`aria-labelledby`·앵커 이동·스크립트가 어느 요소를 가리킬지 보장되지 않습니다. axe의 duplicate-id 검사는 조작 요소·ARIA 참조 id만 보지만, 이 검사는 원본 소스의 모든 id를 봅니다. 위치는 원본 소스의 `행:열`로 표시됩니다.\n\n```html\n<!-- 잘못된 예 -->\n<section id=\"content\">…</section>\n<footer id=\"content\">…</footer>\n<!-- 올바른 예 -->\n<section id=\"content\">…</section>\n<footer id=\"footer\">…</footer>\n```",
      en: "An id must be unique within the document. When it is duplicated, `label for`, `aria-labelledby`, anchor jumps and scripts can point to the wrong element. The duplicate-id check in axe looks only at ids of interactive elements and ids referenced by ARIA, but this check looks at every id in the original source. Locations are shown as `line:column` in the original source.\n\n```html\n<!-- Wrong -->\n<section id=\"content\">…</section>\n<footer id=\"content\">…</footer>\n<!-- Right -->\n<section id=\"content\">…</section>\n<footer id=\"footer\">…</footer>\n```",
    },
  },
  {
    ruleId: "a11ychk:new-window",
    wcag: ["3.2.2"],
    kwcag: ["no-change-of-context-without-request"],
    level: "A",
    title: { ko: "새 창으로 열리는 링크에 안내가 없습니다", en: "Link opens a new window without notice" },
    guide: {
      ko: "`target=\"_blank\"`로 새 창(탭)이 열리는 링크는 사용자가 예측할 수 있도록 미리 알려야 합니다. 갑작스러운 새 창은 스크린 리더 사용자에게 특히 혼란을 줍니다. 링크 텍스트나 숨김 텍스트로 \"새 창 열림\"을 알리고, `rel=\"noopener\"`도 함께 지정하세요.\n\n```html\n<a href=\"…\" target=\"_blank\" rel=\"noopener\">\n  자료실<span class=\"sr-only\"> (새 창 열림)</span>\n</a>\n```",
      en: "A link that opens a new window (or tab) with `target=\"_blank\"` should say so in advance, so that users can predict it. A sudden new window is especially confusing for screen reader users. Announce \"opens in a new window\" in the link text or in hidden text, and also set `rel=\"noopener\"`.\n\n```html\n<a href=\"…\" target=\"_blank\" rel=\"noopener\">\n  Resources<span class=\"sr-only\"> (opens in a new window)</span>\n</a>\n```",
    },
  },
];

/**
 * 카탈로그에는 있지만 검사에서 돌지 않는 axe 규칙 — 우리가 고르는 태그(AXE_RUN_TAGS)가 없거나, 실험·폐기로
 * 분류됐거나, 지금 버전에 없다. axe는 태그로 고르면 기본으로 꺼 둔 규칙(target-size)도 돌린다. 예전 결과와 안내에 쓰는 설명이라 남기되 규칙 수에는 넣지 않는다. axe를 올리면 시험이 어긋남을 알린다.
 */
export const RULES_NOT_RUN: ReadonlySet<string> = new Set([
  "audio-caption",
  "color-contrast-enhanced",
  "css-orientation-lock",
  "duplicate-banner",
  "duplicate-id-active",
  "identical-links-same-purpose",
  "p-as-heading",
]);

/** 돌기는 하지만 위반으로 확정하지 않고 확인 필요로만 알리는 자체 규칙 — "자동 검출 가능"으로 세지 않는다 */
export const REVIEW_ONLY_RULES: ReadonlySet<string> = new Set([
  "a11ychk:captions-track",
  "a11ychk:consistent-navigation",
  "a11ychk:focus-visible",
  "a11ychk:link-text",
  "a11ychk:new-window",
  "a11ychk:skip-link",
  "a11ychk:target-size",
]);

export const RULE_BY_ID: ReadonlyMap<string, RuleCatalogEntry> = new Map(RULE_CATALOG.map((r) => [r.ruleId, r]));

/** axe 태그 목록에서 WCAG 성공기준 번호 추출 (예: wcag143 → 1.4.3) */
export function wcagFromTags(tags: string[]): string[] {
  const out: string[] = [];
  for (const tag of tags) {
    const m = tag.match(/^wcag(\d)(\d)(\d{1,2})$/);
    if (m) out.push(`${m[1]}.${m[2]}.${m[3]}`);
  }
  return out;
}

/** WCAG 2.2에서 폐기된 성공기준 — 4.1.1 Parsing은 WCAG 2.2에서 "Obsolete and removed"다 */
export const WCAG22_OBSOLETE: ReadonlySet<string> = new Set(["4.1.1"]);

/**
 * 규칙의 WCAG 2.2 성공기준 — WCAG 2.2 매트릭스 집계와 WCAG 2.2로만 읽는 출력(영어)이 쓴다.
 * wcag22가 있으면 그것을, 없으면 wcag에서 폐기된 기준(4.1.1)을 뺀다. 한국어 출력의 'WCAG' 표기와
 * KWCAG 축은 wcag를 그대로 쓴다(바뀌지 않는다).
 */
export function wcag22Criteria(entry: Pick<RuleCatalogEntry, "wcag" | "wcag22">): string[] {
  return entry.wcag22 ?? entry.wcag.filter((sc) => !WCAG22_OBSOLETE.has(sc));
}

/**
 * WCAG 2.2로 읽을 때만 권고가 되는 규칙 — 기존 매핑은 있지만(그래서 저장된 bestPractice에는 없다)
 * 그 기준이 모두 폐기된 규칙. 예: 마크업 오류·문서 id 중복(4.1.1). KWCAG에서는 여전히 위반이다.
 */
export function isWcag22OnlyAdvisory(entry: Pick<RuleCatalogEntry, "wcag" | "wcag22">): boolean {
  return entry.wcag.length > 0 && wcag22Criteria(entry).length === 0;
}

/**
 * 카탈로그 조회 — 미등록 규칙이면 axe 태그에서 WCAG를 추출해 기본 항목 생성.
 * 새 axe 버전이 규칙을 추가해도 보고서가 깨지지 않게 하는 안전망.
 */
export function getRuleEntry(ruleId: string, tags: string[] = []): RuleCatalogEntry {
  const found = RULE_BY_ID.get(ruleId);
  if (found) return found;
  const wcag = wcagFromTags(tags);
  return {
    ruleId,
    wcag,
    kwcag: [],
    level: tags.includes("wcag2aa") || tags.some((t) => /^wcag2\d+aa$/.test(t)) ? "AA" : tags.includes("best-practice") ? "BP" : "A",
    title: { ko: `접근성 규칙 위반: ${ruleId}`, en: `Accessibility rule violation: ${ruleId}` },
    guide: {
      ko: "이 규칙은 아직 한국어 가이드가 준비되지 않았습니다. 위반 요약과 axe-core 도움말 링크를 참고해 주세요. (가이드 기여를 환영합니다: github.com/a11ychk)",
      en: "No localized guide yet — see the axe-core help link.",
    },
  };
}
