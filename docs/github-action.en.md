# Accessibility checks with a GitHub Action (CI)

[한국어](./github-action.md)

This GitHub Action runs the A11y Check scanning engine (`@a11ychk/core`, Apache-2.0) directly in a
pull request or deploy pipeline. It opens the pages you list in chromium and runs an automated scan
(axe-core plus custom rules, WCAG 2.2 AA + KWCAG 2.2). Then it:

- writes the results to the **job summary (Step Summary)** as Markdown tables, and
- **fails the job** when there are violations beyond the `fail-on` threshold (a pre-publish gate).

## Usage

```yaml
name: accessibility
on:
  pull_request:
  workflow_dispatch:

jobs:
  a11y:
    runs-on: ubuntu-latest
    steps:
      - uses: IsaacEryn/a11ychk@v1
        with:
          urls: |
            https://example.com/
            https://example.com/login
          fail-on: serious
```

To scan a preview deployment, pass the output URL of your deploy step:

```yaml
      - uses: IsaacEryn/a11ychk@v1
        with:
          urls: ${{ steps.deploy.outputs.preview-url }}
```

To get the job summary and log messages in English, set `lang: en`:

```yaml
      - uses: IsaacEryn/a11ychk@v1
        with:
          urls: |
            https://example.com/
            https://example.com/login
          fail-on: serious
          lang: en
```

## Inputs

| Input | Default | Description |
|---|---|---|
| `urls` | (required) | Page URLs to scan, separated by newlines or commas, up to 20 |
| `fail-on` | `serious` | The level that fails the job: `any` (every violation) · `serious` (serious and above) · `critical` (critical only) · `none` (report only) |
| `lang` | `ko` | Language of the job summary and log messages: `ko` (Korean) · `en` (English). The summary then uses English labels, rule titles, and diagnoses. Any other value fails the step with exit code 2 |

With `lang: en` the job summary is read in WCAG 2.2 terms only: the "Standards" line reads
"WCAG 2.2 AA", and the criteria column of the violation table lists WCAG success criteria without
KWCAG checkpoints. Markup and duplicate-id checks map only to 4.1.1 Parsing, which WCAG 2.2
removed, so with `lang: en` they are listed under best-practice advisories and do not count toward
`fail-on` or the violation outputs. The Korean summary is unchanged: there they remain violations of
KWCAG checkpoint 32 (markup error prevention).

`lang` also sets the language the scan browser opens pages in: `en-US` for `lang: en`, and
`ko-KR` for `ko` or when it is unset (the same as before). A site that picks a language version
from `Accept-Language` or `navigator.language` is therefore scanned in the version that matches
`lang`, and the findings can differ between the two. The output keys below are the same in both
languages.

## Outputs

| Output | Description |
|---|---|
| `compliance-rate` | Automated pass rate (%), based on WCAG success criteria |
| `violation-nodes` | Number of violating elements (summed over all pages) |
| `violation-rules` | Number of violated rules |
| `advisory-rules` | Number of best-practice advisory rules |
| `failed-urls` | Number of URLs that could not be scanned |

## Pages that could not be scanned and items that need review

A URL that does not load, or that returns an error response (HTTP 400 or above), is not scanned, and the
job summary gives the reason. An unseen page cannot count as a pass, so one such URL is enough to fail the
job. With `fail-on: none` the job only warns.

Items the scan could not decide on appear under "Needs review" in the job summary. They are not part of the
violation count, the pass rate, or the `fail-on` decision, so a person has to check them.

## How the pass rate and advisories are separated

Some axe rules do not map to any WCAG success criterion (`landmark-one-main`, `region`,
`heading-order`, and others). They are worth following, but they are **best practices** that are
separate from whether a page meets the success criteria.

The Action leaves those rules out of the automated pass rate and the `fail-on` decision, and shows them
separately in the "best-practice advisories" table of the job summary. This is the same judgment the
a11ychk.com reports use, so the figures in the two places do not drift apart. By the same rule, a
page with no audio or video (including embedded video such as YouTube) counts 1.2.x as not
applicable (met). If you give two or more URLs, site-level checks (duplicate titles, multiple ways
to find pages, consistent navigation) are included in the rate. A site-level check that fails is
shown separately in the job summary and is not part of the `fail-on` decision.

This matters most with **third-party widgets**. When a captcha or chat widget comes in through an
iframe, the document inside it usually has no `main` and no `h1`, and a red build caused by someone
else's markup, which you cannot fix, is a nuisance. Violations that map to a WCAG success criterion
are still caught (blocking zoom, for example, violates `1.4.4`), while best practices stay as
advisories.

## Pinning the version

| Reference | When to use it |
|---|---|
| `@v1` | Recommended. Gets the latest patch of the v1 line automatically |
| `@v1.0.0` | Fully pinned. Use it when the release must not change |
| `@main` | Code under development. It changes without notice, so don't use it in a pipeline |

## Good to know

- The first run takes 2–3 minutes for installing dependencies and downloading chromium. From the
  second run on, the Action caches the browser (`~/.cache/ms-playwright`), which is much faster.
- The Action sets the job's Node to 22 (the scanning engine requires it). If a later step needs a
  different version, add `actions/setup-node` again after the Action.
- Automated tools detect only part of what the accessibility standards require (see the project's
  automated coverage document). Passing does not mean the pages meet them, so pair the scan with
  manual review. Site-level scans, the manual judgment workflow, and certification-readiness
  reports are available at [a11ychk.com](https://www.a11ychk.com).
- To scan a local dev server, start the server earlier in the workflow (`npm run dev &` plus
  wait-on) and pass `urls: http://localhost:3000/`.
