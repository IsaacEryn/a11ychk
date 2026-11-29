import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LocalPathError } from "../src/localFiles";
import { parseScoreArgs, resolveTargets, scoreExitCode } from "../src/scoreArgs";

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

describe("parseScoreArgs — score 명령의 인자", () => {
  it("대상만 주면 한국어 JSON으로 낸다", () => {
    expect(parseScoreArgs(["./out", "http://localhost:3000/"])).toEqual({
      kind: "run",
      targets: ["./out", "http://localhost:3000/"],
      lang: "ko",
      format: "json",
    });
  });

  it("--lang과 --text를 대상 앞뒤 어디에 두어도 읽는다", () => {
    expect(parseScoreArgs(["--text", "./out", "--lang", "en"])).toEqual({
      kind: "run",
      targets: ["./out"],
      lang: "en",
      format: "text",
    });
  });

  it("대상이 없으면 무엇을 주어야 하는지 알린다", () => {
    const r = parseScoreArgs([]);
    expect(r.kind).toBe("error");
    expect(r.kind === "error" && r.message).toContain("검사할 폴더·파일·URL");
  });

  it("모르는 옵션은 조용히 넘기지 않는다", () => {
    const r = parseScoreArgs(["./out", "--fix"]);
    expect(r).toEqual({ kind: "error", message: "알 수 없는 옵션입니다: --fix" });
  });

  it("--lang에 ko·en이 아닌 값이 오면 거절한다", () => {
    expect(parseScoreArgs(["./out", "--lang", "jp"]).kind).toBe("error");
    expect(parseScoreArgs(["./out", "--lang"]).kind).toBe("error");
  });

  it("--help는 사용법을 요청한 것으로 본다", () => {
    expect(parseScoreArgs(["--help"])).toEqual({ kind: "help" });
    expect(parseScoreArgs(["./out", "-h"])).toEqual({ kind: "help" });
  });
});

describe("resolveTargets — 대상을 검사할 주소 목록으로 바꾼다", () => {
  it("폴더는 그 안의 HTML 파일을 이름순으로 모은다", () => {
    const { urls, truncated } = resolveTargets([fixtures], 100);
    expect(urls).toEqual([
      pathToFileURL(path.join(fixtures, "broken.html")).href,
      pathToFileURL(path.join(fixtures, "clean.html")).href,
    ]);
    expect(truncated).toBe(false);
  });

  it("파일 경로는 file:// 주소로 바꾼다", () => {
    const file = path.join(fixtures, "clean.html");
    expect(resolveTargets([file], 100).urls).toEqual([pathToFileURL(file).href]);
  });

  it("http·https·file 주소는 그대로 둔다", () => {
    const fileUrl = pathToFileURL(path.join(fixtures, "clean.html")).href;
    expect(resolveTargets(["http://localhost:3000/a", "https://example.com/", fileUrl], 100).urls).toEqual([
      "http://localhost:3000/a",
      "https://example.com/",
      fileUrl,
    ]);
  });

  it("상한을 넘으면 앞에서부터 상한만큼만 남기고 잘렸다고 알린다", () => {
    const { urls, truncated } = resolveTargets([fixtures], 1);
    expect(urls).toHaveLength(1);
    expect(truncated).toBe(true);
  });

  it("없는 경로는 검사 전에 걸러 낸다", () => {
    expect(() => resolveTargets([path.join(fixtures, "no-such-dir")], 100)).toThrow(LocalPathError);
    expect(() => resolveTargets([pathToFileURL(path.join(fixtures, "no-such.html")).href], 100)).toThrow(LocalPathError);
  });

  // 겹친 파일을 두 번 재면 검사 페이지 수가 늘고 제목 중복 위반이 생긴다
  it("파일과 그 파일이 든 폴더를 함께 주어도 같은 파일은 한 번만 넣는다", () => {
    const { urls, truncated } = resolveTargets([fixtures, path.join(fixtures, "clean.html")], 100);
    expect(urls).toEqual([
      pathToFileURL(path.join(fixtures, "broken.html")).href,
      pathToFileURL(path.join(fixtures, "clean.html")).href,
    ]);
    expect(truncated).toBe(false);
  });

  it("겹치는 대상은 상한을 세기 전에 뺀다", () => {
    const { urls, truncated } = resolveTargets([fixtures, fixtures], 2);
    expect(urls).toHaveLength(2);
    expect(truncated).toBe(false);
  });

  it("file 주소로 준 폴더도 그 안의 HTML 파일을 모은다", () => {
    expect(resolveTargets([pathToFileURL(fixtures).href], 100).urls).toEqual([
      pathToFileURL(path.join(fixtures, "broken.html")).href,
      pathToFileURL(path.join(fixtures, "clean.html")).href,
    ]);
  });

  // 셸에서 ./out/* 처럼 주면 css·js·이미지가 섞여 들어온다. 브라우저가 그것을 열어 엉뚱한 수치를 낸다
  it("HTML이 아닌 파일은 검사 전에 걸러 낸다", () => {
    const notHtml = path.join(fixtures, "..", "package.json");
    expect(() => resolveTargets([notHtml], 100)).toThrow(LocalPathError);
    expect(() => resolveTargets([notHtml], 100)).toThrow("HTML 파일이 아닙니다");
    expect(() => resolveTargets([pathToFileURL(notHtml).href], 100)).toThrow("HTML 파일이 아닙니다");
  });

  // 이 함수는 명령에서만 쓴다. MCP 도구 이름(scan_dir·scan_page)을 안내하면 따라 할 수 없다
  it("오류 안내에 MCP 도구 이름을 섞지 않는다", () => {
    const messages = [path.join(fixtures, "no-such-dir"), pathToFileURL(path.join(fixtures, "no-such.html")).href].map(
      (target) => {
        try {
          resolveTargets([target], 100);
          return "";
        } catch (e) {
          return (e as Error).message;
        }
      },
    );
    for (const message of messages) {
      expect(message).toContain("경로가 존재하지 않습니다");
      expect(message).not.toMatch(/scan_|score_/);
    }
  });
});

describe("scoreExitCode — 명령의 종료 코드", () => {
  const failed = [{ url: "http://localhost:9/", reason: "연결 거부" }];

  it("준 대상을 모두 쟀으면 0", () => {
    expect(scoreExitCode({ scannedPages: 2, failedUrls: [] })).toBe(0);
  });

  it("한 쪽도 재지 못했으면 1", () => {
    expect(scoreExitCode({ scannedPages: 0, failedUrls: failed })).toBe(1);
  });

  // 일부만 잰 수치는 온전한 결과물의 수치가 아니다. 되풀이해 재는 스크립트가 성공으로 읽으면 안 된다
  it("일부라도 재지 못했으면 수치를 냈어도 1", () => {
    expect(scoreExitCode({ scannedPages: 2, failedUrls: failed })).toBe(1);
  });
});
