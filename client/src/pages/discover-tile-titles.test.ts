/**
 * Discover's section titles are plain labels: no icon before the name.
 *
 * Owner, 2026-09-30: "remove all these emojis from the discovery page and
 * make sure the titles are nicer and more pro looking." The page is now the
 * daily edition (components/discover/DailyEdition.tsx); the rule came with it.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const page = readFileSync(path.resolve(import.meta.dirname, "Discover.tsx"), "utf8");
const edition = readFileSync(path.resolve(import.meta.dirname, "../components/discover/DailyEdition.tsx"), "utf8");
const strip = readFileSync(path.resolve(import.meta.dirname, "../components/PeopleToFollowStrip.tsx"), "utf8");
const shared = readFileSync(path.resolve(import.meta.dirname, "../components/discover-tile-title.ts"), "utf8");

describe("Discover section titles", () => {
  it("Discover is the daily edition under the search bar", () => {
    expect(page).toMatch(/<UniversalBar \/>\s*<DailyEdition \/>/);
  });

  it("a section takes no icon and draws none before its title", () => {
    const section = edition.slice(edition.indexOf("function Section("), edition.indexOf("function Row") > -1 ? edition.indexOf("function Row") : edition.indexOf("function Section(") + 1400);
    expect(section).not.toMatch(/icon/i);
    expect(section).not.toMatch(/<svg|<img/);
  });

  it("every section title is the one shared label, on the edition and on People to follow", () => {
    expect(edition.match(/className=\{TILE_TITLE\}/g) ?? []).toHaveLength(1); // Section draws every title
    expect(strip.match(/className=\{TILE_TITLE\}/g) ?? []).toHaveLength(1);
    expect(strip).not.toMatch(/<UserPlus /);
    expect(shared).toMatch(/export const TILE_TITLE = "text-\[15px\] font-semibold text-foreground"/);
    expect(shared).not.toMatch(/uppercase/);
  });
});
