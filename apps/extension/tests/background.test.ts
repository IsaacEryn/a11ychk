import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAST_CLICK_KEY, TAB_ACTIVATED_MSG } from "../src/tab-activation";

function mockEvent<Args extends unknown[]>() {
  return { addListener: vi.fn<(listener: (...args: Args) => unknown) => void>() };
}

function mockChrome() {
  return {
    runtime: {
      onInstalled: mockEvent<[]>(),
      sendMessage: vi.fn().mockResolvedValue(undefined),
    },
    sidePanel: {
      setPanelBehavior: vi.fn().mockResolvedValue(undefined),
      open: vi.fn().mockResolvedValue(undefined),
    },
    action: {
      onClicked: mockEvent<[Pick<chrome.tabs.Tab, "id" | "url" | "windowId">]>(),
    },
    storage: {
      session: {
        set: vi.fn().mockResolvedValue(undefined),
        get: vi.fn().mockResolvedValue({}),
        remove: vi.fn().mockResolvedValue(undefined),
      },
    },
    tabs: {
      onUpdated: mockEvent<[number, chrome.tabs.TabChangeInfo]>(),
      onRemoved: mockEvent<[number]>(),
    },
  };
}

describe("background", () => {
  let api: ReturnType<typeof mockChrome>;

  beforeEach(async () => {
    vi.resetModules();
    api = mockChrome();
    vi.stubGlobal("chrome", api);
    await import("../src/background");
  });

  afterEach(() => vi.unstubAllGlobals());

  it("disables automatic opening on startup and installation", () => {
    expect(api.sidePanel.setPanelBehavior).toHaveBeenCalledExactlyOnceWith({ openPanelOnActionClick: false });
    api.runtime.onInstalled.addListener.mock.calls[0]![0]();
    expect(api.sidePanel.setPanelBehavior).toHaveBeenCalledTimes(2);
    expect(api.sidePanel.setPanelBehavior).toHaveBeenLastCalledWith({ openPanelOnActionClick: false });
  });

  it.each([
    { url: "https://example.com", restricted: false },
    { url: undefined, restricted: true },
  ])("opens synchronously and reports restricted=$restricted", async ({ url, restricted }) => {
    api.sidePanel.open.mockReturnValue(new Promise(() => {}));
    const clicked = api.action.onClicked.addListener.mock.calls[0]![0];
    const finished = clicked({ id: 4, windowId: 9, url });
    expect(api.sidePanel.open).toHaveBeenCalledExactlyOnceWith({ windowId: 9 });
    expect(api.sidePanel.open).toHaveBeenCalledBefore(api.storage.session.set);
    expect(api.storage.session.set).toHaveBeenCalledExactlyOnceWith({
      [LAST_CLICK_KEY]: { tabId: 4, restricted, at: expect.any(Number) },
    });
    expect(api.runtime.sendMessage).not.toHaveBeenCalled();
    await finished;
    expect(api.runtime.sendMessage).toHaveBeenCalledExactlyOnceWith({
      type: TAB_ACTIVATED_MSG, tabId: 4, restricted,
    });
  });

  it.each(["loading", "removed"] as const)("clears only the matching tab on %s", async (event) => {
    const updated = api.tabs.onUpdated.addListener.mock.calls[0]![0];
    const removed = api.tabs.onRemoved.addListener.mock.calls[0]![0];
    const trigger = (id: number) => event === "loading" ? updated(id, { status: "loading" }) : removed(id);
    api.storage.session.get.mockResolvedValue({
      [LAST_CLICK_KEY]: { tabId: 4, restricted: true, at: 123 },
    });

    updated(4, { status: "complete" });
    expect(api.storage.session.get).not.toHaveBeenCalled();
    trigger(5);
    await Promise.resolve();
    expect(api.storage.session.remove).not.toHaveBeenCalled();

    trigger(4);
    await vi.waitFor(() => {
      expect(api.storage.session.remove).toHaveBeenCalledExactlyOnceWith(LAST_CLICK_KEY);
    });
  });
});
