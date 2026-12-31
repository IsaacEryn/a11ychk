/**
 * 서버 액션 배럴 — 기존 892줄 단일 파일을 역할별 모듈로 분할하고 임포트 경로는 유지한다.
 * (도메인/보고서/프로필·문의/관리자 — 각 파일이 "use server", 여기서는 재수출만)
 */
export { signOut, updateNickname, updatePreferredStandard, createInquiry, deleteAccount } from "./actions/profile";
export type { NicknameState } from "./actions/profile";

export {
  addDomain,
  deleteDomain,
  toggleAutoScan,
  toggleNotify,
  setScanFrequency,
  setDisabledRules,
  setExcludedPaths,
  setPublicReport,
  verifyDomain,
  setupCloudflareDns,
} from "./actions/domains";
export type { VerifyDomainState, CloudflareState } from "./actions/domains";

export { listPresets, savePreset, deletePreset } from "./actions/presets";
export type { ScanPreset, PresetOptions } from "./actions/presets";

export { submitReferralAppeal } from "./actions/referral";
export { issueExtensionToken } from "./actions/extension";
export { issueIntegrationKey, revokeIntegrationKey } from "./actions/integrationKeys";
export type { IssueKeyState, RevokeKeyState } from "./actions/integrationKeys";
export { saveReview, saveReportMeta, savePublicView, toggleShareLink } from "./actions/reports";
export type { ShareState, ReviewSaveState } from "./actions/reports";

export {
  refreshRepoStats,
  toggleBlockUser,
  resetQuota,
  setUserLimits,
  replyInquiry,
  approveReferral,
  rejectReferral,
  clearEarnedPlan,
  sendUserEmail,
  adminRetryScan,
  publishAnnouncement,
  clearAnnouncementBanner,
} from "./actions/admin";
export type { ResetQuotaState } from "./actions/admin";

export type { SaveState } from "./actions/shared";

export { createContract, updateContract, setContractEnd, endContract } from "./actions/adminBilling";
export { createPrice, deactivatePrice } from "./actions/adminBillingPrices";
export {
  runBillingCycleNow,
  runMorReconcileNow,
  syncMorSubscriptionNow,
  pullDueDate,
  resolveOverdueSubscription,
  syncTossRefundsNow,
} from "./actions/adminBillingTools";
export type { CycleState, MorSyncState, OverdueState, PullState, TossRefundState } from "./actions/adminBillingTools";
