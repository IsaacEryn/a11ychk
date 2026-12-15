/**
 * 수치를 잴 대상 목록 다듬기 — 겹치는 주소를 빼고 상한에 맞춘다. 순수 함수.
 *
 * 한 번 호출은 결과물 하나(한 사이트)를 잰다. 같은 페이지가 두 번 들어가면 검사 페이지 수만
 * 늘고, 제목이 같은 페이지가 둘이 되어 사이트 수준 검사(제목 중복)가 없는 위반을 만든다.
 * 파일과 그 파일이 든 폴더를 함께 주면 이렇게 겹친다.
 */

/** 겹치는 주소를 뺀다. 처음 나온 것을 남기고 순서를 지킨다 */
export function uniqueUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const url of urls) {
    const key = normalized(url);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(url);
  }
  return out;
}

/**
 * 적는 법만 다른 같은 주소(대문자 호스트, 빠진 끝 빗금)를 하나로 본다. 해시는 떼지 않는다 —
 * 해시로 화면을 가르는 앱(`/#/apply`, `/#/done`)에서는 해시가 다르면 다른 페이지다.
 */
function normalized(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

/**
 * 겹치는 주소를 뺀 뒤 상한에 맞춘다.
 * @returns truncated — 상한을 넘어 뒤쪽 대상을 버렸으면 true. 결과에 실어 알려야 한다
 */
export function planTargets(urls: string[], maxUrls: number): { targets: string[]; truncated: boolean } {
  const unique = uniqueUrls(urls);
  return { targets: unique.slice(0, maxUrls), truncated: unique.length > maxUrls };
}
