import { describe, it, expect } from "vitest";
import { fallbackVoices, shouldFallBack, MAX_VOICES } from "./trending-fallback";

const none = () => false;

describe("fallbackVoices: who is asked when your own circle has nothing trending", () => {
  it("is the people your follows follow, most-followed first", () => {
    const counts = new Map([["a", 1], ["b", 3], ["c", 2]]);
    expect(fallbackVoices({ fofCounts: counts, me: "me", isFollowed: none, isFlagged: none, isExcluded: none })).toEqual(["b", "c", "a"]);
  });

  it("leaves out you, people you already follow, flagged people, and anyone your trust choice hides", () => {
    const counts = new Map([["me", 9], ["followed", 8], ["flagged", 7], ["hidden", 6], ["ok", 1]]);
    expect(fallbackVoices({
      fofCounts: counts, me: "me",
      isFollowed: (p) => p === "followed",
      isFlagged: (p) => p === "flagged",
      isExcluded: (p) => p === "hidden",
    })).toEqual(["ok"]);
  });

  it("asks about no more than one relay question's worth of people", () => {
    const counts = new Map(Array.from({ length: MAX_VOICES + 40 }, (_, i) => [`p${i}`, 1] as [string, number]));
    expect(fallbackVoices({ fofCounts: counts, me: null, isFollowed: none, isFlagged: none, isExcluded: none })).toHaveLength(MAX_VOICES);
  });
});

describe("shouldFallBack", () => {
  const base = { widerNetworkOn: true, circleReached: true, circleLoading: false, circleRows: 0, voices: 5 };
  it("falls back when your circle answered with nothing and the wider network is on", () => {
    expect(shouldFallBack(base)).toBe(true);
  });
  it("never with the wider network off: your space stays your space", () => {
    expect(shouldFallBack({ ...base, widerNetworkOn: false })).toBe(false);
  });
  it("never when your circle has something", () => {
    expect(shouldFallBack({ ...base, circleRows: 1 })).toBe(false);
  });
  it("never when your circle was not reached: not reached is not nothing", () => {
    expect(shouldFallBack({ ...base, circleReached: false })).toBe(false);
  });
  it("never while your circle is still loading, or with nobody to ask", () => {
    expect(shouldFallBack({ ...base, circleLoading: true })).toBe(false);
    expect(shouldFallBack({ ...base, voices: 0 })).toBe(false);
  });
});
