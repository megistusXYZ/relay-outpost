/**
 * Changing your sources from anywhere (News, or Discover's sheet): the same
 * stored library, and every open page hears about the change.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const backing = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
  setItem: (k: string, v: string) => void backing.set(k, String(v)),
  removeItem: (k: string) => void backing.delete(k),
  clear: () => backing.clear(),
});
const heard: string[] = [];
vi.stubGlobal("window", { dispatchEvent: (e: Event) => { heard.push(e.type); return true; } });

import { addSources, removeSource, undoRemoveSource, NEWS_LIBRARY_CHANGED } from "./news-library-edit";
import { loadLibraryFeeds, laneFeeds } from "./news-library";
import { NEWS_STARTER_FEEDS } from "./rss-feeds";

beforeEach(() => { backing.clear(); heard.length = 0; });

const urls = () => loadLibraryFeeds().map((f) => f.url);

describe("adding sources", () => {
  it("adds new ones to the lane asked for and says how many", () => {
    const got = addSources([{ name: "Harbour Times", url: "https://harbourtimes.example/rss" }, { name: "Slow Roads", url: "https://slowroads.example/feed" }], "news");
    expect(got).toEqual({ added: 2, already: 0 });
    expect(laneFeeds(loadLibraryFeeds(), "news").map((f) => f.url)).toEqual(expect.arrayContaining(["https://harbourtimes.example/rss", "https://slowroads.example/feed"]));
  });

  it("files a list brought into Listen as shows", () => {
    addSources([{ name: "Slow Roads", url: "https://slowroads.example/feed" }], "listen");
    expect(laneFeeds(loadLibraryFeeds(), "listen").map((f) => f.url)).toContain("https://slowroads.example/feed");
    expect(laneFeeds(loadLibraryFeeds(), "news").map((f) => f.url)).not.toContain("https://slowroads.example/feed");
  });

  it("counts what you already had instead of adding it twice", () => {
    const starter = NEWS_STARTER_FEEDS[0];
    const got = addSources([{ name: "Mine", url: starter.url }, { name: "New", url: "https://new.example/feed" }, { name: "New again", url: "https://new.example/feed" }], "news");
    expect(got).toEqual({ added: 1, already: 2 });
    expect(urls().filter((u) => u === starter.url)).toHaveLength(1);
    expect(urls().filter((u) => u === "https://new.example/feed")).toHaveLength(1);
  });

  it("tells open pages once, and only when something changed", () => {
    addSources([{ name: "New", url: "https://new.example/feed" }], "news");
    expect(heard).toEqual([NEWS_LIBRARY_CHANGED]);
    addSources([{ name: "New", url: "https://new.example/feed" }], "news");
    expect(heard).toEqual([NEWS_LIBRARY_CHANGED]);
  });
});

describe("removing a source", () => {
  it("removes one you added", () => {
    addSources([{ name: "New", url: "https://new.example/feed" }], "news");
    removeSource("https://new.example/feed");
    expect(urls()).not.toContain("https://new.example/feed");
  });

  it("removes a starter source for good", () => {
    const starter = NEWS_STARTER_FEEDS[0];
    removeSource(starter.url);
    expect(urls()).not.toContain(starter.url);
  });

  it("undo brings back that one source and nothing else", () => {
    const starter = NEWS_STARTER_FEEDS[0];
    const before = removeSource(starter.url);
    addSources([{ name: "New", url: "https://new.example/feed" }], "news");
    undoRemoveSource(before, starter.url);
    expect(urls()).toContain(starter.url);
    expect(urls()).toContain("https://new.example/feed");
  });

  it("tells open pages each time", () => {
    const before = removeSource(NEWS_STARTER_FEEDS[0].url);
    undoRemoveSource(before, NEWS_STARTER_FEEDS[0].url);
    expect(heard).toEqual([NEWS_LIBRARY_CHANGED, NEWS_LIBRARY_CHANGED]);
  });
});
