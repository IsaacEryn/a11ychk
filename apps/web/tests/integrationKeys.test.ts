import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { KEY_DISPLAY_LENGTH, extractBearerKey, generateKey, hashKey, isWellFormedKey } from "../src/lib/integration/keys";

describe("연동 키 생성·해시", () => {
  it("a11y_ + base64url 43자, 해시는 원문의 SHA-256 hex, 앞부분은 12자", () => {
    const k = generateKey();
    expect(k.plaintext).toMatch(/^a11y_[A-Za-z0-9_-]{43}$/);
    expect(k.hash).toBe(createHash("sha256").update(k.plaintext).digest("hex"));
    expect(k.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(k.prefix).toBe(k.plaintext.slice(0, KEY_DISPLAY_LENGTH));
    expect(k.prefix.startsWith("a11y_")).toBe(true);
  });

  it("발급마다 다른 키", () => {
    const keys = new Set(Array.from({ length: 50 }, () => generateKey().plaintext));
    expect(keys.size).toBe(50);
  });

  it("해시는 결정적이다", () => {
    expect(hashKey("a11y_x")).toBe(hashKey("a11y_x"));
    expect(hashKey("a11y_x")).not.toBe(hashKey("a11y_y"));
  });

  it("형식 검사", () => {
    expect(isWellFormedKey(generateKey().plaintext)).toBe(true);
    expect(isWellFormedKey("a11y_short")).toBe(false);
    expect(isWellFormedKey("sk_" + "a".repeat(45))).toBe(false);
    expect(isWellFormedKey("a11y_" + "a".repeat(42) + "!")).toBe(false);
  });
});

describe("Authorization 헤더 파싱", () => {
  const key = generateKey().plaintext;
  it("Bearer 키를 꺼낸다(대소문자·끝 공백 관용)", () => {
    expect(extractBearerKey(`Bearer ${key}`)).toBe(key);
    expect(extractBearerKey(`bearer ${key}  `)).toBe(key);
  });
  it("없거나 형식이 틀리면 null", () => {
    expect(extractBearerKey(null)).toBeNull();
    expect(extractBearerKey("")).toBeNull();
    expect(extractBearerKey(key)).toBeNull();
    expect(extractBearerKey(`Basic ${key}`)).toBeNull();
    expect(extractBearerKey("Bearer eyJhbGciOi.supabase.jwt")).toBeNull();
    expect(extractBearerKey(`Bearer ${key} extra`)).toBeNull();
  });
});
