/**
 * crawl_sample — 대표 페이지 표본 수집 (buildSample 재사용, 브라우저 불필요).
 *
 * fetcher로 SSRF 가드 없는 core의 localFetch를 주입한다. buildSample의 기본 fetcher는
 * SSRF 가드(guardedFetch)라 localhost를 차단하는데, 이 서버의 핵심 용도가 배포 전 localhost
 * 검사다. SSRF 가드는 SaaS(남의 서버에서 임의 URL을 fetch)의 관심사이고, 로컬
 * 도구는 사용자 자신의 권한으로 도니 GitHub Action과 같은 기준을 적용한다.
 * undici fetch를 그대로 쓰지 않는 이유는 localFetch 주석 참고 — 리다이렉트 하나로 서버가 죽을 수 있다.
 * robots.txt 존중은 buildSample 내부에서 그대로 동작한다.
 */
import { browserLocaleFor, buildSample, crawlerHeadersFor, formatSampleMethod, localFetch, type SampleResult } from "@a11ychk/core";
import { footer } from "./funnel";

const DEFAULT_MAX_PAGES = 8;
export const CRAWL_MAX_PAGES = 20;

export interface CrawlSampleResult {
  structuredContent: {
    pages: { url: string; category: string; isRepeating: boolean }[];
    sampleMethod: string;
    source: string;
    technologies: string[];
  };
  text: string;
}

export async function runCrawlSampleTool(url: string, maxPages: number | undefined, lang: "ko" | "en"): Promise<CrawlSampleResult> {
  const max = Math.min(maxPages ?? DEFAULT_MAX_PAGES, CRAWL_MAX_PAGES);
  const sample: SampleResult = await buildSample(url, {
    maxPages: max,
    // 요청 언어를 Accept-Language로 보낸다 — 수집한 표본과 브라우저가 검사할 화면의 언어가 맞는다(ko는 머리글 없음, 예전과 같다)
    fetcher: (u) => localFetch(u, { headers: crawlerHeadersFor(browserLocaleFor(lang)) }),
  });
  return buildCrawlResult(sample, lang, url);
}

/**
 * 표본 결과를 도구 결과로 만든다 — 네트워크를 쓰지 않는 순수 부분.
 * 표본 방법 문장은 한국어가 저장된 기준 문장(sample.sampleMethod)이고, 영어는 구조화 값(methodSpec)에서 만든다.
 */
export function buildCrawlResult(sample: SampleResult, lang: "ko" | "en", url: string): CrawlSampleResult {
  const structuredContent = {
    pages: sample.pages.map((p) => ({ url: p.url, category: p.category, isRepeating: p.isRepeating ?? false })),
    sampleMethod: lang === "en" ? formatSampleMethod(sample.methodSpec, "en") : sample.sampleMethod,
    source: sample.source,
    technologies: sample.technologies,
  };

  const L = (ko: string, en: string) => (lang === "en" ? en : ko);
  const lines = [
    `${L("대표 페이지 표본", "Representative sample")} (${sample.pages.length}${L("개", sample.pages.length === 1 ? " page" : " pages")}, ${L("출처", "source")}: ${sample.source})`,
    "",
    ...sample.pages.map((p) => `- ${p.url} (${p.category})`),
    "",
    L(
      "이 URL들을 scan_pages에 넣으면 표본 전체를 검사할 수 있습니다.",
      "Pass these URLs to scan_pages to audit the whole sample.",
    ),
    L(
      "사이트 단위 통합 보고서(KWCAG 33항목 매트릭스·준수율 추이)는 a11ychk.com 회원 기능입니다.",
      "Site-level consolidated reports (WCAG success criteria matrix, compliance trends) are a member feature at a11ychk.com.",
    ),
    "",
    footer(lang, "crawl", url),
  ];
  return { structuredContent, text: lines.join("\n") };
}
