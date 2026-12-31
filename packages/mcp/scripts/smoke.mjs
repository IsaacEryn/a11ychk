/**
 * MCP 서버 스모크 — 클라이언트 라이브러리 없이 stdio로 JSON-RPC를 직접 주고받는다.
 *
 * 서버의 stdout 모든 줄을 JSON.parse로 강제한다. 파싱에 실패하는 줄이 하나라도
 * 있으면 stdout이 로그로 오염된 것이고, 그 자체가 프로토콜 위반이므로 실패시킨다.
 *
 * 사용법:
 *   node scripts/smoke.mjs                  # 브라우저 불필요 검사만 (카탈로그 도구 + 로컬 경로 오류 경로)
 *   node scripts/smoke.mjs --scan <url>     # scan_page 통합 검사 (chromium 필요)
 *   node scripts/smoke.mjs --crawl <url>    # crawl_sample 검사 (픽스처 서버 필요)
 *   node scripts/smoke.mjs --scan-dir       # scan_dir·score_dir·score 명령 통합 검사 — fixtures/ 대상 (chromium 필요)
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const cliPath = join(pkgDir, "dist", "cli.mjs");
const fixturesDir = join(pkgDir, "fixtures");
const scanUrl = process.argv.includes("--scan") ? process.argv[process.argv.indexOf("--scan") + 1] : null;
const crawlUrl = process.argv.includes("--crawl") ? process.argv[process.argv.indexOf("--crawl") + 1] : null;
const scanDir = process.argv.includes("--scan-dir");

const child = spawn(process.execPath, [cliPath], { stdio: ["pipe", "pipe", "inherit"] });
const pending = new Map(); // id → {resolve, reject}
let nextId = 1;

const rl = createInterface({ input: child.stdout });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    console.error(`stdout 오염 감지 — JSON이 아닌 출력: ${line.slice(0, 200)}`);
    process.exit(1);
  }
  if (msg.id !== undefined && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(`RPC 오류: ${JSON.stringify(msg.error)}`));
    else resolve(msg.result);
  }
  // notifications(progress 등)는 무시 — 수신 자체가 JSON이면 충분
});

function request(method, params, timeoutMs = 120_000) {
  const id = nextId++;
  const p = new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`${method} ${timeoutMs}ms 타임아웃`));
    }, timeoutMs).unref();
  });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  return p;
}

function notify(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
}

function assert(cond, label) {
  if (!cond) {
    console.error(`실패: ${label}`);
    process.exitCode = 1;
    throw new Error(label);
  }
  console.error(`  ok  ${label}`);
}

try {
  // 진입점은 Node 버전을 먼저 확인하고 서버 본체를 나중에 불러온다. ESM은 본문보다 정적
  // import를 먼저 평가하므로, 진입점에 의존성 import가 하나라도 남으면 낮은 Node에서
  // 안내문보다 의존성의 오류가 먼저 난다.
  const staticImports = [...readFileSync(cliPath, "utf8").matchAll(/^import\s*(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']/gm)]
    .map((m) => m[1])
    .filter((spec) => !spec.startsWith("node:"));
  assert(staticImports.length === 0, `진입점에 정적 의존성 import 없음 (${staticImports.join(", ") || "없음"})`);

  // 빌드 산출물 — 진입점·서버 본체·score·summarize 명령은 고정된 이름으로, 그 밖의 공용 청크는 해시가 붙은
  // 이름으로 낸다. 청크 이름에 해시가 없으면 공용 청크가 둘이 되는 순간 이름이 겹쳐 빌드가 깨진다
  const fixedOutputs = ["cli.mjs", "scoreCli.mjs", "server.mjs", "summarizeCli.mjs"];
  const distFiles = readdirSync(join(pkgDir, "dist")).filter((f) => f.endsWith(".mjs"));
  assert(
    fixedOutputs.every((f) => distFiles.includes(f)),
    `빌드: 진입점·서버 본체·score·summarize 명령이 고정된 이름으로 나옴 (${distFiles.join(", ")})`,
  );
  const chunks = distFiles.filter((f) => !fixedOutputs.includes(f));
  assert(
    chunks.length > 0 && chunks.every((f) => /-[A-Z0-9]{8}\.mjs$/.test(f)),
    `빌드: 공용 청크 이름에 해시가 붙음 (${chunks.join(", ") || "청크 없음"})`,
  );

  const init = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "a11ychk-smoke", version: "0.0.0" },
  });
  assert(init.serverInfo?.name === "a11ychk", "initialize: serverInfo.name");
  assert(typeof init.instructions === "string" && init.instructions.includes("a11ychk.com"), "initialize: 퍼널 instructions 포함");
  notify("notifications/initialized", {});

  const tools = await request("tools/list", {});
  const names = tools.tools.map((t) => t.name).sort();
  assert(
    JSON.stringify(names) ===
      JSON.stringify([
        "crawl_sample",
        "get_fix_guide",
        "kwcag_checkpoint",
        "scan_dir",
        "scan_page",
        "scan_pages",
        "score_dir",
        "score_pages",
        "wcag_criterion",
      ]),
    `tools/list: 도구 9종 (${names.join(", ")})`,
  );

  // 도구 목록의 제목·설명·입력 설명과 instructions는 영어 한 벌이다 — 결과 언어는 lang 인자로 고른다
  const hangul = /[ㄱ-ㆎ가-힣]/;
  assert(!hangul.test(JSON.stringify(tools.tools)), "tools/list: 제목·설명·입력 스키마에 한글 없음");
  assert(!hangul.test(init.instructions), "initialize: instructions에 한글 없음");
  assert(init.instructions.includes('lang "en"'), "initialize: instructions가 lang 인자를 안내");

  // 로컬 경로 오류 경로 — 브라우저 기동 전에 걸러지므로 chromium 불필요
  const noDir = await request("tools/call", { name: "scan_dir", arguments: { dir: "/no/such/dir-a11ychk" } });
  assert(noDir.isError === true, "scan_dir: 부재 경로는 isError 결과");
  const noFile = await request("tools/call", { name: "scan_page", arguments: { url: "file:///no/such/file.html" } });
  assert(noFile.isError === true, "scan_page: 부재 file:// 은 isError 결과");
  const dirAsFile = await request("tools/call", {
    name: "scan_page",
    arguments: { url: "file://" + fixturesDir },
  });
  assert(dirAsFile.isError === true, "scan_page: 디렉터리 file:// 은 isError 결과 (scan_dir 안내)");
  // lang "en"이면 오류 결과도 영어다
  const noDirEn = await request("tools/call", { name: "scan_dir", arguments: { dir: "/no/such/dir-a11ychk", lang: "en" } });
  assert(noDirEn.isError === true && !hangul.test(noDirEn.content[0].text), `scan_dir: lang en 부재 경로 안내는 영어 (${noDirEn.content[0].text})`);
  const noFileEn = await request("tools/call", { name: "scan_page", arguments: { url: "file:///no/such/file.html", lang: "en" } });
  assert(noFileEn.isError === true && !hangul.test(noFileEn.content[0].text), "scan_page: lang en 부재 file:// 안내는 영어");
  const scoreNoDir = await request("tools/call", { name: "score_dir", arguments: { dir: "/no/such/dir-a11ychk" } });
  assert(scoreNoDir.isError === true, "score_dir: 부재 경로는 isError 결과");
  const scoreNoFile = await request("tools/call", { name: "score_pages", arguments: { urls: ["file:///no/such/file.html"] } });
  assert(scoreNoFile.isError === true, "score_pages: 부재 file:// 은 isError 결과");

  // score 명령 — 같은 진입점에 인자를 주면 서버 대신 명령이 돈다. 결과만 stdout에 나가야 한다
  const scoreUsage = spawnSync(process.execPath, [cliPath, "score"], { encoding: "utf8" });
  assert(scoreUsage.status === 2 && scoreUsage.stdout === "", `score 명령: 대상이 없으면 종료 코드 2, stdout 비움 (exit=${scoreUsage.status})`);
  assert(scoreUsage.stderr.includes("사용법"), "score 명령: 대상이 없으면 사용법을 stderr로");
  const scoreMissing = spawnSync(process.execPath, [cliPath, "score", "/no/such/dir-a11ychk"], { encoding: "utf8" });
  assert(scoreMissing.status === 1 && scoreMissing.stdout === "", `score 명령: 부재 경로는 종료 코드 1, stdout 비움 (exit=${scoreMissing.status})`);
  assert(scoreMissing.stderr.includes("경로가 존재하지 않습니다"), "score 명령: 부재 경로 안내를 stderr로");
  const scoreNotHtml = spawnSync(process.execPath, [cliPath, "score", join(pkgDir, "package.json")], { encoding: "utf8" });
  assert(
    scoreNotHtml.status === 1 && scoreNotHtml.stdout === "" && scoreNotHtml.stderr.includes("HTML 파일이 아닙니다"),
    `score 명령: HTML이 아닌 파일은 검사 전에 거름 (exit=${scoreNotHtml.status})`,
  );

  // summarize 명령 — score가 낸 JSON을 묶음별로 모은다. 검사를 하지 않으므로 브라우저 없이 돈다
  const sumDir = mkdtempSync(join(tmpdir(), "a11ychk-smoke-summarize-"));
  try {
    const fakeScore = (rate, failedNodes, version = "0.0.0") =>
      JSON.stringify({
        tool: { name: "@a11ychk/mcp", version, axeVersion: "0.0.0" },
        scannedPages: 1,
        failedUrls: [],
        truncated: false,
        automatedComplianceRate: rate,
        criteria: { passed: failedNodes ? 16 : 17, failed: failedNodes ? 1 : 0, evaluated: 17, notEvaluated: 38 },
        kwcag: [{ ksNo: "5.4.3", name: "텍스트 콘텐츠의 명도 대비", status: failedNodes ? "fail" : "pass", violationNodes: failedNodes }],
      });
    const sumFile = (name, body) => {
      const file = join(sumDir, name);
      writeFileSync(file, body);
      return file;
    };
    const a1 = sumFile("a1.json", fakeScore(100, 0));
    const a2 = sumFile("a2.json", fakeScore(100, 0));
    const b1 = sumFile("b1.json", fakeScore(94.1, 4));
    const b2 = sumFile("b2.json", fakeScore(100, 0));
    const otherVersion = sumFile("c1.json", fakeScore(100, 0, "9.9.9"));
    const notScore = sumFile("meta.json", JSON.stringify({ runId: "p01" }));
    const summarize = (...args) => spawnSync(process.execPath, [cliPath, "summarize", ...args], { encoding: "utf8", timeout: 30_000 });

    const sumUsage = summarize();
    assert(
      sumUsage.status === 2 && sumUsage.stdout === "" && sumUsage.stderr.includes("사용법"),
      `summarize 명령: 경로가 없으면 종료 코드 2, 사용법을 stderr로 (exit=${sumUsage.status})`,
    );

    const sum = summarize("--group", "A", a1, a2, "--group", "B", b1, b2);
    assert(sum.status === 0, `summarize 명령: 성공 (exit=${sum.status})`);
    let sumJson;
    try {
      sumJson = JSON.parse(sum.stdout);
    } catch {
      assert(false, `summarize 명령: stdout이 JSON 하나 (${sum.stdout.slice(0, 120)})`);
    }
    assert(sumJson.comparable === true && sumJson.groups?.length === 2, "summarize 명령: 묶음 둘, 견줄 수 있음");
    const groupB = sumJson.groups[1];
    assert(
      groupB.name === "B" && groupB.runs === 2 && groupB.runsWithViolation === 1 && groupB.automatedComplianceRate?.median === 97.05,
      `summarize 명령: 묶음별 실행 수·위반 난 실행 수·중앙값 (${JSON.stringify({ ...groupB, results: undefined })})`,
    );
    assert(/^\d+\.\d+\.\d+/.test(sumJson.tool?.version ?? ""), `summarize 명령: 도구 버전 동봉 (${sumJson.tool?.version})`);

    const sumText = summarize("--group", "A", a1, a2, "--group", "B", b1, b2, "--text");
    assert(
      sumText.status === 0 && sumText.stdout.startsWith("묶음 2개, 실행 4회") && sumText.stdout.includes("| B | 2 | 2 | 1 | 97.05 (94.1~100) |"),
      "summarize 명령: --text는 묶음별 표를 냄",
    );

    const sumMixed = summarize(a1, otherVersion);
    assert(
      sumMixed.status === 1 && JSON.parse(sumMixed.stdout).comparable === false && sumMixed.stderr.includes("도구 버전이 섞여"),
      `summarize 명령: 도구 버전이 섞이면 수치는 내되 종료 코드 1 (exit=${sumMixed.status})`,
    );

    const sumPartial = summarize(a1, join(sumDir, "nope.json"));
    assert(
      sumPartial.status === 1 && JSON.parse(sumPartial.stdout).unreadable?.length === 1 && sumPartial.stderr.includes("경로가 존재하지 않습니다"),
      `summarize 명령: 읽지 못한 입력이 섞이면 나머지는 내되 종료 코드 1 (exit=${sumPartial.status})`,
    );

    const sumNotScore = summarize(notScore);
    assert(
      sumNotScore.status === 1 && sumNotScore.stdout === "" && sumNotScore.stderr.includes("score 명령의 결과가 아닙니다"),
      `summarize 명령: 읽은 결과가 없으면 종료 코드 1, stdout 비움 (exit=${sumNotScore.status})`,
    );

    const sumDirRun = summarize(sumDir);
    const sumDirJson = JSON.parse(sumDirRun.stdout);
    assert(
      sumDirJson.groups?.[0]?.runs === 5 && sumDirJson.skippedFiles === 1,
      `summarize 명령: 폴더는 score 결과만 모으고 다른 JSON은 건너뜀 (${sumDirJson.groups?.[0]?.runs}, ${sumDirJson.skippedFiles})`,
    );
    // 실행 폴더에는 늘 다른 JSON이 있다. 건너뛴 수는 결과에 실려 있으므로 stderr에 되풀이하지 않는다
    assert(!sumDirRun.stderr.includes("건너뛰"), `summarize 명령: 건너뛴 파일 수를 stderr에 되풀이하지 않음 (${sumDirRun.stderr.trim()})`);
  } finally {
    rmSync(sumDir, { recursive: true, force: true });
  }

  const guide = await request("tools/call", { name: "get_fix_guide", arguments: { ruleId: "image-alt" } });
  assert(guide.isError !== true, "get_fix_guide: 성공");
  assert(guide.structuredContent?.known === true, "get_fix_guide: 카탈로그 등재 규칙");
  assert(guide.structuredContent?.kwcag?.includes("5.1.1"), "get_fix_guide: KWCAG 매핑");
  assert(guide.structuredContent?.guide?.length > 50, "get_fix_guide: 한국어 가이드 본문");

  const guideEn = await request("tools/call", { name: "get_fix_guide", arguments: { ruleId: "image-alt", lang: "en" } });
  assert(!hangul.test(JSON.stringify(guideEn)), "get_fix_guide: lang en 결과에 한글 없음");

  const cp = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: "alternative-text" } });
  assert(cp.isError !== true, "kwcag_checkpoint: 슬러그 해석");
  assert(cp.structuredContent?.id === "5.1.1", "kwcag_checkpoint: id 일치");
  assert(cp.structuredContent?.automatedRules?.length > 0, "kwcag_checkpoint: 자동 판정 규칙 역매핑");
  assert(cp.content?.[0]?.text?.includes("a11ychk.com"), "kwcag_checkpoint: 결과 말미 서비스 안내");
  assert(cp.content?.[0]?.text?.includes("utm_source=mcp"), "kwcag_checkpoint: 퍼널 링크 유입 계측");

  const official = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: "5.3.3" } });
  assert(official.structuredContent?.slug === "clear-instructions", "kwcag_checkpoint: 공식 번호 5.3.3 → 명확한 지시사항 제공");
  const collided = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: "5.3.1" } });
  assert(
    collided.structuredContent?.slug === "table-structure" && collided.structuredContent?.legacyNote,
    "kwcag_checkpoint: 5.3.1은 공식 번호(표의 구성)로 풀고 옛 뜻을 안내",
  );
  const legacyOnly = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: "7.4.1" } });
  assert(
    legacyOnly.structuredContent?.id === "7.3.2" && legacyOnly.structuredContent?.legacyNote,
    "kwcag_checkpoint: 옛 번호 7.4.1 → 레이블 제공(7.3.2) + 안내",
  );
  const bySerial = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: "8" } });
  assert(bySerial.structuredContent?.slug === "text-contrast", "kwcag_checkpoint: 일련번호 8 → 텍스트 콘텐츠의 명도 대비");
  // 도구 설명이 "예: 8"을 보여 주므로 JSON 숫자 8도 받아야 한다
  const byNumber = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: 8 } });
  assert(byNumber.structuredContent?.slug === "text-contrast", "kwcag_checkpoint: 숫자 입력 8도 → 텍스트 콘텐츠의 명도 대비");
  const moved = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: "table-structure" } });
  assert(
    moved.structuredContent?.id === "5.3.1" && moved.structuredContent?.principle === "인식의 용이성",
    "kwcag_checkpoint: 표의 구성은 5.3.1·인식의 용이성",
  );

  const cpEn = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: "8", lang: "en" } });
  assert(!hangul.test(JSON.stringify(cpEn)), "kwcag_checkpoint: lang en 결과에 한글 없음");

  const missing = await request("tools/call", { name: "kwcag_checkpoint", arguments: { idOrSlug: "no-such" } });
  assert(missing.isError === true, "kwcag_checkpoint: 미존재 항목은 isError 결과");

  // wcag_criterion — 브라우저 없이 성공기준 하나를 조회한다. 영어 텍스트에는 KWCAG와 한글이 없다
  const scEn = await request("tools/call", { name: "wcag_criterion", arguments: { sc: "SC 1.4.3", lang: "en" } });
  assert(scEn.isError !== true && scEn.structuredContent?.sc === "1.4.3", "wcag_criterion: SC 1.4.3 해석");
  assert(scEn.structuredContent?.automatedRules?.some((r) => r.ruleId === "color-contrast"), "wcag_criterion: color-contrast 규칙 역매핑");
  assert(!hangul.test(JSON.stringify(scEn)) && !/KWCAG/.test(scEn.content[0].text), "wcag_criterion: lang en 텍스트에 KWCAG·한글 없음");
  const scKo = await request("tools/call", { name: "wcag_criterion", arguments: { sc: "1.4.3" } });
  assert(scKo.content[0].text.includes("대응 KWCAG: 검사항목 8"), "wcag_criterion: 한국어 텍스트에 대응 KWCAG 줄");
  const scOld = await request("tools/call", { name: "wcag_criterion", arguments: { sc: "4.1.1", lang: "en" } });
  assert(scOld.isError !== true && scOld.content[0].text.includes("removed in WCAG 2.2"), "wcag_criterion: 4.1.1은 폐기 안내");
  const scBad = await request("tools/call", { name: "wcag_criterion", arguments: { sc: "abc" } });
  assert(scBad.isError === true, "wcag_criterion: 형식이 틀리면 isError 결과");

  if (crawlUrl) {
    const crawl = await request("tools/call", { name: "crawl_sample", arguments: { url: crawlUrl, maxPages: 5 } });
    assert(crawl.isError !== true, "crawl_sample: 성공");
    assert(crawl.structuredContent?.pages?.length >= 1, "crawl_sample: 표본 1개 이상");
  }

  if (scanUrl) {
    const scan = await request("tools/call", { name: "scan_page", arguments: { url: scanUrl } }, 300_000);
    assert(scan.isError !== true, "scan_page: 성공");
    const sc = scan.structuredContent;
    assert(sc?.scannedPages === 1, "scan_page: 1페이지 검사");
    assert(typeof sc?.complianceRate === "number", "scan_page: 준수율 숫자");
    assert(scan.content?.[0]?.text?.includes("a11ychk.com"), "scan_page: 결과 말미 서비스 안내");
    // 픽스처 위반 페이지면 위반이 있어야 하고, guide가 붙어 있어야 한다
    if (scanUrl.includes("violations")) {
      assert(sc.violationRules > 0, "scan_page: 위반 검출");
      assert(sc.violations[0]?.guide?.length > 20, "scan_page: 위반에 개선 가이드 동봉");
      assert(sc.advisoryRules >= 0 && Array.isArray(sc.advisory), "scan_page: 권고 분리 필드");
    }
    if (scanUrl.includes("clean")) {
      assert(sc.violationRules === 0, "scan_page: 정상 페이지 위반 0");
    }
  }

  if (scanDir) {
    const r = await request("tools/call", { name: "scan_dir", arguments: { dir: fixturesDir } }, 300_000);
    assert(r.isError !== true, "scan_dir: 성공");
    const sc = r.structuredContent;
    assert(sc?.scannedPages === 2, `scan_dir: 픽스처 2파일 검사 (${sc?.scannedPages})`);
    // broken.html의 마크업 유효성 위반 — 원본 소스 기반 검사가 file://에서도 동작
    const ruleIds = sc.violations.map((v) => v.ruleId);
    assert(ruleIds.includes("a11ychk:markup-validity"), `scan_dir: 마크업 구조 오류 검출 (${ruleIds.join(", ")})`);
    assert(ruleIds.includes("a11ychk:duplicate-id"), "scan_dir: 중복 id 검출");
    const markup = sc.violations.find((v) => v.ruleId === "a11ychk:markup-validity");
    assert(markup.kwcag.includes("8.1.1"), "scan_dir: KWCAG 8.1.1 매핑");
    assert(/^\d+:\d+$/.test(markup.nodes[0]?.selector ?? ""), "scan_dir: 위치가 행:열 형식");

    // 수치만 내는 출력 — 같은 픽스처를 재서 scan_dir와 준수율이 같아야 한다
    const score = await request("tools/call", { name: "score_dir", arguments: { dir: fixturesDir } }, 300_000);
    assert(score.isError !== true, "score_dir: 성공");
    const s = score.structuredContent;
    assert(s?.scannedPages === 2, `score_dir: 픽스처 2파일 검사 (${s?.scannedPages})`);
    assert(s.automatedComplianceRate === sc.complianceRate, `score_dir: 준수율이 scan_dir와 같음 (${s.automatedComplianceRate} / ${sc.complianceRate})`);
    assert(s.kwcag?.length === 33, "score_dir: KWCAG 33항목");
    const valid = s.kwcag.find((k) => k.ksNo === "8.1.1");
    assert(valid?.status === "fail" && valid.violatedPages === 1 && valid.pageRate === 50, `score_dir: 8.1.1은 두 쪽 중 한 쪽 위반 → 50% (${JSON.stringify(valid)})`);
    assert(s.tool?.name === "@a11ychk/mcp" && /^\d+\.\d+\.\d+/.test(s.tool.version), `score_dir: 도구 버전 동봉 (${s.tool?.version})`);
    const scoreJson = JSON.stringify(score);
    assert(!scoreJson.includes('"guide"') && !scoreJson.includes('"selector"'), "score_dir: 개선 가이드·요소 위치 없음");
    assert(!scoreJson.includes("a11ychk.com"), "score_dir: 서비스 안내 링크 없음");

    const cli = spawnSync(process.execPath, [cliPath, "score", fixturesDir], { encoding: "utf8", timeout: 300_000 });
    assert(cli.status === 0, `score 명령: 성공 (exit=${cli.status})`);
    let cliJson;
    try {
      cliJson = JSON.parse(cli.stdout);
    } catch {
      assert(false, `score 명령: stdout이 JSON 하나 (${cli.stdout.slice(0, 120)})`);
    }
    assert(cliJson.automatedComplianceRate === s.automatedComplianceRate, "score 명령: 수치가 score_dir와 같음");
    assert(JSON.stringify(cliJson.kwcag) === JSON.stringify(s.kwcag), "score 명령: 항목별 수치가 score_dir와 같음");
    // score 명령이 낸 JSON을 summarize가 그대로 받는다
    const realDir = mkdtempSync(join(tmpdir(), "a11ychk-smoke-real-"));
    try {
      writeFileSync(join(realDir, "run1.json"), cli.stdout);
      const real = spawnSync(process.execPath, [cliPath, "summarize", realDir], { encoding: "utf8", timeout: 30_000 });
      const realRow = JSON.parse(real.stdout).groups?.[0]?.results?.[0];
      assert(
        real.status === 0 && realRow?.measured === true && realRow.automatedComplianceRate === cliJson.automatedComplianceRate,
        `summarize 명령: score 명령의 출력을 그대로 읽음 (exit=${real.status})`,
      );
    } finally {
      rmSync(realDir, { recursive: true, force: true });
    }
    const cliText = spawnSync(process.execPath, [cliPath, "score", fixturesDir, "--text"], { encoding: "utf8", timeout: 300_000 });
    assert(cliText.status === 0 && cliText.stdout.startsWith("검사 페이지: 2 / 자동 검사 준수율:"), "score 명령: --text는 요약을 냄");
    assert(s.truncated === false && cliJson.truncated === false, "score: 상한 안이면 truncated가 false");

    // 같은 파일을 폴더와 따로 한 번 더 주어도 한 번만 잰다 — 두 번 재면 검사 페이지가 3이 된다
    const dup = spawnSync(process.execPath, [cliPath, "score", fixturesDir, join(fixturesDir, "clean.html")], {
      encoding: "utf8",
      timeout: 300_000,
    });
    assert(dup.status === 0 && JSON.parse(dup.stdout).scannedPages === 2, "score 명령: 겹치는 대상은 한 번만 잼");
    const dupTool = await request(
      "tools/call",
      { name: "score_pages", arguments: { urls: [`file://${fixturesDir}/clean.html`, `file://${fixturesDir}/clean.html`] } },
      300_000,
    );
    assert(dupTool.structuredContent?.scannedPages === 1, `score_pages: 같은 주소는 한 번만 잼 (${dupTool.structuredContent?.scannedPages})`);

    // 재지 못한 대상이 섞이면 수치는 내되 성공으로 끝내지 않는다 (9번 포트는 연결을 받지 않는다)
    const partial = spawnSync(process.execPath, [cliPath, "score", fixturesDir, "http://127.0.0.1:9/"], {
      encoding: "utf8",
      timeout: 300_000,
    });
    const partialJson = JSON.parse(partial.stdout);
    assert(
      partial.status === 1 && partialJson.scannedPages === 2 && partialJson.failedUrls.length === 1,
      `score 명령: 일부를 재지 못하면 수치를 내고 종료 코드 1 (exit=${partial.status})`,
    );
    assert(partial.stderr.includes("재지 못했습니다"), "score 명령: 재지 못한 대상이 있음을 stderr로");

    // 제목이 같은 페이지 둘 — 사이트 수준 위반은 어느 한 페이지에 붙지 않으므로 두 쪽 모두의 위반으로 센다.
    // 같은 폴더로 score_dir의 상한(10쪽)도 본다: 11번째 파일은 버리고 잘렸다고 알려야 한다
    const tmp = mkdtempSync(join(tmpdir(), "a11ychk-smoke-"));
    try {
      const html = (n) =>
        `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>같은 제목</title></head><body><main><h1>화면 ${n}</h1></main></body></html>`;
      for (let n = 1; n <= 2; n++) writeFileSync(join(tmp, `p${String(n).padStart(2, "0")}.html`), html(n));
      const same = await request("tools/call", { name: "score_dir", arguments: { dir: tmp } }, 300_000);
      const title = same.structuredContent?.kwcag?.find((k) => k.slug === "page-frame-and-content-titles");
      assert(
        title?.status === "fail" && title.violatedPages === 2 && title.pageRate === 0,
        `score_dir: 제목이 모두 같으면 제목 항목은 두 쪽 모두 위반 → 0% (${JSON.stringify(title)})`,
      );

      for (let n = 3; n <= 11; n++) writeFileSync(join(tmp, `p${String(n).padStart(2, "0")}.html`), html(n));
      const many = await request("tools/call", { name: "score_dir", arguments: { dir: tmp } }, 600_000);
      assert(
        many.structuredContent?.truncated === true && many.structuredContent.scannedPages === 10,
        `score_dir: 11쪽 가운데 10쪽만 재고 truncated로 알림 (${many.structuredContent?.scannedPages}, ${many.structuredContent?.truncated})`,
      );
      assert(many.content?.[0]?.text?.includes("앞 10쪽만 쟀습니다"), "score_dir: 요약에도 잘렸다고 알림");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  child.stdin.end();
  await new Promise((r) => child.on("exit", r));
  assert(child.exitCode === 0, `정상 종료 (exit=${child.exitCode})`);

  // A11YCHK_LANG — lang 없이 부른 결과의 기본 언어. 잘못된 값은 무시하고 stderr에만 한 줄 남긴다
  async function callWithEnv(envLang) {
    const env = { ...process.env };
    if (envLang === undefined) delete env.A11YCHK_LANG;
    else env.A11YCHK_LANG = envLang;
    const proc = spawn(process.execPath, [cliPath], { stdio: ["pipe", "pipe", "pipe"], env });
    let stderr = "";
    proc.stderr.on("data", (d) => (stderr += d));
    const lines = [];
    createInterface({ input: proc.stdout }).on("line", (l) => l.trim() && lines.push(l));
    const send = (msg) => proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
    send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke-env", version: "0.0.0" } } });
    send({ method: "notifications/initialized", params: {} });
    send({ id: 2, method: "tools/call", params: { name: "wcag_criterion", arguments: { sc: "1.4.3" } } });
    send({ id: 3, method: "tools/call", params: { name: "wcag_criterion", arguments: { sc: "1.4.3", lang: "ko" } } });
    for (let i = 0; i < 100 && lines.length < 3; i++) await new Promise((r) => setTimeout(r, 100));
    proc.stdin.end();
    await new Promise((r) => proc.on("exit", r));
    const parsed = lines.map((l) => JSON.parse(l)); // stdout 오염이 있으면 여기서 던진다
    const text = (id) => parsed.find((m) => m.id === id)?.result?.content?.[0]?.text ?? "";
    return { stderr, defaultText: text(2), explicitKo: text(3) };
  }
  const envEn = await callWithEnv("en");
  assert(envEn.defaultText.startsWith("WCAG 2.2 success criterion 1.4.3") && envEn.stderr === "", "A11YCHK_LANG=en: lang 없이 부르면 영어");
  assert(envEn.explicitKo.startsWith("WCAG 2.2 성공기준 1.4.3"), "A11YCHK_LANG=en: lang 인자가 환경 변수보다 앞섬");
  const envBad = await callWithEnv("fr");
  assert(envBad.defaultText.startsWith("WCAG 2.2 성공기준 1.4.3"), "A11YCHK_LANG=fr: 무시하고 한국어");
  assert(/ignoring invalid A11YCHK_LANG/.test(envBad.stderr) && !/[ㄱ-ㆎ가-힣]/.test(envBad.stderr), "A11YCHK_LANG=fr: stderr에 영어 한 줄");
  const envNone = await callWithEnv(undefined);
  assert(envNone.defaultText.startsWith("WCAG 2.2 성공기준 1.4.3") && envNone.stderr === "", "A11YCHK_LANG 없음: 한국어, stderr 조용함");
  console.error("\n스모크 통과");
} catch (e) {
  console.error(String(e?.message ?? e));
  child.kill();
  process.exit(1);
}
