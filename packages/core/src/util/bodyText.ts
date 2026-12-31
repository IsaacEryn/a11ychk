/**
 * 응답 본문을 maxBytes까지만 읽어 글로 돌려준다.
 *
 * `(await res.text()).slice(0, n)`은 자르기 전에 본문을 모두 메모리에 올린다. 압축된 응답은 풀면 수백 배가
 * 되므로 작은 응답 하나로 함수 메모리를 다 쓸 수 있다. 여기서는 상한을 넘는 순간 받기를 그만둔다.
 */
export async function readBodyText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let left = maxBytes;
  while (left > 0) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    const chunk = value.byteLength > left ? value.subarray(0, left) : value;
    left -= chunk.byteLength;
    text += decoder.decode(chunk, { stream: true });
  }
  await reader.cancel().catch(() => undefined);
  return text;
}
