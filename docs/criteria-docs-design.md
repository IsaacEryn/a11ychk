# 기준별 AI용 자료 설계

상태: 확정(11절 결정 1~9 승인, 2026-12-17) · 기준 가지 main(2ac55bf)

## 1. 무엇을 만드나

접근성 기준 하나를 주소 하나로 열면 그 기준에 대해 알아야 할 것을 한 번에 읽을 수 있게 한다.
읽는 쪽은 둘이다. AI 코딩 에이전트는 JSON이나 마크다운으로, 사람은 웹 페이지로 읽는다. 내용은
같은 원본에서 나온다.

한 기준 자료에 담는 것:

- 요구사항: WCAG 성공기준 원문과 알리첵이 쓴 쉬운 요약(둘은 필드가 다르다)
- 충족 기법·실패 사례: W3C Techniques의 번호·제목·주소, 관련 ARIA APG 패턴
- 자동 검사 규칙: 이 기준을 판정하는 axe·알리첵 규칙과 각 규칙의 개선 가이드 주소
- 구현 예시: 알리첵이 직접 쓴 코드 예시(의무가 아니라는 표시를 필드 자체에 둔다)
- 사람이 확인할 것: 자동 검사가 못 보는 부분과 확인 방법
- 지역 기준 연결: KWCAG 2.2 검사항목(나중에 EN 301 549 등)

중심은 WCAG 2.2(A·AA 55개)다. KWCAG 2.2(33개)는 WCAG 위에 얹는 지역 매핑으로 두고, 같은 틀에
다른 지역 기준을 더할 수 있게 한다.

## 2. 지금 있는 것과 빈 곳

| 있는 것 | 위치 | 이번 설계에서 쓰는 방식 |
|---|---|---|
| WCAG 2.2 A·AA 55개(번호·수준·원칙·한영 이름·Understanding 앵커) | `packages/core/src/catalog/wcag.ts` | 그대로 축으로 쓴다 |
| KWCAG 33개(슬러그·공식 번호·일련번호·WCAG 매핑·검사 방법) | `catalog/kwcag.ts`, `kwcagSlug.ts` | 지역 매핑 원본 |
| 규칙 114개(axe 99 + 알리첵 자체 15, WCAG·KWCAG 매핑, 한영 가이드) | `catalog/rules.ts` | 규칙 자료와 역방향 연결의 원본 |
| WCAG 축 수동 점검(KWCAG 역매핑) | `core/src/manual/manualChecks.ts` | "사람이 확인할 것" 원본 |
| KWCAG 항목 페이지 `/{locale}/guide/{slug}` | `apps/web/src/app/[locale]/guide/[slug]/page.tsx` | KWCAG의 사람용 주소로 유지 |
| MCP `get_fix_guide`·`kwcag_checkpoint` | `packages/mcp/src/catalog.ts` | 같은 생성 함수를 쓰도록 바꾼다 |

빈 곳:

- WCAG 성공기준 단위의 자료와 페이지가 없다. 지금 공개 주소는 KWCAG 항목 페이지뿐이다.
- 충족 기법·실패 사례·APG 패턴 데이터가 없다.
- 요구사항과 예시를 구분하는 구조가 없다. 지금 규칙 가이드(`guide`)는 설명과 코드 예시가 마크다운
  한 덩어리다.
- 검사 결과의 위반 항목에서 기준 자료로 가는 링크가 없다. 웹 보고서는 Understanding으로만 나간다.
- `wcag_criterion` MCP 도구는 아직 없다(과제 문서에는 있는 것처럼 적혀 있었다). 새로 만든다.

## 3. 저작권 판단

1차 원문만 쓴다. 다른 사람이 만든 비공식 정리본은 데이터로도, 대조용으로도 가져오지 않는다.
2026-12-17에 각 게시처의 라이선스 문구를 직접 확인했다.

| 원문 | 확인한 조건 | 설계 |
|---|---|---|
| WCAG 2.2 권고안(w3.org/TR/WCAG22) | W3C Document License. 일부를 포함한 복제·배포는 허용(원문 링크, 기존 저작권 고지, 문서 상태 표시 조건). 변경·2차 저작물은 소프트웨어와 그 문서 안에서만 허용하고 기술 명세로 쓰는 것은 금지 | 성공기준 본문(영문)만 **고치지 않고** 싣고 고지 필드를 붙인다. 한국어는 번역이 아니라 알리첵 요약으로 쓰고 그렇게 표시한다 |
| Understanding·Techniques(웹 게시본) | 웹 바닥글은 W3C Software License(변경 허용, 고지 조건) "unless otherwise noted". 그러나 원본 저장소(w3c/wcag)의 LICENSE.md는 W3C Document License | 둘이 달라 보수적으로 본다. 기법 **번호·제목·종류·주소**만 싣는다. 설명 본문은 옮기지 않고 알리첵 해설을 따로 쓴다 |
| ARIA APG | 바닥글은 W3C Software License(코드 예시는 Software License) | 패턴 이름·주소만 싣는다. 예시 코드는 옮기지 않는다 |
| KWCAG 2.2(KS X OT0003, 국립전파연구원 방송통신표준자료실) | 연구원 저작권정책: 공공누리 제1유형이 붙은 자료만 자유 이용. 이 표준 게시물에는 공공누리 표시가 없음("지식 재산권 포함 여부를 확인하고 이용" 안내만 있음) | 본문 전재 없음. 번호·검사항목 이름(지금 카탈로그와 같은 수준), 게시 주소, 알리첵 요약과 검사 방법만 싣는다 |
| NIA 제작기법 등 NIA 자료 | NIA 저작권정책: 저작권 보호, 상업 이용은 사전 협의·허락, 단순 오류 정정 외 변경 금지. 공공누리 표시 없음 | 링크를 싣지 않는다. NIA 공식 게시처를 확인하지 못했다(2026-12-17 P0, NIA 웹사이트 자료실에서 찾지 못함). 공식 게시처가 확인되면 주소만 싣는다. 내용·예시는 쓰지 않는다 |

나머지 원칙:

- "WCAG"·"W3C"는 기준을 가리킬 때만 쓰고 W3C가 승인했다고 읽히는 표현은 쓰지 않는다.
- 저작권 고지는 법적 조건이라 자료의 `source.notice` 필드에 넣는다. 이 고지는 원문을
  인용했다는 표시로만 쓴다. 커밋·PR·릴리스 노트·문서·코드 주석에는 참고 출처
  문구를 넣지 않는다(결정 1 참조).
- 알리첵이 쓴 해설·예시는 코드와 같은 Apache-2.0으로 둔다(결정 4). P1에서 `LICENSING.md`에 생성 자료의
  라이선스(알리첵 내용은 Apache-2.0, `normative` 필드는 W3C Document License)를 한 단락 더한다.
- W3C가 승인한 WCAG 2.2 한국어 번역은 없다(2026-12-17 W3C 번역 목록 확인: 한국어는 「비공식 번역
  예정」 통지만 있음). 비공식 번역은 쓰지 않으므로 한국어 원문 링크는 두지 않는다. 승인 번역이 나오면
  주소만 링크한다.
- KWCAG 표준 문서는 저작권법 제7조(보호받지 못하는 저작물: 법령, 고시·공고·훈령, 판결 등, 그
  편집물·번역물, 시사보도)에 들지 않는다. 보호받는 저작물로 보고 위 표대로 다룬다.

## 4. 주소 체계

식별자는 접두어로 구분한 평평한 이름 하나다.

| 종류 | 식별자 | 예 |
|---|---|---|
| WCAG 성공기준 | `wcag-{번호}` | `wcag-2.5.7` |
| KWCAG 검사항목 | `kwcag-{슬러그}` | `kwcag-single-pointer-gestures` |
| 규칙 | `rule-{엔진}-{규칙}` | `rule-axe-target-size`, `rule-a11ychk-reflow` |

KWCAG는 슬러그가 저장 키이자 공개 주소다(저장소 규칙). 공식 번호(`6.5.1`)는 개정 때 바뀌므로
주소 키로 쓰지 않는다. 대신 번호로 찾는 길을 둔다: `/criteria/kwcag22-6.5.1.json`처럼 판을 붙인
번호 주소가 슬러그 주소로 영구 리다이렉트된다(`next.config.ts` redirects, 빌드 때 33개 생성).
판을 붙이는 이유는 KWCAG가 개정되면 같은 번호가 다른 항목을 가리킬 수 있기 때문이다.

WCAG 번호는 2.x 안에서 바뀌지 않으므로 판을 붙이지 않는다. WCAG 3이 나오면 `wcag3-…`로 따로 연다.
규칙 ID의 `:`는 파일 이름에 쓰기 어려워 엔진 접두어로 바꾼다(`a11ychk:reflow` → `rule-a11ychk-reflow`).

### 정적 자료(로그인 없음)

```
/llms.txt                              에이전트용 목록(영문 중심, KWCAG 이름은 한국어 병기)
/criteria/index.json                   전체 목록·매핑표·태그표·판 정보
/criteria/{id}.json                    기준·규칙 자료(한영을 한 파일에)
/criteria/{id}.md                      같은 자료의 영문 마크다운
/criteria/{id}.ko.md                   같은 자료의 한국어 마크다운
/criteria/schema/v1.json               JSON Schema
/criteria/releases/{판}.json           그 판의 전체 자료 묶음(고정본, 지우지 않음)
```

- 최신본은 `/criteria/{id}.json` 하나다. 판을 고정하고 싶은 쪽은 `releases/{판}.json` 묶음이나 같은 판
  데이터가 번들된 MCP 패키지를 쓴다. 판마다 200개 파일을 복제하지 않는 이유는 저장소가 판마다
  수 MB씩 커지기 때문이다(묶음은 판당 1MB 안팎, gzip으로 수백 KB).
- `.json`·`.txt`는 프록시 matcher가 이미 건너뛴다. `.md`는 목록에 없어서 지금 그대로 두면 intl
  미들웨어가 로케일 리다이렉트를 낸다. matcher 정규식에 `md`를 더한다.
- `next.config.ts` headers로 `/criteria/*`·`/llms.txt`에 `Access-Control-Allow-Origin: *`,
  `Content-Type: text/markdown; charset=utf-8`(md), `Cache-Control: public, max-age=3600`을 붙인다.

### 사람용 페이지

- WCAG: `/{locale}/criteria/wcag-2.5.7` (새로 만든다. 55개 정적 생성, `[id]`에 `dynamicParams = false`,
  없는 ID는 `/guide`처럼 프록시에서 로케일 404로 보낸다. `[locale]`에는 dynamicParams를 두지 않는다)
- KWCAG: 기존 `/{locale}/guide/{slug}` 유지. 새 주소를 만들지 않는다(슬러그 주소 고정 규칙).
- 두 페이지 모두 `<link rel="alternate" type="application/json">`과 마크다운 링크를 단다. 화면에도
  "AI 에이전트용 자료(JSON·마크다운)" 링크를 둔다.
- 로케일 없는 `/criteria/wcag-2.5.7`은 지금 프록시 흐름대로 로케일 주소로 리다이렉트되므로 사람이
  치는 짧은 주소도 열린다.

## 5. 자료 구조

모든 내용 덩어리에 성격 표시(`nature`)를 단다. 에이전트가 예시를 의무로 읽거나 알리첵 해설을 원문으로
읽지 않게 하기 위해서다.

| `nature` | 뜻 | 예 |
|---|---|---|
| `normative` | 기준 원문. 지켜야 하는 것 | WCAG 성공기준 본문 |
| `reference` | 원문 기관이 낸 참고 자료의 번호·제목·주소 | W3C 기법, APG 패턴 |
| `editorial` | 알리첵이 쓴 요약·해설 | 쉬운 요약, 자주 보는 실수 |
| `example` | 알리첵이 쓴 구현 예시. 한 가지 방법일 뿐 | 코드 예시 |
| `derived` | 카탈로그에서 계산한 값 | 자동 검사 범위, 역방향 연결 |

### 5.1 기준 자료(WCAG)

```jsonc
{
  "$schema": "https://www.a11ychk.com/criteria/schema/v1.json",
  "schemaVersion": 1,
  "id": "wcag-2.5.7",
  "kind": "wcag-sc",
  "release": { "version": "2026.12.1", "date": "2026-12-20" },
  "standard": { "name": "WCAG", "version": "2.2", "number": "2.5.7", "level": "AA",
                "principle": "operable", "guideline": "2.5" },
  "title": { "en": "Dragging Movements", "ko": "드래그 동작" },

  "requirement": {
    "normative": {
      "nature": "normative",
      "lang": "en",
      "text": "(성공기준 본문을 고치지 않고 그대로)",
      "source": {
        "url": "https://www.w3.org/TR/WCAG22/#dragging-movements",
        "document": "Web Content Accessibility Guidelines (WCAG) 2.2",
        "status": "W3C Recommendation",
        "notice": "Copyright © … World Wide Web Consortium. …"
      }
    },
    "summary": {
      "nature": "editorial",
      "ko": "드래그로 하는 기능은 드래그 없이 한 번의 포인터 동작으로도 할 수 있어야 합니다. …",
      "en": "…",
      "note": { "ko": "알리첵 요약입니다. 원문 번역이 아니며 판단은 원문을 따릅니다.", "en": "…" }
    },
    "points": [
      { "nature": "editorial", "ko": "…", "en": "…" }
    ]
  },

  "w3c": {
    "nature": "reference",
    "understanding": "https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements",
    "techniques": {
      "sufficient": [ { "id": "G219", "title": "…", "url": "…", "situation": null } ],
      "advisory":   [ ],
      "failures":   [ { "id": "F108", "title": "…", "url": "…" } ]
    }
  },
  "patterns": [
    { "nature": "reference", "source": "apg", "id": "slider", "title": "Slider Pattern", "url": "…",
      "why": { "ko": "…", "en": "…" } }
  ],

  "automated": {
    "nature": "derived",
    "coverage": "none",
    "rules": [ { "id": "rule-axe-target-size", "ruleId": "target-size", "engine": "axe-core",
                 "title": { "ko": "…", "en": "…" }, "doc": "/criteria/rule-axe-target-size.json" } ]
  },
  "manualCheck": { "nature": "editorial", "ko": "…", "en": "…" },

  "examples": [
    { "nature": "example",
      "title": { "ko": "목록 순서 바꾸기: 끌기 + 위·아래 버튼", "en": "…" },
      "lang": "html",
      "code": "…",
      "satisfies": ["G219"],
      "explain": { "ko": "…", "en": "…" },
      "disclaimer": { "ko": "구현 예시입니다. 다른 방법으로도 기준을 충족할 수 있습니다.", "en": "…" } }
  ],
  "commonMistakes": [ { "nature": "editorial", "ko": "…", "en": "…" } ],

  "appliesTo": ["drag-and-drop", "slider", "sortable-list", "map"],
  "regional": [
    { "standard": "KWCAG", "version": "2.2", "id": null, "relation": "none",
      "note": { "ko": "KWCAG 2.2에 대응 항목이 없습니다.", "en": "…" } }
  ],
  "links": {
    "html": { "ko": "https://www.a11ychk.com/ko/criteria/wcag-2.5.7", "en": "…" },
    "json": "https://www.a11ychk.com/criteria/wcag-2.5.7.json",
    "md":   { "ko": "….ko.md", "en": "….md" }
  }
}
```

### 5.2 KWCAG 자료

WCAG 자료와 같은 뼈대에 다음을 바꾼다.

- `kind: "kwcag-item"`, `standard`: `{ name: "KWCAG", version: "2.2", code: "KS X OT0003:2022",
  number: "6.5.1", serial: 21 }`
- `requirement.normative`는 없다(전재하지 않음). 대신 `requirement.source`에 표준 게시 주소를 둔다.
  `summary`(editorial)와 `points`만 있다.
- `wcag`: 대응 성공기준 목록과 관계(`equivalent`·`partial`·`broader`·`kwcag-only`). 첫 판에서는 관계를
  모두 `mapped`로 내고 판단이 끝난 것부터 구체적인 값으로 바꾼다.
- `manualCheck`는 기존 `howToTest`를 그대로 쓴다.
- 기법·패턴은 대응 WCAG 자료로 링크만 한다(복제하지 않는다).

### 5.3 규칙 자료

```jsonc
{
  "id": "rule-axe-target-size", "kind": "rule",
  "rule": { "engine": "axe-core", "ruleId": "target-size", "level": "AA" },
  "title": { "ko": "…", "en": "…" },
  "criteria": { "wcag": ["wcag-2.5.8"], "kwcag": ["kwcag-target-size"] },
  "guide": { "nature": "editorial", "ko": "…", "en": "…" },
  "examples": [ ],
  "externalHelp": "(axe 도움말 주소. 검사 결과의 helpUrl과 같음)"
}
```

지금 `rules.ts`의 `guide`는 설명과 코드가 한 덩어리다. 첫 판에서는 그대로 `guide`로 내고, P2에서
설명(`guide`)과 예시(`examples[]`)로 나눈다. 나눈 뒤에도 웹 보고서·MCP에 나가는 글은 지금과 같게
조합되도록 한다(보고서 문구 회귀 테스트로 지킨다).

### 5.4 목록(`index.json`)과 `llms.txt`

`index.json`:

- `release`, `schemaVersion`, 기준·규칙 ID 목록(제목·수준·자동 검사 범위)
- 매핑표: `wcag → kwcag[]`, `kwcag → wcag[]`, `rule → criteria`, `criteria → rules`
- 태그표: `appliesTo` 태그 → 기준 ID 목록(스킬이 화면에 맞는 기준을 고를 때 쓴다)

`llms.txt`(llms.txt 관례: H1 이름, 인용 한 줄 요약, 링크 목록 절):

```markdown
# A11y Check: accessibility criteria for coding agents

> Per-criterion reference for WCAG 2.2 (A/AA) with KWCAG 2.2 mapping ...

## How to use
- Pick criteria by component: https://www.a11ychk.com/criteria/index.json (tags)
- Fields marked "normative" are requirements; "example" fields are one way to comply.

## WCAG 2.2
- [1.1.1 Non-text Content (A)](https://www.a11ychk.com/criteria/wcag-1.1.1.md): one line
...

## KWCAG 2.2 (Korea)
- [검사항목 1 적절한 대체 텍스트 제공 / Appropriate alternative text](...kwcag-alternative-text.md)
...

## Automated rules
- [Rule index](https://www.a11ychk.com/criteria/index.json)

## Optional
- MCP server: npx @a11ychk/mcp (same data, offline, version-pinned)
```

### 5.5 판과 생성일

- `release.version`은 달력식(`2026.12.1`), `release.date`는 그 판을 낸 날이다.
- 둘 다 소스(`catalog/criteria/release.ts`)에 적힌 상수다. 빌드 시각을 넣지 않는다. 빌드할 때마다 값이
  바뀌면 생성물 비교 검사가 매번 깨지고, 내용이 같은데 "새 판"처럼 보이기 때문이다. 과제에서 말한
  생성일은 이 `release.date`로 둔다.
- 내용을 바꾸면 판을 올린다. 판을 올리지 않고 내용만 바뀌면 테스트가 실패한다(생성물의 내용 해시를
  판별로 기록해 비교).
- `schemaVersion`은 필드를 빼거나 뜻을 바꿀 때만 올린다. 필드 추가는 올리지 않는다.

## 6. 생성 방식

```
core/src/catalog/            (원본, Apache-2.0)
  wcag.ts kwcag.ts rules.ts  기존
  criteria/
    release.ts               판·날짜
    wcagText.ts              성공기준 원문(영문, 고치지 않음) + 고지
    w3cTechniques.gen.ts     기법 번호·제목·종류(가져오기 스크립트가 만든 파일, 커밋)
    apg.ts                   APG 패턴 목록과 기준 연결(편집)
    notes/                   기준별 알리첵 해설·예시·태그(편집, 원칙별 파일)
    build.ts                 순수 함수: buildWcagDoc, buildKwcagDoc, buildRuleDoc,
                             buildIndex, buildLlmsTxt, toMarkdown
core/scripts/
  import-w3c-techniques.ts   w3c/wcag 저장소 고정 태그(WCAG22-20241212)에서 번호·제목만 추출
  build-criteria.ts          build.ts로 apps/web/public/criteria/와 llms.txt 생성
```

- `build.ts`는 `./catalog` 진입점에서 내보내는 순수 함수다. 정적 자료 생성기, 웹 페이지, MCP, 확장이
  모두 이 함수를 부른다. 세 곳이 따로 조립하지 않으므로 내용이 갈리지 않는다.
- 생성물은 커밋한다(`docs/coverage.md`와 같은 방식). `npm run criteria -w @a11ychk/core`가 다시 만들고,
  `criteria:check`(테스트)가 커밋된 생성물과 다시 만든 결과가 같은지 본다. 빌드 때 생성하지 않는 이유:
  Vercel 빌드가 core 스크립트에 의존하지 않게 하고, 공개 자료가 바뀌는 순간을 PR diff로 볼 수 있게 하려는 것이다.
- `releases/{판}.json`은 한 번 만들면 바꾸지 않는다. 테스트가 기존 판 파일의 해시를 고정한다.
- 기법 목록 가져오기는 개발자가 손으로 돌리는 스크립트다(빌드·CI에서 네트워크를 쓰지 않는다). 고정 태그를
  올릴 때만 다시 돌리고 결과 diff를 PR에서 본다.
- MCP 번들 크기: 기법 데이터와 해설이 더해져 수백 KB 늘어날 것으로 본다. P1에서 실제 크기를 재고
  `npm pack` 크기를 PR에 적는다.

## 7. 검사 결과에서 기준 자료로

| 화면 | 지금 | 바꾸는 것 |
|---|---|---|
| 웹 보고서 위반 상세(`ViolationsSection`) | WCAG·KWCAG 번호만 표시 | 번호마다 기준 페이지 링크(WCAG → `/criteria/wcag-…`, KWCAG → `/guide/{slug}`) |
| 웹 보고서 수동 점검·매트릭스(`ManualSection`, `MatrixDetail`) | Understanding 외부 링크 | 알리첵 기준 페이지 링크를 앞에, Understanding은 기준 페이지 안에서 |
| 맛보기 검사 결과 | 규칙 제목·가이드 | 같은 링크(공개 페이지라 로그인 불필요) |
| 크롬 확장 패널(`panel/render.ts`) | 규칙·가이드 | 기준 번호 옆 링크, 새 탭으로 열림을 텍스트로 알림 |
| MCP `scan_page`·`scan_pages`·`scan_dir` 결과 | `wcag`·`kwcag` 번호 | `criteria: [{ id, url }]` 필드 추가(JSON 주소), 텍스트 결과에 한 줄 |
| AI 수정 묶음(`report/aiFix.ts`) | 규칙 가이드·helpUrl | 기준 자료 주소 추가(에이전트가 따라 읽도록) |

링크 문구는 "2.5.8 대상 크기(최소) 기준 자료"처럼 목적지가 드러나게 쓴다. 같은 화면에서 같은 문구가
다른 곳을 가리키지 않게 한다. 외부 새 탭은 텍스트로 알린다(저장소 규칙: 새 창 링크 안내).

판정 3면 일치 규칙과는 겹치지 않는다. 판정·점수는 건드리지 않고 표시용 링크만 더한다.

## 8. MCP 도구

| 도구 | 바꾸는 것 |
|---|---|
| `wcag_criterion`(새로) | 입력 `2.5.7`·`wcag-2.5.7`. `buildWcagDoc` 결과를 structuredContent로, 텍스트는 `toMarkdown` 요약. 결과에 `release.version`과 공개 주소 |
| `kwcag_checkpoint` | 지금 출력 필드를 유지하고 `buildKwcagDoc`의 요약·대응 WCAG 자료 주소·판을 더한다. 옛 번호 안내(`legacyNote`)는 그대로 |
| `get_fix_guide` | `buildRuleDoc` 기반. 기존 필드 유지 + 기준 자료 주소·예시(나눈 뒤) |

- 데이터는 패키지에 번들된 판을 쓴다. 네트워크로 받지 않는다(오프라인 동작, 판 고정, 원격 글을 지시로
  읽는 위험 차단).
- 기존 필드는 빼거나 뜻을 바꾸지 않는다. 필드만 더한다. 스모크(`npm run smoke -w @a11ychk/mcp`)에
  새 도구를 넣는다.
- MCP 자원(resources)으로 `a11ychk://criteria/{id}`를 여는 것은 이번 범위 밖(후속 후보).

## 9. 개발용 스킬

`plugins/a11ychk/skills/a11y-build/SKILL.md`(이름은 결정 6). 만들 화면을 기준에 맞춰 구현하고 기록을 남긴다.

1. **화면 분해**: 만들 화면의 구성 요소를 `appliesTo` 태그로 옮긴다(폼 입력, 오류 표시, 대화상자, 드래그,
   미디어, 이미지 등).
2. **기준 고르기**: 태그표로 후보 기준을 뽑고, 페이지 전체에 늘 걸리는 기준(제목, 언어, 초점 보임, 대비 등)을
   더한다. MCP가 있으면 `wcag_criterion`, 없으면 `https://www.a11ychk.com/criteria/{id}.md`를 읽는다.
3. **구현**: `normative`와 `points`를 요구사항으로, `examples`는 참고로만 쓴다. 예시와 다르게 구현해도 된다.
4. **확인**: MCP가 있으면 `scan_page`로 검사하고 위반은 `a11y-audit` 흐름으로 넘긴다. 자동 검사가 못 보는
   항목은 `manualCheck`를 기록에 옮긴다.
5. **기록 파일**: `a11y-records/{날짜}-{화면}.md`(위치는 결정 7). 앞머리에 자료 판, 본문에 표 세 개:
   - 읽은 자료: 주소, 판
   - 적용한 기준: 기준 ID, 적용 판단(해당·해당 없음과 이유)
   - 코드 반영: 기준 ID → `파일:줄`, 무엇을 했는지
   - 남은 수동 확인: 기준 ID, 확인 방법

기록 파일은 작업 흔적을 남기는 용도다. 스킬은 "접근 가능하다"고 쓰지 않고 "적용한 기준과 남은 확인"만
쓴다.

## 10. 단계

각 단계는 PR 하나(크면 둘)이고 앞 단계가 병합된 뒤 시작한다. P3과 P4는 P1 뒤에 나란히 할 수 있다.

### P0. 원문 고정과 남은 확인(코드 없음, 반나절)

- W3C 승인 한국어 번역 유무, NIA 제작기법 게시 위치를 확인해 이 문서 3절을 고친다.
- w3c/wcag 고정 태그를 정한다(`WCAG22-20241212`). 그 태그의 Understanding 파일 구조에서 기법 목록을
  뽑을 수 있는지 시험 파싱만 한다.
- 결정 목록(11절)을 사용자가 정한다.

검증: 이 문서의 결정 칸이 채워지고 라이선스 표의 "확인 불가"가 없어진다.

P0 결과(2026-12-17):

- 3절 표와 원칙을 확인 결과로 고쳤다. 승인 한국어 번역 없음, NIA 공식 게시처 미확인(링크 안 함),
  KWCAG는 제7조 대상 아님.
- 고정 태그 `WCAG22-20241212`가 w3c/wcag의 가장 최근 WCAG 2.2 태그다. 이 태그에서 두 원본을 쓴다.
  - 성공기준 원문: `guidelines/sc/{20,21,22}/{앵커}.html`의 `section.sc`. 본문 `<p>`와 예외 목록,
    `p.note`(주)가 들어 있다. P1에서 본문·예외·주를 나눠 `normative`에 담고, 수준·변경 표시(`p.conformance-level`,
    `p.change`)는 버린다. 파일 이름이 `WCAG22_ANCHORS`의 앵커와 같다.
  - 기법 목록: `understanding/{20,21,22}/{앵커}.html`의 `section#sufficient`·`#advisory`·`#failure` 안
    `a[href*="techniques/"]`. 링크 경로에서 기법 번호(G219, F108 등)를, 링크 글자에서 제목을 얻는다.
    충분 기법은 상황별 묶음(`section.situation`)과 「A와 B를 함께」 같은 조합 목록이 섞여 있어, P1
    가져오기 스크립트는 상황 제목과 조합을 `situation`·`combination` 필드로 보존한다. 2.5.7에서 시험 파싱해
    G219(충분)·F108(실패)을 얻었다.

### P1. 데이터 모델·생성기·정적 자료

- `catalog/criteria/`(release, wcagText 55개, 기법 가져오기 결과, build.ts), 생성 스크립트, 스키마 파일.
- 편집 내용은 최소로: 55개 성공기준 `summary`(한영 2~3문장)만 쓰고, `points`·`examples`·`patterns`는 빈 배열.
  KWCAG는 기존 `howToTest`와 이름으로 채운다.
- 웹: `public/criteria/`, `public/llms.txt`, matcher에 `md`, 헤더 설정, 번호 리다이렉트 33개.

검증:
- 단위 테스트(core): 스키마 검증(모든 생성물), 양방향 연결 일치(규칙 → 기준이면 기준 → 규칙에도 있음,
  KWCAG ↔ WCAG 대칭), 모든 `wcag-*`가 55개와 1:1, 고지 필드 존재, 판 해시 고정, 생성물 최신 여부.
- 원문 대조: `wcagText.ts`의 55개 본문을 고정 태그의 원문과 문자 단위로 비교하는 테스트(가져오기 스크립트가
  만든 기준값과 비교, 네트워크 없이).
- `test:routes`: `/llms.txt`, `/criteria/index.json`, `wcag-2.5.7.json`·`.md`·`.ko.md`가 200이고 content-type·CORS
  헤더가 맞는지, `kwcag22-6.5.1.json`이 슬러그 주소로 308인지, 없는 ID가 404인지.
- 전체 게이트: typecheck → lint → test → build → test:routes.

### P2. 편집 내용 채우기(여러 PR로 나눔)

- 순서: 자동 규칙이 있는 성공기준 → 위반 빈도가 높은 규칙의 기준 → 나머지.
- 성공기준마다 `points`, `commonMistakes`, `manualCheck`, `examples` 1~3개, `appliesTo`, APG 연결.
- `rules.ts` 가이드를 설명과 예시로 나눈다.
- KWCAG ↔ WCAG 관계(`equivalent` 등)를 정한다.

검증:
- 예시 코드 실행 검사: `examples[].code`를 jsdom에 넣고 axe를 돌려 그 기준에 걸린 규칙이 통과하는지 본다
  (예시가 스스로 위반하면 실패).
- 문구: 한국어 글은 `humanizer-ko`와 `humanize-korean` 교차 점검(전역 지침), 사실 정확성은 content-reviewer
  성격의 검토 에이전트, 접근성 판단은 a11y-reviewer.
- 보고서·MCP 출력 문구 회귀: 가이드를 나눈 뒤 조합한 글이 지금과 같은지 스냅샷 비교.

### P3. 사람용 WCAG 페이지와 결과 화면 링크

- `/{locale}/criteria/[id]` 55개, `/guide/{slug}`에 자료 링크, sitemap 추가.
- 웹 보고서·맛보기·확장 패널·aiFix 링크(7절).

검증: `test:routes`(55개 200, 없는 ID 404·로케일 lang 유지), `test:i18n`, 새 페이지와 보고서 화면을
알리첵 자체 검사(axe)와 키보드·스크린 리더 수동 확인, 확장 빌드와 패널 링크 수동 확인, 결과는 보고에 숫자로.

### P4. MCP 도구 맞추기

- `wcag_criterion` 추가, `kwcag_checkpoint`·`get_fix_guide`를 `build.ts` 기반으로. 스캔 결과에 `criteria` 필드.

검증: mcp 단위 테스트(기존 필드 불변, 새 필드), `smoke`, 번들 크기 기록. 릴리스는 기존 절차(버전 표기
여러 곳, server.json, 레지스트리 재게시)를 따른다.

### P5. 개발용 스킬

- `a11y-build` 스킬과 기록 파일 형식. 플러그인 README와 `docs/mcp.md`에 한 단락.

검증: 빈 예제 앱에서 "로그인 폼", "끌어서 순서 바꾸는 목록" 두 화면을 스킬로 만들어 본다. 기록 파일에 읽은
주소·판·기준·`파일:줄`이 채워지는지, 고른 기준이 빠짐없는지(사람이 기대 목록과 대조), 만든 화면의
`scan_page` 결과를 본다.

### 이후 후보(이번 범위 밖)

- EN 301 549 9장 매핑(`en301549-9.2.5.7`): `regional`에 표준 하나를 더하는 일. ETSI 라이선스를 먼저 본다.
- MCP 자원, `llms-full.txt`, AAA 기준.

## 11. 결정(2026-12-17 승인)

| # | 질문 | 권고 | 결정 |
|---|---|---|---|
| 1 | W3C 원문 인용에 붙는 저작권 고지를 자료의 `source.notice` 필드에 넣는 것은 "참고 출처 문구 금지" 지시의 예외로 둘까 | 예외로 둔다. 라이선스 조건이라 빼면 원문을 실을 수 없다. 커밋·문서·주석에는 출처 문구를 넣지 않는다 | 권고대로. 고지는 `source.notice` 필드에만 둔다. 커밋·PR·릴리스 노트·문서·코드 주석에는 출처·참조 문구를 넣지 않는다 |
| 2 | 성공기준 영문 원문을 실을까, 요약과 링크만 둘까 | 싣는다. 에이전트가 요구사항을 정확히 읽는 데 가장 쓸모 있는 부분이고 고치지 않고 싣는 것은 허용된다 | 권고대로 |
| 3 | KWCAG 기준 주소 키 | 슬러그(`kwcag-single-pointer-gestures`) + 판을 붙인 번호 리다이렉트(`kwcag22-6.5.1`) | 권고대로 |
| 4 | 알리첵 해설 글 라이선스 | 코드와 같은 Apache-2.0(관리 한 벌). 글 재사용을 넓히고 싶으면 CC BY 4.0 | 권고대로 |
| 5 | 사람용 WCAG 페이지를 이번에 만들까 | 만든다(P3). 결과 화면 링크의 목적지가 필요하다 | 권고대로 |
| 6 | 스킬 이름 | `a11y-build` | 권고대로 |
| 7 | 기록 파일 위치 | 저장소 루트 `a11y-records/`(사용자 저장소에 남아 리뷰 가능). 원하면 `.a11ychk/records/` | 권고대로 |
| 8 | NIA 제작기법 | 주소 링크도 기본은 넣지 않고, 게시 위치가 확인되면 주소만 | 권고대로 |
| 9 | 판 고정 방식 | 최신본 개별 파일 + 판별 묶음 1개 파일(개별 파일 판별 복제는 안 함) | 권고대로 |
