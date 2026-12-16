import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../messages/en.json";

/**
 * 영어 문구가 A11YCHK의 점수를 "compliance"(준수)라고 부르지 않게 지킨다.
 * 이 수치는 자동으로 확인한 항목 가운데 통과한 비율일 뿐인데, "compliance"는 법적 준수나
 * WCAG 적합 판정으로 읽힐 수 있다. 점수 이름은 "automated pass rate"·"combined pass rate"·
 * "page pass rate"를 쓴다. 번역 키 이름(complianceShort 등)은 기계용이라 검사하지 않고 값만 본다.
 */

// 값 안의 모든 문자열을 키 경로와 함께 편다
function flatten(node: unknown, path = ""): [string, string][] {
  if (typeof node === "string") return [[path, node]];
  if (node && typeof node === "object") {
    return Object.entries(node).flatMap(([k, v]) => flatten(v, path ? `${path}.${k}` : k));
  }
  return [];
}

// 점수 이름이 아니라 "전체 접근성 준수를 보장하지 않는다"고 부정하는 면책 문장이라 남긴다
const ALLOWED = new Set(["web:report.disclaimer"]);

const extMessages = JSON.parse(
  readFileSync(join(__dirname, "..", "..", "extension", "src", "_locales", "en", "messages.json"), "utf8"),
) as Record<string, { message?: string }>;

const entries: [string, string][] = [
  ...flatten(en).map(([p, v]) => [`web:${p}`, v] as [string, string]),
  ...Object.entries(extMessages).flatMap(([k, v]) => (typeof v.message === "string" ? [[`ext:${k}`, v.message] as [string, string]] : [])),
];

describe("영어 문구의 점수 이름", () => {
  it("웹 영어 번역과 확장 영어 메시지를 모두 읽었다", () => {
    expect(entries.length).toBeGreaterThan(500);
    expect(entries.some(([p]) => p.startsWith("ext:"))).toBe(true);
  });

  it("허용 목록 밖에는 'compliance'·'compliant' 계열 낱말이 없다", () => {
    const hits = entries.filter(([p, v]) => /complian/i.test(v) && !ALLOWED.has(p)).map(([p, v]) => `${p}: ${v}`);
    expect(hits).toEqual([]);
  });

  it("허용 목록의 면책 문장은 보장하지 않는다는 뜻으로만 쓴다", () => {
    for (const p of ALLOWED) {
      const v = entries.find(([k]) => k === p)?.[1] ?? "";
      expect(v, p).toMatch(/does not guarantee/i);
    }
  });
});

// 번역 파일을 거치지 않고 코드에 직접 적힌 영어(알림 메일, CSV 머리글, MCP·Action 출력, AI 수정 요청,
// 안내 페이지 등)도 같은 이름을 지킨다. 목록이 아니라 폴더를 통째로 읽어 새 파일도 걸리게 한다.
// 기계가 읽는 이름(JSON 키·Action 출력 이름·함수 이름·번역 키)은 지운 뒤에 본다.
const REPO = join(__dirname, "..", "..", "..");
const SOURCE_ROOTS = ["apps/web/src", "apps/extension/src", "packages/core/src", "packages/mcp/src"];
const MACHINE_NAMES = /automatedComplianceRate|complianceRate|compliance-rate|complianceShort/g;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : walk(p);
    return /\.(ts|tsx|mts|mjs|js|json|html)$/.test(e.name) ? [p] : [];
  });
}

const sourceFiles = [
  ...SOURCE_ROOTS.flatMap((r) => walk(join(REPO, r))),
  ...readdirSync(join(REPO, "action"))
    .filter((f) => f.endsWith(".ts"))
    .map((f) => join(REPO, "action", f)),
  join(REPO, "action.yml"),
];

describe("코드에 직접 적힌 영어의 점수 이름", () => {
  it("웹·확장·core·MCP·Action 소스를 모두 읽었다", () => {
    const rel = sourceFiles.map((f) => relative(REPO, f));
    for (const must of [
      "apps/web/src/lib/notify.ts",
      "apps/web/src/app/api/scans/[id]/csv/route.ts",
      "packages/core/src/report/aiFix.ts",
      "packages/mcp/src/score.ts",
      "action/summary.ts",
      "action.yml",
    ]) {
      expect(rel, must).toContain(must);
    }
  });

  it("기계 이름을 빼면 'compliance'·'compliant' 계열 낱말이 없다", () => {
    const hits = sourceFiles.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .flatMap((line, i) => (/complian/i.test(line.replace(MACHINE_NAMES, "")) ? [`${relative(REPO, f)}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
