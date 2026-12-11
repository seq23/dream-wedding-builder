// no-petty-tests: a size or count of our own text warns, never fails (tests/soft-limit.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import { softMax, softMin } from "../soft-limit";

describe("soft limits warn within 10% and past the limit, never fail", () => {
  afterEach(() => vi.restoreAllMocks());
  it("softMax is quiet under 90%, warns from 90% and past, never throws", () => {
    const seen = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(softMax(89, 100, "t")).toBe(false);
    expect(seen).not.toHaveBeenCalled();
    expect(softMax(90, 100, "t")).toBe(true);
    expect(softMax(100, 100, "t")).toBe(true);
    expect(() => softMax(10_000, 100, "t")).not.toThrow();
    expect(softMax(10_000, 100, "t")).toBe(true);
    expect(seen.mock.calls.every(([m]) => /^SOFT LIMIT t:/.test(String(m)))).toBe(true);
  });
  it("softMin is quiet above 110%, warns from 110% and below, never throws", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(softMin(111, 100, "t")).toBe(false);
    expect(softMin(110, 100, "t")).toBe(true);
    expect(softMin(0, 100, "t")).toBe(true);
    expect(() => softMin(-1, 100, "t")).not.toThrow();
  });
  it("an unmeasured value warns, never passes quietly", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(softMax(Number.NaN, 100, "t")).toBe(true);
    expect(softMin(undefined, 100, "t")).toBe(true);
  });
});
