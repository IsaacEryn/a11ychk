/**
 * 도구가 돌려주는 오류·안내 문구 — 요청한 언어(lang)로 만든다. 서버(server.ts)는 불러오는 순간 stdio에
 * 붙으므로, 문구를 만드는 부분을 여기 두어 시험한다. 한국어 문장은 예전과 글자 하나 다르지 않다.
 */
import { BrowserMissingError } from "./browser";
import { coreErrorText, pick, type Lang } from "./messages";

const detail = (e: unknown, lang: Lang): string => coreErrorText((e as Error).message ?? String(e), lang);

/** 브라우저 부재는 프로토콜 에러가 아니라 설치 안내가 담긴 도구 결과로 돌려준다 */
export function scanFailureText(e: unknown, lang: Lang): string {
  if (e instanceof BrowserMissingError) return e.messageFor(lang);
  return `${pick(lang, "검사 실행 실패", "Scan failed")}: ${detail(e, lang)}`;
}

export function collectFailureText(e: unknown, lang: Lang): string {
  return `${pick(lang, "디렉터리 수집 실패", "Could not collect the directory")}: ${detail(e, lang)}`;
}

export function crawlFailureText(e: unknown, lang: Lang): string {
  return `${pick(lang, "표본 수집 실패", "Sample collection failed")}: ${detail(e, lang)}`;
}

export function checkpointNotFoundText(key: string, lang: Lang): string {
  return pick(
    lang,
    `KWCAG 검사항목을 찾지 못했습니다: "${key}" — 일련번호(예: 8), 공식 번호(예: 5.4.3) 또는 슬러그(예: text-contrast)로 지정해 주세요.`,
    `Could not find the KWCAG checkpoint: "${key}" — specify it by serial number (e.g. 8), official number (e.g. 5.4.3) or slug (e.g. text-contrast).`,
  );
}

/** scan_pages가 상한을 넘는 요청의 앞부분만 검사했을 때 결과 앞에 붙이는 안내 */
/** 폴더를 끝까지 검사하지 못했다 — 결과가 폴더 전체의 것으로 읽히지 않게 맨 앞에 둔다 */
export function dirTruncatedNote(scanned: number, lang: Lang): string {
  return pick(
    lang,
    `폴더에 파일이 많아 앞 ${scanned}쪽만 검사했습니다. 나머지는 이 결과에 들어 있지 않으니 하위 폴더로 나눠 검사하세요.\n\n`,
    `The folder has more files than one run takes, so only the first ${scanned} were scanned. The rest are not in this result; scan the subfolders separately.\n\n`,
  );
}

export function scanTruncatedNote(requested: number, max: number, lang: Lang): string {
  return pick(
    lang,
    `요청 ${requested}개 중 앞 ${max}개만 검사했습니다. ` +
      `이 규모부터는 a11ychk.com의 사이트 단위 검사(표본 자동 수집 + 통합 보고서)가 적합합니다.\n\n`,
    `Of the ${requested} URLs requested, only the first ${max} were scanned. ` +
      `Beyond this size, the site-wide scan on a11ychk.com (automatic sampling + consolidated report) is a better fit.\n\n`,
  );
}
