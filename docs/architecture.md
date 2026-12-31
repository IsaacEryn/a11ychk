# 아키텍처

검사 엔진(@a11ychk/core)의 진입점은 셋이다. **웹 서비스**(아래 파이프라인 — 계정·한도·
보고서 저장), **GitHub Action**(action/ — CI에서 페이지 목록 검사 후 잡 요약·게이트),
**MCP 서버**(packages/mcp — AI 코딩 도구가 localhost 포함 페이지를 직접 검사). 페이지
검사(runAxeOnPage)·집계(aggregateScan과 사이트 수준 옵션 siteLevelOptions)·모범 사례 권고
분리를 셋이 공유하므로, 같은 페이지 결과에는 어느 진입점이든 같은 점수가 나온다. 미디어가
없는 페이지는 셋 모두 1.2.x를 '해당 없음'으로 세고, 여러 페이지를 검사하면 셋 모두 사이트
수준 검사(제목 중복·찾는 방법·내비게이션 일관성)를 준수율에 넣는다.

페이지를 여는 루프는 둘이다. Action·MCP는 scanner/scanUrls(load 대기 + 500ms)를 쓰고, 웹은
브라우저를 검사용 프록시에 묶어야 해서 자체 scanSinglePage를 쓴다(이미지·미디어 차단,
load 대기 상한 8초 + 웹폰트 대기 3초). 2026년 11월에 같은 페이지를 두 루프로 돌려 보니 공개
사이트 4곳은 규칙·요소 수까지 같았고, 광고 iframe이 많은 포털 1곳에서만 iframe 관련 규칙이
갈렸다(그 사이트는 같은 루프로 다시 돌려도 회차마다 갈렸다).

크롬 확장(apps/extension)은 사용자 브라우저에서 axe를 직접 돌리므로 페이지 검사 경로는 따로지만
집계는 같다. 상위 문서에서 페이지 시그니처를 모아(scanner/collectSignature.ts — 서버의
SIGNATURE_SCRIPT와 같은 값을 내는지 signature-parity 테스트가 확인) 웹 맛보기 검사와 같은
`siteLevelOptions([시그니처], 1)`로 집계한다. 계정에 저장할 때도 시그니처를 함께 보내고, 서버가
스키마로 검증해 scan_pages.signature에 넣으므로 재집계도 같은 판단을 유지한다. 시그니처가 없거나
틀리면(0.6.2 이하 확장 포함) 1.2.x '해당 없음'은 판단하지 않는다.

시그니처는 어느 진입점이든 상위 문서에서만 모은다. 하위 프레임에 들어가는 범위가 playwright와 확장의
executeScript(allFrames)에서 서로 달라, 프레임 안을 보면 같은 페이지라도 진입점마다 답이 갈릴 수 있다.
그래서 동영상 임베드는 iframe 안을 열지 않고 상위 문서의 iframe 속성으로 판정한다. src(지연 로딩용
data-src·data-lazy-src 포함)의 호스트가 알려진 동영상·오디오 플랫폼(유튜브·비메오·네이버TV·카카오TV 등,
`MEDIA_EMBED_HOSTS`)이거나, allow에 encrypted-media나 picture-in-picture가 있거나, autoplay와 전체 화면을
함께 허용하면 미디어가 있는 페이지로 보고 1.2.x를 '해당 없음'으로 세지 않는다. 호스트 목록은 상수 한 벌을
서버 스크립트에 끼워 넣고 확장에는 args로 넘긴다. 기준별 근거와 오탐·미탐 방향은 scanner/collectSignature.ts
주석에 적었다. 목록에 없으면서 allow도 비운 플레이어, 클릭해야 iframe이 생기는 파사드(lite-youtube 등)는
여전히 놓친다.

## 스캔 파이프라인

```
[사용자] POST /api/scans
  1. 인증 (Supabase Auth) → 2. Zod 입력 검증 → 3. SSRF 가드 (스킴·DNS·사설 IP)
  4. 차단 계정·횟수 제한(무료 등급 기준 일 3회 / 주 5회 / 월 10회, 롤링 윈도우 — 실제 수치는
     `lib/quota.ts`의 TIERS) → 5. 동시 실행 1건 제한
  6. scans 행 생성(queued) → 202 응답 → after()로 큐 드레인(drainQueue)
[drainQueue 드레이너]  (apps/web/src/lib/scan/drain.ts)
  claim_scans(MAX): 남은 용량(MAX − running)만큼 oldest queued를 원자적으로 running 전환
  → 각 검사를 내부 엔드포인트 POST /api/internal/run-scan(CRON_SECRET)로 분리 인보케이션에 태움
[runScan 오케스트레이터]  (apps/web/src/lib/scan/runScan.ts)
  7. collectPages: robots.txt 확인 → sitemap.xml → 없으면 루트 문서의 내부 링크(1단계)
     (직접 입력 표본도 robots.txt로 거른다 — 단 도메인 소유를 확인한 요청자는 예외, `manualRobots.ts`)
     → WCAG-EM 구조 표본(등급·소유 확인별 5~30페이지, lib/quota.ts) + 무작위 표본 10%
  8. 페이지별: SSRF 재검증 → chromium 로드 → 모든 연결은 검사용 프록시(guardProxy)를 거침 →
     유한 애니메이션 종료 대기 → axe.run (WCAG 2.2 AA + BP 태그) → 2-패스 확정
     + 원본 소스 마크업 유효성 검사(parse5, KWCAG 8.1.1) → findings 정규화 저장
     (대기·확정은 아래 "측정 안정성" 참고)
     ※ 최상위 문서에서 axe 실행이 실패하면 한 번 다시 시도하고, 그래도 실패하면 `AxeRunError`로
       그 페이지를 검사 실패로 처리한다(빈 결과는 위반 0인 정상 페이지와 구별되지 않기 때문).
       하위 iframe의 실패는 그 프레임만 건너뛴다
     ※ 마크업 유효성은 원본 응답 본문이 필요해 웹·Action·MCP에만 적용된다 —
       크롬 확장은 렌더된 DOM만 접근 가능해 이 검사가 빠진다
  9. aggregateScan: impact 집계 + KWCAG 33항목 매트릭스 + 준수율 → scans.summary
[클라이언트] /scans/[id] 에서 2.5초 폴링(aria-live) → 완료 시 보고서로 이동
```

## 왜 이렇게 설계했나

- **core를 Playwright `Page` 주입형으로**: 브라우저 실행은 환경(Vercel 서버리스 /
  로컬 / 크롬 확장)마다 다르므로 엔진은 Page만 받는다. 덕분에 확장·워커 서버로 이식 가능.
- **규칙 카탈로그를 DB가 아닌 코드로**: 버전 관리·PR 기여·타입 안전. 미등록 규칙은
  `getRuleEntry()`가 axe 태그에서 WCAG를 추출해 안전한 기본 항목 생성.
- **두 개의 패키지 엔트리**: `@a11ychk/core`(서버 전용 — node:dns 포함),
  `@a11ychk/core/catalog`(클라이언트 안전 — 순수 데이터/함수). 브라우저 번들에서
  Node 내장 모듈이 섞이는 사고를 구조적으로 차단.
- **횟수 제한을 카운터 테이블 없이**: `scans.created_at` 롤링 윈도우 카운트.
  단순하고 정확하며, `profiles.scan_limit_override`로 사용자별 조정.
- **PDF = 보고서 페이지 재활용**: HMAC 단기 토큰(10분, 스캔 1건 한정)을 붙인 보고서
  URL을 서버리스 chromium이 열어 `page.pdf()`. 스캔과 같은 브라우저 인프라 재사용.

## 측정 안정성 (렌더링 과도 상태 오탐)

자동 검사는 페이지를 연 특정 순간의 계산 스타일을 잰다. 페이드인 도중이면 반투명한 중간
색으로 명도 대비를 재서, 끝 상태에서는 기준을 충족하는 텍스트가 위반으로 잡힌다. 같은
페이지를 다시 재면 결과가 달라지는 비결정 위반도 생긴다. 엔진은 이를 렌더링 조건을 바꾸는
대신 측정 절차로 다룬다. 두 단계 모두 `runAxeOnPage` 안에 있어 웹·Action·MCP가 똑같이 거친다.

- **유한 애니메이션 종료 대기** (`core/src/scanner/settleAnimations.ts`): axe 1차 실행 전에
  모든 프레임에서 재생 중인 유한 애니메이션(`document.getAnimations()` 중 반복 횟수가 유한한
  것)이 끝나길 기다린다. 끝나며 다음 애니메이션을 띄우는 연쇄도 3단계까지 따라가고, 전체
  상한은 페이지당 1.5초다. 반복 횟수가 무한으로 지정된 애니메이션(로딩 스피너 등)은 끝나지
  않으므로 기다리지 않는다. JS 타이머로 넘기는 캐러셀은 지금 재생 중인 전환 하나만 기다리고,
  다음 전환은 막지 않는다. 대기가 실패해도 검사는 그대로 진행한다.
- **2-패스 안정성 필터** (`core/src/scanner/runAxe.ts`, `STABILITY_SETTLE_MS`): 1차에서 위반이
  나온 규칙만 500ms 뒤 다시 실행해, 두 번 모두 검출된 노드(규칙 + 선택자)만 위반으로
  확정한다. 2차에서 검출되지 않은 노드라도 두 경우는 1차 결과대로 유지한다. (1) 확정 패스가 같은
  요소를 다른 선택자 문자열로 보고한 경우 — 동적으로 다시 그려지는 페이지에서 axe는 같은 요소의
  선택자를 패스마다 다르게 만든다(부모에 활성 클래스가 붙거나 속성 순서가 바뀌는 등). 1차 위반
  요소를 페이지 안 WeakMap에 등록해 두고, 확정 패스 결과가 가리키는 요소와 직접 견준다. (2) 그때
  그 요소가 화면에 보이지 않는 경우(캐러셀 슬라이드 전환 등) — 다시 잴 수 없었던 것이다. 같은
  요소가 화면에 남은 채 정상이 된 과도 상태만 걸러진다. 한 규칙의 노드가 모두 빠지면 그 규칙만
  "확인 필요"(incomplete)로 남긴다. 위반이 없으면 재실행 비용도 없다. 이 두 예외가 없던 v1.3.2까지는
  23곳 측정 절차 평가에서 필터가 뺀 노드 대부분이 같은 요소를 다른 선택자로 다시 보고한 경우였다.
- **애니메이션 감속(`reducedMotion`)은 쓰지 않는다**: 감속을 끈 근거는 오탐 감소가 아니라
  측정 조건이다. Playwright의 `reducedMotion`은 `prefers-reduced-motion` 미디어 쿼리만 바꾸므로
  측정 대상이 대부분의 사용자가 보는 기본 화면이 아니라 감속 화면이 되고, 웹·Action·MCP가
  같은 조건으로 재야 판정이 일치한다. 국내 공개 사이트 54곳의 2×2 실험(감속 × 웹폰트, 조건당
  5회 반복)에서 감속은 명도 대비 보고를 뚜렷하게 줄이지도 늘리지도 않았다(조건별 회당 기대
  위반 수 차이 1% 미만). 차이는 캐러셀 같은 회전 콘텐츠가 있는 소수 사이트에 몰렸고, 그곳에서
  감속은 화면에 걸리는 슬라이드를 바꿨다. 실험 하네스와 익명 데이터셋은
  [IsaacEryn/contrast-flakiness](https://github.com/IsaacEryn/contrast-flakiness)에 있다.
- **남는 한계**: 끝나지 않는 애니메이션 위의 텍스트와 1.5초보다 긴 애니메이션은 여전히
  과도 상태로 잴 수 있다. 2-패스의 노드 키는 색이 아니라 규칙과 선택자라서, 두 패스가 모두
  과도 상태에 걸리면 그 노드는 위반으로 확정된다. 반복 측정(로드 사이)에서도 axe 선택자는 같은
  요소를 다르게 부를 수 있으므로, 회차·기준선 비교는 선택자 문자열보다 스타일(전경·배경·대비·글자
  크기·굵기) 묶음으로 하는 편이 안정적이다. JS 타이머로 스타일을 바꾸는
  애니메이션은 `getAnimations()`에 잡히지 않아 대기 대상이 아니고 2-패스 필터에만 의존한다.

## 보안 계층

| 계층 | 구현 |
|------|------|
| SSRF | `core/src/security/urlGuard.ts` — http/https만, DNS resolve 후 사설·루프백·링크로컬·CGNAT·메타데이터(169.254.169.254) 차단, redirect 매 hop 재검증. 스캔 브라우저는 `web/src/lib/scan/guardProxy.ts`로만 연결하고, 프록시가 연결하는 순간의 주소를 같은 기준으로 확인 |
| 크롤링 예절 | robots.txt 파싱·존중, 명시적 UA(a11ychk-bot), 페이지 수 제한 |
| 권한 | RLS(본인 데이터만) + `is_admin()` security definer + 컬럼 grant로 role 자기승격 차단 |
| 시크릿 | 전부 환경변수. service role·INTERNAL_API_SECRET은 서버 전용 (`server-only` import 강제) |
| XSS | 위반 HTML 스니펫은 React 텍스트 노드로만 출력(자동 이스케이프), 길이 제한 저장 |
| 응답 헤더 | X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy |
| CSP | `src/proxy.ts`가 붙인다(`lib/security/csp.ts`·`cspPolicy.mjs`). 요청마다 렌더하는 페이지는 요청별 nonce + `strict-dynamic` + 레이아웃 인라인 스크립트(테마·GTM) 해시. 빌드 때 만든 정적 공개 페이지는 nonce를 넣을 수 없어, 빌드 어댑터(`scripts/csp-adapter.mjs`, next.config의 adapterPath)가 `next build` 안에서 플랫폼 어댑터보다 먼저 HTML의 인라인 스크립트를 전부 해시해 `<meta http-equiv="Content-Security-Policy">`로 넣고, 헤더는 frame-ancestors 등 나머지 지시어와 바깥 한계만 맡는다(브라우저는 두 정책을 모두 통과한 스크립트만 실행). 정적 페이지는 ISR·`revalidatePath`를 쓰지 않는다 — 런타임에 다시 만든 HTML에는 해시가 없다 |
| 남용 방지 | 일/주/월 횟수 제한, 사용자당 동시 1건, 계정 차단, open redirect 검증(auth callback) |
| 봇 방지 | Cloudflare Turnstile — 가입·로그인은 Supabase Auth가, 비로그인 맛보기 검사는 자체 엔드포인트가 siteverify로 서버 검증(fail-closed, `lib/turnstile.ts`) |
| 관리자 다층 보안 | ① `ADMIN_PATH_SLUG` 경로 은닉(proxy rewrite, /admin 직접 접근은 일반 404) ② 필수 TOTP 2단계 인증(AAL2, `lib/adminGuard.ts`) ③ 동시 로그인 방지(MFA 완성 시 다른 기기 세션 철회) + 로그인 알림 메일 ④ 무활동 20분 타임아웃(HMAC 서명 쿠키, `lib/adminIdleCookie.ts`) ⑤ (선택) `is_admin()`에 AAL2 요구(0027) |
| 관리자 가드 위치 | RSC layout이 아닌 **각 admin page의 `requireAdmin`**이 검증 — Next.js는 layout·page를 병렬 렌더하므로 layout 가드만으로는 page의 데이터가 응답에 스트리밍될 수 있음 |

## 동시 부하 대응 (전역 동시성 상한 + DB 큐)

스캔은 헤드리스 chromium을 함수 인보케이션에서 직접 띄우는 무거운 작업이라, 서로 다른
사용자가 동시에 다수 시작하면 Fluid Compute가 인보케이션을 한 인스턴스에 패킹하면서
메모리·동시성 한계에서 무너질 수 있다(OOM → 좀비 running 적체 → 폴링 부하 증가의 연쇄).
이를 **버스트는 큐로 흡수하고 전역 동시 실행은 낮은 상한으로 제한**해 방어한다.

- **전역 상한**: `A11YCHK_MAX_CONCURRENT_SCANS`(기본 3, 무재배포 조절). 동시에 running인
  검사 수의 상한이며, 초과분은 `queued`로 대기한다.
- **원자적 claim**: `claim_scans(p_cap)` 함수(마이그레이션 0020)가 `pg_advisory_xact_lock`으로
  "running 카운트 → claim"을 직렬화하고 `FOR UPDATE SKIP LOCKED`로 경합을 피해, 여러 드레인이
  동시에 돌아도 **전역 running ≤ MAX**를 보장한다.
- **자기 지속 드레인 루프**: 각 검사 완료 후(`/api/internal/run-scan`의 finally)에 재드레인해
  슬롯이 비면 다음 queued를 자동 시작한다. 트리거는 ①검사 생성 ②검사 완료 ③좀비 회수
  (`reclaimStale`) ④대기 중인 검사의 진행 화면 ⑤일일 크론(백스톱) — 상시 워커 없이 기존 트래픽에 편승해
  큐가 빠진다. 드레인은 세기 전에 멈춘 실행을 먼저 치운다(`staleRunning`). 한 사람의 멈춘 검사가 전체의
  실행 수를 차지하기 때문이다.
- **메모리 격리**: claim된 검사는 내부 HTTP로 분리 인보케이션에 태워 스캔당 독립 메모리
  예산을 확보한다(패킹 OOM 완화). 베이스 URL 미상(로컬)이면 인프로세스로 폴백한다.
- **브라우저 실행 복구**: 함수 인스턴스와 `/tmp`는 요청 사이에 남아서, 풀어 둔 크로미엄이 깨지거나 공간이
  차면 그 인스턴스의 검사가 모두 실패한다. 실행에 실패하면 상태(남은 공간·프로세스·열린 파일)를
  `app_errors`에 `scan.launch`로 남기고, 크로미엄이 만든 것만 비운 뒤 한 번 더 띄운다
  (`lib/scan/browserLaunch.ts`). 같은 인스턴스의 실행은 하나씩 차례로 한다.
- **브라우저 하나에 한 페이지**: 서버리스 크로미엄은 `--single-process`로 떠서 모든 페이지가 프로세스 하나를
  나눠 쓴다. 두 페이지를 함께 열면 멈추거나 끊겨 보고서에서 페이지가 빠지므로, 페이지마다 새로 띄우고 닫는다
  (`scanPageInOwnBrowser`). 한 검사가 동시에 여는 수는 `A11YCHK_SCAN_CONCURRENCY`(기본 1, 최대 3)이고,
  올리면 브라우저 수도 같이 는다. CI의 `serverless chromium`이 같은 실행 파일로 이 경로를 지킨다.
- **우아한 저하(UX)**: queued 화면은 "앞에 N명 · 예상 ~M분"을 정직하게 표시하고, 폴링은
  대기가 길어질수록 간격을 늘린다(2.5s→×1.3, 상한 12s). 관리자 대시보드에 동시성 모니터
  (running/queued·최장 대기·상한) 노출.

### 확장 레버 (트래픽 급증 시)

| 지표 트리거 | 레버 |
|------|------|
| OOM율 상승·MAX 상향 필요 | Vercel 함수 메모리 상향(3GB 등) 선반영 후 `A11YCHK_MAX_CONCURRENT_SCANS` 상향 |
| 큐 깊이 상시 누적 | Pro 전환 → 잦은 크론 드레이너(분 단위)·동시성·모니터 강화 |
| 버스트가 함수 층을 압도 | 외부 큐(QStash 등)로 디스패치 이관, 브라우저는 Browserless로 오프로드 |
| 폴링 부하·실시간성 요구 | 폴링 → Supabase Realtime 구독 전환 |

## 비로그인 맛보기 검사 (성장 퍼널)

랜딩에서 로그인 없이 URL 1개(1페이지)를 즉석 검사한다. 본 스캔 파이프라인과 달리 **DB에
검사 기록을 남기지 않고**(어뷰즈 카운터·통계만), 내보내기·수동 검사가 없다. 방어 순서:
캐시(10분, 쿼터 미소비) → Turnstile 서버 검증 → **IP 한도(2/일) 먼저 → 전역 캡(100/일)**
(IP 스팸이 전역 예산을 소모하지 못하게) → robots.txt 존중 → SSRF 가드(검사용 프록시) →
45초 타임아웃. 위반 위치는 **규칙당 1개만 응답에 실어**(서버측 트리밍) 클라이언트 우회를
막는다. 카운터는 `teaser_usage`(원자 증가, 0011 패턴 미러), 통계는 `teaser_scans`
(호스트명·요약 수치만 — 경로·IP·개인정보 없음). 관리자 페이지에서 도메인별 수요·평균
준수율·볼륨을 본다. (`lib/teaser.ts`, `api/teaser-scan/route.ts`)

## 친구 초대 등급 시스템 (성장 루프)

유효 초대 5명 → 플러스1, 추가로 소유확인 도메인 + 보고서 공개 → 플러스2로 **자동 승급**해
검사 한도를 상향한다. 유효 한도는 필드별 `max(배정 요금제, 달성 등급)` + 초대 보너스로 계산
(`lib/entitlements.ts`의 `resolveEntitlement`). 부정 방지: 이메일 정규화 해시 전역 unique·일회용 도메인
차단·동일 IP는 suspect로 보류 후 관리자 승인·일2/총20 캡. 피초대자에게도 일 한도 +1을 즉시
부여하고 부정 기각 시 회수한다. (`lib/referral/`, `0024_referrals.sql`)

## 수동 판정 축 (WCAG 우선 + KWCAG 파생)

수동검사 가이드·체크리스트(웹 /guide·보고서 수동 섹션·확장)는 **WCAG 2.2 성공기준
축(A/AA)**으로 나열하고, 검사 방법 콘텐츠는 대응 KWCAG 항목(`KWCAG_ITEMS.howToTest`)에서
역매핑(`KWCAG_BY_WCAG`)으로 가져온다. 신규 판정은 `standard='wcag'`로 저장되어
수동·통합 준수율에 직접 반영된다.

- **판정 파생 규칙**(`combineOutcomes`): failed > cannotTell > (대응 항목 전원 판정 시)
  긍정. 부분적 긍정 판정만으로는 결합하지 않는다(1.3.1 ← 표의 구성·콘텐츠의 선형구조·레이블 제공 안전장치).
- **점수 폴백**: `computeScores`가 kwcag 판정을 SC로 파생 소비(wcag 직접 판정 우선) —
  구버전 확장·KWCAG 매트릭스 직접 판정도 점수에 반영된다. 서버 데이터 마이그레이션 없음.
  단 **파생된 통과·해당 없음은 자동 위반 SC를 덮지 못한다**(규칙의 KWCAG 매핑과 항목의 SC 매핑이 어긋나는
  쌍 — 예: label·button-name은 4.1.2 위반인데 4.1.2의 KWCAG 출처는 8.2.1뿐). 자동 위반을 뒤집는 건 그 SC의
  WCAG 직접 판정뿐. 2026-09 이전에 저장된 `summary.scores`는 재계산되지 않고, 판정을 다시 저장할 때 새 규칙으로
  갱신된다(그 순간 점수가 내려갈 수 있다).
- **KWCAG 매트릭스**(인증 실무)는 유지: 직접 kwcag 판정이 최우선이고, 없으면 WCAG
  판정에서 파생 표시("WCAG 판정 파생" 배지). 항목별 페이지 준수율(kwcagPageRate)은 불변.
- KWCAG 고유 항목(콘텐츠 간의 구분·고정된 참조 위치 정보 — WCAG 대응 없음)은 "KWCAG 추가 항목"으로 유지되며
  `standard='kwcag'`로 저장된다(WCAG 점수에 미반영 — 올바른 동작).
- **KWCAG 항목 키**는 슬러그다. 번호는 표시 속성으로, KS X OT0003:2022 번호(`ksNo`)와 인증 심사
  일련번호(`serial`) 두 가지가 있다. 2026-10 이전에 저장된 값의 숫자는 옛 a11ychk 번호로만 해석한다
  (`kwcagFromStored`, `catalog/kwcagLegacy.ts`). DB 정리는 `supabase/migrations/0039_kwcag_review_slugs.sql`.

## 알려진 한계 (의도된 트레이드오프)

- Vercel 함수 시간 제한 내 배치 스캔 → 표본 페이지 상한 30(MAX_PAGES_PER_SCAN, 등급별 5~30).
  초과 수요 시 별도 워커로 이전
  (core가 Page 주입형이라 이전 비용 낮음).
- 스캔 진행 표시는 폴링(대기 길이에 따라 2.5~12s 백오프). 트래픽 증가 시 Supabase Realtime으로 교체 가능.
- axe `incomplete` 결과는 "확인 필요"로만 표시 — 오탐을 위반으로 단정하지 않는다.
