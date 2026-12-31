/**
 * HTML 문자열에서 시작 태그를 차례로 읽는다 — DOM 없이, 입력 길이에 비례하는 시간으로.
 *
 * 남의 사이트가 준 HTML을 `/<a\b[^>]*…>/g` 같은 정규식으로 훑으면 닫히지 않은 태그가 많을 때 시작점마다
 * 끝까지 다시 읽어 시간이 길이의 제곱으로 늘어난다. 여기서는 읽은 곳을 다시 읽지 않는다.
 */
export interface StartTag {
  /** 소문자 태그 이름 */
  name: string;
  /** 원문 그대로의 태그 (`<`부터 `>`까지) */
  raw: string;
  /** 소문자 속성 이름 → 원문 값(문자 참조는 풀지 않는다). 같은 이름이 거듭되면 처음 것 */
  attrs: Map<string, string>;
}

const isSpace = (c: string) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";

/** names에 든 태그만 돌려준다. 끝나지 않은 태그를 만나면 거기서 멈춘다(브라우저도 그 뒤를 태그로 보지 않는다). */
export function* readStartTags(html: string, names: readonly string[]): Generator<StartTag> {
  const open = new RegExp(`<(${names.join("|")})(?=[\\s/>])`, "gi");
  let m: RegExpExecArray | null;
  while ((m = open.exec(html)) !== null) {
    const attrs = new Map<string, string>();
    let i = open.lastIndex;
    while (i < html.length && html[i] !== ">") {
      if (isSpace(html[i]!) || html[i] === "/") {
        i++;
        continue;
      }
      const nameStart = i++;
      while (i < html.length && !isSpace(html[i]!) && html[i] !== "/" && html[i] !== ">" && html[i] !== "=") i++;
      const name = html.slice(nameStart, i).toLowerCase();
      while (i < html.length && isSpace(html[i]!)) i++;
      let value = "";
      if (html[i] === "=") {
        i++;
        while (i < html.length && isSpace(html[i]!)) i++;
        const quote = html[i];
        if (quote === '"' || quote === "'") {
          const end = html.indexOf(quote, i + 1);
          if (end === -1) return;
          value = html.slice(i + 1, end);
          i = end + 1;
        } else {
          const valueStart = i;
          while (i < html.length && !isSpace(html[i]!) && html[i] !== ">") i++;
          value = html.slice(valueStart, i);
        }
      }
      if (!attrs.has(name)) attrs.set(name, value);
    }
    if (i >= html.length) return;
    yield { name: m[1]!.toLowerCase(), raw: html.slice(m.index, i + 1), attrs };
    open.lastIndex = i + 1;
  }
}
