import { describe, expect, it } from "vitest";
import { communityLine, communityState, rankCommunityRows } from "./community-line";

const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);
const H = 3_600_000, D = 24 * H;

describe("what a community row says", () => {
  it("something in the last day: active, with when", () => {
    expect(communityState({ unread: false, pulse: NOW - 6 * H, now: NOW })).toBe("active");
    expect(communityLine({ state: "active", at: NOW - 6 * H, now: NOW })).toBe("Active 6 hours ago");
  });

  it("older than a day: when it was last active, never 'nothing new today'", () => {
    expect(communityState({ unread: false, pulse: NOW - 3 * D, now: NOW })).toBe("quiet");
    expect(communityLine({ state: "quiet", at: NOW - 3 * D, now: NOW })).toBe("Last active 3 days ago");
  });

  it("answered with nothing: empty, which is not the same as unreached", () => {
    expect(communityState({ unread: false, pulse: null, now: NOW })).toBe("empty");
    expect(communityLine({ state: "empty", now: NOW })).toBe("Nothing here yet");
  });

  it("no answer: unreached", () => {
    expect(communityState({ unread: false, pulse: undefined, now: NOW })).toBe("unreached");
    expect(communityLine({ state: "unreached", now: NOW })).toBe("We couldn't reach it");
  });

  it("unread: says so, and when if known", () => {
    expect(communityState({ unread: true, pulse: NOW - 2 * H, now: NOW })).toBe("new");
    expect(communityLine({ state: "new", at: NOW - 2 * H, now: NOW })).toBe("New messages · 2 hours ago");
    expect(communityLine({ state: "new", now: NOW })).toBe("New messages");
  });

  it("a group chat with nothing seen since the last visit claims only that", () => {
    expect(communityState({ unread: false, pulse: undefined, now: NOW, group: true })).toBe("unseen");
    expect(communityLine({ state: "unseen", now: NOW })).toBe("No new messages seen");
  });

  it("ranks unread first, then by how recent, then the ones with no time", () => {
    const rows = [
      { key: "dead", state: "unreached" as const },
      { key: "old", state: "quiet" as const, at: NOW - 3 * D },
      { key: "empty", state: "empty" as const },
      { key: "busy", state: "active" as const, at: NOW - H },
      { key: "unread", state: "new" as const, at: NOW - 9 * H },
      { key: "older", state: "quiet" as const, at: NOW - 30 * D },
    ];
    expect(rankCommunityRows(rows).map((r) => r.key)).toEqual(["unread", "busy", "old", "older", "empty", "dead"]);
  });
});
