/**
 * A11y Check MCP 서버 (stdio) — AI 코딩 도구가 접근성 검사·한국어 가이드를
 * 직접 호출하는 진입점. `npx @a11ychk/mcp`로 실행된다. 실행 파일은 cli.ts이고,
 * cli.ts가 Node.js 버전을 확인한 뒤 이 파일을 불러온다.
 *
 * stdout은 JSON-RPC 채널이다. 어떤 경로로든 stdout 출력이 섞이면 프로토콜이 깨지므로
 * 리바인드를 첫 import로 둔다 — 본문에 적으면 ESM 특성상 의존성 평가 뒤에 실행된다.
 */
import "./silenceStdout";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { closeActiveBrowser } from "./browser";
import { resolveKwcagItem, runFixGuideTool, runKwcagCheckpointTool, runWcagCriterionTool } from "./catalog";
import { readEnvLang, resolveLang } from "./defaultLang";
import {
  checkpointNotFoundText,
  collectFailureText,
  crawlFailureText,
  scanFailureText,
  dirTruncatedNote,
  scanTruncatedNote,
} from "./errors";
import { SERVER_INSTRUCTIONS } from "./funnel";
import { LocalPathError, collectHtmlFiles, validateFileUrl, type CollectedFiles } from "./localFiles";
import { runCrawlSampleTool } from "./sample";
import { runScanTool } from "./scan";
import { runScoreTool } from "./score";
import { planTargets } from "./targets";
import { SCAN_MAX_URLS, TOOLS } from "./tools";
import { VERSION } from "./version";

const server = new McpServer({ name: "a11ychk", version: VERSION }, { instructions: SERVER_INSTRUCTIONS });

// 결과의 기본 언어 — lang 인자 > A11YCHK_LANG > ko. 잘못된 값은 무시하고 stderr에 한 줄 남긴다(stdout은 JSON-RPC 전용)
const envLang = readEnvLang(process.env.A11YCHK_LANG);
if (envLang.warning) process.stderr.write(`${envLang.warning}\n`);
const langOf = (requested: "ko" | "en" | undefined) => resolveLang(requested, envLang.lang);

// 도구 결과 공통 형태 — 사람이 읽는 text + 기계가 쓰는 structuredContent
function ok(text: string, structuredContent: Record<string, unknown>) {
  return { content: [{ type: "text" as const, text }], structuredContent };
}

function toolError(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

/** 브라우저 부재는 프로토콜 에러가 아니라 설치 안내가 담긴 도구 결과로 돌려준다 */
function scanFailure(e: unknown, lang: "ko" | "en") {
  return toolError(scanFailureText(e, lang));
}

server.registerTool("scan_page", TOOLS.scan_page, async ({ url, lang: requested }) => {
  const lang = langOf(requested);
  try {
    if (url.startsWith("file:")) {
      // 부재 파일·디렉터리는 크로미엄이 오류/목록 페이지를 렌더링해 유령 위반을
      // 만들므로 브라우저 기동 전에 걸러 안내한다
      const problem = validateFileUrl(url, lang);
      if (problem) return toolError(problem);
    }
    const r = await runScanTool([url], lang, 1);
    return ok(r.text, r.structuredContent);
  } catch (e) {
    return scanFailure(e, lang);
  }
});

server.registerTool("scan_dir", TOOLS.scan_dir, async ({ dir, maxFiles, lang: requested }, extra) => {
  const lang = langOf(requested);
  const max = maxFiles ?? SCAN_MAX_URLS;
  let found: CollectedFiles;
  try {
    // 상한보다 하나 더 모아야 뒤쪽 파일을 버렸는지 안다
    found = collectHtmlFiles(dir, max + 1, lang);
  } catch (e) {
    if (e instanceof LocalPathError) return toolError(e.message);
    return toolError(collectFailureText(e, lang));
  }
  try {
    const progressToken = extra._meta?.progressToken;
    const r = await runScanTool(found.urls, lang, max, (done, total, current) => {
      if (progressToken === undefined) return;
      void extra
        .sendNotification({
          method: "notifications/progress",
          params: { progressToken, progress: done, total, message: current },
        })
        .catch(() => undefined);
    });
    if (!found.incomplete) return ok(r.text, r.structuredContent);
    const scanned = r.structuredContent.scannedPages + r.structuredContent.failedUrls.length;
    return ok(dirTruncatedNote(scanned, lang) + r.text, { ...r.structuredContent, truncated: true });
  } catch (e) {
    return scanFailure(e, lang);
  }
});

server.registerTool("scan_pages", TOOLS.scan_pages, async ({ urls, lang: requested }, extra) => {
  const lang = langOf(requested);
  try {
    const progressToken = extra._meta?.progressToken;
    const r = await runScanTool(urls, lang, SCAN_MAX_URLS, (done, total, current) => {
      if (progressToken === undefined) return;
      // 진행 알림 — 클라이언트가 도구 타임아웃을 리셋할 근거 (실패해도 검사는 계속)
      void extra
        .sendNotification({
          method: "notifications/progress",
          params: { progressToken, progress: done, total, message: current },
        })
        .catch(() => undefined);
    });
    let text = r.text;
    if (urls.length > SCAN_MAX_URLS) text = scanTruncatedNote(urls.length, SCAN_MAX_URLS, lang) + text;
    return ok(text, r.structuredContent);
  } catch (e) {
    return scanFailure(e, lang);
  }
});

// ── 수치만 내는 도구 — 판정은 scan_*과 같고, 가이드·위반 요소 대신 준수율만 돌려준다 ──

/** 진행 알림 — 클라이언트가 도구 타임아웃을 리셋할 근거 (실패해도 검사는 계속) */
function progressNotifier(extra: {
  _meta?: { progressToken?: string | number };
  sendNotification: (n: {
    method: "notifications/progress";
    params: { progressToken: string | number; progress: number; total: number; message: string };
  }) => Promise<void>;
}) {
  const progressToken = extra._meta?.progressToken;
  return (done: number, total: number, current: string) => {
    if (progressToken === undefined) return;
    void extra
      .sendNotification({
        method: "notifications/progress",
        params: { progressToken, progress: done, total, message: current },
      })
      .catch(() => undefined);
  };
}

server.registerTool("score_pages", TOOLS.score_pages, async ({ urls, lang: requested }, extra) => {
  const lang = langOf(requested);
  // 실제로 잴 대상(겹침을 빼고 상한에 맞춘 것)만 본다
  for (const url of planTargets(urls, SCAN_MAX_URLS).targets) {
    // 부재 파일·디렉터리는 크로미엄이 오류/목록 페이지를 렌더링해 유령 수치를 만든다 — 기동 전에 거른다
    const problem = url.startsWith("file:") ? validateFileUrl(url, lang) : null;
    if (problem) return toolError(problem.replace("scan_dir", "score_dir"));
  }
  try {
    // 상한을 넘는 대상은 runScoreTool이 버리고 결과(truncated·요약)에 알린다
    const r = await runScoreTool(urls, {
      lang,
      maxUrls: SCAN_MAX_URLS,
      version: VERSION,
      onProgress: progressNotifier(extra),
    });
    return ok(r.text, { ...r.structuredContent });
  } catch (e) {
    return scanFailure(e, lang);
  }
});

server.registerTool("score_dir", TOOLS.score_dir, async ({ dir, lang: requested }, extra) => {
  const lang = langOf(requested);
  let found: CollectedFiles;
  try {
    // 상한보다 하나 더 모은다 — 넘치면 runScoreTool이 앞부분만 재고 결과에 잘렸다고 싣는다.
    // 상한만큼만 모으면 뒤쪽 파일을 버린 것을 알 길이 없다
    found = collectHtmlFiles(dir, SCAN_MAX_URLS + 1, lang);
  } catch (e) {
    if (e instanceof LocalPathError) return toolError(e.message.replace("scan_page", "score_pages"));
    return toolError(collectFailureText(e, lang));
  }
  try {
    const r = await runScoreTool(found.urls, {
      truncated: found.incomplete,
      lang,
      maxUrls: SCAN_MAX_URLS,
      version: VERSION,
      onProgress: progressNotifier(extra),
    });
    return ok(r.text, { ...r.structuredContent });
  } catch (e) {
    return scanFailure(e, lang);
  }
});

server.registerTool("crawl_sample", TOOLS.crawl_sample, async ({ url, maxPages, lang: requested }) => {
  const lang = langOf(requested);
  try {
    const r = await runCrawlSampleTool(url, maxPages, lang);
    return ok(r.text, r.structuredContent);
  } catch (e) {
    return toolError(crawlFailureText(e, lang));
  }
});

server.registerTool("get_fix_guide", TOOLS.get_fix_guide, async ({ ruleId, lang }) => {
  const r = runFixGuideTool(ruleId, langOf(lang));
  return ok(r.text, r.structuredContent);
});

server.registerTool("kwcag_checkpoint", TOOLS.kwcag_checkpoint, async ({ idOrSlug, lang: requested }) => {
  const lang = langOf(requested);
  const key = String(idOrSlug);
  const match = resolveKwcagItem(key);
  if (!match) return toolError(checkpointNotFoundText(key, lang));
  const r = runKwcagCheckpointTool(match, lang);
  return ok(r.text, r.structuredContent);
});

server.registerTool("wcag_criterion", TOOLS.wcag_criterion, async ({ sc, lang: requested }) => {
  const r = runWcagCriterionTool(sc, langOf(requested));
  if (r.isError) return toolError(r.text);
  return ok(r.text, r.structuredContent);
});

// ── 종료 처리 — 클라이언트는 stdin을 닫아 서버를 내린다. 진행 중 chromium이 고아로 남지 않게 한다 ──
let shuttingDown = false;
async function shutdown(code: number) {
  if (shuttingDown) return;
  shuttingDown = true;
  await closeActiveBrowser();
  process.exit(code);
}
process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));
process.stdin.on("close", () => void shutdown(0));

const transport = new StdioServerTransport();
await server.connect(transport);
