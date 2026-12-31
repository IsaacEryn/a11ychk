import { describe, expect, it } from "vitest";
import { detectTechnologies } from "../src/crawler/buildSample";
import { extractDeclaredCanonical, extractLinks, fetchSitemapEntries } from "../src/crawler/collectPages";
import { isPathAllowed } from "../src/security/robots";
import { readBodyText } from "../src/util/bodyText";
import { readStartTags } from "../src/util/htmlTags";

/** 남의 사이트가 준 글로 함수를 오래 붙잡을 수 없어야 한다. 제곱으로 도는 구현이면 수십 초가 걸리는 크기다. */
const LIMIT_MS = 1_500;
async function within(run: () => unknown) {
  const started = performance.now();
  await run();
  expect(performance.now() - started).toBeLessThan(LIMIT_MS);
}
const xml = (body: string) => async () => new Response(body, { headers: { "content-type": "application/xml" } });

describe("입력 길이에 비례하는 시간으로 읽는다", () => {
  it("별이 많은 robots 규칙", () =>
    within(() => expect(isPathAllowed({ disallow: [`/${"*a".repeat(500)}*b`], allow: [] }, `/${"a".repeat(2000)}`)).toBe(true)));

  it("닫히지 않은 태그가 많은 HTML", () =>
    within(() => {
      expect(extractLinks("<a ".repeat(900_000), "https://e.com/")).toEqual([]);
      expect(extractDeclaredCanonical("<link rel=".repeat(280_000))).toBeNull();
      expect(detectTechnologies("<link ".repeat(480_000))).toEqual(["HTML"]);
    }));

  it("닫히지 않은 블록과 긴 공백이 든 sitemap", () =>
    within(async () => {
      expect(await fetchSitemapEntries("https://e.com", xml("<url>".repeat(390_000)))).toEqual([]);
      expect(await fetchSitemapEntries("https://e.com", xml(`<url><loc>${" ".repeat(1_900_000)}x`))).toEqual([]);
      expect(await fetchSitemapEntries("https://e.com", xml("<loc>".repeat(390_000)))).toEqual([]);
    }));
});

describe("robots 와일드카드", () => {
  const blocked = (pattern: string, path: string) => !isPathAllowed({ disallow: [pattern], allow: [] }, path);
  it.each([
    ["/a*b", "/a/x/b/c", true],
    ["/a*b$", "/a/b/c", false],
    ["/a*b$", "/a/b/x/b", true],
    ["/a$", "/a", true],
    ["/a$", "/ab", false],
    ["*", "/x", true],
    ["/*$", "/x", true],
    ["/ab*ba$", "/aba", false],
    ["/a**b", "/ab", true],
    ["/a.b", "/axb", false],
  ])("%s 는 %s 를 막는가: %s", (pattern, path, expected) => expect(blocked(pattern, path)).toBe(expected));
});

describe("readStartTags", () => {
  const read = (html: string, ...names: string[]) => [...readStartTags(html, names)].map((t) => Object.fromEntries(t.attrs));
  it("따옴표 안의 >, 따옴표 없는 값, 값 없는 속성, 대문자를 읽는다", () => {
    expect(read(`<A title="a > b" HREF='/x' download>`, "a")).toEqual([{ title: "a > b", href: "/x", download: "" }]);
    expect(read("<a href=/y class = z>", "a")).toEqual([{ href: "/y", class: "z" }]);
    expect(read("<br/><a/><abbr title=x>", "a")).toEqual([{}]);
  });
  it("같은 속성이 거듭되면 처음 것을 쓴다", () => expect(read(`<a href="/1" href="/2">`, "a")).toEqual([{ href: "/1" }]));
});

describe("readBodyText", () => {
  it("상한까지만 받고 받기를 그만둔다", async () => {
    let sent = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        sent += 1000;
        c.enqueue(new Uint8Array(1000).fill(97));
      },
      cancel() {
        cancelled = true;
      },
    });
    expect(await readBodyText(new Response(body), 2500)).toBe("a".repeat(2500));
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(10_000);
  });
  it("여러 조각으로 나뉜 한글을 온전히 읽는다", async () => {
    const bytes = new TextEncoder().encode("가나다");
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes) c.enqueue(Uint8Array.of(b));
        c.close();
      },
    });
    expect(await readBodyText(new Response(body), 100)).toBe("가나다");
  });
  it("본문이 없으면 빈 글", async () => expect(await readBodyText(new Response(null, { status: 204 }), 10)).toBe(""));
});
