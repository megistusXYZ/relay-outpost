import { describe, it, expect } from "vitest";
import { parseSearchView, topVerdict, hashtagMatches, SEARCH_VIEWS } from "./search-view";

describe("the views of Search", () => {
  it("are Top and the four groups, in this order", () => {
    expect(SEARCH_VIEWS.map((v) => v.label)).toEqual(["Top", "People", "Hashtags", "Live", "Events"]);
  });
  it("opens on Top", () => {
    expect(parseSearchView(null)).toBe("top");
  });
  it("keeps links to the four groups working", () => {
    expect(parseSearchView("people")).toBe("people");
    expect(parseSearchView("events")).toBe("events");
    expect(parseSearchView(null, "users")).toBe("people");
    expect(parseSearchView(null, "hashtags")).toBe("hashtags");
  });
  it("sends links to the removed tabs to Top", () => {
    expect(parseSearchView("posts")).toBe("top");
    expect(parseSearchView("vouches")).toBe("top");
    expect(parseSearchView("nonsense")).toBe("top");
  });
});

describe("topVerdict: what Top says about a search as a whole", () => {
  it("waits while any group is still looking and none has found anything", () => {
    expect(topVerdict({ people: null, hashtags: 0 })).toBe("waiting");
  });
  it("has results as soon as one group does, even while others look", () => {
    expect(topVerdict({ people: null, hashtags: 2 })).toBe("results");
  });
  it("does not call it nothing when a group could not be asked", () => {
    expect(topVerdict({ people: "unreached", hashtags: 0, live: 0, events: 0 })).toBe("unreached");
    expect(topVerdict({ people: "unreached", hashtags: 1 })).toBe("results");
  });
  it("says nothing was found only when every group has answered with nothing", () => {
    expect(topVerdict({ people: 0, hashtags: 0, live: 0, events: 0 })).toBe("nothing");
  });
});

describe("hashtagMatches", () => {
  const trending = ["nostr", "anarchy", "bitcoin", "banana"];
  it("offers the word itself first, then trending tags that contain it", () => {
    expect(hashtagMatches("ana", trending, 4)).toEqual(["ana", "anarchy", "banana"]);
  });
  it("reads a leading # and capitals as the same tag, without repeating it", () => {
    expect(hashtagMatches("#Nostr", trending, 4)).toEqual(["nostr"]);
  });
  it("offers no tag for something that cannot be one", () => {
    expect(hashtagMatches("ana ruiz", trending, 4)).toEqual([]);
    expect(hashtagMatches("ana@example.com", trending, 4)).toEqual([]);
    expect(hashtagMatches("  ", trending, 4)).toEqual([]);
  });
  it("keeps to the limit", () => {
    expect(hashtagMatches("a", trending, 2)).toHaveLength(2);
  });
});
