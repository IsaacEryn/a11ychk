import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(pkgDir, "..", "..");
const { version } = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")) as { version: string };

/**
 * 버전을 고정해 쓰라고 안내하는 문서들. 명령을 그대로 붙여 넣게 하려고 버전을 직접 적어 두었으므로,
 * 릴리스 때 package.json만 올리면 문서가 옛 버전을 안내하게 된다. 이 시험이 그 어긋남을 잡는다.
 * CHANGELOG는 지난 버전을 적는 문서라 보지 않는다.
 */
const DOCS = ["docs/mcp-agent-setup.md", "docs/mcp.md", "docs/mcp.en.md", "packages/mcp/README.md"];

const PINNED = /@a11ychk\/mcp@(\d+\.\d+\.\d+)/g;

describe.each(DOCS)("%s의 버전 표기", (file) => {
  const text = readFileSync(join(repoRoot, file), "utf8");

  it("고정해 쓰라고 적은 버전이 모두 package.json의 버전과 같다", () => {
    const pinned = [...text.matchAll(PINNED)].map((m) => m[1]);
    expect(pinned.length).toBeGreaterThan(0);
    expect([...new Set(pinned)]).toEqual([version]);
  });

  // 패키지 이름 없이 숫자만 적은 버전은 위 확인에 걸리지 않아 릴리스 뒤에 옛 값으로 남는다
  it("버전은 @a11ychk/mcp@버전 꼴로만 적는다", () => {
    const rest = text.replace(PINNED, "");
    expect(rest).not.toContain(version);
  });
});
