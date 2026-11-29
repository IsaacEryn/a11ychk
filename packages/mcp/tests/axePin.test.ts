import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AXE_VERSION } from "@a11ychk/core";

const pkg = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
) as { dependencies: Record<string, string> };

/**
 * 이 패키지는 npm으로 설치되고 lockfile을 싣지 않는다. axe-core를 범위(^)로 적으면 같은
 * @a11ychk/mcp 버전을 설치해도 설치한 날에 따라 axe-core가 달라지고, 규칙이 달라져 수치가 갈린다.
 * 여러 사람이 잰 수치를 견주려면 @a11ychk/mcp 버전 하나가 axe-core 버전 하나를 뜻해야 한다.
 */
describe("axe-core 버전 고정", () => {
  it("axe-core를 범위가 아니라 정확한 버전으로 적는다", () => {
    expect(pkg.dependencies["axe-core"]).toMatch(/^\d+\.\d+\.\d+$/);
  });

  // 웹·GitHub Action은 lockfile의 버전을 쓴다. 이 값이 그것과 같아야 세 진입점의 판정이 같고,
  // 시험한 버전이 배포되는 버전이 된다. axe-core를 올릴 때는 여기 적은 버전도 같이 올린다.
  it("적은 버전이 저장소가 시험에 쓰는 버전과 같다", () => {
    expect(pkg.dependencies["axe-core"]).toBe(AXE_VERSION);
  });
});
