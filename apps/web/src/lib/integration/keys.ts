import { createHash, randomBytes } from "node:crypto";

/**
 * 연동 키 형식 — `a11y_` + 32바이트 난수(base64url, 43자). 전체 48자.
 * 원문은 발급 응답에서 한 번만 보여 주고, DB에는 SHA-256 hex와 앞 12자(표시용)만 저장한다(0042).
 * 원문이 256비트 난수라 해시에 솔트·느린 KDF가 필요 없다(사전 공격 대상이 아님).
 */
export const KEY_PREFIX = "a11y_";
const KEY_RANDOM_BYTES = 32;
/** 화면에 보여 줄 앞부분 길이 — `a11y_` + 난수 7자. 키를 구분할 만큼만, 추측에 도움 되지 않을 만큼 짧게 */
export const KEY_DISPLAY_LENGTH = 12;
const KEY_PATTERN = /^a11y_[A-Za-z0-9_-]{43}$/;

export interface GeneratedKey {
  /** 원문 — 사용자에게 한 번만 보여 준다. 저장·기록 금지 */
  plaintext: string;
  hash: string;
  prefix: string;
}

export function hashKey(plaintext: string): string {
  return createHash("sha256").update(plaintext, "utf8").digest("hex");
}

export function keyDisplayPrefix(plaintext: string): string {
  return plaintext.slice(0, KEY_DISPLAY_LENGTH);
}

export function generateKey(): GeneratedKey {
  const plaintext = KEY_PREFIX + randomBytes(KEY_RANDOM_BYTES).toString("base64url");
  return { plaintext, hash: hashKey(plaintext), prefix: keyDisplayPrefix(plaintext) };
}

export function isWellFormedKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

/**
 * Authorization 헤더에서 연동 키를 꺼낸다. `Bearer a11y_...` 형식이 아니면 null.
 * 형식이 틀린 값은 DB를 조회하지 않고 거른다.
 */
export function extractBearerKey(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!m) return null;
  return isWellFormedKey(m[1]) ? m[1] : null;
}
