/**
 * 언어별 안내문 공용 조각 — 도구 결과·오류·명령 출력이 요청한 언어(lang)로 나가게 한다.
 *
 * 한국어(기본) 문장은 이 서버가 지금까지 내던 것과 글자 하나 다르지 않아야 한다. 영어를 더할 때
 * 한국어 쪽을 건드리지 않는다.
 */

export type Lang = "ko" | "en";

const HANGUL = /[ㄱ-ㆎ가-힣]/;

/** 한국어 문장과 영어 문장 중 요청한 언어의 것을 고른다 */
export const pick = (lang: Lang, ko: string, en: string): string => (lang === "en" ? en : ko);

/**
 * 명령줄 인자에서 --lang 값을 미리 읽는다. 인자 해석이 실패하거나 --help를 받았을 때도 안내문을
 * 요청한 언어로 내려고, 해석과 따로 본다. 값이 en이 아니면 ko다.
 */
export function langFromArgv(argv: readonly string[]): Lang {
  const i = argv.lastIndexOf("--lang");
  return i >= 0 && argv[i + 1] === "en" ? "en" : "ko";
}

/**
 * 따옴표로 감싼 값, 주소(scheme://…), 경로(빗금이 든 토큰)를 지운 문장. 영어 오류가 사용자의 한글
 * 경로·주소를 인용하는 것과, 한국어 문장 자체를 가르려고 쓴다.
 */
function withoutQuotedValues(message: string): string {
  return message
    .replace(/"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”/g, " ")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, " ")
    .replace(/\S*[\\/]\S*/g, " ");
}

/**
 * core가 던지는 한국어 오류 문장의 영어판. core는 오류를 한국어로 던지는데(웹 서비스의 1차 언어),
 * 영어 요청에서는 그대로 내보내지 않는다. core의 한국어 문장(알려진 틀)만 영어로 바꾸고, 틀을 모르는
 * 한국어 문장은 일반 문구로 바꾼다 — 영어 경로에 한글을 내보내지 않는다. 한국어 요청이거나, 한글이
 * 사용자의 경로·주소 인용에만 있는 영어 문장(Playwright·Node 오류)은 그대로 둔다.
 */
export function coreErrorText(message: string, lang: Lang): string {
  if (lang !== "en" || !HANGUL.test(message)) return message;
  const rules: [RegExp, (m: RegExpExecArray) => string][] = [
    [/^올바르지 않은 URL: ([\s\S]*)$/, (m) => `Invalid URL: ${m[1]}`],
    [/^해당 페이지는 robots\.txt에서 크롤링을 허용하지 않습니다\.$/, () => "robots.txt does not allow crawling this page."],
    [/^리다이렉트가 (\d+)번을 넘었습니다: ([\s\S]*)$/, (m) => `More than ${m[1]} redirects: ${m[2]}`],
    [/^http\(s\)가 아닌 주소로 리다이렉트합니다: ([\s\S]*)$/, (m) => `Redirects to a non-http(s) address: ${m[1]}`],
    [/^다시 해석되지 않는 주소로 리다이렉트합니다: ([\s\S]*)$/, (m) => `Redirects to an address that cannot be parsed again: ${m[1]}`],
  ];
  for (const [re, en] of rules) {
    const m = re.exec(message);
    if (m) return en(m);
  }
  // 인용된 경로·주소 밖에 한글이 없으면 영어 오류가 사용자 값을 인용한 것이다
  if (!/^\s*[ㄱ-ㆎ가-힣]/.test(message) && !HANGUL.test(withoutQuotedValues(message))) return message;
  return "The underlying error message is available only in Korean.";
}
