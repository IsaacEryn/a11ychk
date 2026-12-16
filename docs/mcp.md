# AI 코딩 도구에서 접근성 검사 (MCP 서버)

[English](./mcp.en.md)

A11y Check의 검사 엔진을 Claude Code·Cursor 같은 AI 코딩 도구가 직접 호출할 수 있는
MCP 서버(`@a11ychk/mcp`)입니다. 웹 서비스·GitHub Action과 같은 엔진(axe-core + 자체
규칙)으로 검사하고, 모든 위반을 WCAG 2.2 성공기준과 KWCAG 2.2 검사항목에 함께
매핑하며, 위반마다 한국어 개선 가이드를 돌려줍니다.

가장 큰 쓸모는 **배포 전 검사**입니다. 웹 서비스는 공개 URL만 검사할 수 있고 GitHub
Action은 커밋 이후지만, MCP 서버는 사용자 머신에서 돌기 때문에 아직 커밋도 안 한
localhost 개발 서버를 검사할 수 있습니다 — AI가 검사하고, 가이드를 읽고, 코드를
고치고, 재검사하는 루프가 대화 안에서 돕니다.

## 설치

준비물은 둘입니다.

- **Node.js 22.19 이상.** `node --version`으로 확인합니다. 이보다 낮으면 서버가 뜨지 않습니다
  ([서버가 뜨지 않을 때](#서버가-뜨지-않을-때)).
- **chromium.** 검사 도구를 쓰려면 처음 한 번 `npx playwright install chromium`을 실행합니다.

Claude Code — **플러그인**으로 설치하면 MCP 서버와 감사 스킬 2종이 함께 등록됩니다(권장):

```
/plugin marketplace add IsaacEryn/a11ychk
/plugin install a11ychk@a11ychk
```

- `/a11ychk:a11y-audit` — 검사 → `guide`(한국어 수정 지침)로 코드 수정 → 재검사 루프
- `/a11ychk:kwcag-audit` — KWCAG 2.2 33개 검사항목 관점 점검 (자동/수동 구분 매트릭스)

MCP 서버만 등록하려면:

```bash
claude mcp add a11ychk -- npx -y @a11ychk/mcp
```

VS Code의 GitHub Copilot — Copilot 사용자 설정 파일 `~/.copilot/mcp-config.json`에 서버를 추가합니다
(`COPILOT_HOME`을 지정했다면 `$COPILOT_HOME/mcp-config.json`):

```json
{
  "mcpServers": {
    "a11ychk": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@a11ychk/mcp"],
      "tools": ["*"]
    }
  }
}
```

편집기에서 추가할 수도 있습니다. 채팅 세션에서 Copilot을 고른 뒤 명령 팔레트에서
**Chat: Open Customizations**를 실행하고, **MCP Servers** → **Add Server**에서 **Command (stdio)**를
골라 `npx -y @a11ychk/mcp`를 입력한 다음 저장 위치로 **Global > Copilot Global**을 고릅니다.
팀과 함께 쓰려면 같은 `mcpServers` 항목을 작업 영역 루트의 `.mcp.json`에 둡니다.
`.vscode/mcp.json`은 VS Code가 지원을 끝내기로 한 방식이라 새로 설정할 때는 쓰지 않습니다.
도구를 실행할 때 승인을 묻는 창이 뜰 수 있습니다. 자세한 내용은
[VS Code의 MCP 설정 문서](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)에 있습니다.

그 외 MCP 클라이언트(`.mcp.json`, Cursor 등). GitHub Copilot도 함께 읽는 `.mcp.json`이라면
위의 `type`과 `tools`가 든 항목을 씁니다:

```json
{
  "mcpServers": {
    "a11ychk": { "command": "npx", "args": ["-y", "@a11ychk/mcp"] }
  }
}
```

검사(scan) 도구는 chromium이 필요합니다 (1회 설치, 카탈로그 도구는 없어도 동작):

```bash
npx playwright install chromium
```

설치하지 않아도 서버는 뜹니다 — 검사 도구를 처음 부를 때 설치된 Chrome으로
폴백을 시도하고, 그것도 없으면 정확한 설치 명령을 안내합니다.

공식 MCP 레지스트리에는 [`com.a11ychk/mcp`](https://registry.modelcontextprotocol.io/v0.1/servers?search=com.a11ychk/mcp)로
등재되어 있습니다 (도메인 인증 네임스페이스).

### 서버가 뜨지 않을 때

먼저 `node --version`을 봅니다. asdf나 nvm 같은 버전 관리 도구를 쓰면 프로젝트마다 Node.js가
다를 수 있으니, AI 코딩 도구를 연 그 폴더에서 확인합니다.

Node.js가 22.19보다 낮으면 서버는 `Node.js 22.19 이상이 필요합니다`라는 안내를 내고 끝납니다.
AI 코딩 도구에서는 서버 연결 실패로만 보일 수 있습니다. Node.js를 22.19 이상으로 올리고 다시
실행하면 됩니다.

0.2.5까지는 이 안내가 없었습니다. 낮은 Node.js에서는 npx가 최신 버전 대신 옛 0.1.2를 받아 왔고,
서버는 `TypeError: Cannot read properties of undefined (reading 'bind')`
(`undici/lib/interceptor/decompress.js`)로 끝났습니다. 이 오류가 보일 때도 Node.js를 올리면 됩니다.

## 도구

| 도구 | 하는 일 | 브라우저 |
|---|---|---|
| `scan_page` | 페이지 1개 검사 — 준수율, 위반(한국어 가이드 동봉), 모범 사례 권고 분리 | 필요 |
| `scan_pages` | 최대 10개 페이지 일괄 검사 | 필요 |
| `scan_dir` | 로컬 폴더의 정적 HTML 재귀 수집 후 일괄 검사 (최대 10개) | 필요 |
| `score_pages` | 최대 10개 페이지를 검사해 수치만 — 전체 준수율, KWCAG 항목별 페이지 준수율, WCAG 성공기준별 판정 | 필요 |
| `score_dir` | 로컬 폴더의 정적 HTML을 검사해 수치만 (최대 10개) | 필요 |
| `crawl_sample` | 대표 페이지 표본 수집 (sitemap·내부 링크, robots.txt 존중) | 불필요 |
| `get_fix_guide` | 규칙 하나의 한국어 개선 가이드·코드 예시·WCAG/KWCAG 매핑 | 불필요 |
| `kwcag_checkpoint` | KWCAG 33항목 하나의 검사 방법·대응 성공기준·자동 판정 규칙 | 불필요 |
| `wcag_criterion` | WCAG 2.2 A·AA 성공기준 55개 중 하나의 이름·수준·원칙, W3C Understanding 링크, 자동 판정 규칙, 사람이 확인할 부분의 검사 방법(대응 KWCAG 항목 표시) | 불필요 |

모든 도구가 `lang` 인자(`"ko"` 기본, `"en"`)를 받습니다. `"en"`을 주면 개선 가이드를 포함한 결과가 영어로 나옵니다.
도구 설명과 서버 안내(instructions)는 영어 한 벌입니다. 결과는 기본이 한국어이고, 사용자가 영어로 일할 때만
`lang: "en"`을 넘기라고 설명에 적혀 있어 한국어 사용자의 결과는 바뀌지 않습니다.

AI가 `lang`을 넘기는지에 기대지 않고 영어를 기본으로 쓰려면 MCP 설정의 `env`에 `A11YCHK_LANG`(`ko` 또는 `en`)을
한 줄 넣습니다. 우선순위는 `lang` 인자, `A11YCHK_LANG`, `ko` 순입니다. `ko`·`en`이 아닌 값은 무시하고 서버가
표준 오류(stderr)에 영어 한 줄을 남깁니다(표준 출력은 JSON-RPC 전용입니다). 설정하지 않으면 예전처럼 한국어입니다.

```json
{
  "mcpServers": {
    "a11ychk": {
      "command": "npx",
      "args": ["-y", "@a11ychk/mcp"],
      "env": { "A11YCHK_LANG": "en" }
    }
  }
}
```

`lang: "en"` 결과의 **텍스트**는 WCAG 2.2 기준으로만 읽힙니다. `scan_*` 텍스트의 기준 칸에는 WCAG 성공기준만 나오고,
`score_*` 텍스트는 KWCAG 항목별 준수율 대신 위반한 WCAG 성공기준(번호·이름·수준·위반 요소 수)과 자동으로 통과한
기준 수, 사람이 확인해야 하는 기준 수를 냅니다. `summarize --lang en`은 위반한 WCAG 성공기준 수로 실행을 견줍니다.
구조화 결과(`structuredContent`)와 `score`의 JSON에는 `kwcag[]`를 포함한 기존 필드가 그대로 있고, `wcag[]`에
성공기준의 `name`(요청 언어)과 `level`이 더해졌습니다. 한국어 텍스트는 바뀌지 않았습니다.

검사 브라우저의 언어도 `lang`을 따릅니다. `lang: "en"`이면 `en-US`, 한국어이거나 지정하지 않으면 예전과 같은
`ko-KR`로 페이지를 엽니다. `Accept-Language`나 `navigator.language`로 언어판을 고르는 사이트는 영어 검사에서
영어판이 열립니다. `crawl_sample`도 표본을 모을 때 같은 `Accept-Language`를 보내므로, 모은 표본과 검사하는
화면의 언어가 맞습니다.

판정 기준은 세 진입점(웹·액션·MCP)이 같습니다: WCAG 성공기준에 대응하지 않는
axe 모범 사례 규칙은 준수율·위반 집계에서 빼고 권고로만 보고합니다. 오디오·비디오(유튜브
같은 동영상 임베드 포함)가 없는 페이지는 1.2.x를 '해당 없음'(충족)으로 세고, 여러
페이지를 검사하면 사이트 수준 검사(제목 중복·찾는 방법·내비게이션 일관성)도 준수율에
넣습니다. 실패한 사이트 수준
검사는 결과의 `siteCheckFailures`에 따로 담깁니다.

### 로컬 파일 검사 (`scan_dir`, `scan_page`의 `file://`)

빌드 산출물·정적 사이트·오프라인 웹 문서를 서버 없이 검사할 수 있습니다:

- `scan_dir`에 디렉터리 절대 경로를 주면 `.html`/`.htm`을 재귀 수집해 일괄 검사합니다
  (닷파일·`node_modules`·빌드 캐시 제외, 심링크 미추적).
- `scan_page`에 `file:///절대/경로/index.html`을 직접 넘길 수도 있습니다.
- `file://`에서는 브라우저가 fetch/XHR을 차단하므로 **CSR SPA 산출물은 빈 페이지**로
  뜹니다 — 그런 프로젝트는 dev 서버를 띄우고 URL로 검사하세요. 정적 생성(SSG) 결과물과
  손으로 쓴 HTML이 대상입니다.

검사에는 원본 소스 기반 **마크업 유효성 검사**(KWCAG 8.1.1 — 닫는 태그 누락·잘못된
중첩·속성/id 중복, 위치는 소스 `행:열`)가 포함됩니다. 이 검사는 WCAG 2.2에서 폐기된 4.1.1에만 대응하므로
영어 결과에서는 위반이 아니라 모범 사례 권고로 나옵니다(한국어 결과는 예전처럼 위반).

### 수치만 재기 (`score_pages`, `score_dir`, `score` 명령)

같은 결과물을 여러 번 재거나 여러 사람이 잰 값을 견줄 때는 수치만 있으면 됩니다. `score_*` 도구는
`scan_*`과 같은 검사를 하고 아래 값만 돌려줍니다. 개선 가이드와 위반 요소의 위치·HTML은 싣지 않습니다.

| 필드 | 뜻 |
|---|---|
| `automatedComplianceRate` | 전체 자동 검사 준수율(0~100). `scan_*`의 `complianceRate`와 같은 값입니다. 검사한 페이지가 없으면 `null` |
| `criteria` | 준수율의 분자·분모. 자동으로 통과·위반이 갈린 WCAG 성공기준 수(`passed`, `failed`, `evaluated`)와 판정하지 않은 수(`notEvaluated`) |
| `kwcag[]` | KWCAG 2.2 검사항목 33개(일련번호 순). `serial`, `ksNo`, `slug`, `name`, `status`, `autoCoverage`, `violationNodes`, `violatedPages`, `pageRate` |
| `kwcag[].pageRate` | 항목별 페이지 준수율 = (검사한 페이지 − 그 항목을 위반한 페이지) ÷ 검사한 페이지. a11ychk.com 보고서의 KWCAG 매트릭스와 같은 식입니다 |
| `kwcag[].violatedPages` | 그 항목의 위반이 나온 페이지 수. 사이트 수준 검사에서 난 위반은 검사한 모든 페이지로 셉니다 |
| `wcag[]` | WCAG 2.2 A·AA 성공기준별 판정(`passed`·`failed`·`cannotTell`·`notChecked`·`notPresent`), 성공기준의 `name`(요청 언어)과 `level`(`A`·`AA`), 위반 요소 수 |
| `tool` | 수치를 낸 `@a11ychk/mcp`와 axe-core의 버전 |
| `siteLevelChecks` | 여러 페이지를 한 사이트로 보고 사이트 수준 검사를 준수율에 넣었는지 |
| `scannedPages`, `failedUrls` | 검사한 페이지 수와 검사하지 못한 페이지 |
| `truncated` | 대상이 한 번에 재는 수(도구 10쪽, 명령 100쪽)를 넘어 앞부분만 쟀으면 `true` |

읽을 때 알아 둘 것:

- **`pageRate`가 `null`인 항목이 많습니다.** 비율은 자동으로 판정한 항목(`status`가 `pass`·`fail`·`review`)에만
  냅니다. 자동 규칙이 없는 항목(`autoCoverage: "none"`, 12개)과, 자동 규칙이 일부만 덮어 위반이 없어도 사람이
  확인해야 하는 항목(`status: "manual"`)은 비워 둡니다. 계산하면 100이 나오지만 그 100은 지켰다는 뜻이 아니기
  때문입니다. 위반이 나온 페이지 수는 `violatedPages`에 항상 들어 있습니다.
- **전체 준수율은 WCAG 성공기준 기준입니다.** 마크업 오류 방지(8.1.1)처럼 대응하는 WCAG 2.2 성공기준이 없는
  KWCAG 항목의 위반은 전체 준수율에 들어가지 않고 `kwcag[]`에만 나타납니다.
- **한 번에 결과물 하나를 잽니다.** 넘긴 페이지들을 한 사이트로 보기 때문에, 페이지가 둘 이상이면 제목 중복 같은
  사이트 수준 검사가 준수율에 들어갑니다. 서로 다른 결과물을 한 폴더에 섞어 재면 수치가 낮게 나옵니다.
  같은 주소를 두 번 주어도 한 번만 잽니다.
- **사이트 수준 검사에서 난 위반은 모든 페이지의 위반으로 셉니다.** 제목이 모두 같다는 위반은 어느 한
  페이지의 것이 아니므로, 그 검사항목(제목 제공)은 검사한 페이지가 모두 위반한 것으로 보고 `pageRate`를 0으로 냅니다.
- **다 재지 못한 수치는 표시가 붙습니다.** 대상이 상한을 넘으면 앞부분만 재고 `truncated`를 `true`로,
  열지 못한 페이지는 `failedUrls`에 싣습니다. 둘 중 하나라도 있으면 결과물 전체의 수치가 아닙니다.
- **버전이 같아야 견줄 수 있습니다.** 규칙은 버전마다 달라집니다. 여러 사람이 재려면
  `npx -y @a11ychk/mcp@0.4.0`처럼 버전을 고정하세요. 검사 엔진(axe-core)은 `@a11ychk/mcp` 버전마다 한 버전으로
  고정돼 있어 버전이 같으면 엔진도 같습니다. 결과의 `tool`에 두 버전이 함께 실립니다.
- 자동 검사로 낸 수치이며 준수 여부를 확정하지 않습니다.

터미널에서는 같은 수치를 명령으로 받습니다. 모델을 거치지 않아 스크립트로 여러 번 돌리기 좋습니다.

```bash
npx -y @a11ychk/mcp@0.4.0 score ./out                    # 폴더 — JSON을 표준 출력으로
npx -y @a11ychk/mcp@0.4.0 score http://localhost:3000/   # URL
npx -y @a11ychk/mcp@0.4.0 score ./out --text             # 사람이 읽는 요약
```

대상은 폴더·HTML 파일·URL을 섞어 여러 개 줄 수 있고 한 번에 100쪽까지 받습니다. 진행 상황과 오류는 표준 오류로
나가므로 표준 출력에는 결과만 남습니다. 종료 코드는 준 대상을 모두 쟀으면 0, 재지 못한 대상이 하나라도 있으면
1(일부만 잰 수치는 그대로 출력합니다), 인자가 잘못됐으면 2입니다. `--lang en`은 요약을 WCAG 2.2 성공기준으로만
영어로 내고, 페이지도 `en-US` 브라우저 언어로 엽니다(`--lang`이 검사 언어도 정합니다).

### 여러 번 잰 수치 모으기 (`summarize` 명령)

AI 코딩 도구가 만든 결과물은 만들 때마다 달라집니다. 한 번씩 만들어 잰 값끼리 견주면 우연히 난 차이를 조건의
차이로 읽기 쉽습니다. 조건마다 여러 번 만들어 `score`로 잰 뒤 `summarize`에 넘기면 묶음(조건)별 실행 수와
위반이 난 실행 수, 수치의 중앙값과 범위가 한 표로 나옵니다. 검사는 하지 않고 `score`가 낸 JSON만 읽으므로
브라우저가 필요 없습니다.

```bash
npx -y @a11ychk/mcp@0.4.0 score ./out > runs/baseline/run1.json    # 결과물마다 재어 파일로 남김
npx -y @a11ychk/mcp@0.4.0 summarize --group "지침 없음" runs/baseline --group "지침 있음" runs/with-guide --text
```

```text
| 묶음 | 실행 | 잰 실행 | 위반 난 실행 | 준수율(%) | 위반 성공기준 | 위반 검사항목 | 위반 요소 | 확인 필요 |
|---|---|---|---|---|---|---|---|---|
| 지침 없음 | 5 | 5 | 4 | 94.1 (82.4~100) | 1 (0~3) | 1 (0~3) | 4 (0~11) | 0 (0~1) |
| 지침 있음 | 5 | 4 | 1 | 100 (94.1~100) | 0 (0~1) | 0 (0~1) | 0 (0~2) | 0 (0~1) |

위반이 난 검사항목(위반이 난 실행 수):
- 지침 없음: 5.1.1 적절한 대체 텍스트 제공 2회, 5.4.3 텍스트 콘텐츠의 명도 대비 4회, 7.3.2 레이블 제공 1회
- 지침 있음: 5.4.3 텍스트 콘텐츠의 명도 대비 1회
```

표의 값은 보기로 지어낸 것입니다. 이 표는 한국어 출력입니다. `--lang en`이면 「위반 검사항목」 열과 검사항목 목록 대신
WCAG 성공기준(위반한 성공기준 수, 성공기준별 위반 요소 수, 사람이 확인해야 하는 성공기준 수)으로 견줍니다. 성공기준별
판정(`wcag[]`)이 없는 옛 버전의 score 파일은 영어 요약에서 견줄 수 없다고 알리고 그 수치에서 뺍니다. 읽는 법:

- **묶음은 `--group <이름>`으로 나눕니다.** 그 뒤의 경로는 다음 `--group` 전까지 그 묶음에 들어갑니다.
  `--group`을 주지 않으면 묶음 하나로 봅니다.
- **경로는 `score`가 낸 JSON 파일이나 폴더입니다.** 폴더는 그 안의 score 결과를 모두 모으고, 함께 있는 다른
  JSON은 건너뜁니다. 셸의 `*`로 여러 폴더를 한 번에 줄 수 있습니다.
- **값은 중앙값(최소~최대)입니다.** 실행마다 값이 같으면 하나만 적습니다.
- **「잰 실행」은 준 대상을 모두 잰 실행입니다.** `score`가 종료 코드 0으로 끝난 실행과 같습니다. 일부만 잰
  실행은 「실행」에는 세고 수치에서는 뺍니다.
- **「위반 난 실행」은 성공기준이나 검사항목을 하나라도 위반한 실행의 수입니다.** 준수율이 100이어도 마크업
  오류 방지(8.1.1)처럼 대응하는 WCAG 성공기준이 없는 검사항목을 위반했으면 셉니다. 영어 요약(`--lang en`)은
  WCAG 2.2 성공기준 위반만 셉니다(마크업 오류·id 중복은 WCAG 2.2에서 폐기된 4.1.1에만 대응해 빠집니다).
- **「위반 요소」는 검사항목별 위반 요소 수를 더한 값입니다.** 한 요소가 여러 항목에 걸리면 항목마다 셉니다.
- **결과물이 없어 `score`가 아무것도 내지 못한 실행은 빈 파일로 남습니다.** `summarize`는 이를 읽지 못한
  입력으로 알리고 실행 수에 넣지 않습니다. 그런 실행의 수는 따로 적어 두세요.
- **이 표는 묶음 사이의 차이가 우연인지 가려 주지 않습니다.** 실행 수와 범위를 함께 보고 읽으세요.

기본 출력은 JSON입니다. 표의 값(`groups[]`)과 함께 실행별 수치와 파일 경로(`groups[].results`), 실행을 잰
도구 버전(`measuredWith`), 읽지 못한 입력(`unreadable`)이 실립니다. 종료 코드는 입력을 모두 읽었고 한 버전의
도구로 잰 결과이면 0입니다. 도구 버전이 섞였으면 수치는 내되 `comparable`을 `false`로 하고 1로 끝납니다. 규칙이
버전마다 달라 그대로 견줄 수 없기 때문입니다. 읽지 못한 입력(없는 경로, score 결과가 아닌 파일, 결과가 없는
폴더)이 있을 때도 1이고, 인자가 잘못되면 2입니다. `--lang en`은 표의 머리와 안내를 영어로 냅니다. 검사항목
이름은 `--lang en`이면 한국어로 잰 결과라도 영어로 나오고, 그 밖에는 `score`로 잴 때 정한 언어 그대로입니다.

AI 코딩 도구가 읽고 스스로 설정하게 하려면 [mcp-agent-setup.md](./mcp-agent-setup.md)를 건네세요.

## 이렇게 씁니다

```
> localhost:3000 홈이랑 로그인 페이지 접근성 검사하고 위반 고쳐줘
```

AI가 `scan_pages`를 부르고, 각 위반의 `guide` 필드(한국어 수정 방법)를 읽어 코드를
고친 뒤 재검사로 확인합니다. 사이트 구조를 모르면 `crawl_sample`로 대표 페이지부터
뽑을 수 있습니다.

## 알아둘 것

- 한 호출에 최대 10페이지입니다. 그 이상 규모 — 대표 페이지 자동 수집, KWCAG 33항목
  매트릭스, 수동 판정 워크플로, 인증 준비 보고서(PDF/EARL), 정기 검사 — 는
  [a11ychk.com](https://www.a11ychk.com)의 영역입니다.
- 자동 도구는 접근성 기준의 일부만 검출합니다. 통과가 곧 준수는 아니며, 사람이
  확인해야 하는 부분은 `wcag_criterion`이 WCAG 2.2 성공기준 하나마다 자동 규칙과 검사 방법으로 알려주고,
국내 KWCAG 검사항목은 `kwcag_checkpoint`가 알려줍니다.
- 로컬에서 사용자 권한으로 도는 도구라 웹 서비스의 SSRF 가드를 적용하지 않습니다
  (localhost 검사가 핵심 용도). robots.txt는 표본 수집에서 그대로 존중합니다.
