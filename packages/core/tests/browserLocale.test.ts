import { describe, expect, it } from "vitest";
import type { Browser } from "playwright-core";
import {
  DEFAULT_BROWSER_LOCALE,
  browserLocaleFor,
  crawlerHeadersFor,
  normalizeBrowserLocale,
} from "../src/scanner/browserLocale";
import { scanUrls } from "../src/scanner/scanUrls";

describe("검사 브라우저 locale — 요청 언어를 따른다", () => {
  it("en만 en-US, ko·미지정·모르는 값은 예전 고정값 ko-KR", () => {
    expect(browserLocaleFor("en")).toBe("en-US");
    expect(browserLocaleFor("ko")).toBe("ko-KR");
    expect(browserLocaleFor(undefined)).toBe("ko-KR");
    expect(browserLocaleFor(null)).toBe("ko-KR");
    expect(browserLocaleFor("EN")).toBe("ko-KR");
    expect(DEFAULT_BROWSER_LOCALE).toBe("ko-KR");
  });

  it("저장값 정규화 — en-US만 살리고 나머지는 ko-KR", () => {
    expect(normalizeBrowserLocale("en-US")).toBe("en-US");
    expect(normalizeBrowserLocale("ko-KR")).toBe("ko-KR");
    expect(normalizeBrowserLocale(undefined)).toBe("ko-KR");
    expect(normalizeBrowserLocale("fr-FR")).toBe("ko-KR");
    expect(normalizeBrowserLocale(42)).toBe("ko-KR");
  });

  it("표본 수집 머리글 — ko-KR은 아무것도 더하지 않고 en-US만 Accept-Language", () => {
    expect(crawlerHeadersFor("ko-KR")).toEqual({});
    expect(crawlerHeadersFor("en-US")).toEqual({ "accept-language": "en-US" });
  });
});

describe("scanUrls — 브라우저 문맥에 locale을 넘긴다", () => {
  // 페이지를 열자마자 실패시켜 newContext에 넘긴 옵션만 본다
  function fakeBrowser(seen: Record<string, unknown>[]): Browser {
    const page = { goto: async () => { throw new Error("stop"); }, close: async () => {} };
    const context = { newPage: async () => page, close: async () => {} };
    return {
      newContext: async (opts: Record<string, unknown>) => { seen.push(opts); return context; },
      close: async () => {},
    } as unknown as Browser;
  }

  it("locale을 주지 않으면 ko-KR(예전 동작)", async () => {
    const seen: Record<string, unknown>[] = [];
    await scanUrls(["http://example.invalid/"], { launch: async () => fakeBrowser(seen), maxUrls: 1 });
    expect(seen[0]?.locale).toBe("ko-KR");
  });

  it("browserLocaleFor('en')을 넘기면 en-US로 연다", async () => {
    const seen: Record<string, unknown>[] = [];
    await scanUrls(["http://example.invalid/"], { launch: async () => fakeBrowser(seen), maxUrls: 1, locale: browserLocaleFor("en") });
    expect(seen[0]?.locale).toBe("en-US");
  });
});
