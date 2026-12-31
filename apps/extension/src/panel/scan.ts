// 검사 실행(axe + 커스텀 검사) + 결과 세션 캐시 갱신
import {
  AXE_RUN_TAGS,
  MEDIA_EMBED_HOSTS,
  THIRD_PARTY_AD_EXCLUDE,
  automatedComplianceRate,
  collectPageSignature,
  completeAxeKoLocale,
  customFindingsFromSignals,
  mergePageSignals,
  normalizeAxeResults,
  patchHangulLabelInName,
  type AxeRunResults,
  type PageCheckSignals,
  type PageSignature,
} from "@a11ychk/core/catalog";
import { setCachedScan } from "../scan-cache";
import { deriveIncompleteFindings } from "../incomplete";
import { collectPageSignals, configureAxeLocaleInPage, runAxeInPage } from "../injected";
import { announce } from "../ui";
import { isEnglish, msg } from "../i18n";
import { TAB_TARGET_MESSAGE_KEYS, classifyTabTarget, readLastActionClick } from "../tab-activation";
import * as log from "../log";
// axe 공식 한국어 로케일 — UI가 한국어일 때 진단 메시지를 한국어로
import axeKoLocale from "axe-core/locales/ko.json";
import { $, SITE_ORIGIN, getActiveTab, state, summarizePage, withTimeout } from "./state";
import { ANON_WEEKLY_LIMIT, bumpAnonUsage, clearSession, getAnonUsage, getSession, renderAccount, setUsageNote } from "./session";
import { renderResult } from "./render";

/** axe 실행 최대 대기 시간 — 초과 시 친화적 오류로 전환(무한 대기 방지) */
const AXE_TIMEOUT_MS = 30_000;

/** MAIN world에서 axe 실행 — 단순 표현식이라 번들러 헬퍼 오염 위험 없음 */
export async function scan() {
  if (state.scanningTabId !== null) return;
  const { currentTabId, currentUrl } = state;
  const [tab, lastClick] = await Promise.all([getActiveTab(), readLastActionClick()]);
  if (state.scanningTabId !== null || state.currentTabId !== currentTabId || state.currentUrl !== currentUrl) return;

  const status = classifyTabTarget(tab, lastClick);
  if (tab?.id == null || status.kind !== "scannable") {
    const target = $("target");
    target.textContent = "";
    const err = document.createElement("span");
    err.className = "err";
    err.textContent = msg(status.kind === "needs-activation" ? TAB_TARGET_MESSAGE_KEYS[status.kind] : "errUnscannable");
    target.appendChild(err);
    announce(err.textContent);
    return;
  }
  const { url } = status;
  const tabId = tab.id;
  const isCurrentTarget = () => state.currentTabId === tabId && state.currentUrl === url;
  if (!isCurrentTarget()) return;

  const scanBtn = $<HTMLButtonElement>("scan");
  state.scanningTabId = tabId;
  state.scanningUrl = url;
  scanBtn.disabled = true;
  scanBtn.textContent = msg("scanning");
  $("scanStatus").hidden = false;

  try {
    // ── 사용량 확인: 로그인 = 서버 확장 한도(웹 검사와 분리) / 비로그인 = 로컬 주 3회·가입 유도 ──
    const session = await getSession();
    if (session) {
      try {
        const res = await fetch(`${SITE_ORIGIN}/api/extension/usage`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.accessToken}` },
        });
        const data = (await res.json()) as { ok?: boolean; used?: number; limit?: number; error?: string };
        if (res.status === 401) {
          // 서버가 세션을 거절했다(로그아웃·토큰 철회). 저장된 세션을 지워 헤더 배지와
          // 실제 동작이 어긋나지 않게 하고, 이번 검사는 비로그인 경로로 이어 간다.
          await clearSession();
          await renderAccount();
          setUsageNote({ text: msg("sessionExpired"), cta: true, err: true });
        }
        if (res.status === 429) {
          setUsageNote({ text: data.error ?? msg("usageLimitReached"), err: true });
          return;
        }
        if (res.ok && data.used != null && data.limit != null) {
          setUsageNote({ text: msg("usageStatus", [data.used, data.limit]) });
        }
      } catch {
        // 네트워크 오류 — 검사는 로컬 실행이므로 차단하지 않음
      }
    } else {
      const used = await getAnonUsage();
      if (used >= ANON_WEEKLY_LIMIT) {
        setUsageNote({
          text: msg("anonLimitReached", [ANON_WEEKLY_LIMIT]),
          cta: true,
          err: true,
        });
        return;
      }
    }

    // 1) axe 라이브러리 주입 (MAIN world) — allFrames로 접근 가능한 하위 프레임에도 주입해
    //    axe가 프레임 경계를 넘어 검사하도록 한다(권한 있는 프레임 한정). 상위 프레임만 실행.
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      world: "MAIN",
      files: ["vendor/axe.js"],
    });
    if (!isEnglish()) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        world: "MAIN",
        args: [completeAxeKoLocale(axeKoLocale)],
        func: configureAxeLocaleInPage,
      });
    }
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      world: "MAIN",
      func: patchHangulLabelInName,
    });
    // 2) axe 실행 — 무거운 페이지에서 무한 대기하지 않도록 타임아웃(멈춘 듯한 UX 방지)
    const results = await withTimeout(
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        args: [AXE_RUN_TAGS, THIRD_PARTY_AD_EXCLUDE],
        func: runAxeInPage,
      }),
      AXE_TIMEOUT_MS,
      msg("errScanTimeout"),
    );
    const raw = results[0]?.result as AxeRunResults | undefined;
    if (!raw) throw new Error(msg("errFetchResults"));
    const page = normalizeAxeResults(url, raw);
    // 확인 필요 항목 — 노드 포함 파생 (심사 흐름용), 새 검사이므로 이전 결정 초기화
    const incomplete = deriveIncompleteFindings(url, raw);
    const scannedAt = Date.now();

    // 3) 자체 커스텀 검사 (서버 스캐너와 동일 규칙 — 리플로우 제외).
    //    axe와 마찬가지로 allFrames로 하위 프레임까지 수집해 사각지대를 없앤다 —
    //    상위 프레임(frameId 0)을 기준으로 하위 프레임 신호를 병합(mergePageSignals).
    try {
      const signalResults = await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: collectPageSignals,
      });
      const top = signalResults.find((r) => r.frameId === 0)?.result as PageCheckSignals | undefined;
      const subs = signalResults
        .filter((r) => r.frameId !== 0 && r.result)
        .map((r) => r.result as PageCheckSignals);
      if (top) {
        const custom = customFindingsFromSignals(mergePageSignals(top, subs));
        page.violations.push(...custom.violations);
        page.passes.push(...custom.passes);
        page.incomplete.push(...custom.incomplete);
      }
    } catch (e) {
      // 커스텀 검사 실패 — axe 결과만으로 진행(진단용 흔적만 남김)
      log.warn("custom checks failed; proceeding with axe results only", e);
    }

    // 4) 페이지 시그니처 — 웹·티저처럼 상위 문서에서만 수집한다. 동영상 임베드도 하위 프레임 안을 보지 않고
    //    상위 문서의 iframe 속성(호스트·allow)으로 판정해 웹과 같은 답을 낸다(MEDIA_EMBED_HOSTS 주석 참고).
    //    미디어가 없으면 1.2.1~1.2.5를 '해당 없음'으로 세는 근거라, 수집에 실패하면 판단을 보류(null)한다.
    let signature: PageSignature | null = null;
    try {
      const [sigResult] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: collectPageSignature,
        args: [MEDIA_EMBED_HOSTS],
      });
      const collected = sigResult?.result as Omit<PageSignature, "url"> | undefined;
      if (collected) signature = { url, ...collected };
    } catch (e) {
      log.warn("page signature failed; media not-applicable criteria withheld", e);
    }

    void setCachedScan(page.url, { page, signature, incomplete, decisions: {}, scannedAt });
    if (isCurrentTarget()) {
      state.lastPage = page;
      state.lastSignature = signature;
      state.lastIncomplete = incomplete;
      state.incompleteDecisions = {};
      state.lastScannedAt = scannedAt;
      const summary = summarizePage(page, signature);
      renderResult(page, summary, url);
      // 완료 요약은 단일 라이브 리전으로 1회 고지 (결과 섹션 전체 낭독 방지)
      announce(msg("srScanDone", [automatedComplianceRate(summary), page.violations.length]));
    }

    // 비로그인: 로컬 사용량 증가 + 가입 유도
    if (!session) {
      const used = await bumpAnonUsage();
      setUsageNote({
        text: msg("anonUsage", [used, ANON_WEEKLY_LIMIT]),
        cta: true,
      });
    }
  } catch (e) {
    if (!isCurrentTarget()) return;
    // 에러 메시지는 페이지 컨텍스트에서 올 수 있으므로 textContent로만 렌더 (XSS 방지)
    const target = $("target");
    target.textContent = "";
    const err = document.createElement("span");
    err.className = "err";
    // host_permissions를 activeTab 위주로 좁혔으므로, 아이콘으로 열지 않은 탭은
    // 접근 권한이 없어 주입이 실패한다 → 아이콘 재클릭 안내로 전환.
    const em = (e as Error).message || "";
    const needsActivation = /access|permission|cannot be scripted|host permission/i.test(em);
    err.textContent = needsActivation ? msg(TAB_TARGET_MESSAGE_KEYS["needs-activation"]) : msg("errScanFailed", [em]);
    target.appendChild(err);
    announce(err.textContent);
  } finally {
    state.scanningTabId = null;
    state.scanningUrl = "";
    if (isCurrentTarget()) {
      $("scanStatus").hidden = true;
      scanBtn.disabled = false;
      scanBtn.textContent = msg(state.lastPage ? "rescan" : "scanBtn");
    }
  }
}

/** 현재 결과 상태를 세션 캐시에 저장 (패널 재열기·탭 전환 대비) */
export function updateScanCache() {
  if (!state.lastPage) return;
  void setCachedScan(state.lastPage.url, {
    page: state.lastPage,
    signature: state.lastSignature,
    incomplete: state.lastIncomplete,
    decisions: state.incompleteDecisions,
    scannedAt: state.lastScannedAt,
  });
}
