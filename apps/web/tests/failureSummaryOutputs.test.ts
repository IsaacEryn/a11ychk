/**
 * 저장된 진단문(scan_findings.failure_summary)을 사용자에게 내보내는 곳은 localizeDiagnosis를 거쳐야 한다.
 * 진단문은 한국어로 저장되므로, 거치지 않으면 영어 화면·영어 API에 한국어가 그대로 나간다.
 *
 * apps/web/src에서 `.failure_summary`를 읽는 줄을 모두 찾아, localizeDiagnosis를 쓰는지 또는 아래
 * 목록에 까닭과 함께 적혀 있는지 본다. 새 출력 경로를 만들면 localizeDiagnosis를 쓰거나 여기 적는다.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");

/** localizeDiagnosis 없이 읽어도 되는 곳 — [파일(src 기준), 줄에 든 글, 까닭] */
const REVIEWED: [string, string, string][] = [
  ["app/[locale]/scans/[id]/report/sections/ViolationsSection.tsx", "row.failure_summary &&", "표시 여부만 본다(표시는 다음 줄에서 localizeDiagnosis)"],
  ["app/api/scans/[id]/ai-fix/route.ts", "failureSummary: f.failure_summary || null", "core buildAiFix가 lang으로 진단문을 옮긴다"],
  ["lib/scan/runScan.ts", "failureSummary: f.failure_summary", "재집계 입력(저장 값 그대로 다시 저장)"],
];

function listSource(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listSource(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

describe("저장된 진단문 출력 경로", () => {
  const reads = listSource(SRC).flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .map((line, i) => ({ file: relative(SRC, file), n: i + 1, line }))
      .filter(({ line }) => /\.failure_summary\b/.test(line) && !/^\s*(\/\/|\*)/.test(line)),
  );

  it("읽는 곳을 찾았다", () => {
    expect(reads.length).toBeGreaterThan(0);
  });

  it("모두 localizeDiagnosis를 거치거나 검토 목록에 있다", () => {
    const unreviewed = reads
      .filter(({ line }) => !line.includes("localizeDiagnosis("))
      .filter(({ file, line }) => !REVIEWED.some(([f, text]) => f === file && line.includes(text)))
      .map(({ file, n, line }) => `${file}:${n} ${line.trim()}`);
    expect(unreviewed).toEqual([]);
  });
});
