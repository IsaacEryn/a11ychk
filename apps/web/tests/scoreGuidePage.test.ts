import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CONTENT,
  MCP_VERSION,
  SCORE_GUIDE_PATH,
  type Block,
  type GuideContent,
} from "@/app/[locale]/mcp/score/content";
import { scoreGuideMetadata } from "@/app/[locale]/mcp/score/metadata";
import { STATIC_PAGE_PATHS } from "@/lib/security/cspPolicy.mjs";

/**
 * 수치 검사 안내(/mcp/score)는 주소를 받은 사람만 여는 페이지다. 사이트맵·메뉴에 싣지 않고 색인도 거부한다.
 * 페이지 폴더 밖의 소스가 이 주소를 적으면 그 순간 누구나 따라 들어올 수 있는 링크가 되거나(메뉴·사이트맵),
 * 주소를 공개 파일에 알리게 된다(robots.txt). 그래서 주소를 적어도 되는 파일을 정해 두고 나머지를 모두 본다.
 */

const srcDir = fileURLToPath(new URL("../src", import.meta.url));
const PAGE_DIR = path.join("app", "[locale]", "mcp", "score");
/** 페이지 폴더 말고 이 주소를 알아야 하는 곳 — 정적 페이지 목록(CSP)뿐이다 */
const MAY_NAME_THE_PATH = [path.join("lib", "security", "cspPolicy.mjs")];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx|mjs|json)$/.test(entry.name) ? [full] : [];
  });
}

const allBlocks = (c: GuideContent): Block[] =>
  c.sections.flatMap((s) => [...s.blocks, ...(s.subsections ?? []).flatMap((sub) => sub.blocks)]);

describe("수치 검사 안내 — 주소로만 여는 페이지", () => {
  it("페이지 폴더와 정적 페이지 목록 말고는 어떤 소스도 이 주소를 적지 않는다", () => {
    const needle = SCORE_GUIDE_PATH.slice(1);
    const offenders = sourceFiles(srcDir)
      .map((file) => path.relative(srcDir, file))
      .filter((file) => !file.startsWith(PAGE_DIR) && !MAY_NAME_THE_PATH.includes(file))
      .filter((file) => readFileSync(path.join(srcDir, file), "utf8").includes(needle));
    expect(offenders, "사이트맵·메뉴·robots.txt에 실리면 주소를 모르는 사람도 들어온다").toEqual([]);
  });

  it.each(["ko", "en"])("색인을 거부한다 (%s)", (locale) => {
    expect(scoreGuideMetadata(locale).robots).toMatchObject({ index: false });
  });

  // 색인하지 말라면서 정본 주소를 알리면 신호가 충돌한다(요금제·로그인과 같은 규칙)
  it("canonical·hreflang을 내지 않는다", () => {
    expect(scoreGuideMetadata("ko").alternates).toBeUndefined();
  });

  // 주소를 메신저로 건네면 미리보기 카드가 뜬다. 홈 제목이 아니라 이 페이지의 제목이어야 한다
  it("공유 카드는 이 페이지의 제목과 주소를 쓴다", () => {
    const og = scoreGuideMetadata("ko").openGraph;
    expect(og?.url).toBe(`/ko${SCORE_GUIDE_PATH}`);
    expect(String(og?.title)).toContain(CONTENT.ko.title);
    expect(scoreGuideMetadata("en").openGraph?.url).toBe(`/en${SCORE_GUIDE_PATH}`);
  });

  // 요청 정보를 읽지 않는 페이지라 빌드 때 HTML로 만들어진다. 목록에 없으면 빌드 어댑터가 빌드를 실패시킨다
  it("정적 페이지 목록에 들어 있다", () => {
    expect(STATIC_PAGE_PATHS).toContain(SCORE_GUIDE_PATH);
  });
});

describe("수치 검사 안내 — 내용", () => {
  const shape = (c: GuideContent) =>
    c.sections.map((s) => ({
      id: s.id,
      blocks: s.blocks.map((b) => b.type),
      subsections: (s.subsections ?? []).map((sub) => ({ id: sub.id, blocks: sub.blocks.map((b) => b.type) })),
    }));

  it("두 언어의 짜임(구역·순서·블록 종류)이 같다", () => {
    expect(shape(CONTENT.en)).toEqual(shape(CONTENT.ko));
  });

  // 제목 id는 주소 뒤에 붙여 특정 구역을 가리키는 데 쓴다
  it("구역 id가 겹치지 않는다", () => {
    const ids = CONTENT.ko.sections.flatMap((s) => [s.id, ...(s.subsections ?? []).map((sub) => sub.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("터미널 명령은 두 언어가 글자까지 같다", () => {
    const commands = (c: GuideContent) =>
      allBlocks(c).flatMap((b) => (b.type === "code" && b.lang === "bash" ? [b.code] : []));
    expect(commands(CONTENT.ko).length).toBeGreaterThan(0);
    expect(commands(CONTENT.en)).toEqual(commands(CONTENT.ko));
  });

  // 버전이 섞이면 서로 다른 규칙으로 잰 수치를 견주게 된다
  it.each(["ko", "en"] as const)("고정해 쓰라고 적은 버전이 모두 같다 (%s)", (locale) => {
    const pinned = [...JSON.stringify(CONTENT[locale]).matchAll(/@a11ychk\/mcp@(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
    expect(pinned.length).toBeGreaterThan(0);
    expect([...new Set(pinned)]).toEqual([MCP_VERSION]);
  });

  it("표의 모든 행은 머리글과 칸 수가 같다", () => {
    for (const c of [CONTENT.ko, CONTENT.en]) {
      for (const b of allBlocks(c)) {
        if (b.type !== "table") continue;
        for (const row of b.rows) expect(row, b.caption).toHaveLength(b.head.length);
      }
    }
  });

  it("복사 버튼이 붙는 코드에는 무엇을 복사하는지 가리키는 레이블이 있다", () => {
    for (const c of [CONTENT.ko, CONTENT.en]) {
      for (const b of allBlocks(c)) {
        if (b.type === "code") expect(b.label.trim(), b.code).not.toBe("");
      }
    }
  });
});
