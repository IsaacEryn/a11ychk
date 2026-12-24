import { LAST_CLICK_KEY, TAB_ACTIVATED_MSG, readLastActionClick, type LastActionClick } from "./tab-activation";

/**
 * 서비스 워커 — 확장 아이콘 클릭 시 사이드 패널을 연다.
 * 사이드 패널은 페이지를 클릭해도 닫히지 않아, 페이지 위 시각 도구 토글과
 * 전문가 판정 워크플로에 필수적이다 (팝업의 근본 한계 해소).
 */
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
});

// 이전 버전의 자동 열기 설정을 덮어써야 클릭 이벤트에서 activeTab 권한을 받는다.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);

chrome.action.onClicked.addListener(async (tab) => {
  // 클릭 제스처가 유효할 때 패널을 연다.
  if (tab.windowId != null) void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  if (tab.id == null) return;

  const click: LastActionClick = { tabId: tab.id, restricted: !tab.url, at: Date.now() };
  await chrome.storage.session.set({ [LAST_CLICK_KEY]: click }).catch(() => undefined);
  await chrome.runtime.sendMessage({
    type: TAB_ACTIVATED_MSG,
    tabId: click.tabId,
    restricted: click.restricted,
  }).catch(() => undefined);
});

async function clearLastClickForTab(tabId: number) {
  const lastClick = await readLastActionClick();
  if (lastClick?.tabId === tabId) {
    await chrome.storage.session.remove(LAST_CLICK_KEY).catch(() => undefined);
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading") void clearLastClickForTab(tabId);
});
chrome.tabs.onRemoved.addListener((tabId) => void clearLastClickForTab(tabId));
