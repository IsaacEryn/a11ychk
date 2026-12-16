<div align="center">

# A11y Check

**Web accessibility auditing engine, dual-mapped to WCAG 2.2 + KWCAG 2.2, with English and Korean output**

Give it one URL — it collects representative pages, audits them, and generates a
structured report with **remediation guides in English or Korean** and ready-to-use
fix-request documents for AI coding tools.

[![CI](https://github.com/IsaacEryn/a11ychk/actions/workflows/ci.yml/badge.svg)](https://github.com/IsaacEryn/a11ychk/actions/workflows/ci.yml)
[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-A11y%20Check-1a7f6e.svg)](https://github.com/marketplace/actions/a11y-check)
[![core: Apache-2.0](https://img.shields.io/badge/core-Apache--2.0-1a7f6e.svg)](packages/core/LICENSE)
[![app: AGPL-3.0](https://img.shields.io/badge/app-AGPL--3.0-1a7f6e.svg)](apps/web/LICENSE)

**[🔗 Live: a11ychk.com](https://www.a11ychk.com)** ·
[Chrome extension](https://chromewebstore.google.com/detail/a11y-check/ldldalfanbiampibejfhbdcjdlkcaoag) ·
[Public directory](https://www.a11ychk.com/en/directory) ·
[Impact metrics](https://www.a11ychk.com/en/impact) ·
**[한국어 README](README.md)**

</div>

---

## Why A11y Check

Most automated checkers stop at listing violations. A11y Check turns
diagnosis into **artifacts that drive remediation**:

- 🇰🇷 **KWCAG 2.2 rule catalog** — 111 rules in [`packages/core/src/catalog`](packages/core/src/catalog),
  each dual-mapped to WCAG 2.2 success criteria **and** all 33 checkpoints of KWCAG 2.2
  (Korea's national accessibility guideline), with remediation guidance per rule in English and Korean.
  English users can view results by WCAG 2.2 success criteria alone; KWCAG mapping stays available when needed.
- 🔧 **Diagnosis → fix** — every finding ships with a remediation guide plus an
  auto-generated **fix-request document (Markdown/JSON)** you can paste straight into
  AI coding tools (Cursor, Copilot, Claude, …).
- 🧭 **WCAG-EM 2.0 methodology** — structured sampling → automated audit → expert judgment
  → combined conformance score, exportable as an EARL report.
- 🙅 **Honest automation** — checks the tool cannot decide are surfaced with manual
  test instructions instead of being hidden. A 2-pass stability filter suppresses
  render-transient false positives (fade-in animations, webfont timing).

## What's inside

| Package | License | Description |
|---|---|---|
| [`packages/core`](packages/core) | Apache-2.0 | Scanner engine, crawler, rule catalog, SSRF guard — embeddable |
| [`apps/web`](apps/web) | AGPL-3.0 | Next.js service: reports, scheduled scans, badges, public directory, no-login teaser check, referral tiers |
| [`apps/extension`](apps/extension) | Apache-2.0 | Chrome MV3 side-panel: audit pages behind login, visual tools, expert judgment |
| [`packages/mcp`](packages/mcp) | Apache-2.0 | MCP server for AI coding tools — scan localhost pages, get fix guides (English or Korean) in the loop |
| [`action`](action) | Apache-2.0 | GitHub Action runner — scan pages on every PR and gate the job |

## Use it in CI

Scan the pages you care about on every PR and fail the job when serious violations
appear. Results land in the job summary as a Markdown table.

```yaml
- uses: IsaacEryn/a11ychk@v1
  with:
    urls: |
      https://example.com/
      https://example.com/login
    fail-on: serious
    lang: en        # job summary in English (default: ko)
```

Inputs, outputs, and version pinning: [docs/github-action.en.md](docs/github-action.en.md)
([한국어](docs/github-action.md)).

## Use it from an AI coding tool (MCP)

Requires Node.js 22.19 or later.

```bash
claude mcp add a11ychk -- npx -y @a11ychk/mcp
```

The agent can then scan pages (including localhost dev servers), read per-violation
remediation guides mapped to both WCAG 2.2 and KWCAG 2.2, fix the code, and re-scan —
all inside the conversation. Results are in Korean by default; ask the agent to pass
`lang: "en"` (or just work in English — the tool descriptions tell the agent to) for English
results. See [docs/mcp.en.md](docs/mcp.en.md) ([한국어](docs/mcp.md)).

## Quick start

```bash
npm install
npm run dev          # web app on :3000 (needs Supabase env — see docs/SETUP.md)
npm run test         # unit tests
npm run build        # production build
```

See [docs/SETUP.md](docs/SETUP.md) for Supabase/Vercel configuration and
[docs/architecture.md](docs/architecture.md) for pipeline & security design.

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Rule suggestions for the KWCAG catalog are especially appreciated.
