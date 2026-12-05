import { describe, it, expect } from "vitest";
import { fromSecondDirectory, searchShows } from "./show-directory";

const show = (title: string) => ({ id: 1, title, url: `https://example.test/${title}.xml` });
const ok = (titles: string[]) => async () => titles.map(show);
const down = async () => { throw new Error("upstream down"); };

describe("show search across two directories", () => {
  it("answers from the first directory when it finds shows, and never asks the second", async () => {
    let asked = false;
    const got = await searchShows({ first: ok(["Tides"]), second: async () => { asked = true; return [show("Other")]; } });
    expect(got.feeds.map((f) => f.title)).toEqual(["Tides"]);
    expect(got.via).toBe("first");
    expect(asked).toBe(false);
  });

  it("asks the second directory when the first finds nothing", async () => {
    const got = await searchShows({ first: ok([]), second: ok(["Tides"]) });
    expect(got.feeds.map((f) => f.title)).toEqual(["Tides"]);
    expect(got.via).toBe("second");
  });

  it("asks the second directory when the first cannot be reached", async () => {
    const got = await searchShows({ first: down, second: ok(["Tides"]) });
    expect(got.via).toBe("second");
    expect(got.count).toBe(1);
  });

  it("asks the second directory when the first is not set up", async () => {
    const got = await searchShows({ first: null, second: ok(["Tides"]) });
    expect(got.via).toBe("second");
  });

  it("says nothing was found only when a directory really answered with nothing", async () => {
    expect(await searchShows({ first: ok([]), second: ok([]) })).toEqual({ feeds: [], count: 0, via: "second" });
    // The second was unreachable, but the first did answer: it is a real "nothing".
    expect(await searchShows({ first: ok([]), second: down })).toEqual({ feeds: [], count: 0, via: "first" });
    // The first was unreachable, the second answered with nothing: also a real answer.
    expect(await searchShows({ first: down, second: ok([]) })).toEqual({ feeds: [], count: 0, via: "second" });
  });

  it("fails, rather than saying nothing was found, when neither could be asked", async () => {
    await expect(searchShows({ first: down, second: down })).rejects.toThrow();
    await expect(searchShows({ first: null, second: down })).rejects.toThrow();
  });
});

describe("reading the second directory's answer", () => {
  const answer = {
    resultCount: 3,
    results: [
      { collectionId: 152249110, collectionName: "Radiolab", artistName: "WNYC Studios", feedUrl: "https://feeds.simplecast.com/EmVW7VGp", trackCount: 878, artworkUrl600: "https://img.test/600.jpg", artworkUrl100: "https://img.test/100.jpg", primaryGenreName: "Natural Sciences", releaseDate: "2026-11-28T08:00:00Z" },
      { collectionId: 2, collectionName: "No feed listed", artistName: "Someone" },
      { collectionId: 3, collectionName: "Odd address", feedUrl: "javascript:alert(1)" },
    ],
  };

  it("keeps the shows that have a feed we can read, in the shape search already returns", () => {
    expect(fromSecondDirectory(answer)).toEqual([
      {
        id: -152249110,
        title: "Radiolab",
        author: "WNYC Studios",
        description: "",
        image: "https://img.test/600.jpg",
        url: "https://feeds.simplecast.com/EmVW7VGp",
        episodeCount: 878,
        language: "",
        categories: { "0": "Natural Sciences" },
        value: null,
        lastUpdateTime: 0,
        newestItemPubdate: Date.parse("2026-11-28T08:00:00Z") / 1000,
        trendScore: 0,
      },
    ]);
  });

  it("reads anything else as no shows", () => {
    expect(fromSecondDirectory(null)).toEqual([]);
    expect(fromSecondDirectory({ results: "nope" })).toEqual([]);
    expect(fromSecondDirectory("<html>")).toEqual([]);
  });
});
