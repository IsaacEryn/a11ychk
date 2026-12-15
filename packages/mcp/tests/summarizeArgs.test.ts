import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { collectScoreInputs, parseSummarizeArgs } from "../src/summarizeArgs";

describe("parseSummarizeArgs — summarize 명령의 인자", () => {
  it("경로만 주면 이름 없는 묶음 하나로 본다", () => {
    expect(parseSummarizeArgs(["a.json", "b.json"])).toEqual({
      kind: "run",
      groups: [{ name: null, paths: ["a.json", "b.json"] }],
      lang: "ko",
      format: "json",
    });
  });

  it("--group 뒤의 경로는 다음 --group 전까지 그 묶음에 넣는다", () => {
    expect(parseSummarizeArgs(["--group", "가", "a1.json", "a2.json", "--group", "나", "b1.json"])).toEqual({
      kind: "run",
      groups: [
        { name: "가", paths: ["a1.json", "a2.json"] },
        { name: "나", paths: ["b1.json"] },
      ],
      lang: "ko",
      format: "json",
    });
  });

  it("같은 이름의 --group을 두 번 주면 한 묶음으로 합친다", () => {
    const r = parseSummarizeArgs(["--group", "나", "b1.json", "--group", "다", "c1.json", "--group", "나", "b2.json"]);
    expect(r.kind === "run" && r.groups).toEqual([
      { name: "나", paths: ["b1.json", "b2.json"] },
      { name: "다", paths: ["c1.json"] },
    ]);
  });

  it("--text와 --lang을 어디에 두어도 읽고, 묶음을 끊지 않는다", () => {
    expect(parseSummarizeArgs(["--group", "나", "b1.json", "--text", "b2.json", "--lang", "en"])).toEqual({
      kind: "run",
      groups: [{ name: "나", paths: ["b1.json", "b2.json"] }],
      lang: "en",
      format: "text",
    });
  });

  it("경로가 하나도 없으면 무엇을 주어야 하는지 알린다", () => {
    const r = parseSummarizeArgs([]);
    expect(r.kind === "error" && r.message).toContain("score 결과 파일이나 폴더");
  });

  it("--group에 이름이 없으면 거절한다", () => {
    expect(parseSummarizeArgs(["--group"])).toEqual({ kind: "error", message: "--group 뒤에 묶음 이름을 주세요." });
    expect(parseSummarizeArgs(["--group", "--text", "a.json"]).kind).toBe("error");
  });

  it("경로가 없는 묶음은 거절한다", () => {
    expect(parseSummarizeArgs(["--group", "가", "--group", "나", "b1.json"])).toEqual({
      kind: "error",
      message: "묶음 「가」에 경로가 없습니다.",
    });
  });

  it("모르는 옵션은 조용히 넘기지 않는다", () => {
    expect(parseSummarizeArgs(["a.json", "--csv"])).toEqual({ kind: "error", message: "알 수 없는 옵션입니다: --csv" });
  });

  it("--lang에 ko·en이 아닌 값이 오면 거절한다", () => {
    expect(parseSummarizeArgs(["a.json", "--lang", "jp"]).kind).toBe("error");
    expect(parseSummarizeArgs(["a.json", "--lang"]).kind).toBe("error");
  });

  it("--help는 사용법을 요청한 것으로 본다", () => {
    expect(parseSummarizeArgs(["--help"])).toEqual({ kind: "help" });
    expect(parseSummarizeArgs(["--group", "나", "-h"])).toEqual({ kind: "help" });
  });
});

describe("collectScoreInputs — 경로에서 score 결과를 읽는다", () => {
  const root = mkdtempSync(path.join(tmpdir(), "a11ychk-summarize-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const scoreJson = (rate: number) =>
    JSON.stringify({
      tool: { name: "@a11ychk/mcp", version: "0.3.0", axeVersion: "4.12.1" },
      scannedPages: 1,
      failedUrls: [],
      truncated: false,
      automatedComplianceRate: rate,
      criteria: { passed: 17, failed: 0, evaluated: 17, notEvaluated: 38 },
      kwcag: [],
    });
  const write = (rel: string, body: string) => {
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, body, "utf8");
    return full;
  };

  const a = write("files/a.json", scoreJson(100));
  const b = write("files/b.json", scoreJson(94.1));
  // 실행 폴더 — score 결과 옆에 다른 JSON이 함께 있다
  write("runs/n01/score.json", scoreJson(100));
  write("runs/n01/meta.json", JSON.stringify({ runId: "n01" }));
  write("runs/n02/score.json", scoreJson(88.2));
  write("runs/n02/log_summary.json", JSON.stringify({ numTurns: 9 }));
  write("runs/n02/site/index.html", "<!doctype html>");
  write("runs/.hidden/score.json", scoreJson(1));
  write("runs/node_modules/pkg/score.json", scoreJson(2));
  const broken = write("bad/broken.json", "{ not json");
  const empty = write("bad/empty.json", "");
  const meta = write("bad/meta.json", JSON.stringify({ runId: "p01" }));
  write("noscore/meta.json", JSON.stringify({ runId: "p02" }));

  it("파일은 준 순서대로 읽고 경로를 준 그대로 남긴다", () => {
    const r = collectScoreInputs([b, a]);
    expect(r.runs.map((x) => x.path)).toEqual([b, a]);
    expect(r.runs.map((x) => x.score.automatedComplianceRate)).toEqual([94.1, 100]);
    expect(r.unreadable).toEqual([]);
    expect(r.skippedFiles).toBe(0);
  });

  it("폴더는 안의 score 결과를 경로순으로 모으고 다른 JSON은 건너뛴 수로만 센다", () => {
    const dir = path.join(root, "runs");
    const r = collectScoreInputs([dir]);
    expect(r.runs.map((x) => x.path)).toEqual([path.join(dir, "n01", "score.json"), path.join(dir, "n02", "score.json")]);
    expect(r.skippedFiles).toBe(2);
    expect(r.unreadable).toEqual([]);
  });

  it("숨김 폴더와 node_modules는 들어가지 않는다", () => {
    const r = collectScoreInputs([path.join(root, "runs")]);
    expect(r.runs.map((x) => x.score.automatedComplianceRate)).toEqual([100, 88.2]);
  });

  it("같은 파일을 두 번 주면 한 번만 센다", () => {
    const r = collectScoreInputs([a, path.join(root, "files"), a]);
    expect(r.runs).toHaveLength(2);
  });

  it("없는 경로는 읽지 못한 입력으로 남긴다", () => {
    const missing = path.join(root, "nope.json");
    const r = collectScoreInputs([a, missing]);
    expect(r.runs).toHaveLength(1);
    expect(r.unreadable).toEqual([{ path: missing, reason: "경로가 존재하지 않습니다" }]);
  });

  it("JSON으로 읽지 못한 파일은 읽지 못한 입력으로 남긴다", () => {
    const r = collectScoreInputs([broken, empty]);
    expect(r.runs).toEqual([]);
    expect(r.unreadable).toEqual([
      { path: broken, reason: "JSON으로 읽지 못했습니다" },
      { path: empty, reason: "JSON으로 읽지 못했습니다" },
    ]);
  });

  it("직접 준 파일이 score 결과가 아니면 건너뛰지 않고 읽지 못한 입력으로 남긴다", () => {
    const r = collectScoreInputs([meta]);
    expect(r.unreadable).toEqual([{ path: meta, reason: "score 명령의 결과가 아닙니다" }]);
    expect(r.skippedFiles).toBe(0);
  });

  // score가 아무것도 내지 못한 실행은 빈 파일을 남긴다. 다른 JSON처럼 조용히 건너뛰면 그 실행이 사라진 것을 알 수 없다
  it("폴더 안에서도 JSON으로 읽지 못한 파일은 건너뛰지 않고 읽지 못한 입력으로 남긴다", () => {
    const dir = path.join(root, "bad");
    const r = collectScoreInputs([dir]);
    expect(r.runs).toEqual([]);
    expect(r.unreadable).toEqual([
      { path: path.join(dir, "broken.json"), reason: "JSON으로 읽지 못했습니다" },
      { path: path.join(dir, "empty.json"), reason: "JSON으로 읽지 못했습니다" },
      { path: dir, reason: "폴더에 score 명령의 결과가 없습니다" },
    ]);
    expect(r.skippedFiles).toBe(1);
  });

  // score 결과는 수십 KB다. 폴더를 통째로 주었을 때 다른 큰 자료까지 읽어 들이지 않는다
  it("5MB를 넘는 JSON은 읽지 않는다", () => {
    const padded = JSON.stringify({ ...JSON.parse(scoreJson(100)), padding: "x".repeat(5 * 1024 * 1024) });
    const big = write("big/huge.json", padded);
    write("big/ok.json", scoreJson(100));
    expect(collectScoreInputs([big]).unreadable).toEqual([{ path: big, reason: "파일이 너무 큽니다(5MB 초과)" }]);
    const dir = collectScoreInputs([path.join(root, "big")]);
    expect(dir.runs.map((x) => x.path)).toEqual([path.join(root, "big", "ok.json")]);
    expect(dir.skippedFiles).toBe(1);
  });

  // 순회 상한에 걸려 일부만 모은 것을 조용히 넘기면 실행이 횟수에서 빠진다
  it("폴더가 너무 커서 다 읽지 못했으면 읽지 못한 입력으로 알린다", () => {
    const dir = path.join(root, "files");
    const r = collectScoreInputs([dir], 1);
    expect(r.runs).toHaveLength(1);
    expect(r.unreadable).toEqual([{ path: dir, reason: "폴더 안의 항목이 너무 많아 다 읽지 못했습니다" }]);
    expect(collectScoreInputs([dir]).unreadable).toEqual([]);
  });

  it("score 결과가 하나도 없는 폴더는 읽지 못한 입력으로 남긴다", () => {
    const dir = path.join(root, "noscore");
    const r = collectScoreInputs([dir]);
    expect(r.unreadable).toEqual([{ path: dir, reason: "폴더에 score 명령의 결과가 없습니다" }]);
  });
});
