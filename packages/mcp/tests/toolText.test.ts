/**
 * 도구 목록(tools/list)의 제목·설명·입력 스키마 describe와 서버 instructions는 영어 한 벌이다.
 * 한글이 없어야 하고, 한국어 사용자의 AI가 결과 언어(lang)를 알 수 있어야 한다.
 */
import { describe, expect, it } from "vitest";
import { SERVER_INSTRUCTIONS } from "../src/funnel";
import { TOOLS } from "../src/tools";
import { hangulLeaks } from "./helpers/langFixtures";

/** 입력 스키마의 describe 문구 — 서버가 tools/list에 싣는 값과 같다 */
function schemaDescriptions(shape: Record<string, { description?: string }>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(shape).map(([key, schema]) => [key, schema.description]));
}

const entries = Object.entries(TOOLS);

describe("tools/list 문구", () => {
  it("도구는 9종이다", () => {
    expect(entries.map(([name]) => name).sort()).toEqual([
      "crawl_sample",
      "get_fix_guide",
      "kwcag_checkpoint",
      "scan_dir",
      "scan_page",
      "scan_pages",
      "score_dir",
      "score_pages",
      "wcag_criterion",
    ]);
  });

  it.each(entries)("%s: 제목·설명·입력 설명에 한글이 없다", (_name, tool) => {
    expect(hangulLeaks(tool.title)).toEqual([]);
    expect(hangulLeaks(tool.description)).toEqual([]);
    const described = schemaDescriptions(tool.inputSchema as Record<string, { description?: string }>);
    for (const [key, text] of Object.entries(described)) {
      expect(text, `${key}에 describe가 있어야 한다`).toBeTruthy();
      expect(hangulLeaks(text)).toEqual([]);
    }
  });

  it.each(entries)("%s: 결과가 기본 한국어이고 lang \"en\"이 영어라고 알린다", (_name, tool) => {
    expect(tool.description).toContain("Results are in Korean by default");
    expect(tool.description).toContain('pass lang "en" for English');
    expect(tool.description).toContain("A11YCHK_LANG");
    const lang = schemaDescriptions(tool.inputSchema as Record<string, { description?: string }>).lang ?? "";
    expect(lang).toContain('"ko" (default)');
    expect(lang).toContain('"en" returns English');
    expect(lang).toContain("A11YCHK_LANG");
  });

  it("보장·인증을 약속하는 표현이 없다", () => {
    const all = [SERVER_INSTRUCTIONS, ...entries.map(([, t]) => t.title + t.description)].join("\n");
    expect(all).not.toMatch(/guarantee|certified|\bcompliant\b|ensures? (?:compliance|conformance)/i);
  });

  it("get_fix_guide 설명은 모든 규칙에 코드 예시가 있다고 약속하지 않는다", () => {
    expect(TOOLS.get_fix_guide.description).toContain("Guides include code examples where relevant");
    expect(TOOLS.get_fix_guide.description).not.toMatch(/every rule|all rules/i);
  });
});

describe("SERVER_INSTRUCTIONS", () => {
  it("한글이 없다", () => {
    expect(hangulLeaks(SERVER_INSTRUCTIONS)).toEqual([]);
  });

  it("결과가 기본 한국어이고, 영어로 일하는 사용자에게는 lang \"en\"을 넘기라고 알린다", () => {
    expect(SERVER_INSTRUCTIONS).toContain('default to Korean (lang "ko")');
    expect(SERVER_INSTRUCTIONS).toContain('pass lang "en" on every call');
    expect(SERVER_INSTRUCTIONS).toContain("A11YCHK_LANG");
  });

  it("영어·한국어 서비스 링크를 모두 싣고 유입 계측이 붙는다", () => {
    expect(SERVER_INSTRUCTIONS).toContain("https://www.a11ychk.com/en?utm_source=mcp&utm_medium=instructions");
    expect(SERVER_INSTRUCTIONS).toContain("https://www.a11ychk.com/ko?utm_source=mcp&utm_medium=instructions");
  });
});
