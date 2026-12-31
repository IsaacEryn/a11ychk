# Accessibility checks from AI coding tools (MCP server)

[한국어](./mcp.md)

`@a11ychk/mcp` exposes the A11y Check scanning engine as an MCP server that AI coding tools such as
Claude Code and Cursor can call directly. It runs the same engine as the web service and the GitHub
Action (axe-core plus custom rules), maps every violation to both a WCAG 2.2 success criterion and a
KWCAG 2.2 checkpoint, and returns a remediation guide with each violation. Guides are available in
English and Korean; see [Language](#language).

The main use is **checking before you deploy**. The web service can only scan public URLs, and the
GitHub Action runs after a commit. The MCP server runs on your machine, so it can scan a localhost
dev server with changes you have not committed yet. The AI scans, reads the guide, fixes the code,
and rescans, all inside the conversation.

## Language

Every tool takes an optional `lang` argument.

| Value | Result |
|---|---|
| `"ko"` (default) | Korean titles, remediation guides, diagnoses, and messages |
| `"en"` | The same content in English, including English remediation guides with code examples where relevant |

If you work in English, ask the AI to pass `lang: "en"`. The server's instructions and tool
descriptions tell the AI to do this when the conversation is in English, so you usually do not
need to ask. Leave `lang` unset to get Korean. The tool descriptions themselves are always in
English.

The `score` and `summarize` commands take `--lang en` for the same effect (default `ko`).

To get English results without relying on the AI to pass `lang`, set the `A11YCHK_LANG`
environment variable (`ko` or `en`) in the MCP server's `env`. The precedence is the `lang`
argument, then `A11YCHK_LANG`, then `ko`. A value other than `ko` or `en` is ignored and the server
writes one line to stderr (stdout stays JSON-RPC only). Without the variable, results are Korean as
before.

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

With `lang: "en"`, the result **text** is read in WCAG 2.2 terms only. The `scan_*` text lists the
WCAG success criteria for each violation. The `score_*` text lists the WCAG 2.2 success criteria
that failed (number, name, level, number of violating elements) and then counts the criteria that
passed automatically and those a person still has to check. `summarize` compares runs by failed
WCAG success criteria. KWCAG checkpoints are not mentioned in the English text. The structured
result (`structuredContent`) and the JSON from `score` keep every existing field, including
`kwcag[]`, and `wcag[]` now also carries each criterion's `name` and `level`. The Korean text is
unchanged.

The scan browser follows the language too. With `lang: "en"` it opens pages as `en-US`, and with
Korean or no language as `ko-KR` (the same as before). Sites that choose a language version from
the `Accept-Language` header or `navigator.language` therefore serve the English version to an
English scan. `crawl_sample` sends the same `Accept-Language` when it collects the sample, so the
sample and the scanned page are in the same language.

## Setup

You need two things.

- **Node.js 22.19 or later.** Check with `node --version`. The server does not start on anything
  older ([If the server does not start](#if-the-server-does-not-start)).
- **chromium.** For the scan tools, run `npx playwright install chromium` once.

Claude Code: installing the **plugin** registers the MCP server and two audit skills together
(recommended):

```
/plugin marketplace add IsaacEryn/a11ychk
/plugin install a11ychk@a11ychk
```

- `/a11ychk:a11y-audit` — a scan, fix with `guide`, rescan loop
- `/a11ychk:kwcag-audit` — a review of the 33 KWCAG 2.2 checkpoints (an automated/manual matrix)

To register only the MCP server:

```bash
claude mcp add a11ychk -- npx -y @a11ychk/mcp
```

GitHub Copilot in VS Code: add the server to your Copilot user configuration file,
`~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json` if you set `COPILOT_HOME`):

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

You can also add it from the editor. In a chat session, select the Copilot harness, run
**Chat: Open Customizations** from the command palette, open **MCP Servers** → **Add Server**,
choose **Command (stdio)**, enter `npx -y @a11ychk/mcp`, and save it to **Global > Copilot Global**.
To share the server with a team, put the same `mcpServers` entry in `.mcp.json` at the workspace
root. Don't use `.vscode/mcp.json` for a new setup; VS Code has deprecated that format. VS Code may
ask you to approve a tool call before it runs. Details are in the
[VS Code MCP configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration).

Any other MCP client (`.mcp.json`, Cursor, and so on). If GitHub Copilot also reads that
`.mcp.json`, use the entry above with `type` and `tools`:

```json
{
  "mcpServers": {
    "a11ychk": { "command": "npx", "args": ["-y", "@a11ychk/mcp"] }
  }
}
```

The scan tools need chromium (one-time install; the catalog tools work without it):

```bash
npx playwright install chromium
```

The server starts without it. The first time you call a scan tool, it tries to fall back to an
installed Chrome, and if there is none it prints the exact install command.

The server is listed in the official MCP registry as
[`com.a11ychk/mcp`](https://registry.modelcontextprotocol.io/v0.1/servers?search=com.a11ychk/mcp)
(a domain-verified namespace).

### If the server does not start

First check `node --version`. With a version manager such as asdf or nvm, each project can use a
different Node.js, so check in the folder where you opened your AI coding tool.

On Node.js older than 22.19, the server prints a message saying it requires Node.js 22.19 or later
and exits. In an AI coding tool this may only show up as a failed connection. Upgrade Node.js to
22.19 or later and run it again.

Releases up to 0.2.5 did not print that message. On older Node.js, `npx` installed the old 0.1.2
instead of the latest release, and the server exited with
`TypeError: Cannot read properties of undefined (reading 'bind')`
(from `undici/lib/interceptor/decompress.js`). If you see that error, the fix is the same: upgrade
Node.js.

## Tools

| Tool | What it does | Browser |
|---|---|---|
| `scan_page` | Scan one page: automated pass rate, violations with remediation guides, best-practice advisories listed separately | required |
| `scan_pages` | Scan up to 10 pages in one call | required |
| `scan_dir` | Collect static HTML files from a local folder recursively and scan them (up to 10) | required |
| `score_pages` | Scan up to 10 pages and return figures only: overall rate and WCAG success criterion outcomes (the structured result also carries per-checkpoint KWCAG page rates) | required |
| `score_dir` | Scan static HTML in a local folder and return figures only (up to 10) | required |
| `crawl_sample` | Collect a representative page sample (sitemap and internal links, respects robots.txt) | no |
| `get_fix_guide` | One rule's remediation guide, code examples, and the WCAG success criteria it maps to | no |
| `kwcag_checkpoint` | One of the 33 KWCAG checkpoints: how to test it, the success criteria it maps to, and its automated rules | no |
| `wcag_criterion` | One of the 55 WCAG 2.2 Level A and AA success criteria: name, level, principle, the W3C Understanding link, the automated rules that cover it, and how to check the rest by hand | no |

All of them accept `lang` (`"ko"` or `"en"`, default `"ko"`).

The three entry points (web, Action, MCP) judge results the same way. Axe best-practice rules that
map to no WCAG success criterion are left out of the automated pass rate and the violation counts and
reported only as advisories. A page with no audio or video (including embedded video such as
YouTube) counts 1.2.x as not applicable (met). When you scan more than one page, site-level checks
(duplicate titles, multiple ways to find pages, consistent navigation) are included in the rate.
Site-level checks that fail are listed separately in `siteCheckFailures` in the result.
Rules the scan could not decide on are in `needsReview`; they are not part of the violation count or the
pass rate. A URL that returns an error response (HTTP 400 or above) is not scanned, and the reason is in `failedUrls`.

### Scanning local files (`scan_dir`, `file://` in `scan_page`)

You can scan build output, static sites, and offline web documents without running a server:

- Give `scan_dir` the absolute path of a directory. It collects `.html` and `.htm` files
  recursively and scans them in one run (dotfiles, `node_modules`, and build caches are skipped;
  symlinks are not followed).
- You can also pass `file:///absolute/path/index.html` to `scan_page` directly.
- The browser blocks fetch and XHR on `file://`, so **client-rendered SPA builds show up as empty
  pages**. For those projects, start the dev server and scan by URL. Statically generated (SSG)
  output and hand-written HTML are what this is for.

Scans include **markup validation** of the original source (missing closing tags, invalid nesting,
duplicate attributes and ids, with the location given as source `line:column`). These checks map
only to 4.1.1 Parsing, which WCAG 2.2 removed, so English results list them as best-practice
advisories rather than violations. Korean results report them as violations of KWCAG 8.1.1.

### Figures only (`score_pages`, `score_dir`, `score` command)

When you measure the same output several times, or compare figures taken by different people, you
only need the numbers. The `score_*` tools run the same scan as `scan_*` and return only the
values below. They do not include remediation guides or the location and HTML of violating
elements.

| Field | Meaning |
|---|---|
| `automatedComplianceRate` | Overall automated pass rate (0–100). The same value as `complianceRate` from `scan_*`. `null` when no page could be scanned |
| `criteria` | The numerator and denominator behind the rate: the number of WCAG success criteria that were decided automatically as passed or failed (`passed`, `failed`, `evaluated`), and the number that were not decided (`notEvaluated`) |
| `kwcag[]` | The 33 KWCAG 2.2 checkpoints in serial order, each with `serial`, `ksNo`, `slug`, `name`, `status`, `autoCoverage`, `violationNodes`, `violatedPages`, `pageRate` |
| `kwcag[].pageRate` | Automated page pass rate per checkpoint = (pages scanned − pages that violate the checkpoint) ÷ pages scanned. The same formula as the KWCAG matrix in the a11ychk.com report |
| `kwcag[].violatedPages` | Number of pages where that checkpoint has a violation. A violation found by a site-level check counts for every scanned page |
| `wcag[]` | The outcome for each WCAG 2.2 A and AA success criterion (`passed`, `failed`, `cannotTell`, `notChecked`, `notPresent`), its `name` (in the requested language) and `level` (`A` or `AA`), and the number of violating elements |
| `tool` | The versions of `@a11ychk/mcp` and axe-core that produced the figures |
| `siteLevelChecks` | Whether the pages were treated as one site and site-level checks were included in the rate |
| `scannedPages`, `failedUrls` | The number of pages scanned, and the pages that could not be scanned |
| `truncated` | `true` when there were more targets than one run takes (10 for the tools, 100 for the command) and only the first ones were scored |

Things to know when reading the figures:

- **Many checkpoints have a `pageRate` of `null`.** A rate is given only for checkpoints that were
  judged automatically (`status` is `pass`, `fail`, or `review`). Two kinds are left blank:
  checkpoints with no automated rule (`autoCoverage: "none"`, 12 of them), and checkpoints where
  the automated rules cover only part of the requirement, so a person still has to check even when
  no violation was found (`status: "manual"`). Computing a rate would give 100, but that 100 would
  not mean the requirement is met. The number of pages with a violation is always in
  `violatedPages`.
- **The overall rate is based on WCAG success criteria.** A violation of a KWCAG checkpoint with no
  corresponding WCAG 2.2 success criterion, such as markup error prevention (8.1.1), does not
  count toward the overall rate. It appears only in `kwcag[]`.
- **Each call measures one output.** The pages you pass are treated as one site, so with two or
  more pages, site-level checks such as duplicate titles count toward the rate. If you mix unrelated
  outputs in one folder, the figures come out lower. The same address given twice is scored once.
- **A violation found by a site-level check counts against every page.** "All titles are
  identical" is not a violation of any single page, so the checkpoint (page titles) is treated as
  violated on every scanned page and its `pageRate` is 0.
- **Partial figures are marked.** When the targets exceed the limit, only the first ones are scored
  and `truncated` is `true`; pages that could not be opened are listed in `failedUrls`. If either is
  present, the figures do not cover the whole output.
- **Versions must match to be comparable.** Rules change between versions. When several people
  measure, pin the version, as in `npx -y @a11ychk/mcp@0.5.0`. Each `@a11ychk/mcp` version pins one
  exact axe-core version, so the same version always runs the same engine. Both versions are
  recorded in `tool` in the result.
- These figures come from automated checks and do not settle whether a site conforms.

From a terminal, the same figures are available as a command. It does not go through a model, so it
suits repeated runs from a script.

```bash
npx -y @a11ychk/mcp@0.5.0 score ./out                    # a folder; JSON on stdout
npx -y @a11ychk/mcp@0.5.0 score http://localhost:3000/   # a URL
npx -y @a11ychk/mcp@0.5.0 score ./out --text             # human-readable summary
```

You can give several targets, mixing folders, HTML files, and URLs, up to 100 pages per run.
Progress and errors go to stderr, so stdout carries only the result. The exit code is 0 when every
target was scored, 1 when any target could not be scored (the figures for the rest are still
printed), and 2 for bad arguments. `--lang en` prints the summary in English, in WCAG 2.2 success
criteria only, and opens the pages with the `en-US` browser language (`--lang` also sets the scan
language here).

### Summarizing repeated runs (`summarize` command)

Output from an AI coding tool differs every time it is generated, so comparing one measurement with
another makes it easy to mistake chance for a real difference. Generate each condition several
times, score each output with `score`, and give the results to `summarize`. It prints one table with,
for each group (condition), the number of runs, the number of runs with a violation, and the median
and range of each figure. It does not scan anything. It only reads the JSON that `score` produced,
so no browser is needed.

```bash
npx -y @a11ychk/mcp@0.5.0 score ./out > runs/baseline/run1.json    # score each output and keep the file
npx -y @a11ychk/mcp@0.5.0 summarize --group baseline runs/baseline --group with-guide runs/with-guide --text --lang en
```

```text
| Group | Runs | Measured | Runs with a violation | Automated pass rate (%) | Failed criteria | Violating elements | Needs review |
|---|---|---|---|---|---|---|---|
| baseline | 5 | 5 | 4 | 94.1 (82.4–100) | 1 (0–3) | 4 (0–11) | 38 (37–39) |
| with-guide | 5 | 4 | 1 | 100 (94.1–100) | 0 (0–1) | 0 (0–2) | 38 (37–39) |

Failed criteria (runs with the violation):
- baseline: 1.1.1 Non-text Content 2 runs, 1.4.3 Contrast (Minimum) 4 runs, 4.1.2 Name, Role, Value 1 run
- with-guide: 1.4.3 Contrast (Minimum) 1 run
```

The values in the table are made up for illustration. How to read it:

- **Groups are split with `--group <name>`.** Paths after it belong to that group until the next
  `--group`. Without `--group`, everything is one group.
- **A path is a JSON file produced by `score`, or a folder.** A folder collects every score result
  inside it and skips other JSON files. You can give several folders at once with a shell `*`.
- **Values are the median (min–max).** If every run has the same value, only one number is shown.
- **"Measured" is the number of runs where every given target was scored.** That is the same as
  runs where `score` exited with 0. A run that was only partly scored counts toward "Runs" but is
  left out of the figures.
- **"Runs with a violation" is the number of runs that violated at least one WCAG 2.2 success
  criterion.** Markup and duplicate-id checks map only to 4.1.1 Parsing, which WCAG 2.2 removed, so
  a run whose only findings are those is not counted. (The Korean summary also counts KWCAG
  checkpoint violations such as markup error prevention, 8.1.1.)
- **"Violating elements" is the sum of violating elements across success criteria.** An element that
  falls under several criteria is counted once for each. "Needs review" is the number of success
  criteria that were not judged automatically, so a person still has to check them.
- **Score files made by an older version have no per-criterion results.** The English summary then
  says it cannot compare those runs and leaves them out of "Violating elements" and "Needs review".
  Score them again to include them. The Korean summary and the JSON keep their checkpoint-based
  figures.
- **A run where `score` produced nothing, because there was no output, is left as an empty file.**
  `summarize` reports it as an input it could not read and does not count it as a run. Keep a
  separate note of how many runs ended up like that.
- **The table does not tell you whether a difference between groups is due to chance.** Read it
  together with the run counts and ranges.

The default output is JSON. Besides the table values (`groups[]`), it includes per-run figures with
file paths (`groups[].results`), the tool versions the runs were scored with (`measuredWith`), and
inputs that could not be read (`unreadable`). The exit code is 0 when every input was read and all
runs were scored with one tool version. If versions are mixed, the figures are still printed but
`comparable` is `false` and the exit code is 1, because rules change between versions and the
figures cannot be compared as they are. Unreadable inputs (a missing path, a file that is not a
score result, a folder with none) also give 1, and bad arguments give 2. `--lang en` prints the table
headers and messages in English, and checkpoint names come out in English even for runs scored in
Korean. Without it, checkpoint names stay in whatever language they were scored in.

To have an AI coding tool read the instructions and set this up by itself, hand it
[mcp-agent-setup.md](./mcp-agent-setup.md).

## How to use it

```
> Scan the home and login pages on localhost:3000 for accessibility problems and fix the violations
```

The AI calls `scan_pages`, reads the `guide` field of each violation (how to fix it), edits the
code, and rescans to confirm. If it does not know the site's structure, it can start with
`crawl_sample` to pick representative pages.

The AI normally asks for English results by itself when you write in English. To be explicit, say
"in English" or have it pass `lang: "en"`.

## Good to know

- One call takes at most 10 pages. Anything larger — automatic representative-page collection, the
  33-checkpoint KWCAG matrix, the manual judgment workflow, certification-readiness reports
  (PDF/EARL), and scheduled scans — is handled by [a11ychk.com](https://www.a11ychk.com).
- Automated tools detect only part of what the accessibility standards require. Passing does not
  mean the page meets them. `wcag_criterion` tells you, for one WCAG 2.2 success criterion, which
  automated rules cover it and how to check the rest by hand (`kwcag_checkpoint` does the same for
  the Korean KWCAG checkpoints).
- This is a tool that runs locally with your permissions, so the web service's SSRF guard does not
  apply (scanning localhost is the core use). robots.txt is still respected in sample collection.
