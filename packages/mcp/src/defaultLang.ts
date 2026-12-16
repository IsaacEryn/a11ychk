/**
 * 도구 결과의 기본 언어 — 우선순위는 lang 인자 > 환경 변수 A11YCHK_LANG(ko|en) > ko.
 *
 * 도구를 부르는 AI가 lang을 넘기지 않아도 영어로만 일하는 사용자는 MCP 설정의 env에 한 줄
 * (A11YCHK_LANG=en)을 넣어 기본값을 영어로 고를 수 있다. 설정하지 않으면 예전과 같이 ko다.
 * 서버(server.ts)는 불러오는 순간 stdio에 붙으므로, 값을 정하는 순수 부분을 여기 두어 시험한다.
 */
import type { Lang } from "./messages";

/** 기본 언어를 고르는 환경 변수 이름 */
export const LANG_ENV = "A11YCHK_LANG";

export interface EnvLang {
  /** 환경 변수가 정한 언어. 설정이 없거나 잘못된 값이면 null */
  lang: Lang | null;
  /** 잘못된 값을 무시했다고 알리는 영어 한 줄(stderr용). 문제가 없으면 null */
  warning: string | null;
}

/** 환경 변수 값을 읽는다 — 빈 값은 설정하지 않은 것으로 보고, 잘못된 값은 무시하며 경고를 돌려준다 */
export function readEnvLang(value: string | undefined): EnvLang {
  const trimmed = (value ?? "").trim();
  if (trimmed === "") return { lang: null, warning: null };
  const lower = trimmed.toLowerCase();
  if (lower === "ko" || lower === "en") return { lang: lower, warning: null };
  return {
    lang: null,
    warning: `a11ychk: ignoring invalid ${LANG_ENV} value ${JSON.stringify(trimmed.slice(0, 40))} (expected "ko" or "en"); results default to Korean.`,
  };
}

/** 이번 호출의 결과 언어 — 인자가 있으면 언제나 인자가 이긴다 */
export function resolveLang(requested: Lang | undefined, envLang: Lang | null): Lang {
  return requested ?? envLang ?? "ko";
}
