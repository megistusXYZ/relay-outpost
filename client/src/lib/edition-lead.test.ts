import { describe, it, expect } from "vitest";
import { pickAgreedLead } from "./edition-lead";
import type { MergedItem } from "./rss-merge";

type Item = { title: string; link: string; pubDate: string; thumbnail?: string };

const NOW = Date.parse("2026-12-05T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const story = (source: string, title: string, h: number, thumbnail?: string): MergedItem<Item> => ({
  source: { url: `https://${source}.test/rss`, name: source },
  item: { title, link: `https://${source}.test/${encodeURIComponent(title)}`, pubDate: hoursAgo(h), thumbnail },
});
const unread = () => false;

const HARBOUR_A = story("alpha", "Harbour bridge closes after cargo ship collision", 3);
const HARBOUR_B = story("bravo", "Cargo ship collision shuts the harbour bridge", 4);
const HARBOUR_C = story("charlie", "Harbour bridge shut as cargo ship hits pier", 5);
const NEWER_ALONE = story("delta", "Council approves new cycling lanes downtown", 1);

describe("the story your sources agree on", () => {
  it("leads with a story two of your sources are running, over a newer story only one has", () => {
    const got = pickAgreedLead([NEWER_ALONE, HARBOUR_A, HARBOUR_B], unread, NOW);
    expect(got?.lead).toBe(HARBOUR_A);
    expect(got?.agreed).toEqual([HARBOUR_A, HARBOUR_B]);
  });

  it("is nothing when no two sources run the same story", () => {
    expect(pickAgreedLead([NEWER_ALONE, HARBOUR_A, story("bravo", "Election results delayed in northern province", 2)], unread, NOW)).toBeNull();
  });

  it("does not count one source running the story twice", () => {
    const again = story("alpha", "Cargo ship collision shuts the harbour bridge", 4);
    expect(pickAgreedLead([HARBOUR_A, again, NEWER_ALONE], unread, NOW)).toBeNull();
  });

  it("prefers the story more of your sources are running", () => {
    const rates = [story("delta", "Central bank raises interest rates again", 1), story("echo", "Interest rates raised again by central bank", 1.5)];
    const got = pickAgreedLead([...rates, HARBOUR_A, HARBOUR_B, HARBOUR_C], unread, NOW);
    expect(got?.agreed).toEqual([HARBOUR_A, HARBOUR_B, HARBOUR_C]);
  });

  it("takes the newer story when two are equally agreed", () => {
    const rates = [story("delta", "Central bank raises interest rates again", 1), story("echo", "Interest rates raised again by central bank", 1.5)];
    expect(pickAgreedLead([HARBOUR_A, HARBOUR_B, ...rates], unread, NOW)?.lead).toBe(rates[0]);
  });

  it("passes over a story you have already read everywhere", () => {
    expect(pickAgreedLead([HARBOUR_A, HARBOUR_B, NEWER_ALONE], () => true, NOW)).toBeNull();
  });

  it("shows the version you have not read", () => {
    const got = pickAgreedLead([HARBOUR_A, HARBOUR_B], (item) => item === HARBOUR_A.item, NOW);
    expect(got?.lead).toBe(HARBOUR_B);
    expect(got?.agreed).toEqual([HARBOUR_A, HARBOUR_B]);
  });

  it("shows a version with a picture when one has it", () => {
    const pictured = story("bravo", "Cargo ship collision shuts the harbour bridge", 4, "https://bravo.test/bridge.jpg");
    expect(pickAgreedLead([HARBOUR_A, pictured], unread, NOW)?.lead).toBe(pictured);
  });

  it("is today's agreement: a story from two days ago does not lead", () => {
    const old = [story("alpha", "Harbour bridge closes after cargo ship collision", 50), story("bravo", "Cargo ship collision shuts the harbour bridge", 51)];
    expect(pickAgreedLead([...old, NEWER_ALONE], unread, NOW)).toBeNull();
  });

  it("does not call two stories the same over common words", () => {
    const a = story("alpha", "Markets today: what you need to know", 2);
    const b = story("bravo", "Sports today: what you need to know", 2);
    expect(pickAgreedLead([a, b], unread, NOW)).toBeNull();
  });

  it("is nothing for an empty edition", () => {
    expect(pickAgreedLead([], unread, NOW)).toBeNull();
  });
});
