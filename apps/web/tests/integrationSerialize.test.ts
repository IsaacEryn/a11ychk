import { describe, expect, it } from "vitest";
import { diagnose, type ScanSummary } from "@a11ychk/core/catalog";
import {
  MAX_VIOLATIONS_PER_RESPONSE,
  normalizePageUrl,
  serializeScan,
  serializeViolation,
  violationSignature,
  type FindingRow,
  type ScanRow,
} from "../src/lib/integration/serialize";

type Done = Extract<ReturnType<typeof serializeScan>, { violations: unknown }>;

const baseScan: ScanRow = {
  id: "11111111-1111-4111-8111-111111111111",
  root_url: "https://example.com/",
  status: "done",
  summary: null,
  error: null,
  created_at: "2026-12-11T00:00:00Z",
  started_at: "2026-12-11T00:00:05Z",
  finished_at: "2026-12-11T00:02:00Z",
};

const summary = {
  pageCount: 2,
  scannedPageCount: 2,
  totalViolations: 2,
  totalViolationNodes: 3,
  byImpact: { critical: 1, serious: 2, moderate: 0, minor: 0 },
  byRule: { "image-alt": 1, region: 2 },
  kwcagMatrix: [],
  wcagMatrix: [],
  complianceRate: 70,
  scores: {
    automated: { rate: 82, passed: 9, failed: 2, evaluated: 11, notEvaluated: 0 },
    manual: { rate: 0, passed: 0, failed: 0, evaluated: 0, notEvaluated: 10 },
    combined: { rate: 82, passed: 9, failed: 2, evaluated: 11, notEvaluated: 10 },
    totalCriteria: 55,
  },
  engine: { name: "axe-core", axeVersion: "4.10" },
  bestPractice: [{ ruleId: "region", count: 2 }],
} as unknown as ScanSummary;

const finding = (over: Partial<FindingRow> = {}): FindingRow => ({
  rule_id: "image-alt",
  impact: "critical",
  tags: ["wcag2a", "wcag111"],
  help_url: "https://dequeuniversity.com/rules/axe/4.10/image-alt",
  selector: "img.hero",
  html_snippet: '<img class="hero" src="a.png">',
  failure_summary: "Fix any of the following: Element does not have an alt attribute",
  page_url: "https://example.com/about",
  ...over,
});

describe("위반 서명", () => {
  it("규칙·페이지·선택자가 같으면 같은 값, html이 바뀌어도 같다", () => {
    const a = violationSignature("image-alt", "https://example.com/about", "img.hero");
    expect(a).toMatch(/^v1_[0-9a-f]{32}$/);
    expect(violationSignature("image-alt", "https://example.com/about", " img.hero ")).toBe(a);
    // URL 표기 차이(해시·끝 슬래시·호스트 대소문자)는 같은 페이지
    expect(violationSignature("image-alt", "https://EXAMPLE.com/about/#top", "img.hero")).toBe(a);
  });
  it("하나라도 다르면 다른 값", () => {
    const a = violationSignature("image-alt", "https://example.com/about", "img.hero");
    expect(violationSignature("image-alt", "https://example.com/contact", "img.hero")).not.toBe(a);
    expect(violationSignature("image-alt", "https://example.com/about", "img.logo")).not.toBe(a);
    expect(violationSignature("color-contrast", "https://example.com/about", "img.hero")).not.toBe(a);
    expect(violationSignature("image-alt", "https://example.com/about?p=2", "img.hero")).not.toBe(a);
  });
  it("정규화는 루트 슬래시를 남긴다", () => {
    expect(normalizePageUrl("https://example.com/")).toBe("https://example.com/");
    expect(normalizePageUrl("https://example.com/a/")).toBe("https://example.com/a");
    expect(normalizePageUrl("not a url")).toBe("not a url");
  });
});

describe("serializeScan", () => {
  const opts = { lang: "en" as const, reportUrl: "https://www.a11ychk.com/en/scans/x/report" };

  it("진행 중이면 상태만(위반·요약 없음)", () => {
    for (const status of ["queued", "running"]) {
      const out = serializeScan({ ...baseScan, status }, [], opts);
      expect(out).toEqual({ id: baseScan.id, status, url: baseScan.root_url, createdAt: baseScan.created_at });
    }
  });

  it("실패면 오류 문구와 끝난 시각", () => {
    const out = serializeScan({ ...baseScan, status: "failed", error: "timeout" }, [], opts);
    expect(out).toMatchObject({ status: "failed", error: "timeout", finishedAt: baseScan.finished_at });
    expect(out).not.toHaveProperty("violations");
  });

  it("완료면 요약과 위반 목록(영어)", () => {
    const out = serializeScan({ ...baseScan, summary }, [finding(), finding({ rule_id: "region", impact: "moderate", tags: ["best-practice"], selector: "div.wrap" })], opts) as Done;
    expect(out.summary).toEqual({
      complianceRate: 82,
      scores: { automated: 82, manual: 0, combined: 82 },
      pageCount: 2,
      scannedPageCount: 2,
      totalViolations: 2,
      totalViolationNodes: 3,
      byImpact: { critical: 1, serious: 2, moderate: 0, minor: 0 },
    });
    expect(out.reportUrl).toBe(opts.reportUrl);
    expect(out.violationsTruncated).toBe(false);
    const [v, bp] = out.violations;
    expect(v).toMatchObject({
      pageUrl: "https://example.com/about",
      ruleId: "image-alt",
      impact: "critical",
      level: "A",
      bestPractice: false,
      wcag: ["1.1.1"],
      title: "Images must have alternative text",
      description: "Fix any of the following: Element does not have an alt attribute",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.10/image-alt",
      selector: "img.hero",
      html: '<img class="hero" src="a.png">',
    });
    expect(v.signature).toBe(violationSignature("image-alt", "https://example.com/about", "img.hero"));
    expect(v.kwcag[0]).toMatchObject({ slug: "alternative-text", number: 1 });
    expect(v.kwcag[0].name).toMatch(/[A-Za-z]/);
    expect(v.help).toMatch(/alt/);
    expect(bp.bestPractice).toBe(true);
  });

  it("한국어 요청이면 카탈로그 한국어 제목·안내", () => {
    const out = serializeScan({ ...baseScan, summary }, [finding()], { ...opts, lang: "ko" }) as Done;
    expect(out.violations[0].title).toBe("이미지에 대체 텍스트가 없습니다");
    expect(out.violations[0].kwcag[0].name).toMatch(/[가-힣]/);
  });

  it("상한을 넘으면 자르고 truncated=true", () => {
    const many = Array.from({ length: MAX_VIOLATIONS_PER_RESPONSE + 5 }, (_, i) => finding({ selector: `img:nth-child(${i})` }));
    const out = serializeScan({ ...baseScan, summary }, many, opts) as Done;
    expect(out.violations).toHaveLength(MAX_VIOLATIONS_PER_RESPONSE);
    expect(out.violationsTruncated).toBe(true);
  });

  it("scores가 없는 옛 검사는 complianceRate로", () => {
    const old = { ...summary, scores: undefined } as unknown as ScanSummary;
    const out = serializeScan({ ...baseScan, summary: old }, [], opts) as Done;
    expect(out.summary.complianceRate).toBe(70);
    expect(out.summary.scores).toBeNull();
  });
});

describe("description — 저장된 자체 규칙 진단문", () => {
  const HANGUL = /[\u3131-\u318E\uAC00-\uD7A3]/;
  const koDiagnoses = [
    diagnose("keyboardClickable"),
    diagnose("autoplay"),
    diagnose("reflow", { px: 40 }),
    diagnose("markupUnclosed", { tag: "div" }),
    diagnose("navOrderDiffers"),
    diagnose("multipleWaysMissing"),
  ];
  it.each(koDiagnoses)("en은 영어, ko는 저장 값 그대로: %s", (text) => {
    const row = finding({ rule_id: "a11ychk:keyboard-clickable", failure_summary: text });
    expect(HANGUL.test(serializeViolation(row, "en", new Set()).description)).toBe(false);
    expect(serializeViolation(row, "ko", new Set()).description).toBe(text);
  });
  it("axe 진단문(영어)은 두 언어 모두 그대로", () => {
    const axe = "Fix any of the following:\n  Element does not have an alt attribute";
    const row = finding({ failure_summary: axe });
    expect(serializeViolation(row, "en", new Set()).description).toBe(axe);
    expect(serializeViolation(row, "ko", new Set()).description).toBe(axe);
  });
});

describe("연동 API — WCAG 2.2에서 폐기된 4.1.1", () => {
  const markup = finding({ rule_id: "a11ychk:markup-validity", tags: ["a11ychk"], impact: "moderate" });
  const aria = finding({ rule_id: "duplicate-id-aria", tags: ["wcag2a", "wcag412"] });
  it("영어는 4.1.1만 걸린 규칙을 권고로, duplicate-id-aria를 4.1.2 위반으로 낸다", () => {
    expect(serializeViolation(markup, "en", new Set())).toMatchObject({ bestPractice: true, wcag: [] });
    expect(serializeViolation(aria, "en", new Set())).toMatchObject({ bestPractice: false, wcag: ["4.1.2"] });
  });
  it("한국어는 예전 그대로다(위반, WCAG 4.1.1)", () => {
    expect(serializeViolation(markup, "ko", new Set())).toMatchObject({ bestPractice: false, wcag: ["4.1.1"] });
    expect(serializeViolation(aria, "ko", new Set())).toMatchObject({ bestPractice: false, wcag: ["4.1.1"] });
  });
});
