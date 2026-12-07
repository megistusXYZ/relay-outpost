import { describe, expect, it } from "vitest";
import { isRoomUnread, relayRoomUnread } from "./room-unread";

describe("is a room unread", () => {
  it("only when something newer than the read mark was actually heard", () => {
    expect(isRoomUnread(200, 100)).toBe(true);
    expect(isRoomUnread(100, 100)).toBe(false);
    expect(isRoomUnread(50, 100)).toBe(false);
    expect(isRoomUnread(undefined, 0)).toBe(false);
    expect(isRoomUnread(0, 0)).toBe(false);
  });
});

describe("does a community have unread rooms", () => {
  const lastReadOf = (marks: Record<string, number>) => (id: string) => marks[id] ?? 0;

  it("a relay that could not be asked says nothing either way", () => {
    expect(relayRoomUnread({ roomIds: ["a"], activity: null, lastReadOf: lastReadOf({}) })).toBeUndefined();
  });

  it("no rooms of yours there: nothing to be unread", () => {
    expect(relayRoomUnread({ roomIds: [], activity: {}, lastReadOf: lastReadOf({}) })).toEqual({ unread: false });
  });

  it("one room with a message after the read mark: unread, with the newest unread time in ms", () => {
    expect(relayRoomUnread({ roomIds: ["a", "b", "c"], activity: { a: 500, b: 900, c: 950 }, lastReadOf: lastReadOf({ a: 400, b: 100, c: 990 }) }))
      .toEqual({ unread: true, at: 900_000 });
  });

  it("everything read: not unread", () => {
    expect(relayRoomUnread({ roomIds: ["a"], activity: { a: 500 }, lastReadOf: lastReadOf({ a: 500 }) })).toEqual({ unread: false });
  });

  it("a room the relay said nothing about is not called unread", () => {
    expect(relayRoomUnread({ roomIds: ["quiet"], activity: {}, lastReadOf: lastReadOf({}) })).toEqual({ unread: false });
  });
});
