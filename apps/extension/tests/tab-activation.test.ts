import { describe, expect, it } from "vitest";
import { TAB_TARGET_MESSAGE_KEYS, classifyTabTarget } from "../src/tab-activation";

it("maps inactive tab statuses to their corresponding UI messages", () => {
  expect(TAB_TARGET_MESSAGE_KEYS).toEqual({
    "needs-activation": "errNeedActivation",
    internal: "errInternalPage",
    "no-tab": "errNoTab",
  });
});

describe("classifyTabTarget", () => {
  const restrictedClick = { tabId: 4, restricted: true, at: 123 };

  it.each(["http://example.com", "https://example.com"])("classifies %s as scannable", (url) => {
    expect(classifyTabTarget({ id: 4, url }, restrictedClick)).toEqual({ kind: "scannable", url });
  });

  it("classifies a visible internal URL as internal", () => {
    const url = "chrome://settings/";
    expect(classifyTabTarget({ id: 4, url }, null)).toEqual({ kind: "internal", url });
  });

  it("requires activation without a URL or a restricted click", () => {
    expect(classifyTabTarget({ id: 4, url: "" }, undefined)).toEqual({ kind: "needs-activation" });
    expect(classifyTabTarget({ id: 4 }, { ...restrictedClick, restricted: false })).toEqual({
      kind: "needs-activation",
    });
  });

  it("classifies a tab with a matching restricted click as internal", () => {
    expect(classifyTabTarget({ id: 4 }, restrictedClick)).toEqual({ kind: "internal", url: "" });
  });

  it("ignores a restricted click for another tab", () => {
    expect(classifyTabTarget({ id: 5 }, restrictedClick)).toEqual({ kind: "needs-activation" });
  });

  it("classifies an absent tab or tab ID as no-tab", () => {
    expect(classifyTabTarget(undefined, null)).toEqual({ kind: "no-tab" });
    expect(classifyTabTarget({ url: "https://example.com" }, null)).toEqual({ kind: "no-tab" });
  });
});
