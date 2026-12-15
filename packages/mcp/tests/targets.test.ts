import { describe, expect, it } from "vitest";
import { planTargets, uniqueUrls } from "../src/targets";

describe("uniqueUrls — 같은 주소는 한 번만 잰다", () => {
  it("겹치는 주소는 처음 나온 것만 남기고 순서를 지킨다", () => {
    expect(uniqueUrls(["http://localhost:3000/a", "http://localhost:3000/b", "http://localhost:3000/a"])).toEqual([
      "http://localhost:3000/a",
      "http://localhost:3000/b",
    ]);
  });

  it("적는 법만 다른 같은 주소도 하나로 본다", () => {
    expect(uniqueUrls(["http://localhost:3000", "http://localhost:3000/", "HTTP://LOCALHOST:3000/"])).toEqual([
      "http://localhost:3000",
    ]);
  });

  it("경로나 쿼리가 다르면 다른 페이지다", () => {
    const urls = ["http://localhost:3000/a", "http://localhost:3000/a/", "http://localhost:3000/a?tab=2"];
    expect(uniqueUrls(urls)).toEqual(urls);
  });

  // 해시로 화면을 가르는 앱은 해시가 다르면 다른 화면이다
  it("해시가 다르면 다른 페이지로 둔다", () => {
    const urls = ["http://localhost:3000/#/apply", "http://localhost:3000/#/done"];
    expect(uniqueUrls(urls)).toEqual(urls);
  });

  it("주소로 읽지 못하는 값은 글자 그대로 견준다", () => {
    expect(uniqueUrls(["not a url", "not a url", "other"])).toEqual(["not a url", "other"]);
  });
});

describe("planTargets — 잴 대상을 상한에 맞춘다", () => {
  const urls = (n: number) => Array.from({ length: n }, (_, i) => `http://localhost:3000/p${i + 1}`);

  it("상한 안이면 그대로 두고 잘리지 않았다고 알린다", () => {
    expect(planTargets(urls(3), 10)).toEqual({ targets: urls(3), truncated: false });
  });

  it("상한을 넘으면 앞에서부터 상한만큼만 남기고 잘렸다고 알린다", () => {
    const plan = planTargets(urls(11), 10);
    expect(plan.targets).toEqual(urls(10));
    expect(plan.truncated).toBe(true);
  });

  it("겹치는 주소는 상한을 세기 전에 뺀다", () => {
    const plan = planTargets([...urls(10), ...urls(10)], 10);
    expect(plan).toEqual({ targets: urls(10), truncated: false });
  });
});
