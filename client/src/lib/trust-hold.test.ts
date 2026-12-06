/**
 * Home's hold after the first wider-network opt-in has three states. "We
 * never got to ask" (sign-in failed, or nothing answered for a long while)
 * must never read as "still being worked out".
 */
import { describe, expect, it } from "vitest";
import { holdStateOf } from "./trust-hold";

describe("holdStateOf", () => {
  const base = { holding: true, signInFailed: false, signedIn: false, waitedLong: false };

  it("is none when the feed is not held", () => {
    expect(holdStateOf({ ...base, holding: false, signInFailed: true, waitedLong: true })).toBe("none");
  });

  it("is preparing while sign-in is still under way", () => {
    expect(holdStateOf(base)).toBe("preparing");
  });

  it("is preparing for a signed-in account whose first calculation is running, however long it takes", () => {
    expect(holdStateOf({ ...base, signedIn: true, waitedLong: true })).toBe("preparing");
  });

  it("is unreachable as soon as sign-in fails", () => {
    expect(holdStateOf({ ...base, signInFailed: true })).toBe("unreachable");
  });

  it("is unreachable when nothing has answered for a long while", () => {
    expect(holdStateOf({ ...base, waitedLong: true })).toBe("unreachable");
  });
});
