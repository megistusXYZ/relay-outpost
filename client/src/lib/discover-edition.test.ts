/**
 * The daily edition's own rules: which sections a person sees, what the line
 * under the title says, and how long the page offers the wider network.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const backing = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
  setItem: (k: string, v: string) => void backing.set(k, String(v)),
  removeItem: (k: string) => void backing.delete(k),
  clear: () => backing.clear(),
});

import {
  EDITION_SECTIONS,
  loadHiddenSections,
  setSectionShown,
  shownSections,
  thingsLine,
  readingMinutes,
  editionTitle,
  noteEditionVisit,
  offersWiderNetwork,
  WIDER_OFFER_VISITS,
} from "./discover-edition";

const ME = "a".repeat(64);
const OTHER = "b".repeat(64);

beforeEach(() => backing.clear());

describe("which sections show", () => {
  it("shows everything but the wider network while it is off", () => {
    expect(shownSections(new Set(), false)).toEqual(["lead", "people", "sources", "communities"]);
  });

  it("adds the wider network last when it is on", () => {
    expect(shownSections(new Set(), true)).toEqual(["lead", "people", "sources", "communities", "wider"]);
    expect(EDITION_SECTIONS[EDITION_SECTIONS.length - 1]).toBe("wider");
  });

  it("leaves out what the person turned off", () => {
    expect(shownSections(new Set(["sources", "lead"] as const), true)).toEqual(["people", "communities", "wider"]);
  });

  it("never shows the wider network while it is off, whatever is stored", () => {
    expect(shownSections(new Set(), false)).not.toContain("wider");
  });
});

describe("remembering what is turned off", () => {
  it("starts with nothing turned off", () => {
    expect([...loadHiddenSections(ME)]).toEqual([]);
  });

  it("remembers a section turned off, per account", () => {
    setSectionShown(ME, "sources", false);
    expect([...loadHiddenSections(ME)]).toEqual(["sources"]);
    expect([...loadHiddenSections(OTHER)]).toEqual([]);
  });

  it("turns a section back on", () => {
    setSectionShown(ME, "sources", false);
    setSectionShown(ME, "people", false);
    setSectionShown(ME, "sources", true);
    expect([...loadHiddenSections(ME)]).toEqual(["people"]);
  });

  it("reads a damaged value as nothing turned off", () => {
    backing.set(`ro_discover_edition:${ME}`, "{not json");
    expect([...loadHiddenSections(ME)]).toEqual([]);
    backing.set(`ro_discover_edition:${ME}`, JSON.stringify({ off: ["sources", "bogus", 7] }));
    expect([...loadHiddenSections(ME)]).toEqual(["sources"]);
  });

  it("keeps nothing for a visitor who is not signed in", () => {
    setSectionShown(null, "sources", false);
    expect(backing.size).toBe(0);
    expect([...loadHiddenSections(null)]).toEqual([]);
  });
});

describe("the line under the title", () => {
  it("counts things in plain words", () => {
    expect(thingsLine(0)).toBe("");
    expect(thingsLine(1)).toBe("1 thing");
    expect(thingsLine(9)).toBe("9 things");
  });

  it("estimates reading time, never under a minute", () => {
    expect(readingMinutes(1)).toBe(1);
    expect(readingMinutes(10)).toBe(7);
    expect(readingMinutes(13)).toBe(8);
  });

  it("names the day honestly", () => {
    expect(editionTitle({ settled: true, things: 9, startingOut: false })).toBe("Today's edition");
    expect(editionTitle({ settled: true, things: 1, startingOut: false })).toBe("A quiet day");
    expect(editionTitle({ settled: true, things: 0, startingOut: true })).toBe("Your first edition");
  });

  it("does not call the day quiet before every section has answered", () => {
    expect(editionTitle({ settled: false, things: 0, startingOut: false })).toBe("Today's edition");
  });

  it("does not call the day quiet when a section could not be reached", () => {
    expect(editionTitle({ settled: true, things: 1, startingOut: false, unreachable: true })).toBe("Today's edition");
  });
});

describe("offering the wider network", () => {
  it("offers it on the first few visits, then stops", () => {
    for (let i = 0; i < WIDER_OFFER_VISITS; i++) {
      expect(offersWiderNetwork(ME)).toBe(true);
      noteEditionVisit(ME);
    }
    expect(offersWiderNetwork(ME)).toBe(false);
  });

  it("counts visits per account and keeps the sections turned off", () => {
    setSectionShown(ME, "lead", false);
    noteEditionVisit(ME);
    expect([...loadHiddenSections(ME)]).toEqual(["lead"]);
    expect(offersWiderNetwork(OTHER)).toBe(true);
  });
});
