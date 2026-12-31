// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderResult } from "../src/panel/render";
import { scan } from "../src/panel/scan";
import { ANON_WEEKLY_LIMIT, getAnonUsage, getSession } from "../src/panel/session";
import { state } from "../src/panel/state";
import { setCachedScan } from "../src/scan-cache";

vi.mock("../src/panel/render", () => ({ renderResult: vi.fn() }));
vi.mock("../src/panel/session", () => ({
  ANON_WEEKLY_LIMIT: 3,
  bumpAnonUsage: vi.fn().mockResolvedValue(1),
  clearSession: vi.fn(),
  getAnonUsage: vi.fn(),
  getSession: vi.fn(),
  renderAccount: vi.fn(),
  setUsageNote: vi.fn(),
}));
vi.mock("../src/scan-cache", () => ({ setCachedScan: vi.fn() }));
vi.mock("../src/i18n", () => ({ msg: (key: string) => key, isEnglish: () => true }));
vi.mock("../src/ui", () => ({ announce: vi.fn() }));

const url = "https://example.com/";
const executeScript = vi.fn();
const scanButton = () => document.querySelector<HTMLButtonElement>("#scan")!;
const scanStatus = () => document.querySelector<HTMLElement>("#scanStatus")!;

beforeEach(() => {
  vi.resetAllMocks();
  document.body.innerHTML = '<button id="scan">scanBtn</button><p id="scanStatus" hidden></p><p id="target"></p>';
  Object.assign(state, {
    currentTabId: 4, currentUrl: url, scanningTabId: null, scanningUrl: "",
    lastPage: null, lastSignature: null, lastIncomplete: [], incompleteDecisions: {}, lastScannedAt: 0,
  });
  vi.stubGlobal("chrome", {
    tabs: { query: vi.fn().mockResolvedValue([{ id: 4, url }]) },
    storage: { session: { get: vi.fn().mockResolvedValue({}) } },
    scripting: { executeScript },
  });
});

afterEach(() => vi.unstubAllGlobals());

it("locks before checking usage and restores the button after a quota rejection", async () => {
  vi.mocked(getSession).mockImplementation(async () => {
    expect(scanButton().disabled).toBe(true);
    expect(scanButton().textContent).toBe("scanning");
    expect(scanStatus().hidden).toBe(false);
    return null;
  });
  vi.mocked(getAnonUsage).mockResolvedValue(ANON_WEEKLY_LIMIT);

  await Promise.all([scan(), scan()]);

  expect(getSession).toHaveBeenCalledTimes(1);
  expect(getAnonUsage).toHaveBeenCalledTimes(1);
  expect(executeScript).not.toHaveBeenCalled();
  expect(state.scanningTabId).toBeNull();
  expect(scanButton().disabled).toBe(false);
  expect(scanButton().textContent).toBe("scanBtn");
  expect(scanStatus().hidden).toBe(true);
});

it.each([
  { tabId: 5, nextUrl: "" },
  { tabId: 4, nextUrl: "https://example.com/next" },
])("caches a finished scan without changing the current page $nextUrl", async ({ tabId, nextUrl }) => {
  vi.mocked(getSession).mockResolvedValue(null);
  vi.mocked(getAnonUsage).mockResolvedValue(0);
  // axe 주입 → 한글 레이블 보정 → axe 실행
  executeScript.mockResolvedValue([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockImplementationOnce(async () => {
      state.currentTabId = tabId;
      state.currentUrl = nextUrl;
      scanButton().textContent = "new page";
      scanButton().disabled = !nextUrl;
      scanStatus().hidden = true;
      return [{ result: { violations: [], passes: [], incomplete: [] } }];
    });

  await scan();

  expect(setCachedScan).toHaveBeenCalledExactlyOnceWith(url, expect.objectContaining({
    page: expect.objectContaining({ url }),
  }));
  expect(renderResult).not.toHaveBeenCalled();
  expect(state.lastPage).toBeNull();
  expect(state.lastScannedAt).toBe(0);
  expect(state.scanningTabId).toBeNull();
  expect(scanButton().textContent).toBe("new page");
  expect(scanButton().disabled).toBe(!nextUrl);
  expect(scanStatus().hidden).toBe(true);
});
