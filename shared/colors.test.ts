import { describe, expect, it } from "vitest";
import { CATEGORY_COLOR_KEYS, CUSTOM_COLOR_KEYS, customHexFor, defaultVividHex, normalizeHex, STATUS_COLOR_KEYS } from "./colors";

describe("custom hex colors", () => {
  it("normalizes #RGB, RGB, #RRGGBB, and RRGGBB to uppercase #RRGGBB", () => {
    expect(normalizeHex("#abc")).toBe("#AABBCC");
    expect(normalizeHex("0f8")).toBe("#00FF88");
    expect(normalizeHex(" #a78bfa ")).toBe("#A78BFA");
    expect(normalizeHex("60a5fa")).toBe("#60A5FA");
    expect(normalizeHex("")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
  });

  it("provides Vivid light and dark defaults for every status, runningAnimation, and category key", () => {
    expect(STATUS_COLOR_KEYS).toContain("runningAnimation");
    expect(CATEGORY_COLOR_KEYS).toHaveLength(16);
    expect(CUSTOM_COLOR_KEYS).toHaveLength(22);
    for (const key of CUSTOM_COLOR_KEYS) {
      expect(defaultVividHex(key, false)).toMatch(/^#[0-9A-F]{6}$/);
      expect(defaultVividHex(key, true)).toMatch(/^#[0-9A-F]{6}$/);
    }
    expect(defaultVividHex("runningAnimation", true)).toBe("#60A5FA");
    expect(defaultVividHex("think", true)).toBe("#A78BFA");
  });

  it("reads normalized overrides from customColors and ignores missing/invalid entries", () => {
    expect(customHexFor({ runningAnimation: "#ff00aa" }, "runningAnimation")).toBe("#FF00AA");
    expect(customHexFor({}, "runningAnimation")).toBeNull();
    expect(customHexFor({ think: "invalid" }, "think")).toBeNull();
  });
});
