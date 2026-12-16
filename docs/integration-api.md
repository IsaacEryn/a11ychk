# A11Y Check Integration API (v1)

This API lets an external app (for example an Atlassian Forge app for Jira) start an accessibility
scan of a web page on behalf of an A11Y Check user and fetch the results, including a stable
signature for each violation so the app can create one Jira issue per violation and skip duplicates
on re-scans.

- Base URL: `https://www.a11ychk.com`
- Format: JSON over HTTPS, UTF-8
- Version prefix: `/api/v1`

## Authentication

Every request needs an **integration key** issued by the user at
**My page → Integration keys** (`https://www.a11ychk.com/en/mypage/integrations`).

```
Authorization: Bearer a11y_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

- Format: `a11y_` followed by 43 base64url characters (48 characters in total).
- The key is shown to the user **once** when issued. A11Y Check stores only its SHA-256 hash.
- The key acts as the user who issued it: scans count toward that user's scan quota, and the app can
  read only that user's scans.
- The user can revoke a key at any time. Revoked keys get `401 keyRevoked` immediately.
- Treat the key as a secret. In Forge, keep it in app storage as a secret
  (`storage.setSecret`) and call the API **from the backend** (resolver or function) with `fetch`
  from `@forge/api`, not from the browser. Declare the egress in `manifest.yml`:

```yaml
permissions:
  external:
    fetch:
      backend:
        - https://www.a11ychk.com
```

The API sends no CORS headers; browser calls are not supported.

## Language

Titles, remediation guidance and error messages come in English or Korean.

1. `?lang=en` or `?lang=ko` query parameter, if present
2. otherwise the first language of `Accept-Language` (`en*` → English, anything else → Korean)

Send `?lang=en` (or `Accept-Language: en`) to get English. `description` follows the language
too: axe-core failure summaries are English in both languages, and failure summaries from
A11y Check's own rules are Korean for `ko` and English for `en`.

When you create a scan with `POST /api/v1/scans?lang=en`, the scan records the English default
assistive-technology baseline (NVDA, JAWS, VoiceOver, TalkBack). Only the explicit `?lang=en` query
does this; `Accept-Language` alone keeps the Korean default baseline.

## Rate limits and quotas

- **Rate limit:** 120 requests per minute per key (scan creation and polling combined). Over the
  limit you get `429 rateLimited` with `Retry-After: 60`.
- **Scan quota:** each created scan counts toward the key owner's daily / weekly / monthly quota
  (same as scans started on the website). Over quota you get `429 quota_daily|quota_weekly|quota_monthly`.
- **One scan at a time per user:** while a scan is `queued` or `running`, creating another returns
  `409 concurrent` with the running scan's `scanId`. Poll that scan instead, then retry.

---

## POST /api/v1/scans

Start a scan. Returns immediately; the scan runs in the background.

### Request body

| Field       | Type       | Required | Description |
|-------------|------------|----------|-------------|
| `url`       | string     | yes      | Page or site to scan (`http`/`https`, public addresses only, max 2000 chars). |
| `pages`     | string[]   | no       | Exact pages to scan, all on the **same origin** as `url` (max 30). When given, only these pages are scanned. |
| `pageCount` | integer    | no       | When `pages` is omitted, how many pages to collect automatically from `url` (1–30). The server caps it to the user's plan limit. Omit to use the plan maximum. |

To scan exactly one page, send `pages: [url]` (or `pageCount: 1`).

```http
POST /api/v1/scans?lang=en HTTP/1.1
Host: www.a11ychk.com
Authorization: Bearer a11y_...
Content-Type: application/json

{
  "url": "https://example.com/",
  "pages": ["https://example.com/", "https://example.com/contact"]
}
```

### Response `202 Accepted`

```json
{ "id": "6f1c2a4e-1b7d-4c39-9a0e-2f5b8d7c1e90", "status": "queued" }
```

| Field    | Type   | Description |
|----------|--------|-------------|
| `id`     | string (UUID) | Scan id. Use it with `GET /api/v1/scans/{id}`. |
| `status` | string | Always `queued` here. |

---

## GET /api/v1/scans/{id}

Get the status of a scan and, once it is done, its summary and violations. Only scans owned by the
key's user are visible; anything else is `404 scanNotFound`.

### While the scan is in progress (`queued` or `running`)

```json
{
  "id": "6f1c2a4e-1b7d-4c39-9a0e-2f5b8d7c1e90",
  "status": "running",
  "url": "https://example.com/",
  "createdAt": "2026-12-11T02:10:00.000Z"
}
```

### Failed

```json
{
  "id": "6f1c2a4e-1b7d-4c39-9a0e-2f5b8d7c1e90",
  "status": "failed",
  "url": "https://example.com/",
  "createdAt": "2026-12-11T02:10:00.000Z",
  "finishedAt": "2026-12-11T02:14:00.000Z",
  "error": "Navigation timeout"
}
```

`error` is a short diagnostic string and may be `null`. It is not localized.

### Done

```json
{
  "id": "6f1c2a4e-1b7d-4c39-9a0e-2f5b8d7c1e90",
  "status": "done",
  "url": "https://example.com/",
  "createdAt": "2026-12-11T02:10:00.000Z",
  "startedAt": "2026-12-11T02:10:04.000Z",
  "finishedAt": "2026-12-11T02:12:31.000Z",
  "reportUrl": "https://www.a11ychk.com/en/scans/6f1c2a4e-1b7d-4c39-9a0e-2f5b8d7c1e90/report",
  "summary": {
    "complianceRate": 82,
    "scores": { "automated": 82, "manual": 0, "combined": 82 },
    "pageCount": 2,
    "scannedPageCount": 2,
    "totalViolations": 4,
    "totalViolationNodes": 9,
    "byImpact": { "critical": 1, "serious": 5, "moderate": 3, "minor": 0 }
  },
  "violations": [
    {
      "signature": "v1_3f9a0c5d2e7b41a8c6d0e9f1a2b3c4d5",
      "pageUrl": "https://example.com/contact",
      "ruleId": "image-alt",
      "impact": "critical",
      "level": "A",
      "bestPractice": false,
      "wcag": ["1.1.1"],
      "kwcag": [
        { "slug": "alternative-text", "number": 1, "ksNo": "5.1.1", "name": "Appropriate alternative text" }
      ],
      "title": "Images must have alternative text",
      "description": "Fix any of the following:\n  Element does not have an alt attribute",
      "help": "Every `<img>` needs an `alt` attribute conveying its meaning; use empty alt for decorative images.",
      "helpUrl": "https://dequeuniversity.com/rules/axe/4.10/image-alt?application=axeAPI",
      "selector": "main > img.hero",
      "html": "<img class=\"hero\" src=\"/hero.png\">"
    }
  ],
  "violationsTruncated": false
}
```

#### `summary`

| Field | Type | Description |
|-------|------|-------------|
| `complianceRate` | number (0–100) | Automated pass rate, the same figure the A11Y Check report shows for automated checks. The report's headline figure is the combined pass rate, which equals this value until reviewer judgments are entered. |
| `scores` | object \| null | `automated`, `manual`, `combined` rates (0–100, each may be `null`). `null` for older scans. `manual` reflects reviewer input on the website and is usually 0 for API scans. |
| `pageCount` / `scannedPageCount` | integer | Pages in the sample / pages actually scanned. |
| `totalViolations` | integer | Number of distinct rules violated. |
| `totalViolationNodes` | integer | Number of violating elements (one entry each in `violations`). |
| `byImpact` | object | Violating elements per impact: `critical`, `serious`, `moderate`, `minor`. |

#### `violations[]` — one entry per violating element

| Field | Type | Description |
|-------|------|-------------|
| `signature` | string | Stable id of this violation: `v1_` + 32 hex chars, derived from `ruleId`, the normalized `pageUrl` (fragment and trailing slash removed) and `selector`. The same element failing the same rule on the same page gives the same signature on every re-scan, so store it on the Jira issue (e.g. as a label or entity property) to avoid duplicates. If the page markup changes so that the selector changes, the signature changes too. |
| `pageUrl` | string | Page where the element was found. |
| `ruleId` | string | axe-core rule id (e.g. `color-contrast`). |
| `impact` | string | `critical`, `serious`, `moderate` or `minor`. |
| `level` | string | `A`, `AA`, or `BP` (best practice). |
| `bestPractice` | boolean | `true` for best-practice advisories that are not WCAG failures and do not affect the automated pass rate. You may want to file these with lower priority or skip them. |
| `wcag` | string[] | WCAG 2.2 success criteria, e.g. `["1.4.3"]`. May be empty for best practices. |
| `kwcag` | object[] | Korean KWCAG 2.2 checkpoints: `slug` (stable key), `number` (1–33, display), `ksNo` (KS X OT0003 number), `name` (localized). May be empty. |
| `title` | string | Localized rule title. |
| `description` | string | Failure summary for this element. axe-core summaries are English; summaries from A11y Check rules (`a11ychk:*`) follow `lang`. |
| `help` | string | Localized remediation guidance (Markdown, may contain code blocks). |
| `helpUrl` | string \| null | axe-core rule documentation. |
| `selector` | string | CSS selector of the element. |
| `html` | string | HTML snippet of the element (max 2000 chars). Treat as untrusted text; never render it as HTML. |

`violations` holds at most **1000** entries. If there were more, `violationsTruncated` is `true`;
open `reportUrl` for the full report. Entries are grouped by page.

---

## Polling

Scans usually finish within 1–4 minutes, longer when the global queue is busy. Recommended loop:

1. `POST /api/v1/scans` → keep `id`.
2. Wait 10 seconds, then `GET /api/v1/scans/{id}`.
3. While `status` is `queued` or `running`, poll every **10–15 seconds** (back off to 30 seconds after
   3 minutes).
4. Stop on `done` or `failed`. Give up after **15 minutes**; the server marks stuck scans as `failed`.

Forge functions have short time limits, so do not poll inside one invocation for minutes. Store the
scan id and poll from a scheduled trigger or from subsequent UI actions.

## Errors

All errors use the same JSON shape and an HTTP status code:

```json
{ "error": "You have used all of your daily scan quota (5).", "code": "quota_daily", "params": { "limit": 5 } }
```

- `error`: human-readable message in the request language.
- `code`: stable machine code — branch on this, not on `error`.
- `params`: present for some codes (values used in the message).
- `scanId`: present only for `concurrent`.

| Status | `code` | Meaning |
|--------|--------|---------|
| 400 | `invalidBody` | Body is not valid JSON. |
| 400 | `invalidInput` | Body fields missing or invalid (e.g. no `url`, `pageCount` out of range, more than 30 `pages`). |
| 400 | `invalidRequest` | Scan id is not a UUID. |
| 400 | `url_invalid_url` | `url` is not a valid URL. |
| 400 | `url_bad_scheme` | Only `http`/`https` are allowed. |
| 400 | `url_private_address` | Private or internal network addresses are not scanned. |
| 400 | `url_resolve_failed` | Host name does not resolve. |
| 400 | `url_too_many_redirects` / `url_fetch_failed` / `urlUnknown` | The target could not be checked. |
| 400 | `pageOtherDomain` | A `pages` entry is invalid or on a different origin (`params.url`). |
| 400 | `pagesEmpty` | `pages` produced no usable page. |
| 400 | `manualOverLimit` / `manualOverLimitVerify` | More `pages` than the user's per-scan page limit (`params.count`, `params.limit`). `…Verify`: verifying domain ownership on the website raises the limit. |
| 401 | `keyMissing` | No `Authorization: Bearer` header. |
| 401 | `keyInvalid` | Malformed or unknown key. |
| 401 | `keyRevoked` | The key was revoked by the user. Ask the user for a new key. |
| 403 | `blocked` | The key owner's account cannot run scans. |
| 404 | `scanNotFound` | No such scan for this key's user. |
| 409 | `concurrent` | Another scan of this user is still running (`scanId`). |
| 429 | `rateLimited` | Too many requests for this key. Wait `Retry-After` seconds. |
| 429 | `quota_daily` / `quota_weekly` / `quota_monthly` | Scan quota used up (`params.limit`). |
| 500 | `createFailed` / `serverError` | Temporary server problem. Retry later with backoff. |

## Versioning

Fields may be added to responses without notice; ignore fields you do not know. Removing or
changing fields, or changing how `signature` is computed, happens only under a new version prefix
(`/api/v2`) or a new signature prefix (`v2_`).
