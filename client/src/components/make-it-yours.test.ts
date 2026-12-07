/**
 * Backstop for the browser check: with the wider network off, the People
 * search never falls back to a list of whoever is busiest, and the empty feed
 * leads to the same choices instead of back to the welcome.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8");

describe("someone with nobody yet, wider network off", () => {
  it("People search offers their own ways to start before any 'Active now' list", () => {
    const src = read("pages", "Search.tsx");
    const gate = src.indexOf("!peopleWiderNetworkOn ? (");
    const active = src.indexOf("Active now");
    expect(gate).toBeGreaterThan(0);
    expect(active).toBeGreaterThan(gate);
    expect(src).toMatch(/<MakeItYours widerNetworkOn=\{false\} idPrefix="start" \/>/);
  });

  it("People search does not ask who is trending before it has checked the wider network", () => {
    const src = read("pages", "Search.tsx");
    const gate = src.indexOf("if (!peopleWiderNetworkOn) {\n      setTrendingProfiles([]);");
    const ask = src.indexOf('fetchTrendingFeed("trending_4h", undefined, 100)');
    expect(gate).toBeGreaterThan(0);
    expect(ask).toBeGreaterThan(gate);
  });

  it("the welcome and the People search show one list, not two copies", () => {
    expect(read("pages", "Welcome.tsx")).toMatch(/<MakeItYours widerNetworkOn=\{widerNetworkOn\} idPrefix="welcome" \/>/);
  });

  it("'Set up your space' leads to those choices, not back to the welcome", () => {
    const src = read("pages", "Home.tsx");
    const at = src.indexOf('data-testid="button-set-up-space"');
    expect(src.slice(at - 120, at)).toContain('navigate("/search?tab=people")');
  });
});
