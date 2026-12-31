export const TAB_ACTIVATED_MSG = "a11ychk:tab-activated";
export const LAST_CLICK_KEY = "a11ychk_last_click";

export type LastActionClick = { tabId: number; restricted: boolean; at: number };
export type TabTargetStatus =
  | { kind: "scannable"; url: string }
  | { kind: "internal"; url: string }
  | { kind: "needs-activation" }
  | { kind: "no-tab" };

export const TAB_TARGET_MESSAGE_KEYS = {
  "needs-activation": "errNeedActivation",
  internal: "errInternalPage",
  "no-tab": "errNoTab",
} as const satisfies Record<Exclude<TabTargetStatus["kind"], "scannable">, string>;

export function classifyTabTarget(
  tab: { id?: number; url?: string } | undefined,
  lastClick: LastActionClick | null | undefined,
): TabTargetStatus {
  if (!tab || tab.id == null) return { kind: "no-tab" };
  if (tab.url && /^https?:/.test(tab.url)) return { kind: "scannable", url: tab.url };
  if (tab.url) return { kind: "internal", url: tab.url };
  if (lastClick?.tabId === tab.id && lastClick.restricted) return { kind: "internal", url: "" };
  return { kind: "needs-activation" };
}

export async function readLastActionClick(): Promise<LastActionClick | undefined> {
  try {
    const stored = await chrome.storage.session.get(LAST_CLICK_KEY);
    return stored[LAST_CLICK_KEY] as LastActionClick | undefined;
  } catch {
    return undefined;
  }
}
