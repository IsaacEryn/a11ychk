// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { applySimulationInPage } from "../src/injected";

describe("applySimulationInPage", () => {
  beforeEach(() => {
    document.getElementById("a11ychk-sim-style")?.remove();
    document.getElementById("a11ychk-sim-svg")?.remove();
  });

  it.each([
    ["blur", "blur(2.5px)"],
    ["grayscale", "grayscale(1)"],
    ["protanopia", "url(#a11ychk-cb)"],
  ])("applies and clears %s", (mode, filter) => {
    expect(applySimulationInPage(mode)).toBe(true);
    expect(document.getElementById("a11ychk-sim-style")?.textContent).toContain(filter);
    if (mode === "protanopia") expect(document.getElementById("a11ychk-sim-svg")).not.toBeNull();

    expect(applySimulationInPage("none")).toBe(true);
    expect(document.getElementById("a11ychk-sim-style")).toBeNull();
    expect(document.getElementById("a11ychk-sim-svg")).toBeNull();
  });

  it.each(["unknown", "toString"])("preserves the applied simulation for %s", (mode) => {
    expect(applySimulationInPage("protanopia")).toBe(true);
    const style = document.getElementById("a11ychk-sim-style");
    const svg = document.getElementById("a11ychk-sim-svg");
    expect(style).not.toBeNull();
    expect(svg).not.toBeNull();

    expect(applySimulationInPage(mode)).toBeUndefined();
    expect(document.getElementById("a11ychk-sim-style")).toBe(style);
    expect(document.getElementById("a11ychk-sim-svg")).toBe(svg);
  });
});
