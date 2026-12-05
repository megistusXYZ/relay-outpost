/**
 * The pure helpers behind Discover's daily edition: which sources it reads,
 * and how a post is cut down to one line.
 */
import { describe, it, expect } from "vitest";
import { discoverNewsFeeds, feedSnippet } from "./discover-data";
import { ALL_NEWS_FEEDS, ALL_PODCAST_FEEDS, DEFAULT_FEEDS, STARTER_URLS_V2, type SavedFeed } from "./rss-feeds";

/**
 * The Discover news hero follows your News library (2026-09), not the starter:
 * after the News migration a library someone shaped keeps its sources as added
 * entries and hides the new starter, so a starter-based hero would be empty.
 */
describe("discoverNewsFeeds — the Discover news hero draws from your News library", () => {
  it("takes your news sources, in your order, never a podcast", () => {
    const show = ALL_PODCAST_FEEDS[0];
    const [first, second] = ALL_NEWS_FEEDS;
    expect(discoverNewsFeeds([show, first, second]).map((f) => f.url)).toEqual([first.url, second.url]);
  });

  it("keeps the fan-out bounded — /api/rss budget is shared with the News page", () => {
    expect(discoverNewsFeeds(ALL_NEWS_FEEDS).length).toBeLessThanOrEqual(8);
  });

  it("still has sources for someone whose library was carried over from the old starter", () => {
    const carried: SavedFeed[] = ALL_NEWS_FEEDS.filter((f) => !STARTER_URLS_V2.has(f.url)).slice(0, 3);
    expect(discoverNewsFeeds(carried).length).toBeGreaterThan(0);
  });

  it("uses the new starter for a library nobody customised", () => {
    expect(new Set(discoverNewsFeeds(DEFAULT_FEEDS).map((f) => f.url))).toEqual(new Set(STARTER_URLS_V2));
  });
});

describe("feedSnippet", () => {
  it("strips http links AND nostr references so the line is not a wall of base32", () => {
    const raw = "gm check this https://example.com/x and nostr:npub1abcdef0123456789 plus note1zzzz9999";
    const out = feedSnippet(raw);
    expect(out).not.toMatch(/https?:/);
    expect(out).not.toMatch(/npub1|note1|nostr:/);
    expect(out).toContain("gm check this");
    expect(out).toContain("and");
  });

  it("collapses whitespace and caps length", () => {
    expect(feedSnippet("a".repeat(300))).toHaveLength(140);
    expect(feedSnippet("x    y")).toBe("x y");
  });

  it("leaves a plain post untouched", () => {
    expect(feedSnippet("just a normal thought")).toBe("just a normal thought");
  });
});
