# @a11ychk/mcp 설정 안내 (AI 코딩 도구가 읽는 문서)

이 문서는 Claude Code, Codex, Cursor, Gemini CLI, Claude Desktop, GitHub Copilot 같은 AI 코딩 도구가
읽고 사용자의 컴퓨터에 `@a11ychk/mcp`를 설정한 뒤 접근성 수치를 재도록 쓴 것입니다. 사람이 읽고
따라 해도 됩니다. 사용자가 "이 문서대로 설정해 줘"라고 했다면 아래 순서를 그대로 따르세요.

`@a11ychk/mcp`는 웹 페이지를 WCAG 2.2 AA와 KWCAG 2.2 기준으로 자동 검사하는 MCP 서버입니다. 사용자의
컴퓨터에서 돌고 검사 결과를 밖으로 보내지 않습니다. 이 문서가 다루는 버전은 `@a11ychk/mcp@0.4.0`입니다.

## 먼저 지킬 것

- 무언가를 설치하거나 설정 파일을 바꾸기 전에 무엇을 할지 사용자에게 말하고 동의를 받습니다.
- 설정 파일에는 `a11ychk` 항목 하나만 더합니다. 이미 있는 다른 항목은 고치거나 지우지 않고, 파일을
  통째로 덮어쓰지 않습니다.
- 버전을 `@a11ychk/mcp@0.4.0`으로 고정합니다. 규칙은 버전마다 달라서, 버전이 다르면 여러 사람이 잰
  수치를 견줄 수 없습니다. 검사 엔진(axe-core)의 버전도 이 버전에 묶여 있어, 버전이 같으면 엔진도
  같습니다.
- Node.js가 낮으면 직접 올리지 말고 사용자에게 알린 뒤 멈춥니다. 사용자가 쓰는 버전 관리 도구(nvm,
  asdf, fnm 등)를 모르는 채로 올리면 다른 프로젝트가 깨질 수 있습니다.
- `sudo`를 쓰지 않습니다.
- 사용자가 재 달라고 한 대상만 잽니다.

## 1단계. 준비물 확인

```bash
node --version
```

`v22.19.0` 이상이어야 합니다. 그보다 낮으면 서버가 뜨지 않으니 사용자에게 버전을 알리고 멈추세요.

검사에는 chromium이 필요합니다. 미리 설치하지 않아도 됩니다. 첫 검사 때 chromium이 없으면 설치된
Chrome을 대신 쓰고, 그것도 없으면 도구가 아래 명령을 안내합니다. 그때 사용자 동의를 받고 실행하세요.

```bash
npx playwright install chromium
```

## 2단계. 서버 등록

어느 도구든 등록할 내용은 같습니다.

| 항목 | 값 |
|---|---|
| 서버 이름 | `a11ychk` |
| 방식 | stdio |
| 명령 | `npx` |
| 인자 | `-y`, `@a11ychk/mcp@0.4.0` |

지금 일하고 있는 도구에 맞는 방법 하나만 쓰세요. 이미 `a11ychk`가 등록돼 있으면 새로 더하지 말고 3단계로
가서 버전만 확인합니다.

**Claude Code**

```bash
claude mcp add --scope user a11ychk -- npx -y @a11ychk/mcp@0.4.0
claude mcp list
```

목록에 `a11ychk`가 `Connected`로 보이면 됩니다. a11ychk 플러그인(`/plugin install a11ychk@a11ychk`)을
이미 쓰고 있다면 서버가 플러그인으로 등록돼 있으니 다시 더하지 마세요.

**Codex CLI**

```bash
codex mcp add a11ychk -- npx -y @a11ychk/mcp@0.4.0
codex mcp list
```

설정 파일로 넣을 때는 `~/.codex/config.toml`에 아래를 더합니다.

```toml
[mcp_servers.a11ychk]
command = "npx"
args = ["-y", "@a11ychk/mcp@0.4.0"]
```

**Gemini CLI**: `~/.gemini/settings.json`의 `mcpServers`에 더하고 `gemini mcp list`로 확인합니다.

```json
{
  "mcpServers": {
    "a11ychk": { "command": "npx", "args": ["-y", "@a11ychk/mcp@0.4.0"] }
  }
}
```

**Cursor**: 모든 프로젝트에서 쓰려면 `~/.cursor/mcp.json`, 한 프로젝트에서만 쓰려면 그 프로젝트의
`.cursor/mcp.json`에 더합니다.

```json
{
  "mcpServers": {
    "a11ychk": { "type": "stdio", "command": "npx", "args": ["-y", "@a11ychk/mcp@0.4.0"] }
  }
}
```

**Claude Desktop**: 설정(Settings)의 Developer 탭에서 **Edit Config**를 눌러 `claude_desktop_config.json`을
엽니다. macOS는 `~/Library/Application Support/Claude/`, Windows는 `%APPDATA%\Claude\`에 있습니다. 아래
항목을 더해 저장한 뒤 Claude Desktop을 완전히 종료하고 다시 실행해야 적용됩니다.

```json
{
  "mcpServers": {
    "a11ychk": { "command": "npx", "args": ["-y", "@a11ychk/mcp@0.4.0"] }
  }
}
```

**VS Code의 GitHub Copilot**: `~/.copilot/mcp-config.json`에 더합니다.

```json
{
  "mcpServers": {
    "a11ychk": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@a11ychk/mcp@0.4.0"],
      "tools": ["*"]
    }
  }
}
```

**그 밖의 도구**: 그 도구의 공식 문서에 나온 방법으로 위 표의 값을 stdio 서버로 등록합니다.

설정 파일을 고친 도구는 새 세션을 열거나 다시 실행해야 서버를 읽는 경우가 있습니다. 3단계에서 도구가
보이지 않으면 사용자에게 다시 실행해 달라고 하세요.

## 3단계. 동작 확인

1. 도구 목록에 `score_pages`와 `score_dir`가 있는지 봅니다. 없고 `scan_page`만 있다면 수치 도구가
   없던 옛 버전이 뜬 것이니 등록한 인자의 버전을 확인합니다.
2. 브라우저 없이 되는 확인: `kwcag_checkpoint`를 `{ "idOrSlug": "5.1.1" }`로 부릅니다. 「적절한 대체 텍스트
   제공」이 돌아오면 서버가 연결된 것입니다.
3. 검사 확인: 임시 폴더를 하나 만들고 그 안에 아래 내용으로 `index.html`을 둡니다.

   ```html
   <!doctype html>
   <html lang="ko">
   <head><meta charset="utf-8"><title>설정 확인</title></head>
   <body><main><h1>설정 확인</h1><img src="a.png"></main></body>
   </html>
   ```

   `score_dir`를 `{ "dir": "<그 폴더의 절대 경로>" }`로 부릅니다. 아래와 같으면 정상입니다.

   - `scannedPages`가 1, `truncated`가 `false`
   - `tool.version`이 2단계에서 등록한 버전과 같음(`@a11ychk/mcp@` 뒤의 숫자)
   - `kwcag`의 첫 항목(`ksNo` 5.1.1, 적절한 대체 텍스트 제공)이 `status: "fail"`, `pageRate: 0`
     (대체 텍스트가 없는 이미지를 일부러 넣었습니다)

   확인이 끝나면 임시 폴더를 지웁니다.

사용자에게는 등록한 방법, 확인한 버전, 위 세 가지 결과를 한두 줄로 알립니다.

## 수치 재기

| 대상 | 도구와 입력 |
|---|---|
| 정적 HTML이 든 폴더 | `score_dir`에 `{ "dir": "<절대 경로>" }` |
| 개발 서버나 공개 페이지 | `score_pages`에 `{ "urls": ["http://localhost:3000/", "..."] }` |
| HTML 파일 하나 | `score_pages`에 `{ "urls": ["file:///절대/경로/index.html"] }` |

지킬 것:

- **한 번 호출에 결과물 하나.** 넘긴 페이지들을 한 사이트로 보고 제목 중복 같은 사이트 수준 검사를
  준수율에 넣습니다. 서로 다른 결과물은 따로 부르세요. 같은 주소는 한 번만 잽니다.
- **한 번에 10쪽까지 잽니다.** 넘으면 앞 10쪽만 재고 `truncated`가 `true`로 옵니다. 그때는 수치를
  전하면서 일부만 잰 것임을 함께 알리고, 나머지는 나눠서 재지 않습니다(나눠 재면 서로 다른 사이트로
  잰 수치가 됩니다). 페이지가 더 많은 결과물은 아래 터미널 명령으로 잽니다.
- **수치는 돌아온 그대로 전합니다.** 반올림하거나 다시 계산하지 않습니다.
- **`pageRate`가 `null`인 항목을 100으로 적지 않습니다.** 자동으로 판정하지 않은 항목이라는 뜻입니다.
- **고쳐 달라는 말이 없으면 코드를 고치지 않습니다.** 재는 일과 고치는 일은 따로입니다. 고칠 때는
  위반마다 수정 방법을 주는 `scan_page`·`scan_pages`·`scan_dir`를 씁니다.
- `failedUrls`에 든 페이지, `truncated`가 `true`인 경우, `scannedPages`가 0인 경우는 다 재지 못한
  것이니 그대로 알립니다.
- `file://`로 연 페이지는 fetch가 막혀서, 브라우저에서 데이터를 받아 그리는 앱(CSR SPA)은 빈 화면으로
  재집니다. 그런 결과물은 개발 서버를 띄우고 그 주소를 `score_pages`에 넘기세요.

터미널에서 바로 잴 수도 있습니다. 결과 JSON은 표준 출력으로, 진행 상황과 오류는 표준 오류로 나옵니다.
한 번에 100쪽까지 잽니다. 종료 코드는 준 대상을 모두 쟀을 때만 0이고, 재지 못한 대상이 있으면 수치는
내되 1로 끝납니다. 인자가 잘못되면 2입니다.

```bash
npx -y @a11ychk/mcp@0.4.0 score ./out
npx -y @a11ychk/mcp@0.4.0 score ./out --text
```

## 여러 번 잰 수치 모으기

조건을 바꿔 가며 같은 화면을 여러 번 만들어 견줄 때는, 결과물마다 `score`의 출력을 파일로 남기고
`summarize`로 모읍니다. `summarize`는 검사를 하지 않고 그 파일만 읽습니다.

```bash
npx -y @a11ychk/mcp@0.4.0 score ./out > runs/a/run1.json
npx -y @a11ychk/mcp@0.4.0 summarize --group A runs/a --group B runs/b --text
```

지킬 것:

- **중앙값이나 평균을 직접 계산하지 않습니다.** `summarize`가 낸 값을 그대로 전합니다.
- **결과물 하나에 파일 하나.** 여러 결과물을 한 번의 `score`로 재지 않습니다.
- **`score`가 종료 코드 1로 끝난 실행의 파일도 지우지 않습니다.** 일부만 잰 실행은 「실행」에는 세고
  수치에서는 빠집니다. 지우면 실패한 실행이 횟수에서 사라집니다.
- **빈 파일은 읽지 못한 입력으로 나옵니다.** 결과물이 없어 `score`가 아무것도 내지 못한 실행입니다. 그런
  실행이 몇 번이었는지 함께 알립니다.
- **종료 코드가 1이면 까닭을 그대로 알립니다.** 읽지 못한 입력이 있거나 도구 버전이 섞인 것입니다. 버전이
  섞인 수치는 견줄 수 없다고 알리고, 한 버전으로 다시 재자고 제안합니다.
- **「실행」과 「잰 실행」의 수를 수치와 함께 전합니다.** 실행 수가 적을 때 범위만 보고 차이가 있다고 말하지
  않습니다. 이 명령은 차이가 우연인지 가려 주지 않습니다.

## 돌아오는 값

| 필드 | 뜻 |
|---|---|
| `automatedComplianceRate` | 전체 자동 검사 준수율(0~100). WCAG 2.2 A·AA 성공기준 가운데 자동으로 통과·위반이 갈린 것만 셉니다. 검사한 페이지가 없으면 `null` |
| `criteria` | 위 준수율의 분자·분모(`passed`, `failed`, `evaluated`)와 자동으로 판정하지 않은 성공기준 수(`notEvaluated`) |
| `kwcag[]` | KWCAG 2.2 검사항목 33개. `serial`(일련번호 1~33), `ksNo`(KS X OT0003 번호, 예: 5.1.1), `name`, `status`, `violationNodes`(위반 요소 수), `violatedPages`(위반이 나온 페이지 수), `pageRate` |
| `kwcag[].violatedPages` | 그 항목의 위반이 나온 페이지 수. 제목이 모두 같다는 것처럼 여러 페이지를 견주어 난 위반(사이트 수준 검사)은 검사한 모든 페이지로 셉니다 |
| `kwcag[].pageRate` | 항목별 페이지 준수율 = (검사한 페이지 − 위반한 페이지) ÷ 검사한 페이지. 자동으로 판정한 항목(`status`가 `pass`·`fail`·`review`)에만 있고 나머지는 `null` |
| `wcag[]` | 성공기준별 판정. `passed`, `failed`, `cannotTell`(확인 필요), `notChecked`(자동 검사 대상 아님), `notPresent`(해당 콘텐츠 없음) |
| `tool` | 수치를 낸 `@a11ychk/mcp`와 axe-core의 버전. 여러 사람의 수치를 견줄 때 이 값이 같은지 봅니다. `@a11ychk/mcp` 버전이 같으면 axe-core 버전도 같습니다 |
| `truncated` | 대상이 한 번에 재는 수를 넘어 앞부분만 쟀으면 `true`. 나머지 페이지는 수치에 들어 있지 않습니다 |
| `failedUrls` | 열지 못해 재지 못한 페이지와 그 이유. 이 페이지들도 수치에 들어 있지 않습니다 |
| `siteLevelChecks` | 페이지 둘 이상을 한 사이트로 보고 사이트 수준 검사를 넣었으면 `true` |

수치를 읽을 때:

- 자동 검사로 낸 값이며 준수 여부를 확정하지 않습니다. 33개 검사항목 가운데 12개는 자동 규칙이 없고,
  나머지 대부분도 자동 검사가 일부만 봅니다.
- 전체 준수율은 WCAG 성공기준 기준입니다. 마크업 오류 방지(8.1.1)처럼 대응하는 WCAG 2.2 성공기준이
  없는 KWCAG 항목의 위반은 전체 준수율에 들어가지 않고 `kwcag[]`에만 나타납니다.

## 잘 안 될 때

| 증상 | 볼 것 |
|---|---|
| 서버 연결 실패 | `node --version`이 22.19 이상인지. 버전 관리 도구를 쓰면 AI 코딩 도구를 연 그 폴더에서 확인합니다 |
| 도구 목록에 `score_*`가 없음 | 등록한 인자가 `@a11ychk/mcp@0.4.0`인지 |
| 브라우저가 없다는 안내 | 사용자 동의를 받고 `npx playwright install chromium` |
| 준수율이 `null`, `scannedPages`가 0 | `failedUrls`의 이유. 경로가 틀렸거나 서버가 떠 있지 않은 경우가 많습니다 |
| 터미널 명령이 수치를 내고도 종료 코드 1 | `failedUrls`에 재지 못한 대상이 있는지. 일부만 잰 수치는 성공으로 치지 않습니다 |
| 「HTML 파일이 아닙니다」 | 터미널 명령에 `.html`·`.htm`이 아닌 파일을 준 경우. 폴더나 HTML 파일을 줍니다 |
| 화면이 있는데 위반이 거의 없이 나옴 | `file://`로 연 CSR 앱인지. 개발 서버 주소로 다시 잽니다 |

더 자세한 설명은 [mcp.md](./mcp.md)에 있습니다.
