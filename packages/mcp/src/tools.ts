/**
 * 도구 정의(이름·제목·설명·입력 스키마) — 서버(server.ts)가 등록하고 시험(tests/toolText.test.ts)이
 * 읽는다. server.ts는 불러오는 순간 stdio에 붙으므로, 시험이 읽을 수 있게 정의를 따로 둔다.
 *
 * 설명과 입력 스키마의 describe 문구는 영어 한 벌이다. 클라이언트의 AI가 읽는 글이라 사용자의
 * 언어와 무관하게 한 벌만 두고, 결과의 언어는 lang 인자로 고른다. 한국어 사용자의 AI가 헷갈리지
 * 않도록 결과가 기본 한국어(lang "ko")이고 lang "en"이 영어 결과라는 것을 설명에 적는다.
 * 설명에 "준수"·"인증"을 보장하는 표현을 쓰지 않는다.
 */
import { z } from "zod";
import { CRAWL_MAX_PAGES } from "./sample";

/** 한 호출당 검사 상한 — 클라이언트 도구 타임아웃 보호. 대량은 웹의 사이트 단위 검사로 안내 */
export const SCAN_MAX_URLS = 10;

/** 모든 도구 설명 끝에 붙는 언어 안내 */
const LANG_HINT =
  ' Results are in Korean by default (the A11YCHK_LANG environment variable on the server can change that default); pass lang "en" for English when the user works in English.';

export const langShape = z
  .enum(["ko", "en"])
  .optional()
  .describe(
    'Result language: "ko" (default) returns Korean text, "en" returns English. The default can be changed with the A11YCHK_LANG environment variable on the server, and this argument always wins. Pass "en" when the user works in English.',
  );

const SCORE_SCOPE_NOTE =
  "Returns the overall automated compliance rate, the outcome for each WCAG success criterion, the page compliance rate for each of the 33 KWCAG checkpoints (in the structured result, and in the text when lang is \"ko\"), and the tool versions used. " +
  "It does not include remediation guides or the list of violating elements — use the scan_* tools to see what to fix. " +
  "The given pages are treated as one site, so site-level checks (such as duplicate titles) count toward the rate; score unrelated outputs in separate calls. " +
  "The same address is scored once. If there are more targets than the limit, only the first ones are scored and truncated is true in the result.";

export const TOOLS = {
  scan_page: {
    title: "Scan a page for accessibility problems",
    description:
      "Scan one web page against WCAG 2.2 AA and KWCAG 2.2 (axe-core plus custom rules). " +
      "Works on localhost dev servers and on local static HTML (file:///…). Each violation comes with a remediation guide (guide). " +
      "file:// pages cannot fetch, so a client-rendered SPA build shows up as an empty page — use the dev server URL in that case. " +
      "Site-wide sample scans and certification-readiness reports are features of the a11ychk.com web service." +
      LANG_HINT,
    inputSchema: {
      url: z.string().url().describe("URL of the page to scan (http/https or file://)"),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  scan_dir: {
    title: "Scan a local folder for accessibility problems",
    description:
      `Recursively collect the static HTML files in a local directory and scan them in one run (up to ${SCAN_MAX_URLS} files, ` +
      "skipping dotfiles, node_modules and similar). For checking build output or a static site before deploy without running a server. " +
      "Files are opened as file://, so client-rendered SPA builds that depend on fetch show up as empty pages — start a dev server and use scan_pages instead." +
      LANG_HINT,
    inputSchema: {
      dir: z.string().min(1).describe("Absolute path of the directory to scan"),
      maxFiles: z
        .number()
        .int()
        .min(1)
        .max(SCAN_MAX_URLS)
        .optional()
        .describe(`Maximum number of files to scan (default ${SCAN_MAX_URLS})`),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  scan_pages: {
    title: "Scan several pages for accessibility problems",
    description:
      `Scan several web pages in one call (up to ${SCAN_MAX_URLS}). A good fit for the sample collected by crawl_sample. ` +
      "Site-wide scans beyond that size — sample collection through the consolidated report — are handled end to end by a11ychk.com." +
      LANG_HINT,
    inputSchema: {
      urls: z.array(z.string().url()).min(1).describe(`URLs to scan (up to ${SCAN_MAX_URLS})`),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  score_pages: {
    title: "Measure accessibility figures only (pages)",
    description:
      `Scan web pages (up to ${SCAN_MAX_URLS}) and return figures only. Use it to measure the same output several times and compare. ` +
      SCORE_SCOPE_NOTE +
      " Works on localhost dev servers and on local static HTML (file:///…)." +
      LANG_HINT,
    inputSchema: {
      urls: z.array(z.string().url()).min(1).describe(`URLs to score (http/https or file://, up to ${SCAN_MAX_URLS})`),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  score_dir: {
    title: "Measure accessibility figures only (local folder)",
    description:
      `Recursively collect the static HTML files in a local directory (up to ${SCAN_MAX_URLS}, skipping dotfiles, node_modules and similar) and return figures only. ` +
      SCORE_SCOPE_NOTE +
      " Files are opened as file://, so client-rendered SPA builds that depend on fetch show up as empty pages — start a dev server and use score_pages instead." +
      LANG_HINT,
    inputSchema: {
      dir: z.string().min(1).describe("Absolute path of the directory to score — the folder of one output (one site)"),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  crawl_sample: {
    title: "Collect a representative page sample",
    description:
      "Pick a representative sample of pages from a site's sitemap and internal links (WCAG-EM stratified sampling, respects robots.txt). " +
      "Works without a browser. Pass the resulting URLs to scan_pages to scan them." +
      LANG_HINT,
    inputSchema: {
      url: z.string().url().describe("Site root URL"),
      maxPages: z.number().int().min(1).max(CRAWL_MAX_PAGES).optional().describe(`Sample size (default 8, max ${CRAWL_MAX_PAGES})`),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  get_fix_guide: {
    title: "Look up a rule's remediation guide",
    description:
      "Look up the remediation guide for one rule (axe or custom), together with its WCAG and KWCAG mapping. " +
      "Guides include code examples where relevant. No browser needed." +
      LANG_HINT,
    inputSchema: {
      ruleId: z.string().min(1).describe("Rule id (e.g. image-alt, color-contrast)"),
      lang: langShape,
    },
    annotations: { readOnlyHint: true },
  },
  kwcag_checkpoint: {
    title: "Look up a KWCAG checkpoint",
    description:
      "Look up one KWCAG 2.2 checkpoint (33 in total): how to test it, the WCAG success criteria it maps to, and the automated rules that cover it. " +
      "Find it by checkpoint serial number (1–33, e.g. 8), by KS X OT0003:2022 number (e.g. 5.4.3) or by slug (e.g. text-contrast). " +
      "If the number meant something different in a11ychk MCP 0.1.x, a note is added to the result. No browser needed." +
      LANG_HINT,
    inputSchema: {
      // 설명의 예시(8)처럼 JSON 숫자로 와도 받는다
      idOrSlug: z
        .union([z.string().min(1), z.number().int()])
        .describe("Checkpoint serial number (1–33), official number (5.4.3) or slug (text-contrast)"),
      lang: langShape,
    },
    annotations: { readOnlyHint: true },
  },
  wcag_criterion: {
    title: "Look up a WCAG 2.2 success criterion",
    description:
      "Look up one WCAG 2.2 success criterion (Level A and AA, 55 in total): its name, level and principle, the W3C Understanding link, the automated rules that cover it, and how to check the rest by hand. " +
      'Find it by number (e.g. 1.4.3; "SC 1.4.3" also works). Automation covers only part of a criterion, so a person still has to check what the rules do not. ' +
      "Use kwcag_checkpoint for the Korean KWCAG 2.2 checkpoints. No browser needed." +
      LANG_HINT,
    inputSchema: {
      sc: z.string().min(1).describe('Success criterion number (e.g. 1.4.3, 2.4.7, 4.1.2; "SC 1.4.3" also works)'),
      lang: langShape,
    },
    annotations: { readOnlyHint: true },
  },
} as const;
