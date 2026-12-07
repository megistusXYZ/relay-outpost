import { describe, it, expect, beforeEach, vi } from "vitest";
import { siteToMute, isSiteEntry, muteSiteWithUndo, UNDO_MS } from "./mute-site";
import { isMutedByWord, getMutedKeywords, addMutedKeyword, removeMutedKeyword, filterSpamEvents } from "./spam-filter";

const PITCH = "🚨 Wallet Snapshot Ready:\nVerify your on-chain activity to claim your allocation.\n\nCheck eligibility:\nhttps://ai.evmnest.cc/?ref=4i4lak";

describe("siteToMute: the site a reply points at", () => {
  it("names the site without its sub-name, so the next sub-name is covered too", () => {
    expect(siteToMute(PITCH)).toBe("evmnest.cc");
  });
  it("keeps a country ending whole", () => {
    expect(siteToMute("see https://www.shop.example.co.uk/deal")).toBe("example.co.uk");
  });
  it("keeps the whole name on a host many people share", () => {
    expect(siteToMute("my page https://someone.github.io/notes")).toBe("someone.github.io");
  });
  it("two links to one site are one site", () => {
    expect(siteToMute("https://a.example.org/1 and https://b.example.org/2")).toBe("example.org");
  });
  it.each(["no link here", "https://one.example/ and https://two.example/"])("offers nothing for: %s", (text) => {
    expect(siteToMute(text)).toBeNull();
  });
});

describe("isSiteEntry: is a muted word a site name?", () => {
  it.each(["evmnest.cc", "example.co.uk", "someone.github.io"])("%s is", (w) => { expect(isSiteEntry(w)).toBe(true); });
  it.each(["bitcoin", "gm.", "v2.0", "two words.com", ".com", "airdrop"])("%s is not", (w) => { expect(isSiteEntry(w)).toBe(false); });
});

describe("a muted site hides a post, except from people you follow", () => {
  beforeEach(() => { for (const k of getMutedKeywords()) removeMutedKeyword(k); });

  it("hides it from someone you do not follow, under any sub-name", () => {
    addMutedKeyword("evmnest.cc");
    expect(isMutedByWord(PITCH, false)).toBe(true);
    expect(isMutedByWord("new one https://app2.evmnest.cc/?ref=zz", false)).toBe(true);
  });
  it("lets it through from someone you follow", () => {
    addMutedKeyword("evmnest.cc");
    expect(isMutedByWord(PITCH, true)).toBe(false);
  });
  it("an ordinary muted word still hides from everyone", () => {
    addMutedKeyword("airdrop");
    expect(isMutedByWord("big airdrop today", true)).toBe(true);
  });
  it("feeds apply the same exception", () => {
    addMutedKeyword("evmnest.cc");
    const ev = (pubkey: string) => ({ id: pubkey.repeat(64), pubkey, created_at: 1, kind: 1, tags: [], content: PITCH, sig: "" });
    const kept = filterSpamEvents([ev("a"), ev("b")] as never, { follows: new Set(["a"]), hideBots: false });
    expect(kept.map((e) => e.pubkey)).toEqual(["a"]);
  });
});

describe("muteSiteWithUndo", () => {
  beforeEach(() => { vi.useFakeTimers(); for (const k of getMutedKeywords()) removeMutedKeyword(k); });

  it("hides at once, but is not saved to the list until the undo time has passed", () => {
    muteSiteWithUndo("evmnest.cc");
    expect(isMutedByWord(PITCH, false)).toBe(true);
    expect(getMutedKeywords()).toEqual([]);
    vi.advanceTimersByTime(UNDO_MS + 10);
    expect(getMutedKeywords()).toEqual(["evmnest.cc"]);
    expect(isMutedByWord(PITCH, false)).toBe(true);
  });
  it("Undo brings the posts back and nothing is ever saved", () => {
    const { undo } = muteSiteWithUndo("evmnest.cc");
    undo();
    expect(isMutedByWord(PITCH, false)).toBe(false);
    vi.advanceTimersByTime(UNDO_MS + 10);
    expect(getMutedKeywords()).toEqual([]);
  });
});
