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

import { addSources, removeSource, undoRemoveSource, moveSource, NEWS_LIBRARY_CHANGED } from "./news-library-edit";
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

describe("putting your sources in your own order", () => {
  const news = () => laneFeeds(loadLibraryFeeds(), "news").map((f) => f.url);

  it("moves a source up one place, and every reader of the library sees it", () => {
    const [first, second] = news();
    expect(moveSource(second, "up", "news")).toBe(true);
    expect(news().slice(0, 2)).toEqual([second, first]);
  });

  it("moves a source down one place", () => {
    const [first, second, third] = news();
    moveSource(first, "down", "news");
    expect(news().slice(0, 3)).toEqual([second, first, third]);
  });

  it("the first cannot go up and the last cannot go down: nothing changes, nobody is told", () => {
    const list = news();
    expect(moveSource(list[0], "up", "news")).toBe(false);
    expect(moveSource(list[list.length - 1], "down", "news")).toBe(false);
    expect(news()).toEqual(list);
    expect(heard).toEqual([]);
  });

  it("moves within its own lane only: shows keep their order when news moves", () => {
    const shows = () => laneFeeds(loadLibraryFeeds(), "listen").map((f) => f.url);
    addSources([{ name: "Slow Roads", url: "https://slowroads.example/feed" }, { name: "Repair Hour", url: "https://repairhour.example/feed" }], "listen");
    const before = shows();
    moveSource(news()[1], "up", "news");
    expect(shows()).toEqual(before);
  });

  it("a source you added can be moved above the starters", () => {
    addSources([{ name: "Mine", url: "https://mine.example/feed" }], "news");
    const n = news().length;
    for (let i = 0; i < n; i++) moveSource("https://mine.example/feed", "up", "news");
    expect(news()[0]).toBe("https://mine.example/feed");
  });

  it("a source added later goes to the end, after the order you set", () => {
    const [first, second] = news();
    moveSource(second, "up", "news");
    addSources([{ name: "Late", url: "https://late.example/feed" }], "news");
    const now = news();
    expect(now.slice(0, 2)).toEqual([second, first]);
    expect(now[now.length - 1]).toBe("https://late.example/feed");
  });

  it("removing a source and undoing it puts it back where it was", () => {
    const list = news();
    moveSource(list[2], "up", "news");
    const ordered = news();
    const before = removeSource(ordered[1]);
    undoRemoveSource(before, ordered[1]);
    expect(news()).toEqual(ordered);
  });

  it("a damaged stored order is ignored", () => {
    const list = news();
    backing.set("ro_news_source_order", "{not json");
    expect(news()).toEqual(list);
    backing.set("ro_news_source_order", JSON.stringify({ a: 1 }));
    expect(news()).toEqual(list);
  });

  it("tells open pages when the order changes", () => {
    moveSource(news()[1], "up", "news");
    expect(heard).toEqual([NEWS_LIBRARY_CHANGED]);
  });
});
