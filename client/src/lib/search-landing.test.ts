import { describe, it, expect } from "vitest";
import { circleHashtags, peopleToMeet, liveRank, sharedLine, landingRows, minPeopleFor } from "./search-landing";

const post = (pubkey: string, ...tags: string[]) => ({ pubkey, tags: tags.map((t) => ["t", t]) });

describe("circleHashtags: the tags your people use", () => {
  it("counts people, not posts, and needs two of them", () => {
    const events = [post("a", "nostr"), post("a", "nostr"), post("a", "solo"), post("b", "Nostr"), post("c", "art"), post("b", "art")];
    expect(circleHashtags(events, { me: "me", limit: 5 })).toEqual([{ tag: "nostr", people: 2 }, { tag: "art", people: 2 }]);
  });
  it("leaves out your own posts and tags too long to be one", () => {
    const long = "x".repeat(40);
    const events = [post("me", "mine"), post("a", "mine"), post("a", long), post("b", long)];
    expect(circleHashtags(events, { me: "me", limit: 5 })).toEqual([]);
  });
  it("puts the tag more people use first, and keeps to the limit", () => {
    const events = [post("a", "x", "y"), post("b", "x", "y"), post("c", "y")];
    expect(circleHashtags(events, { me: null, limit: 1 })).toEqual([{ tag: "y", people: 3 }]);
  });
});

describe("peopleToMeet: followed by several of your people, not yet by you", () => {
  const none = () => false;
  it("needs two of your people, most first", () => {
    const counts = new Map([["one", 1], ["two", 2], ["five", 5]]);
    expect(peopleToMeet(counts, { me: "me", isFollowed: none, isHidden: none, limit: 5 })).toEqual(["five", "two"]);
  });
  it("leaves out you, people you follow, and anyone hidden (flagged, muted)", () => {
    const counts = new Map([["me", 9], ["mine", 8], ["bad", 7], ["ok", 2]]);
    expect(peopleToMeet(counts, { me: "me", isFollowed: (p) => p === "mine", isHidden: (p) => p === "bad", limit: 5 })).toEqual(["ok"]);
  });
});

describe("liveRank: whose stream belongs on your landing", () => {
  const s = { isFollowed: (p: string) => p === "friend", isVouched: (p: string) => p === "known" };
  it("puts people you follow first, then people your network vouches for", () => {
    expect(liveRank("friend", { ...s, widerNetworkOn: true })).toBe(0);
    expect(liveRank("known", { ...s, widerNetworkOn: true })).toBe(1);
  });
  it("shows no stranger", () => {
    expect(liveRank("stranger", { ...s, widerNetworkOn: true })).toBeNull();
  });
  it("is only people you follow with the wider network off", () => {
    expect(liveRank("known", { ...s, widerNetworkOn: false })).toBeNull();
    expect(liveRank("friend", { ...s, widerNetworkOn: false })).toBe(0);
  });
});

describe("sharedLine: who you share with someone", () => {
  it("names one, two, or one and the rest", () => {
    expect(sharedLine(["Bo"], 1)).toBe("Followed by Bo");
    expect(sharedLine(["Bo", "Cy"], 2)).toBe("Followed by Bo and Cy");
    expect(sharedLine(["Bo", "Cy"], 4)).toBe("Followed by Bo and 3 others");
    expect(sharedLine(["Bo"], 2)).toBe("Followed by Bo and 1 other");
  });
  it("falls back to a count when no name is known yet", () => {
    expect(sharedLine([], 3)).toBe("Followed by 3 people you follow");
    expect(sharedLine([], 0)).toBe("");
  });
});

describe("landingRows", () => {
  it("are in the agreed order, and an empty row is left out", () => {
    expect(landingRows({ recent: 2, live: 1, hashtags: 3, people: 4 })).toEqual(["recent", "live", "hashtags", "people"]);
    expect(landingRows({ recent: 0, live: 1, hashtags: 0, people: 4 })).toEqual(["live", "people"]);
  });
});

describe("a small circle: two of your people is too much to ask of five", () => {
  it("asks for one when you follow fewer than ten people, two otherwise", () => {
    expect(minPeopleFor(5)).toBe(1);
    expect(minPeopleFor(9)).toBe(1);
    expect(minPeopleFor(10)).toBe(2);
  });
  it("lets one person's tag through for a small circle", () => {
    const events = [{ pubkey: "a", tags: [["t", "solo"]] }];
    expect(circleHashtags(events, { me: "me", limit: 5, minPeople: 1 })).toEqual([{ tag: "solo", people: 1 }]);
  });
  it("lets one shared follow through, and breaks a tie by who your network trusts more", () => {
    const counts = new Map([["plain", 1], ["trusted", 1], ["two", 2]]);
    const got = peopleToMeet(counts, {
      me: "me", isFollowed: () => false, isHidden: () => false, limit: 5, minPeople: 1,
      scoreOf: (p) => (p === "trusted" ? 0.8 : undefined),
    });
    expect(got).toEqual(["two", "trusted", "plain"]);
  });
});
