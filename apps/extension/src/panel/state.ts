// 패널 공유 상태·공용 헬퍼 — 모듈 간 순환 참조 없이 함께 쓰는 것들만 모은다
import { aggregateScan, normalizeAxeResults, siteLevelOptions, type Finding, type PageSignature } from "@a11ychk/core/catalog";
import type { IncompleteDecision } from "../incomplete";

// 빌드 시 esbuild define으로 치환됨
declare const process: { env: { A11YCHK_SITE_ORIGIN: string; A11YCHK_AXE_VERSION: string } };
export const SITE_ORIGIN = process.env.A11YCHK_SITE_ORIGIN;
export const AXE_VERSION = process.env.A11YCHK_AXE_VERSION;

export interface StoredSession {
  accessToken: string;
  expiresAt: number;
  email?: string;
  /** 확장 전용 세션의 갱신 토큰 — 0.5.0부터. 없으면(구 방식 연결) 만료 시 재연결 필요 */
  refreshToken?: string;
}

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** 프라미스에 타임아웃을 건다. 초과하면 message로 reject. */
export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

export async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

export type PageResult = ReturnType<typeof normalizeAxeResults>;

/**
 * 확장 화면·AI 수정 요청이 쓰는 단일 페이지 집계. 웹 맛보기 검사와 같은 식
 * (aggregateScan + siteLevelOptions)이라 같은 페이지면 자동 준수율이 같다.
 * 시그니처를 못 받았으면(수집 실패·이전 버전 캐시) 1.2.x '해당 없음'을 판단하지 않는다.
 */
export function summarizePage(page: PageResult, signature: PageSignature | null) {
  return aggregateScan([page], AXE_VERSION, siteLevelOptions(signature ? [signature] : [], 1));
}

/** 검사 결과 공유 상태 — ESM에서 모듈 간 let 재할당은 반영되지 않으므로 객체 필드로 관리 */
export const state = {
  lastPage: null as PageResult | null,
  /** lastPage와 같은 검사에서 상위 문서로부터 수집한 시그니처 — 미디어 유무로 1.2.x '해당 없음'을 정한다 */
  lastSignature: null as PageSignature | null,
  currentTabId: null as number | null,
  currentUrl: "",
  scanningTabId: null as number | null,
  scanningUrl: "",
  /** 확인 필요(incomplete) 항목 — 노드 포함 파생 데이터 (axe 규칙만; 커스텀은 id뿐) */
  lastIncomplete: [] as Finding[],
  /** 확인 필요 항목에 대한 심사 결정 (캐시에 함께 보존) */
  incompleteDecisions: {} as Record<string, IncompleteDecision>,
  /** 검사 실행 시각 (캐시 복원 안내용) */
  lastScannedAt: 0,
};
