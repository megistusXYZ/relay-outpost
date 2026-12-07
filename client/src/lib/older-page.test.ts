import { describe, it, expect } from "vitest";
import { isNewOlderEvent } from "./older-page";

describe("isNewOlderEvent: does a post on an older page count as progress?", () => {
  it("a post not held and not seen before counts", () => {
    expect(isNewOlderEvent(new Set(), "a", false)).toBe(true);
  });

  it("the post the cursor came from, already held, does not", () => {
    expect(isNewOlderEvent(new Set(), "a", true)).toBe(false);
  });

  it("the same post handed back on a second ask does not count again", () => {
    const seen = new Set<string>();
    expect(isNewOlderEvent(seen, "a", false)).toBe(true);
    expect(isNewOlderEvent(seen, "a", false)).toBe(false);
  });

  it("a page made only of what is already held is no progress, so the feed can end", () => {
    const seen = new Set<string>();
    const page = ["x", "y"];
    expect(page.filter((id) => isNewOlderEvent(seen, id, true)).length).toBe(0);
  });
});
