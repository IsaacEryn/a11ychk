/**
 * 레이블과 네임(label-content-name-mismatch)의 한글 보정 — 서버용 문자열과 확장용 함수가 실제 크로미엄에서
 * 같은 판정을 내는지, 그 판정이 기준에 맞는지 본다.
 */
import axe from "axe-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright-core";
import { HANGUL_LABEL_SCRIPT, patchHangulLabelInName } from "../src/scanner/hangulLabel";

type Outcome = "passes" | "incomplete" | "violations";

/** [보이는 글자, 접근 가능한 이름, 기대 판정] */
const CASES: [string, string, Outcome][] = [
  // 조사·어미·합성어가 붙어도 보이는 글자를 그대로 포함한다
  ["검색", "검색하기", "passes"],
  ["장바구니", "장바구니에 담기", "passes"],
  ["메뉴", "전체메뉴 열기", "passes"],
  ["신청", "온라인신청", "passes"],
  ["TOP", "TOP으로 이동", "passes"],
  ["검색 (새 창)", "검색하기", "passes"],
  ["더보기", "공지사항 더보기", "passes"],
  // 띄어쓰기만 다르다
  ["자주 묻는 질문", "자주묻는질문 바로가기", "incomplete"],
  ["1:1 문의", "1:1문의 바로가기", "incomplete"],
  // 보이는 글자가 이름에 없다
  ["검색", "찾기", "violations"],
  ["예약 확인", "확인 예약", "violations"],
  ["1", "10페이지", "violations"],
  // 한글이 없으면 axe의 판정 그대로
  ["Search", "Search all", "passes"],
  ["EN", "English", "violations"],
  ["Sign", "Signature", "violations"],
];

describe("레이블과 네임 — 한글 보정", () => {
  let browser: Browser;
  beforeAll(async () => {
    const { chromium } = await import("playwright-core");
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  async function outcomes(patch: "script" | "function"): Promise<(Outcome | undefined)[]> {
    const page = await browser.newPage();
    try {
      await page.setContent(
        `<!doctype html><html lang="ko"><title>t</title><main>${CASES.map(([text, name], i) => `<button id="b${i}" aria-label="${name}">${text}</button>`).join("")}</main>`,
      );
      await page.evaluate(axe.source);
      if (patch === "script") await page.evaluate(HANGUL_LABEL_SCRIPT);
      else await page.evaluate(patchHangulLabelInName);
      const found = (await page.evaluate(`axe.run({ runOnly: { type: "rule", values: ["label-content-name-mismatch"] } }).then((r) =>
        Object.fromEntries(["passes", "incomplete", "violations"].flatMap((k) => r[k].flatMap((x) => x.nodes.map((n) => [n.target[0], k])))))`)) as Record<string, Outcome>;
      return CASES.map((_, i) => found[`#b${i}`]);
    } finally {
      await page.close();
    }
  }

  const expected = CASES.map(([text, name, outcome]) => `${text} / ${name}: ${outcome}`);
  const describeAll = (got: (Outcome | undefined)[]) => CASES.map(([text, name], i) => `${text} / ${name}: ${got[i]}`);

  it("서버용 스크립트", async () => {
    expect(describeAll(await outcomes("script"))).toEqual(expected);
  });

  it("크롬 확장용 함수", async () => {
    expect(describeAll(await outcomes("function"))).toEqual(expected);
  });
});
