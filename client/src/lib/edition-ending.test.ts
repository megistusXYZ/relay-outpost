import { describe, expect, it } from "vitest";
import { editionEnding } from "./edition-ending";

describe("how the daily edition ends", () => {
  it("a finished edition: up to date, and when the next one comes", () => {
    expect(editionEnding({ startingOut: false, settled: true, someUnreached: false })).toEqual({ title: "You're up to date", line: "Next edition tomorrow morning." });
  });

  it("does not claim 'up to date' while it is still loading", () => {
    const e = editionEnding({ startingOut: false, settled: false, someUnreached: false });
    expect(e.title).toBe("Still gathering");
    expect(e.line).toBe("The last of today's edition is on its way.");
  });

  it("does not claim 'up to date' when part of it could not be reached", () => {
    const e = editionEnding({ startingOut: false, settled: true, someUnreached: true });
    expect(e.title).toBe("That's what we could reach");
    expect(e.line).toBe("The rest is tried again when you come back.");
  });

  it("someone starting out is told what the page is, not that they are up to date", () => {
    const e = editionEnding({ startingOut: true, settled: true, someUnreached: false });
    expect(e.title).toBe("Your edition ends here");
    expect(e.line).toBe("Rebuilt each morning from what you choose.");
  });

  it("every line is short", () => {
    for (const startingOut of [true, false]) for (const settled of [true, false]) for (const someUnreached of [true, false]) {
      const e = editionEnding({ startingOut, settled, someUnreached });
      expect(e.title.length).toBeLessThanOrEqual(28);
      expect(e.line.length).toBeLessThanOrEqual(46);
    }
  });
});
