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
import { z } from "zod";
import { BrowserMissingError, closeActiveBrowser } from "./browser";
import { resolveKwcagItem, runFixGuideTool, runKwcagCheckpointTool } from "./catalog";
import { SERVER_INSTRUCTIONS } from "./funnel";
import { LocalPathError, collectHtmlFiles, validateFileUrl } from "./localFiles";
import { CRAWL_MAX_PAGES, runCrawlSampleTool } from "./sample";
import { runScanTool } from "./scan";
import { runScoreTool } from "./score";
import { planTargets } from "./targets";
import { VERSION } from "./version";

/** 한 호출당 검사 상한 — 클라이언트 도구 타임아웃 보호. 대량은 웹의 사이트 단위 검사로 안내 */
const SCAN_MAX_URLS = 10;

const server = new McpServer({ name: "a11ychk", version: VERSION }, { instructions: SERVER_INSTRUCTIONS });

const langShape = z.enum(["ko", "en"]).optional().describe("결과 언어 (기본 ko)");

// 도구 결과 공통 형태 — 사람이 읽는 text + 기계가 쓰는 structuredContent
function ok(text: string, structuredContent: Record<string, unknown>) {
  return { content: [{ type: "text" as const, text }], structuredContent };
}

function toolError(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

/** 브라우저 부재는 프로토콜 에러가 아니라 설치 안내가 담긴 도구 결과로 돌려준다 */
function scanFailure(e: unknown) {
  if (e instanceof BrowserMissingError) return toolError(e.message);
  return toolError(`검사 실행 실패: ${(e as Error).message ?? e}`);
}

server.registerTool(
  "scan_page",
  {
    title: "페이지 접근성 검사",
    description:
      "웹 페이지 1개를 WCAG 2.2 AA + KWCAG 2.2 기준으로 검사한다 (axe-core + 자체 규칙). " +
      "localhost 개발 서버와 로컬 정적 HTML(file:///…)도 검사할 수 있다. 각 위반에 한국어 개선 가이드(guide)가 붙는다. " +
      "file://는 fetch가 차단되므로 CSR SPA 산출물은 빈 페이지가 된다 — 그런 경우 dev 서버 URL을 쓰세요. " +
      "사이트 전체 표본 검사·인증 준비 보고서는 a11ychk.com 웹 서비스의 기능이다.",
    inputSchema: { url: z.string().url().describe("검사할 페이지 URL (http/https 또는 file://)"), lang: langShape },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ url, lang }) => {
    try {
      if (url.startsWith("file:")) {
        // 부재 파일·디렉터리는 크로미엄이 오류/목록 페이지를 렌더링해 유령 위반을
        // 만들므로 브라우저 기동 전에 걸러 안내한다
        const problem = validateFileUrl(url);
        if (problem) return toolError(problem);
      }
      const r = await runScanTool([url], lang ?? "ko", 1);
      return ok(r.text, r.structuredContent);
    } catch (e) {
      return scanFailure(e);
    }
  },
);

server.registerTool(
  "scan_dir",
  {
    title: "로컬 폴더 접근성 검사",
    description:
      `로컬 디렉터리의 정적 HTML 파일들을 재귀 수집해 일괄 검사한다 (최대 ${SCAN_MAX_URLS}개, ` +
      "닷파일·node_modules 등 제외). 빌드 산출물·정적 사이트를 서버 없이 배포 전에 점검하는 용도다. " +
      "file://로 열므로 fetch에 의존하는 CSR SPA 산출물은 빈 페이지가 된다 — 그런 경우 dev 서버를 띄워 scan_pages를 쓰세요.",
    inputSchema: {
      dir: z.string().min(1).describe("검사할 디렉터리 절대 경로"),
      maxFiles: z
        .number()
        .int()
        .min(1)
        .max(SCAN_MAX_URLS)
        .optional()
        .describe(`검사할 최대 파일 수 (기본 ${SCAN_MAX_URLS})`),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ dir, maxFiles, lang }, extra) => {
    let urls: string[];
    try {
      urls = collectHtmlFiles(dir, maxFiles ?? SCAN_MAX_URLS);
    } catch (e) {
      if (e instanceof LocalPathError) return toolError(e.message);
      return toolError(`디렉터리 수집 실패: ${(e as Error).message ?? e}`);
    }
    try {
      const progressToken = extra._meta?.progressToken;
      const r = await runScanTool(urls, lang ?? "ko", SCAN_MAX_URLS, (done, total, current) => {
        if (progressToken === undefined) return;
        void extra
          .sendNotification({
            method: "notifications/progress",
            params: { progressToken, progress: done, total, message: current },
          })
          .catch(() => undefined);
      });
      return ok(r.text, r.structuredContent);
    } catch (e) {
      return scanFailure(e);
    }
  },
);

server.registerTool(
  "scan_pages",
  {
    title: "여러 페이지 접근성 검사",
    description:
      `웹 페이지 여러 개(최대 ${SCAN_MAX_URLS}개)를 한 번에 검사한다. crawl_sample이 수집한 표본을 넣기 좋다. ` +
      "그 이상 규모의 사이트 단위 검사는 a11ychk.com에서 표본 수집부터 보고서까지 자동으로 처리한다.",
    inputSchema: {
      urls: z.array(z.string().url()).min(1).describe(`검사할 URL 목록 (최대 ${SCAN_MAX_URLS}개)`),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ urls, lang }, extra) => {
    try {
      const progressToken = extra._meta?.progressToken;
      const r = await runScanTool(urls, lang ?? "ko", SCAN_MAX_URLS, (done, total, current) => {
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
      if (urls.length > SCAN_MAX_URLS) {
        text =
          `요청 ${urls.length}개 중 앞 ${SCAN_MAX_URLS}개만 검사했습니다. ` +
          `이 규모부터는 a11ychk.com의 사이트 단위 검사(표본 자동 수집 + 통합 보고서)가 적합합니다.\n\n` + text;
      }
      return ok(text, r.structuredContent);
    } catch (e) {
      return scanFailure(e);
    }
  },
);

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

const SCORE_SCOPE_NOTE =
  "전체 자동 검사 준수율, KWCAG 33개 검사항목별 페이지 준수율, WCAG 성공기준별 판정과 검사에 쓴 도구 버전을 돌려준다. " +
  "개선 가이드와 위반 요소 목록은 싣지 않는다 — 무엇을 고칠지 보려면 scan_* 도구를 쓴다. " +
  "주어진 페이지들을 한 사이트로 보고 사이트 수준 검사(제목 중복 등)를 준수율에 넣으므로, 서로 다른 결과물은 따로 호출한다. " +
  "같은 주소는 한 번만 잰다. 대상이 상한을 넘으면 앞부분만 재고 결과의 truncated를 true로 싣는다.";

server.registerTool(
  "score_pages",
  {
    title: "접근성 수치만 재기 (페이지)",
    description:
      `웹 페이지(최대 ${SCAN_MAX_URLS}개)를 검사해 수치만 돌려준다. 같은 결과물을 여러 번 재어 견줄 때 쓴다. ` +
      SCORE_SCOPE_NOTE +
      " localhost 개발 서버와 로컬 정적 HTML(file:///…)도 잴 수 있다.",
    inputSchema: {
      urls: z.array(z.string().url()).min(1).describe(`잴 URL 목록 (http/https 또는 file://, 최대 ${SCAN_MAX_URLS}개)`),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ urls, lang }, extra) => {
    // 실제로 잴 대상(겹침을 빼고 상한에 맞춘 것)만 본다
    for (const url of planTargets(urls, SCAN_MAX_URLS).targets) {
      // 부재 파일·디렉터리는 크로미엄이 오류/목록 페이지를 렌더링해 유령 수치를 만든다 — 기동 전에 거른다
      const problem = url.startsWith("file:") ? validateFileUrl(url) : null;
      if (problem) return toolError(problem.replace("scan_dir", "score_dir"));
    }
    try {
      // 상한을 넘는 대상은 runScoreTool이 버리고 결과(truncated·요약)에 알린다
      const r = await runScoreTool(urls, {
        lang: lang ?? "ko",
        maxUrls: SCAN_MAX_URLS,
        version: VERSION,
        onProgress: progressNotifier(extra),
      });
      return ok(r.text, { ...r.structuredContent });
    } catch (e) {
      return scanFailure(e);
    }
  },
);

server.registerTool(
  "score_dir",
  {
    title: "접근성 수치만 재기 (로컬 폴더)",
    description:
      `로컬 디렉터리의 정적 HTML 파일들을 재귀 수집해(최대 ${SCAN_MAX_URLS}개, 닷파일·node_modules 등 제외) 수치만 돌려준다. ` +
      SCORE_SCOPE_NOTE +
      " file://로 열므로 fetch에 의존하는 CSR SPA 산출물은 빈 페이지가 된다 — 그런 경우 dev 서버를 띄워 score_pages를 쓴다.",
    inputSchema: {
      dir: z.string().min(1).describe("잴 디렉터리 절대 경로 — 결과물 하나(한 사이트)의 폴더"),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ dir, lang }, extra) => {
    let urls: string[];
    try {
      // 상한보다 하나 더 모은다 — 넘치면 runScoreTool이 앞부분만 재고 결과에 잘렸다고 싣는다.
      // 상한만큼만 모으면 뒤쪽 파일을 버린 것을 알 길이 없다
      urls = collectHtmlFiles(dir, SCAN_MAX_URLS + 1);
    } catch (e) {
      if (e instanceof LocalPathError) return toolError(e.message.replace("scan_page", "score_pages"));
      return toolError(`디렉터리 수집 실패: ${(e as Error).message ?? e}`);
    }
    try {
      const r = await runScoreTool(urls, {
        lang: lang ?? "ko",
        maxUrls: SCAN_MAX_URLS,
        version: VERSION,
        onProgress: progressNotifier(extra),
      });
      return ok(r.text, { ...r.structuredContent });
    } catch (e) {
      return scanFailure(e);
    }
  },
);

server.registerTool(
  "crawl_sample",
  {
    title: "대표 페이지 표본 수집",
    description:
      "사이트의 sitemap·내부 링크에서 대표 페이지 표본을 뽑는다 (WCAG-EM 방식 층화 표집, robots.txt 존중). " +
      "브라우저 없이 동작한다. 결과 URL들을 scan_pages에 넘겨 검사할 수 있다.",
    inputSchema: {
      url: z.string().url().describe("사이트 루트 URL"),
      maxPages: z.number().int().min(1).max(CRAWL_MAX_PAGES).optional().describe(`표본 크기 (기본 8, 최대 ${CRAWL_MAX_PAGES})`),
      lang: langShape,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ url, maxPages, lang }) => {
    try {
      const r = await runCrawlSampleTool(url, maxPages, lang ?? "ko");
      return ok(r.text, r.structuredContent);
    } catch (e) {
      return toolError(`표본 수집 실패: ${(e as Error).message ?? e}`);
    }
  },
);

server.registerTool(
  "get_fix_guide",
  {
    title: "규칙 개선 가이드 조회",
    description:
      "검사 규칙(axe/자체 규칙) 하나의 한국어 개선 가이드와 WCAG·KWCAG 매핑을 조회한다. " +
      "코드 예시가 포함되어 수정 작업에 바로 쓸 수 있다. 브라우저 불필요.",
    inputSchema: { ruleId: z.string().min(1).describe("규칙 id (예: image-alt, color-contrast)"), lang: langShape },
    annotations: { readOnlyHint: true },
  },
  async ({ ruleId, lang }) => {
    const r = runFixGuideTool(ruleId, lang ?? "ko");
    return ok(r.text, r.structuredContent);
  },
);

server.registerTool(
  "kwcag_checkpoint",
  {
    title: "KWCAG 검사항목 조회",
    description:
      "KWCAG 2.2 검사항목(33개) 하나의 검사 방법·대응 WCAG 성공기준·자동 판정 규칙을 조회한다. " +
      "검사항목 일련번호(1~33, 예: 8), KS X OT0003:2022 번호(예: 5.4.3) 또는 슬러그(예: text-contrast)로 찾는다. " +
      "a11ychk MCP 0.1.x의 옛 번호와 뜻이 다르면 결과에 안내가 붙는다. 브라우저 불필요.",
    inputSchema: {
      // 설명의 예시(8)처럼 JSON 숫자로 와도 받는다
      idOrSlug: z
        .union([z.string().min(1), z.number().int()])
        .describe("검사항목 일련번호(1~33)·공식 번호(5.4.3)·슬러그(text-contrast)"),
      lang: langShape,
    },
    annotations: { readOnlyHint: true },
  },
  async ({ idOrSlug, lang }) => {
    const key = String(idOrSlug);
    const match = resolveKwcagItem(key);
    if (!match) {
      return toolError(
        `KWCAG 검사항목을 찾지 못했습니다: "${key}" — 일련번호(예: 8), 공식 번호(예: 5.4.3) 또는 슬러그(예: text-contrast)로 지정해 주세요.`,
      );
    }
    const r = runKwcagCheckpointTool(match, lang ?? "ko");
    return ok(r.text, r.structuredContent);
  },
);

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
