/**
 * axe의 검사 문장이 한국어 로케일(공식 + 보충)에 모두 있는지 본다. axe는 로케일을 합칠 때 fail 묶음을
 * 통째로 바꾸므로, 번역에 없는 실패 문장은 엉뚱한 기본 문장으로 바뀐다.
 */
import { createRequire } from "node:module";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { AXE_KO_SUPPLEMENT, completeAxeKoLocale } from "../src/scanner/axeKoLocale";

type Messages = string | Record<string, string>;
type Checks = Record<string, Record<string, Messages | undefined>>;

const official = createRequire(import.meta.url)("axe-core/locales/ko.json") as { checks: Checks };
const ko = completeAxeKoLocale(official).checks;
const en = (axe as unknown as { _audit: { data: { checks: Record<string, { messages: Record<string, Messages> }> } } })._audit.data.checks;

/** 공식 번역이 한 문장으로 모든 경우를 덮은 것 — 문장이 맞으므로 그대로 쓴다 */
const COVERED_BY_ONE_SENTENCE = new Set(["link-in-text-block", "td-headers-attr"]);

const placeholders = (text: string) => [...text.matchAll(/\$\{\s*data\.?(\w*)\s*\}/g)].map((m) => m[1]).sort();

describe("axe 한국어 로케일", () => {
  it("실패·확인 필요 문장이 빠짐없이 한국어로 있다", () => {
    const missing: string[] = [];
    for (const [id, check] of Object.entries(en)) {
      for (const kind of ["fail", "incomplete"] as const) {
        const source = check.messages[kind];
        if (!source) continue;
        const target = ko[id]?.[kind];
        if (typeof source === "string") {
          if (!target) missing.push(`${id}.${kind}`);
        } else if (typeof target !== "object") {
          if (!target || !COVERED_BY_ONE_SENTENCE.has(id)) missing.push(`${id}.${kind}`);
        } else {
          for (const key of Object.keys(source)) if (!target[key]) missing.push(`${id}.${kind}.${key}`);
        }
      }
    }
    expect(missing, "packages/core/src/scanner/axeKoLocale.ts에 문장을 더할 것").toEqual([]);
  });

  it("보충한 문장은 지금 axe에 있는 검사이고, 원문과 같은 값을 채운다", () => {
    for (const [id, kinds] of Object.entries(AXE_KO_SUPPLEMENT)) {
      for (const [kind, message] of Object.entries(kinds) as [string, Messages][]) {
        const source = en[id]?.messages[kind];
        const pairs: [string, string | undefined][] =
          typeof message === "string"
            ? [[message, typeof source === "string" ? source : undefined]]
            : Object.entries(message).map(([key, text]) => [text, typeof source === "object" ? source[key] : undefined]);
        for (const [text, original] of pairs) {
          expect(original, `${id}.${kind}`).toBeTypeOf("string");
          expect(placeholders(text), text).toEqual(placeholders(original!));
        }
      }
    }
  });

  it("공식 번역은 그대로 두고 원본 객체도 바꾸지 않는다", () => {
    const before = JSON.stringify(official);
    const merged = completeAxeKoLocale(official).checks["color-contrast"]!;
    expect((merged.fail as Record<string, string>).default).toBe((official.checks["color-contrast"]!.fail as Record<string, string>).default);
    expect((merged.incomplete as Record<string, string>).bgImage).toContain("배경 이미지");
    expect(JSON.stringify(official)).toBe(before);
  });
});
