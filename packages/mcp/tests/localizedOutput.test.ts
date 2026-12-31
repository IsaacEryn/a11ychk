/**
 * 영어(lang "en") 도구 결과에 한글이 새지 않는지, 한국어(기본) 결과는 그대로인지 본다.
 * 브라우저 없이, 검사 결과를 도구 결과로 만드는 순수 함수에 한국어 페이지의 값을 넣어 확인한다.
 *
 * 한글 검사에서 빼는 값은 helpers/langFixtures.ts에 적힌 페이지 유래 필드(html·selector·pageUrl·url)와,
 * 문장 안의 페이지 주소·백틱 선택자·진단문에 따옴표로 인용된 페이지 값뿐이다. 그 밖의 모든 글자는 영어여야 한다.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import {
  AXE_VERSION,
  KWCAG_ITEMS,
  RULE_CATALOG,
  aggregateScan,
  diagnose,
  getRuleEntry,
  isWcag22OnlyAdvisory,
  resolveKwcagInput,
  siteLevelOptions,
  type SampleResult,
} from "@a11ychk/core";
import { BrowserMissingError } from "../src/browser";
import { resolveKwcagItem, runFixGuideTool, runKwcagCheckpointTool } from "../src/catalog";
import {
  checkpointNotFoundText,
  collectFailureText,
  crawlFailureText,
  scanFailureText,
  scanTruncatedNote,
} from "../src/errors";
import { LocalPathError, collectHtmlFiles, validateFileUrl } from "../src/localFiles";
import { coreErrorText, langFromArgv } from "../src/messages";
import { buildCrawlResult } from "../src/sample";
import { buildScanResult } from "../src/scan";
import { buildScore, renderScoreText } from "../src/score";
import { parseScoreArgs, resolveTargets, scoreUsage } from "../src/scoreArgs";
import { buildSummary, renderSummaryText } from "../src/summary";
import { collectScoreInputs, parseSummarizeArgs, summarizeUsage } from "../src/summarizeArgs";
import { FAILED_URLS, KOREAN_PAGES, KOREAN_SIGNATURES, hangulLeaks } from "./helpers/langFixtures";

const noHangul = (value: unknown) => expect(hangulLeaks(value)).toEqual([]);

const tmpRoots: string[] = [];
const tmp = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "a11ychk-lang-"));
  tmpRoots.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of tmpRoots) rmSync(dir, { recursive: true, force: true });
});

describe("scan_page·scan_pages — 한국어 페이지, 한국어로 저장된 자체 규칙 진단문", () => {
  const raw = { pages: KOREAN_PAGES, failedUrls: FAILED_URLS, signatures: KOREAN_SIGNATURES };
  const en = buildScanResult(raw, "en", "https://example.com/");
  const ko = buildScanResult(raw, "ko", "https://example.com/");

  it("영어 결과의 text와 structuredContent에 페이지 유래 값 밖의 한글이 없다", () => {
    noHangul(en.text);
    noHangul(en.structuredContent);
  });

  it("검사기가 실제로 한글을 잡는다(한국어 결과에서는 걸린다)", () => {
    expect(hangulLeaks(ko.text).length).toBeGreaterThan(0);
    expect(hangulLeaks(ko.structuredContent).length).toBeGreaterThan(0);
  });

  it("자체 규칙 진단문이 영어로 바뀌고 axe 진단문은 그대로다", () => {
    const summaries = en.structuredContent.violations.flatMap((v) => v.nodes.map((n) => [v.ruleId, n.failureSummary]));
    const byRule = Object.fromEntries(summaries);
    expect(byRule["a11ychk:keyboard-clickable"]).toContain("cannot receive keyboard focus");
    expect(byRule["a11ychk:alt-quality"]).toContain('The alt text is a file name ("로고.png")');
    expect(byRule["image-alt"]).toBe("Fix any of the following:\n  Element does not have an alt attribute");
    // 문서 id 중복은 폐기된 4.1.1만 걸린 규칙이라 영어(WCAG 2.2)에서는 위반이 아니라 권고다
    expect(byRule["a11ychk:duplicate-id"]).toBeUndefined();
    expect(en.structuredContent.advisory.map((a) => a.ruleId)).toContain("a11ychk:duplicate-id");
    expect(en.text).not.toMatch(/WCAG[^\n]*4\.1\.1/);
  });

  it("권고·사이트 수준 검사 제목도 영어다", () => {
    expect(en.structuredContent.siteCheckFailures.map((c) => c.ruleId)).toContain("a11ychk:page-title-unique");
    expect(en.structuredContent.advisoryRules).toBeGreaterThan(0);
    expect(en.text).toContain("Site-level checks");
  });

  it("한국어 결과는 저장된 진단문 그대로, 제목·가이드는 한국어 카탈로그 그대로다", () => {
    const all = ko.structuredContent.violations.flatMap((v) => v.nodes.map((n) => [v.ruleId, n.failureSummary]));
    const byRule = Object.fromEntries(all);
    expect(byRule["a11ychk:keyboard-clickable"]).toBe(diagnose("keyboardClickable"));
    expect(byRule["a11ychk:alt-quality"]).toBe(diagnose("altFilename", { alt: "로고.png" }));
    expect(byRule["a11ychk:duplicate-id"]).toBe(diagnose("duplicateId", { id: "메뉴", count: 2 }));
    expect(ko.text.split("\n")[0]).toBe("검사 페이지: 2 / 자동 검사 준수율: " + ko.structuredContent.complianceRate + "%");
    expect(ko.text).toContain("사이트 수준 검사(여러 페이지 비교, 준수율에 반영)");
    expect(ko.text).toContain("각 위반의 guide 필드에 한국어 수정 방법이 있습니다");
  });

  it("준수율은 언어와 무관하고, 영어는 4.1.1만 걸린 규칙만큼 위반이 권고로 옮겨 간다", () => {
    const { structuredContent: a } = en;
    const { structuredContent: b } = ko;
    expect(a.complianceRate).toBe(b.complianceRate);
    const moved = b.violations.filter((v) => isWcag22OnlyAdvisory(getRuleEntry(v.ruleId)));
    expect(moved.map((v) => v.ruleId)).toEqual(["a11ychk:duplicate-id"]);
    expect(a.violationRules).toBe(b.violationRules - moved.length);
    expect(a.advisoryRules).toBe(b.advisoryRules + moved.length);
    expect(a.violationNodes).toBe(b.violationNodes - moved.reduce((n, v) => n + v.totalNodes, 0));
    // 한국어는 예전처럼 위반으로 보이고 WCAG 4.1.1·KWCAG 표기도 그대로다
    expect(ko.text).toMatch(/a11ychk:duplicate-id`[^\n]*WCAG 4\.1\.1 · KWCAG/);
  });
});

describe("영어 단수·복수", () => {
  it("1이면 단수로 쓴다 (scan 요약·표본)", () => {
    const one = { pages: [KOREAN_PAGES[0]!].map((p) => ({ ...p, violations: [p.violations[1]!] })), failedUrls: [], signatures: [] };
    const text = buildScanResult(one, "en", "https://example.com/").text;
    expect(text).toContain("Violations: 1 rule, 1 element");
    expect(text).toContain("— 1 node\n");
    expect(text).not.toMatch(/\b1 (rules|elements|nodes)\b/);
    const many = buildScanResult({ pages: KOREAN_PAGES, failedUrls: [], signatures: [] }, "en", "https://example.com/").text;
    expect(many).toMatch(/Violations: \d+ rules, \d+ elements/);

    const sample: SampleResult = {
      pages: [{ url: "https://example.com/", category: "home", sampleType: "structured" }],
      technologies: [],
      sampleMethod: "",
      methodSpec: { kind: "timeout" },
      source: "root-only",
    };
    expect(buildCrawlResult(sample, "en", "https://example.com/").text).toContain("(1 page, source: root-only)");
  });
});

describe("crawl_sample — 표본 방법", () => {
  const base = {
    pages: [{ url: "https://example.com/홈", category: "home" as const, sampleType: "structured" as const }],
    technologies: ["HTML"],
    source: "sitemap" as const,
  };
  const specs: SampleResult["methodSpec"][] = [
    { kind: "crawl", structured: 8, random: 1, clusters: [{ templateKey: "/blog/{slug}", total: 30, sampled: 3 }] },
    { kind: "crawl", structured: 2, random: 0 },
    { kind: "manual", count: 4, robotsSkipped: 1 },
    { kind: "timeout" },
  ];
  const koSentence = (spec: SampleResult["methodSpec"]) => {
    // 예전 buildSample이 만든 한국어 문장 — 저장되는 기준 문장이다
    const sample = buildCrawlResult({ ...base, sampleMethod: "(기준 문장)", methodSpec: spec }, "ko", "https://example.com/");
    return sample.structuredContent.sampleMethod;
  };

  it.each(specs)("영어는 구조화 값으로 만든 영어 문장이다 (%o)", (spec) => {
    const r = buildCrawlResult({ ...base, sampleMethod: "구조 표본 8개(저장된 한국어 문장)", methodSpec: spec }, "en", "https://example.com/");
    noHangul(r.structuredContent.sampleMethod);
    noHangul(r.text);
    noHangul(r.structuredContent);
  });

  it.each(specs)("한국어는 저장된 문장 그대로다 (%o)", (spec) => {
    expect(koSentence(spec)).toBe("(기준 문장)");
  });
});

describe("get_fix_guide·kwcag_checkpoint — 영어", () => {
  it("카탈로그의 모든 규칙을 영어로 조회해도 한글이 없다", () => {
    const leaks = RULE_CATALOG.filter((r) => {
      const x = runFixGuideTool(r.ruleId, "en");
      return hangulLeaks([x.text, x.structuredContent]).length > 0;
    }).map((r) => r.ruleId);
    expect(leaks).toEqual([]);
  });

  it("카탈로그에 없는 규칙의 안내도 영어다", () => {
    const x = runFixGuideTool("no-such-rule", "en");
    noHangul([x.text, x.structuredContent]);
  });

  it("KWCAG 33개 항목 모두 영어로 조회해도 한글이 없다", () => {
    const leaks = KWCAG_ITEMS.filter((i) => {
      const x = runKwcagCheckpointTool(resolveKwcagInput(i.slug)!, "en");
      return hangulLeaks([x.text, x.structuredContent]).length > 0;
    }).map((i) => i.slug);
    expect(leaks).toEqual([]);
  });

  it("옛 번호 안내도 영어다", () => {
    for (const key of ["7.4.1", "5.3.1"]) {
      const x = runKwcagCheckpointTool(resolveKwcagItem(key)!, "en");
      expect(x.structuredContent.legacyNote).not.toBeNull();
      noHangul([x.text, x.structuredContent]);
    }
  });
});

describe("score_pages·score_dir — 영어", () => {
  const summary = aggregateScan(KOREAN_PAGES, AXE_VERSION, siteLevelOptions(KOREAN_SIGNATURES, 2));
  const input = {
    pages: KOREAN_PAGES,
    summary,
    failedUrls: FAILED_URLS,
    siteLevelChecks: true,
    truncated: true,
    version: "0.0.0",
  };

  it("수치 결과와 요약문에 한글이 없다", () => {
    const r = buildScore({ ...input, lang: "en" });
    noHangul(r);
    noHangul(renderScoreText(r, "en"));
  });

  it("검사한 페이지가 없는 결과도 영어다", () => {
    const empty = aggregateScan([], AXE_VERSION);
    const r = buildScore({ ...input, pages: [], summary: empty, siteLevelChecks: false, lang: "en" });
    noHangul(renderScoreText(r, "en"));
  });

  it("한국어 요약문은 그대로다", () => {
    const text = renderScoreText(buildScore({ ...input, lang: "ko" }), "ko");
    expect(text).toContain("KWCAG 항목별 페이지 준수율(자동으로 판정한 항목만, 위반이 없는 페이지 ÷ 검사 페이지):");
    expect(text).toContain("자동 검사로 낸 수치이며 준수 여부를 확정하지 않습니다. (@a11ychk/mcp 0.0.0");
  });
});

describe("오류 결과 — 요청한 언어로", () => {
  it("브라우저 부재 안내", () => {
    const e = new BrowserMissingError();
    expect(scanFailureText(e, "ko")).toBe(e.message);
    expect(scanFailureText(e, "ko")).toContain("검사용 브라우저(chromium)를 찾지 못했습니다.");
    const en = scanFailureText(e, "en");
    noHangul(en);
    expect(en).toContain("npx playwright@");
    expect(en).toContain("work without a browser");
  });

  it("core가 한국어로 던진 오류는 영어 경로에서 영어로 바뀐다", () => {
    const messages = [
      "올바르지 않은 URL: not a url",
      "해당 페이지는 robots.txt에서 크롤링을 허용하지 않습니다.",
      "리다이렉트가 10번을 넘었습니다: https://example.com/",
      "http(s)가 아닌 주소로 리다이렉트합니다: ftp:",
      "다시 해석되지 않는 주소로 리다이렉트합니다: http://example.com/",
      "모르는 한국어 오류",
    ];
    for (const message of messages) {
      noHangul(crawlFailureText(new Error(message), "en"));
      noHangul(scanFailureText(new Error(message), "en"));
      noHangul(collectFailureText(new Error(message), "en"));
      // 한국어는 그대로
      expect(crawlFailureText(new Error(message), "ko")).toBe(`표본 수집 실패: ${message}`);
    }
    expect(coreErrorText("올바르지 않은 URL: x", "en")).toBe("Invalid URL: x");
    expect(coreErrorText("page.goto: Timeout 30000ms exceeded.", "en")).toBe("page.goto: Timeout 30000ms exceeded.");
  });

  it("영어 오류가 사용자의 한글 경로·주소를 인용하기만 하면 그대로 둔다", () => {
    const passThrough = [
      "page.goto: net::ERR_FILE_NOT_FOUND at file:///Users/아이작/홈.html",
      "ENOENT: no such file or directory, open '/Users/아이작/결과.html'",
      'Timeout while loading "https://예시.kr/홈"',
      "Failed to read /프로젝트/출력/index.html",
    ];
    for (const message of passThrough) expect(coreErrorText(message, "en")).toBe(message);
    // 한글이 인용 밖에 있거나 한글로 시작하면 core의 한국어 문장이다
    expect(coreErrorText("알 수 없는 오류: file:///a.html", "en")).toBe("The underlying error message is available only in Korean.");
    expect(coreErrorText("파일/폴더 오류", "en")).toBe("The underlying error message is available only in Korean.");
    expect(coreErrorText("Could not open 파일 (file:///a.html)", "en")).toBe("The underlying error message is available only in Korean.");
    // 알려진 core 문장은 인용된 주소를 살려 영어로 바꾼다
    expect(coreErrorText("리다이렉트가 10번을 넘었습니다: https://예시.kr/홈", "en")).toBe("More than 10 redirects: https://예시.kr/홈");
    // 한국어 요청은 어떤 메시지도 건드리지 않는다
    expect(coreErrorText("page.goto: 오류 file:///홈.html", "ko")).toBe("page.goto: 오류 file:///홈.html");
  });

  it("한국어 오류 문장은 예전과 같다", () => {
    const e = new Error("boom");
    expect(scanFailureText(e, "ko")).toBe("검사 실행 실패: boom");
    expect(collectFailureText(e, "ko")).toBe("디렉터리 수집 실패: boom");
    expect(checkpointNotFoundText("x", "ko")).toBe(
      'KWCAG 검사항목을 찾지 못했습니다: "x" — 일련번호(예: 8), 공식 번호(예: 5.4.3) 또는 슬러그(예: text-contrast)로 지정해 주세요.',
    );
    expect(scanTruncatedNote(12, 10, "ko")).toBe(
      "요청 12개 중 앞 10개만 검사했습니다. 이 규모부터는 a11ychk.com의 사이트 단위 검사(표본 자동 수집 + 통합 보고서)가 적합합니다.\n\n",
    );
  });

  it("영어 오류 문장", () => {
    noHangul(checkpointNotFoundText("x", "en"));
    expect(scanTruncatedNote(12, 10, "en")).toContain("Of the 12 URLs requested, only the first 10 were scanned.");
    noHangul(scanTruncatedNote(12, 10, "en"));
  });
});

describe("로컬 경로 오류 — 요청한 언어로", () => {
  const thrown = (fn: () => unknown): string => {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(LocalPathError);
      return (e as Error).message;
    }
    throw new Error("오류가 나야 한다");
  };

  // 경로는 사용자 값이다. 시험은 ASCII 임시 폴더를 써서 영어 문장 자체만 검사한다
  it("collectHtmlFiles는 폴더를 끝까지 보지 못했으면 알린다", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "a11ychk-dir-"));
    for (const n of ["a", "b", "c"]) writeFileSync(path.join(dir, `${n}.html`), "<p>");
    expect(collectHtmlFiles(dir, 3)).toMatchObject({ incomplete: true });
    expect(collectHtmlFiles(dir, 4)).toMatchObject({ incomplete: false });
    // 항목이 2,000개를 넘으면 뒤쪽 파일은 보지 못한다
    for (let i = 0; i < 2000; i++) writeFileSync(path.join(dir, `n${i}.txt`), "");
    const r = collectHtmlFiles(dir, 10);
    expect(r.urls).toHaveLength(3);
    expect(r.incomplete).toBe(true);
    rmSync(dir, { recursive: true });
  });
  it("collectHtmlFiles·resolveTargets", () => {
    const dir = tmp();
    const missing = path.join(dir, "missing");
    const file = path.join(dir, "a.txt");
    writeFileSync(file, "x");

    expect(thrown(() => collectHtmlFiles(missing, 5))).toBe(`경로가 존재하지 않습니다: ${missing}`);
    expect(thrown(() => collectHtmlFiles(missing, 5, "en"))).toBe(`Path does not exist: ${missing}`);
    expect(thrown(() => collectHtmlFiles(file, 5))).toContain("디렉터리가 아닙니다");
    expect(thrown(() => collectHtmlFiles(file, 5, "en"))).toMatch(/^Not a directory: .* — pass a single file to scan_page as a file:\/\/ URL\.$/);
    expect(thrown(() => collectHtmlFiles(dir, 5))).toContain("HTML 파일을 찾지 못했습니다");
    expect(thrown(() => collectHtmlFiles(dir, 5, "en"))).toMatch(/^No HTML files found: /);

    expect(thrown(() => resolveTargets([missing], 5))).toBe(`경로가 존재하지 않습니다: ${missing}`);
    expect(thrown(() => resolveTargets([missing], 5, "en"))).toBe(`Path does not exist: ${missing}`);
    expect(thrown(() => resolveTargets([file], 5))).toContain("HTML 파일이 아닙니다");
    expect(thrown(() => resolveTargets([file], 5, "en"))).toMatch(/^Not an HTML file: /);
    expect(thrown(() => resolveTargets(["file://%E0%A4%A"], 5, "en"))).toMatch(/^Could not read the file:\/\/ address as a path/);
  });

  it("validateFileUrl", () => {
    const dir = tmp();
    const missing = pathToFileURL(path.join(dir, "missing.html")).href;
    expect(validateFileUrl(missing)).toContain("파일이 존재하지 않습니다");
    expect(validateFileUrl(missing, "en")).toMatch(/^File does not exist: /);
    expect(validateFileUrl(pathToFileURL(dir).href)).toContain("폴더 일괄 진단은 scan_dir 도구를 사용하세요");
    expect(validateFileUrl(pathToFileURL(dir).href, "en")).toMatch(/use the scan_dir tool to scan a whole folder\.$/);
    expect(validateFileUrl("file://%E0%A4%A", "en")).toMatch(/^Could not resolve the file:\/\/ URL to a path/);
  });
});

describe("score·summarize 명령 — --lang en", () => {
  it("langFromArgv는 --lang en일 때만 영어다", () => {
    expect(langFromArgv(["a", "--lang", "en"])).toBe("en");
    expect(langFromArgv(["--lang", "en", "a"])).toBe("en");
    expect(langFromArgv(["--lang", "ko"])).toBe("ko");
    expect(langFromArgv(["--lang"])).toBe("ko");
    expect(langFromArgv([])).toBe("ko");
  });

  it("인자 오류와 사용법이 영어로 나온다 (한국어는 그대로)", () => {
    const messages = [
      parseScoreArgs(["--lang", "en", "--fix"]),
      parseScoreArgs(["--lang", "en"]),
      parseScoreArgs(["--lang", "fr", "--lang", "en"]),
      parseSummarizeArgs(["--lang", "en", "--fix"]),
      parseSummarizeArgs(["--lang", "en"]),
      parseSummarizeArgs(["--lang", "en", "--group"]),
      parseSummarizeArgs(["--lang", "en", "--group", "a"]),
    ];
    for (const r of messages) {
      expect(r.kind).toBe("error");
      noHangul(r.kind === "error" ? r.message : "");
    }
    noHangul(scoreUsage("en"));
    noHangul(summarizeUsage("en"));
    expect(parseScoreArgs(["--fix"])).toEqual({ kind: "error", message: "알 수 없는 옵션입니다: --fix" });
    expect(scoreUsage("ko").split("\n")[0]).toBe("사용법: npx -y @a11ychk/mcp score <폴더|파일|URL>... [--text] [--lang ko|en]");
  });

  it("summarize가 읽지 못한 입력의 사유가 영어로 나온다", () => {
    const dir = tmp();
    const r = collectScoreInputs([path.join(dir, "nope.json"), dir], undefined, "en");
    expect(r.unreadable.length).toBe(2);
    noHangul(r.unreadable);
    expect(collectScoreInputs([path.join(dir, "nope.json")]).unreadable[0]?.reason).toBe("경로가 존재하지 않습니다");
  });

  it("기본 언어(ko)로 잰 score 파일을 en으로 요약하면 검사항목 이름이 영어다", () => {
    const score = (ksNo: string, name: string) => ({
      tool: { name: "@a11ychk/mcp", version: "0.0.0", axeVersion: "0.0.0" },
      scannedPages: 1,
      failedUrls: [],
      truncated: false,
      automatedComplianceRate: 90,
      criteria: { failed: 1 },
      kwcag: [{ ksNo, name, status: "fail", violationNodes: 2 }],
    });
    const runs = [
      { path: "a.json", score: score("5.4.3", "텍스트 콘텐츠의 명도 대비") },
      // 카탈로그에 없는 번호에 한국어 이름 — 번호만 적는다
      { path: "b.json", score: score("9.9.9", "알 수 없는 항목") },
    ];
    const input = { groups: [{ name: "all", runs }], unreadable: [], skippedFiles: 0, version: "0.0.0" };
    const en = buildSummary({ ...input, lang: "en" });
    noHangul(en);
    noHangul(renderSummaryText(en, "en"));
    expect(en.groups[0]!.failedItems.map((f) => f.name)).toEqual(["Text contrast", "Checkpoint 9.9.9"]);
    // 한국어로 만든 요약을 영어로 그려도 한글이 없다
    noHangul(renderSummaryText(buildSummary(input), "en"));
    // 한국어는 score 파일의 이름 그대로
    const ko = buildSummary(input);
    expect(ko.groups[0]!.failedItems.map((f) => f.name)).toEqual(["텍스트 콘텐츠의 명도 대비", "알 수 없는 항목"]);
    expect(renderSummaryText(ko, "ko")).toContain("5.4.3 텍스트 콘텐츠의 명도 대비 1회");
  });

  it("summarize --text 영어 표", () => {
    const score = {
      tool: { name: "@a11ychk/mcp", version: "0.0.0", axeVersion: "0.0.0" },
      scannedPages: 1,
      failedUrls: [],
      truncated: false,
      automatedComplianceRate: 90,
      criteria: { failed: 1 },
      kwcag: [{ ksNo: "5.4.3", name: "Text contrast", status: "fail", violationNodes: 2 }],
    };
    const s = buildSummary({ groups: [{ name: "all", runs: [{ path: "a.json", score }] }], unreadable: [], skippedFiles: 0, version: "0.0.0" });
    noHangul(renderSummaryText(s, "en"));
  });
});
