/**
 * 수치 검사 안내의 내용 — AI 코딩 도구로 만든 화면을 같은 방법으로 재어 수치로 견주려는 사람이 읽는다.
 *
 * 조문형 문서라 bot·privacy·terms처럼 messages가 아니라 여기에 두 언어를 함께 둔다.
 * 문단·목록·표의 글은 `코드`, **굵게**, [링크](주소)만 쓴다(Inline.tsx가 텍스트 노드로 그린다).
 *
 * 사실 주장(재는 값, 쪽수 상한, 종료 코드, 예시 출력)은 packages/mcp의 score 도구와 맞춰야 한다.
 * 예시 출력은 손으로 쓴 것이 아니라 대체 텍스트 없는 이미지 하나를 둔 화면을 실제로 잰 결과다.
 * 버전은 아래 두 상수로만 적는다 — @a11ychk/mcp를 릴리스할 때 함께 올린다.
 */

/** 로케일 접두어를 뺀 경로. 사이트맵·메뉴에 싣지 않는다(tests/scoreGuidePage.test.ts) */
export const SCORE_GUIDE_PATH = "/mcp/score";

/** 안내하는 @a11ychk/mcp 버전 — 버전이 다르면 검사 규칙이 달라 수치를 견줄 수 없어 고정해 쓰게 한다 */
export const MCP_VERSION = "0.3.0";
/** 그 버전이 고정해 쓰는 axe-core 버전(예시 출력의 마지막 줄) */
export const AXE_VERSION = "4.12.1";

const PKG = `@a11ychk/mcp@${MCP_VERSION}`;
const SETUP_DOC_RAW = "https://raw.githubusercontent.com/IsaacEryn/a11ychk/main/docs/mcp-agent-setup.md";
const SETUP_DOC = "https://github.com/IsaacEryn/a11ychk/blob/main/docs/mcp-agent-setup.md";

export type Block =
  | { type: "p"; text: string }
  | { type: "list"; items: string[] }
  /** lang "bash"는 터미널 명령(두 언어가 같다), "text"는 AI 도구에 건네는 말이나 출력. copy면 복사 버튼을 단다 */
  | { type: "code"; lang: "bash" | "text"; label: string; code: string; copy: boolean }
  /** 첫 칸이 행 머리글인 표 */
  | { type: "table"; caption: string; head: string[]; rows: string[][] };

export interface SubSection {
  id: string;
  heading: string;
  blocks: Block[];
}

export interface Section extends SubSection {
  subsections?: SubSection[];
}

export interface CopyLabels {
  idle: string;
  copied: string;
  failed: string;
  /** 스크린 리더에 알리는 상태 메시지 */
  copiedStatus: string;
  failedStatus: string;
}

export interface GuideContent {
  title: string;
  metaDescription: string;
  lead: string;
  copy: CopyLabels;
  sections: Section[];
}

const CMD_CLAUDE = `claude mcp add --scope user a11ychk -- npx -y ${PKG}`;
const CMD_CODEX = `codex mcp add a11ychk -- npx -y ${PKG}`;
const CMD_SCORE = `npx -y ${PKG} score ./out --text`;

const ko: GuideContent = {
  title: "접근성 수치 검사 안내",
  metaDescription:
    "AI 코딩 도구로 만든 화면의 접근성을 같은 방법으로 재어 수치로 견주는 방법입니다. @a11ychk/mcp 설정, 재는 법, 수치 읽는 법을 안내합니다.",
  lead: `AI 코딩 도구와 스킬로 만든 화면을 모두 같은 방법으로 재어 수치로 견주기 위한 안내입니다. 검사 도구는 A11y Check(알리첵)의 MCP 서버 \`${PKG}\`입니다.`,
  copy: {
    idle: "복사",
    copied: "복사됨",
    failed: "복사 실패",
    copiedStatus: "복사했습니다.",
    failedStatus: "복사하지 못했습니다. 글을 직접 선택해 복사해 주세요.",
  },
  sections: [
    {
      id: "what",
      heading: "1. 무엇을 재나",
      blocks: [
        {
          type: "table",
          caption: "수치 검사가 내는 값",
          head: ["값", "뜻"],
          rows: [
            ["전체 자동 검사 준수율", "자동으로 통과·위반이 갈린 WCAG 2.2 A·AA 성공기준 가운데 통과한 비율"],
            ["KWCAG 검사항목별 페이지 준수율", "검사항목 33개마다, 검사한 페이지 가운데 그 항목 위반이 없는 페이지의 비율"],
            ["WCAG 성공기준별 판정", "성공기준마다 통과, 위반, 확인 필요, 자동 검사 대상 아님"],
          ],
        },
        {
          type: "p",
          text: "고치는 방법은 내지 않고 수치만 냅니다. 검사는 쓰시는 컴퓨터에서 돌고, 만든 화면과 수치는 밖으로 나가지 않습니다. 횟수 제한도 없습니다.",
        },
      ],
    },
    {
      id: "requirements",
      heading: "2. 준비물",
      blocks: [
        {
          type: "list",
          items: [
            "Node.js 22.19 이상. 터미널에서 `node --version`으로 확인합니다.",
            "MCP를 지원하는 AI 코딩 도구. Claude Code, Codex, Cursor, Gemini CLI, Claude Desktop, VS Code의 GitHub Copilot에서 쓸 수 있습니다.",
            "Chrome 또는 chromium. 둘 다 없으면 첫 검사 때 설치 명령이 안내됩니다.",
          ],
        },
      ],
    },
    {
      id: "setup",
      heading: "3. 설정",
      blocks: [],
      subsections: [
        {
          id: "setup-agent",
          heading: "AI 도구에 맡기기",
          blocks: [
            { type: "p", text: "쓰시는 AI 도구에 다음 문장을 붙여 넣으시면 도구가 문서를 읽고 설정합니다." },
            {
              type: "code",
              lang: "text",
              label: "AI 도구에 붙여 넣을 문장",
              copy: true,
              code: `아래 문서를 읽고 그대로 @a11ychk/mcp를 설정해 줘. 설정 파일을 바꾸기 전에 무엇을 바꿀지 먼저 알려 줘.\n${SETUP_DOC_RAW}`,
            },
            {
              type: "p",
              text: "웹 문서를 읽지 못하는 도구라면 문장에 적힌 주소의 파일을 내려받아 대화에 넣고 같은 말을 하시면 됩니다. 설정이 끝나면 도구가 확인용 화면 하나를 재어 보고 결과를 알려 줍니다.",
            },
          ],
        },
        {
          id: "setup-manual",
          heading: "직접 하기",
          blocks: [
            { type: "p", text: "Claude Code와 Codex는 명령 한 줄입니다." },
            { type: "code", lang: "bash", label: "Claude Code 등록 명령", copy: true, code: CMD_CLAUDE },
            { type: "code", lang: "bash", label: "Codex 등록 명령", copy: true, code: CMD_CODEX },
            {
              type: "p",
              text: `Cursor, Gemini CLI, Claude Desktop, GitHub Copilot은 설정 파일에 항목을 더합니다. 파일 위치와 넣을 내용은 [설정 문서](${SETUP_DOC})의 2단계에 도구별로 적혀 있습니다.`,
            },
            {
              type: "p",
              text: `버전(\`@${MCP_VERSION}\`)은 꼭 붙여 주십시오. 버전이 다르면 검사 규칙이 달라 수치를 견줄 수 없습니다. 버전이 같으면 검사 엔진(axe-core)도 같은 버전으로 깔립니다.`,
            },
          ],
        },
      ],
    },
    {
      id: "measure",
      heading: "4. 재기",
      blocks: [
        { type: "p", text: "AI 도구에 이렇게 말합니다. 폴더는 결과물이 든 곳으로 바꿔 주십시오." },
        {
          type: "code",
          lang: "text",
          label: "폴더를 잴 때 하는 말",
          copy: true,
          code: "./out 폴더를 score_dir로 재서 수치만 알려 줘. 코드는 고치지 마.",
        },
        { type: "p", text: "개발 서버로 띄운 화면은 주소로 잽니다." },
        {
          type: "code",
          lang: "text",
          label: "주소를 잴 때 하는 말",
          copy: true,
          code: "http://localhost:3000/ 을 score_pages로 재서 수치만 알려 줘. 코드는 고치지 마.",
        },
        {
          type: "p",
          text: "AI 도구를 거치지 않고 터미널에서 바로 잴 수도 있습니다. 여러 번 되풀이해 잴 때는 이쪽이 편합니다.",
        },
        { type: "code", lang: "bash", label: "터미널에서 재는 명령", copy: true, code: CMD_SCORE },
        {
          type: "p",
          text: "`--text`를 빼면 같은 수치가 JSON으로 나옵니다. 파일로 남기려면 끝에 `> 결과.json`을 붙입니다. 이 명령은 준 대상을 모두 쟀을 때만 성공(종료 코드 0)으로 끝납니다. 열지 못한 화면이 하나라도 있으면 나머지 수치는 내되 종료 코드 1로 끝나므로, 스크립트로 되풀이해 잴 때 일부만 잰 결과를 가려낼 수 있습니다.",
        },
        { type: "p", text: "대체 텍스트가 없는 이미지 하나를 넣은 화면을 재면 이렇게 나옵니다." },
        {
          type: "code",
          lang: "text",
          label: "예시 출력",
          copy: false,
          code: [
            "검사 페이지: 1 / 자동 검사 준수율: 91.7%",
            "성공기준: 통과 11, 위반 1 (자동으로 판정하지 않은 것 43)",
            "",
            "KWCAG 항목별 페이지 준수율(자동으로 판정한 항목만, 위반이 없는 페이지 ÷ 검사 페이지):",
            "- 검사항목 1 적절한 대체 텍스트 제공 (5.1.1): 0% — 위반 1쪽",
            "- 검사항목 25 기본 언어 표시 (7.1.1): 100%",
            "- 검사항목 32 마크업 오류 방지 (8.1.1): 100%",
            "",
            "비율을 내지 않은 항목:",
            "- 자동 규칙이 없는 항목: 12개",
            "- 해당하는 콘텐츠가 없는 항목: 1개",
            "- 위반이 나오지 않았지만 사람이 확인해야 하는 항목: 17개",
            "",
            `자동 검사로 낸 수치이며 준수 여부를 확정하지 않습니다. (@a11ychk/mcp ${MCP_VERSION}, axe-core ${AXE_VERSION})`,
          ].join("\n"),
        },
      ],
    },
    {
      id: "reading",
      heading: "5. 수치를 읽을 때",
      blocks: [
        {
          type: "list",
          items: [
            "**한 번에 결과물 하나만 잽니다.** 함께 넘긴 페이지들은 한 사이트로 보고, 페이지가 둘 이상이면 제목 중복 같은 사이트 수준 검사가 준수율에 들어갑니다. 서로 다른 결과물을 한 폴더에 섞으면 수치가 낮게 나옵니다. 같은 화면을 두 번 넘겨도 한 번만 잽니다.",
            "**AI 도구로는 한 번에 10쪽, 터미널 명령으로는 100쪽까지 잽니다.** 넘으면 앞부분만 재고 결과에 표시합니다(요약의 「앞 10쪽만 쟀습니다」, JSON의 `truncated`). 이 표시가 붙은 수치는 결과물 전체의 수치가 아닙니다. 화면이 10쪽을 넘는 결과물은 터미널 명령으로 재 주십시오.",
            "**제목이 모두 같으면 제목 제공(6.4.2)은 0%로 나옵니다.** 여러 화면을 견주어 찾은 위반은 어느 한 화면의 것이 아니어서, 잰 화면 모두의 위반으로 셉니다.",
            "**비율이 비어 있는 항목이 많습니다.** 검사항목 33개 가운데 12개는 자동 규칙이 없습니다. 나머지도 대부분은 자동 검사가 일부만 보기 때문에, 위반이 나오지 않아도 비율을 내지 않고 「사람이 확인해야 하는 항목」으로 셉니다. 비어 있는 항목을 지킨 것으로 읽으시면 안 됩니다.",
            "**전체 준수율은 WCAG 성공기준 기준입니다.** 마크업 오류 방지(8.1.1)처럼 대응하는 WCAG 2.2 성공기준이 없는 검사항목은 위반이 있어도 전체 준수율에 들어가지 않고 항목별 수치에만 나타납니다.",
            "**같은 화면도 잴 때마다 조금 다를 수 있습니다.** 애니메이션이나 회전하는 콘텐츠가 있으면 재는 순간에 따라 명도 대비 결과가 달라집니다. 견줄 값은 두세 번 재어 보시기를 권합니다.",
            "**자동 검사 수치입니다.** 키보드만으로 끝까지 써 보기, 스크린 리더로 들어 보기는 이 수치에 들어 있지 않습니다.",
          ],
        },
      ],
    },
    {
      id: "sharing",
      heading: "6. 결과를 나눌 때 함께 적으면 좋은 것",
      blocks: [
        {
          type: "p",
          text: "수치만 보아서는 무엇을 어떻게 만든 결과인지 알 수 없습니다. 다음 항목을 함께 적어 주시면 서로 견주기 쉽습니다.",
        },
        {
          type: "table",
          caption: "결과와 함께 적을 것",
          head: ["적을 것", "예"],
          rows: [
            ["만든 도구와 모델", "Claude Code, 모델 이름"],
            ["조건", "지침 없이 / 한 줄 지침 / 스킬 이름과 받은 날짜"],
            ["만든 화면", "신청 폼, 주소 찾기, 본인 확인 등"],
            ["몇 번째로 만든 것인지", "5번 가운데 3번째"],
            ["검사 도구 버전", `결과의 마지막 줄(@a11ychk/mcp ${MCP_VERSION}, axe-core ${AXE_VERSION})`],
            ["전체 준수율과 위반이 나온 검사항목", "91.7%, 검사항목 1"],
          ],
        },
        {
          type: "p",
          text: "터미널 명령으로 만든 JSON 파일을 그대로 올리셔도 됩니다. 표에 적은 것 가운데 검사 도구 버전과 수치는 그 파일에 들어 있습니다.",
        },
      ],
    },
    {
      id: "troubleshooting",
      heading: "7. 잘 안 될 때",
      blocks: [
        {
          type: "table",
          caption: "증상별로 볼 것",
          head: ["증상", "볼 것"],
          rows: [
            ["서버 연결 실패", "`node --version`이 22.19 이상인지 확인합니다. nvm이나 asdf를 쓰시면 AI 도구를 연 그 폴더에서 확인합니다."],
            ["AI 도구에 `score_dir`가 없다고 나옴", `등록할 때 \`@${MCP_VERSION}\`을 붙였는지 확인하고 AI 도구를 다시 실행합니다.`],
            ["브라우저가 없다는 안내", "`npx playwright install chromium`을 한 번 실행합니다."],
            ["검사한 페이지가 0", "폴더 경로가 맞는지, 개발 서버가 떠 있는지 확인합니다."],
            ["「앞 10쪽만 쟀습니다」가 나옴", "화면이 10쪽을 넘습니다. 터미널 명령(100쪽까지)으로 잽니다."],
            ["터미널 명령이 「HTML 파일이 아닙니다」로 끝남", "`.html`·`.htm` 파일이나 폴더를 줍니다."],
            ["화면이 있는데 위반이 거의 없음", "브라우저에서 데이터를 받아 그리는 앱은 폴더로 재면 빈 화면이 됩니다. 개발 서버 주소로 잽니다."],
          ],
        },
      ],
    },
  ],
};

const en: GuideContent = {
  title: "Accessibility score guide",
  metaDescription:
    "How to measure screens built with AI coding tools the same way and compare them by numbers: setting up @a11ychk/mcp, running a score, and reading the figures.",
  lead: `This guide is for measuring screens built with AI coding tools and skills in one consistent way, so the results can be compared by numbers. The tool is \`${PKG}\`, the MCP server of A11y Check.`,
  copy: {
    idle: "Copy",
    copied: "Copied",
    failed: "Copy failed",
    copiedStatus: "Copied.",
    failedStatus: "Could not copy. Please select the text and copy it yourself.",
  },
  sections: [
    {
      id: "what",
      heading: "1. What is measured",
      blocks: [
        {
          type: "table",
          caption: "Values the score reports",
          head: ["Value", "Meaning"],
          rows: [
            ["Overall automated compliance", "Of the WCAG 2.2 A and AA success criteria that were automatically judged passed or failed, the share that passed"],
            ["Page compliance per KWCAG checkpoint", "For each of the 33 checkpoints, the share of scanned pages with no violation of that checkpoint"],
            ["Outcome per WCAG success criterion", "Passed, failed, needs review, or not covered by automated checks"],
          ],
        },
        {
          type: "p",
          text: "It reports numbers only, with no fix guidance. The check runs on your own computer; your screens and figures are not sent anywhere. There is no limit on runs.",
        },
      ],
    },
    {
      id: "requirements",
      heading: "2. What you need",
      blocks: [
        {
          type: "list",
          items: [
            "Node.js 22.19 or later. Check with `node --version` in a terminal.",
            "An AI coding tool that supports MCP. It works with Claude Code, Codex, Cursor, Gemini CLI, Claude Desktop, and GitHub Copilot in VS Code.",
            "Chrome or chromium. If neither is installed, the first run tells you the install command.",
          ],
        },
      ],
    },
    {
      id: "setup",
      heading: "3. Setup",
      blocks: [],
      subsections: [
        {
          id: "setup-agent",
          heading: "Let your AI tool do it",
          blocks: [
            { type: "p", text: "Paste this text into your AI tool. It reads the document and sets things up." },
            {
              type: "code",
              lang: "text",
              label: "Text to paste into your AI tool",
              copy: true,
              code: `Read the document below and set up @a11ychk/mcp exactly as it says. Before changing any config file, tell me what you will change.\n${SETUP_DOC_RAW}`,
            },
            {
              type: "p",
              text: "The setup document is written in Korean. If your tool cannot read web pages, download the file at the address in that text, add it to the conversation, and say the same thing. When setup is done, the tool scores one test screen and reports the result.",
            },
          ],
        },
        {
          id: "setup-manual",
          heading: "Do it yourself",
          blocks: [
            { type: "p", text: "Claude Code and Codex take one command." },
            { type: "code", lang: "bash", label: "Command for Claude Code", copy: true, code: CMD_CLAUDE },
            { type: "code", lang: "bash", label: "Command for Codex", copy: true, code: CMD_CODEX },
            {
              type: "p",
              text: `Cursor, Gemini CLI, Claude Desktop, and GitHub Copilot need an entry in a config file. Step 2 of the [setup document (in Korean)](${SETUP_DOC}) lists the file location and the entry for each tool.`,
            },
            {
              type: "p",
              text: `Always include the version (\`@${MCP_VERSION}\`). A different version applies different rules, so its figures cannot be compared. With the same version, the check engine (axe-core) is installed at the same version too.`,
            },
          ],
        },
      ],
    },
    {
      id: "measure",
      heading: "4. Running a score",
      blocks: [
        { type: "p", text: "Say this to your AI tool. Replace the folder with the one that holds your output." },
        {
          type: "code",
          lang: "text",
          label: "What to say for a folder",
          copy: true,
          code: "Score the ./out folder with score_dir and tell me only the numbers. Do not change any code.",
        },
        { type: "p", text: "For a screen served by a dev server, give its address." },
        {
          type: "code",
          lang: "text",
          label: "What to say for an address",
          copy: true,
          code: "Score http://localhost:3000/ with score_pages and tell me only the numbers. Do not change any code.",
        },
        {
          type: "p",
          text: "You can also run it straight from a terminal without an AI tool. This is easier when you measure many times.",
        },
        { type: "code", lang: "bash", label: "Command to run in a terminal", copy: true, code: CMD_SCORE },
        {
          type: "p",
          text: "The output is in Korean by default; add `--lang en` for English. Without `--text`, the same figures come out as JSON; add `> result.json` at the end to keep them in a file. The command ends in success (exit code 0) only when every target was scored. If even one screen could not be opened, it still reports the rest but ends with exit code 1, so a script that measures repeatedly can tell partial results apart.",
        },
        { type: "p", text: "A screen with one image that has no alternative text gives this (with `--lang en`)." },
        {
          type: "code",
          lang: "text",
          label: "Example output",
          copy: false,
          code: [
            "Pages scanned: 1 / Automated compliance: 91.7%",
            "Success criteria: 11 passed, 1 failed (43 not judged automatically)",
            "",
            "KWCAG page compliance by checkpoint (automatically judged only; pages without a violation ÷ pages scanned):",
            "- Checkpoint 1 Appropriate alternative text (5.1.1): 0% — violated on 1 page",
            "- Checkpoint 25 Language of page (7.1.1): 100%",
            "- Checkpoint 32 Parsing / valid markup (8.1.1): 100%",
            "",
            "Checkpoints without a rate:",
            "- No automated rule: 12",
            "- No applicable content: 1",
            "- No violation found, but a person must still check: 17",
            "",
            `These are automated figures and do not establish conformance. (@a11ychk/mcp ${MCP_VERSION}, axe-core ${AXE_VERSION})`,
          ].join("\n"),
        },
      ],
    },
    {
      id: "reading",
      heading: "5. Reading the figures",
      blocks: [
        {
          type: "list",
          items: [
            "**Score one output at a time.** Pages passed together are treated as one site, and with two or more pages, site-level checks such as duplicate titles count toward compliance. Mixing different outputs in one folder lowers the figures. A screen passed twice is scored once.",
            "**An AI tool scores up to 10 pages per run; the terminal command up to 100.** Beyond that, only the first pages are scored and the result says so (“only the first 10 were scored” in the summary, `truncated` in the JSON). Figures with this mark do not cover the whole output. For outputs with more than 10 screens, use the terminal command.",
            "**If every title is the same, Page, frame, and content titles (6.4.2) comes out as 0%.** A violation found by comparing screens does not belong to any single one, so it counts against every screen scored.",
            "**Many checkpoints have no rate.** Of the 33 checkpoints, 12 have no automated rule. Most of the rest are only partly covered by automated checks, so even with no violation they get no rate and are counted as “a person must still check”. Do not read a missing rate as conformance.",
            "**Overall compliance is based on WCAG success criteria.** A checkpoint with no matching WCAG 2.2 success criterion, such as Parsing / valid markup (8.1.1), does not affect overall compliance even when violated; it shows only in the per-checkpoint figures.",
            "**The same screen can score slightly differently each time.** With animation or rotating content, colour contrast results depend on the moment of measurement. Measure two or three times for values you will compare.",
            "**These are automated figures.** Using the screen to the end with a keyboard alone, or listening to it with a screen reader, is not part of them.",
          ],
        },
      ],
    },
    {
      id: "sharing",
      heading: "6. What to note when sharing results",
      blocks: [
        {
          type: "p",
          text: "Numbers alone do not say what was built or how. Noting the following items makes results easier to compare.",
        },
        {
          type: "table",
          caption: "What to note with a result",
          head: ["Note", "Example"],
          rows: [
            ["Tool and model used", "Claude Code, model name"],
            ["Condition", "No instructions / one-line instruction / skill name and the date you got it"],
            ["Screen built", "Application form, address lookup, identity check, and so on"],
            ["Which attempt it was", "3rd of 5"],
            ["Version of the scoring tool", `Last line of the result (@a11ychk/mcp ${MCP_VERSION}, axe-core ${AXE_VERSION})`],
            ["Overall compliance and checkpoints with violations", "91.7%, Checkpoint 1"],
          ],
        },
        {
          type: "p",
          text: "You can also share the JSON file from the terminal command as it is. Of the items in the table, it already holds the tool version and the figures.",
        },
      ],
    },
    {
      id: "troubleshooting",
      heading: "7. When it does not work",
      blocks: [
        {
          type: "table",
          caption: "What to check for each symptom",
          head: ["Symptom", "What to check"],
          rows: [
            ["The server fails to connect", "Check that `node --version` is 22.19 or later. If you use nvm or asdf, check in the folder where you opened the AI tool."],
            ["The AI tool says `score_dir` does not exist", `Check that you added \`@${MCP_VERSION}\` when registering, then restart the AI tool.`],
            ["A message says no browser was found", "Run `npx playwright install chromium` once."],
            ["Pages scanned is 0", "Check that the folder path is right and that the dev server is running."],
            ["“only the first 10 were scored” appears", "The output has more than 10 screens. Use the terminal command (up to 100)."],
            // 이 오류 문구는 도구가 한국어로만 낸다. 영어 화면에 한국어를 그대로 옮기지 않고 뜻으로 적는다
            ["The terminal command stops with an error about an HTML file", "Pass `.html` or `.htm` files, or a folder."],
            ["There are screens but almost no violations", "An app that fetches data and renders in the browser is a blank screen when scored as a folder. Score it by its dev server address."],
          ],
        },
      ],
    },
  ],
};

export const CONTENT: Record<"ko" | "en", GuideContent> = { ko, en };
