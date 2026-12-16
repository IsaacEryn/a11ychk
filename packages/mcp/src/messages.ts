/**
 * 언어별 안내문 공용 조각 — 도구 결과·오류·명령 출력이 요청한 언어(lang)로 나가게 한다.
 *
 * 한국어(기본) 문장은 이 서버가 지금까지 내던 것과 글자 하나 다르지 않아야 한다. 영어를 더할 때
 * 한국어 쪽을 건드리지 않는다.
 */

import { localizeCoreMessage } from "@a11ychk/core";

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
 * core가 던지는 한국어 오류 문장의 영어판 — core의 문장 틀(CORE_MESSAGES)로 옮긴다. 한국어 요청이거나,
 * 한글이 사용자의 경로·주소 인용에만 있는 영어 문장(Playwright·Node 오류)은 그대로, 틀을 모르는 한국어
 * 문장은 일반 문구로 — 영어 경로에 한글을 내보내지 않는다. 검사하지 못한 페이지의 사유(failedUrls)도 이것을 거친다.
 */
export function coreErrorText(message: string, lang: Lang): string {
  return localizeCoreMessage(message, lang);
}

/** 검사하지 못한 페이지 목록을 요청한 언어로 — 사유만 바꾸고 주소는 그대로 */
export function localizeFailedUrls<T extends { url: string; reason: string }>(failed: T[], lang: Lang): T[] {
  return lang === "en" ? failed.map((f) => ({ ...f, reason: localizeCoreMessage(f.reason, lang) })) : failed;
}
