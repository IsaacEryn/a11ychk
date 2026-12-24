/**
 * 긴 안내문에서 앞부분만 보여 줄 때 쓴다. 글자 수로 자르면 "If you can'"처럼 낱말 가운데서 끊긴다.
 * 한도 안에서 끝나는 문장까지 보여 주고, 그런 문장이 없으면(또는 너무 짧으면) 낱말 사이에서 자르고 줄임표를 붙인다.
 */
export function leadText(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const sentenceEnd = Math.max(...[...head.matchAll(/[.!?](?=\s)/g)].map((m) => m.index + 1), 0);
  if (sentenceEnd >= max / 2) return head.slice(0, sentenceEnd);
  const clipped = text.slice(0, max - 1);
  const space = /\s/.test(text[max - 1]!) ? max - 1 : clipped.lastIndexOf(" ");
  return `${(space > 0 ? clipped.slice(0, space) : clipped).trimEnd()}…`;
}
