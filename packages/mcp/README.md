# @a11ychk/mcp

Web accessibility scanning for AI coding tools, over MCP — **WCAG 2.2 AA + KWCAG 2.2**
(Korea's national accessibility guidelines) with **remediation guides in English or Korean** for every finding.

AI 코딩 도구(Claude Code·Cursor 등)에서 개발 중인 페이지를 그 자리에서 접근성 검사하고,
위반마다 한국어 개선 가이드를 받아 바로 수정하는 MCP 서버입니다. localhost 개발 서버
검사에 적합합니다. Node.js 22.19 이상이 필요합니다.

## Setup

Requirements:

- **Node.js 22.19 or later.** Check with `node --version`. The server does not start on anything
  older (see [Troubleshooting](#troubleshooting)).
- **chromium** for the scan tools, installed once with `npx playwright install chromium`.

Claude Code:

```bash
claude mcp add a11ychk -- npx -y @a11ychk/mcp
```

GitHub Copilot in VS Code: add the server to your Copilot user configuration,
`~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json` if that variable is set):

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

You can also add it from the editor: select the Copilot harness in a chat session, run
**Chat: Open Customizations**, open **MCP Servers** → **Add Server**, choose **Command (stdio)**,
enter `npx -y @a11ychk/mcp`, and save it to **Global > Copilot Global**. To share the server with
a team, put the same `mcpServers` entry in `.mcp.json` at the workspace root. Don't use
`.vscode/mcp.json` for a new setup; VS Code has deprecated that format. VS Code may ask you to
approve a tool call before it runs. Details are in the
[VS Code MCP configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration).

Or in any other MCP client config (`.mcp.json`, Cursor, etc.). If GitHub Copilot also reads that
`.mcp.json`, use the entry above with `type` and `tools`:

```json
{
  "mcpServers": {
    "a11ychk": { "command": "npx", "args": ["-y", "@a11ychk/mcp"] }
  }
}
```

Scanning needs chromium (one-time; catalog tools work without it):

```bash
npx playwright install chromium
```

### Troubleshooting

If the server fails to start, check `node --version` in the folder where your AI coding tool runs
(version managers such as asdf or nvm can select a different Node.js per project). On Node.js
older than 22.19 the server prints `@a11ychk/mcp requires Node.js 22.19 or later` and exits, and
the client may only report a failed connection. Upgrade Node.js to 22.19 or later and run it again.

Releases up to 0.2.5 did not print that message. On older Node.js, `npx` installed the old 0.1.2
instead of the latest release, and the server exited with
`TypeError: Cannot read properties of undefined (reading 'bind')` from
`undici/lib/interceptor/decompress.js`. The fix is the same: upgrade Node.js.

## Tools

| Tool | What it does | Browser |
|---|---|---|
| `scan_page` | Audit one page — compliance rate, violations with fix guides (English or Korean) | required |
| `scan_pages` | Audit up to 10 pages at once | required |
| `scan_dir` | Audit static HTML files in a local folder, collected recursively (up to 10) | required |
| `score_pages` | Figures only for up to 10 pages — overall rate and WCAG outcomes (per-checkpoint KWCAG page rates in the structured result) | required |
| `score_dir` | Figures only for static HTML files in a local folder (up to 10) | required |
| `crawl_sample` | Collect a representative page sample (sitemap/links, robots-aware) | no |
| `get_fix_guide` | Remediation guide + the WCAG success criteria a rule maps to | no |
| `kwcag_checkpoint` | One of KWCAG 2.2's 33 checkpoints: how to test, mapped rules | no |
| `wcag_criterion` | One of the 55 WCAG 2.2 A/AA success criteria: name, level, W3C Understanding link, mapped rules, how to check the rest by hand | no |

Every tool takes an optional `lang` argument: `"ko"` (the default) returns Korean text and `"en"`
returns English, including English remediation guides with code examples where relevant. If you
work in English, ask the agent to pass `lang: "en"`; the tool descriptions tell it to do so when the
conversation is in English. The `score` and `summarize` commands take `--lang en` for the same
effect.

To make English the default without relying on the agent, set `A11YCHK_LANG=en` in the MCP
server's `env` (`"env": { "A11YCHK_LANG": "en" }`). The precedence is the `lang` argument, then
`A11YCHK_LANG`, then `ko`; an invalid value is ignored with one line on stderr.

With `lang: "en"` the result text is read in WCAG 2.2 terms only (no KWCAG checkpoints), while the
structured result keeps every existing field. The scan browser follows `lang` too: `en-US` for
`"en"`, `ko-KR` for Korean or unset, so sites that choose a language version by `Accept-Language`
are scanned in the matching version.

Findings that map to no WCAG success criterion (axe best-practice rules) are reported as
advisories and excluded from the compliance rate — the same judgment used by the
[a11ychk.com](https://www.a11ychk.com) reports and the
[GitHub Action](https://github.com/marketplace/actions/a11y-check). Likewise, pages with no
audio or video count WCAG 1.2.x as not applicable, and multi-page scans add site-level checks
(duplicate titles, multiple ways, consistent navigation) to the rate; failed ones are listed in
`siteCheckFailures`.

### Figures only (`score_pages`, `score_dir`, `score` command)

When you measure the same output repeatedly, or compare results across people, you want numbers
rather than fix guides. The `score_*` tools run the same audit as `scan_*` and return only:

- `automatedComplianceRate` — the same value as `complianceRate` from `scan_*` (`null` when no page
  could be scanned), with `criteria` giving the counts behind it
- `kwcag[]` — all 33 KWCAG checkpoints with `status`, `violatedPages`, and `pageRate`
  (pages without a violation ÷ pages scanned, the same formula as the a11ychk.com report).
  A violation found by a site-level check, such as every page sharing one title, counts against
  every scanned page
- `wcag[]` — the outcome for each WCAG 2.2 A/AA success criterion
- `tool` — the `@a11ychk/mcp` and axe-core versions that produced the figures
- `truncated` — `true` when there were more targets than one call takes (10 for the tools, 100 for
  the command) and only the first ones were scored; `failedUrls` lists pages that could not be opened

`pageRate` is `null` for checkpoints that were not judged automatically: no automated rule exists,
or the rules cover the checkpoint only partly and a person still has to check. Each call treats its
pages as one site, so score unrelated outputs separately; a URL given twice is scored once. Pin
the version when several people measure (`npx -y @a11ychk/mcp@0.3.0`); rules change between
releases. Each release pins one exact axe-core version, so the same `@a11ychk/mcp` version always
runs the same engine.

The same figures are available from a terminal, without a model in the loop:

```bash
npx -y @a11ychk/mcp@0.3.0 score ./out            # JSON on stdout
npx -y @a11ychk/mcp@0.3.0 score ./out --text     # human-readable summary
```

Targets can be folders, HTML files, or URLs (up to 100 pages per run). Progress and errors go to
stderr. Exit code is 0 when every target was scored, 1 when any target could not be scanned (figures
for the rest are still printed), 2 on bad arguments.

### Summarizing repeated runs (`summarize` command)

Output from an AI coding tool differs every time it is generated, so comparing one measurement with
another mistakes chance for a real difference. Generate each condition several times, score every
output with `score`, and hand the JSON files to `summarize`:

```bash
npx -y @a11ychk/mcp@0.3.0 score ./out > runs/baseline/run1.json
npx -y @a11ychk/mcp@0.3.0 summarize --group baseline runs/baseline --group with-guide runs/with-guide --text
```

```text
| Group | Runs | Measured | Runs with a violation | Compliance (%) | Failed criteria | Failed checkpoints | Violating elements | Needs review |
|---|---|---|---|---|---|---|---|---|
| baseline | 5 | 5 | 4 | 94.1 (82.4–100) | 1 (0–3) | 1 (0–3) | 4 (0–11) | 0 (0–1) |
| with-guide | 5 | 4 | 1 | 100 (94.1–100) | 0 (0–1) | 0 (0–1) | 0 (0–2) | 0 (0–1) |
```

The figures above are made up for illustration. Values are the median (min–max). Paths after
`--group <name>` belong to that group until the next `--group`; a path can be a `score` JSON file or
a folder, in which case every score result inside is collected and other JSON files are skipped.
"Measured" counts runs where every target was scored (`score` exited 0); other runs count toward
"Runs" but not toward the figures. A run counts as having a violation when it fails any success
criterion or any KWCAG checkpoint. The command reads files only and needs no browser. It does not
tell you whether a difference between groups is due to chance, so read the run counts and ranges
together.

The default output is JSON, which adds per-run figures with file paths (`groups[].results`), the
tool versions the runs were scored with (`measuredWith`), and inputs that could not be read
(`unreadable`). Exit code is 0 when every input was read and all runs were scored with one tool
version. Runs scored with different versions are still summarized, but `comparable` is `false` and
the exit code is 1, because rules change between versions. Unreadable inputs also give 1 (a missing
path, a file that is not a score result, a folder without any, or an empty file left by a `score`
run that had nothing to scan); bad arguments give 2.

To let an AI coding tool set this up by itself, hand it
[docs/mcp-agent-setup.md](https://github.com/IsaacEryn/a11ychk/blob/main/docs/mcp-agent-setup.md).

## Why KWCAG?

If you ship a product used in South Korea, KWCAG 2.2 is what local accessibility reviews
and certification are assessed against — and it does not line up with WCAG one-to-one.
Every finding here is dual-mapped so one scan serves both standards.

## Beyond this server

Site-wide sampled scans, the manual review workflow, certification-readiness reports (PDF/EARL),
and scheduled monitoring live at **[a11ychk.com](https://www.a11ychk.com)** — free to start.

Apache-2.0 · [Source](https://github.com/IsaacEryn/a11ychk/tree/main/packages/mcp) ·
[Docs](https://github.com/IsaacEryn/a11ychk/blob/main/docs/mcp.en.md)
([한국어](https://github.com/IsaacEryn/a11ychk/blob/main/docs/mcp.md))
