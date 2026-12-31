/**
 * 클라이언트 안전 엔트리 (@a11ychk/core/catalog).
 * 순수 데이터·순수 함수만 — Node 내장 모듈을 import하지 않으므로
 * 브라우저 번들·크롬 확장에서 그대로 사용할 수 있다.
 */
export * from "./types";
export * from "./catalog/rules";
export * from "./catalog/kwcag";
export * from "./catalog/kwcagSlug";
export * from "./catalog/kwcagLegacy";
export * from "./catalog/kwcagStored";
export * from "./catalog/wcag";
export * from "./catalog/stats";
export * from "./catalog/diagnostics";
export * from "./catalog/sampleMethod";
export * from "./catalog/baseline";
export * from "./manual/manualChecks";
export * from "./report/aggregate";
export * from "./report/aiFix";
export * from "./report/kwcagPageRate";
export * from "./report/siteChecks";
export * from "./crawler/urlTemplate";
export * from "./util/locale";
export * from "./scanner/normalize";
export * from "./scanner/pageChecks";
export * from "./scanner/collectSignals";
export * from "./scanner/collectSignature";
export * from "./scanner/browserLocale";
export * from "./scanner/axeKoLocale";
export * from "./scanner/hangulLabel";
