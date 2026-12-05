/**
 * "From your people": the newest posts by people you follow, one per person,
 * never a reply, and honest about whether the relays answered.
 */
import { describe, it, expect, vi } from "vitest";

const queryAnswered = vi.fn();
vi.mock("./relay-reach", () => ({ queryAnswered: (...a: unknown[]) => queryAnswered(...a) }));
vi.mock("./nostr", () => ({ getRelaysForPurpose: () => ["wss://one.test"] }));

import { pickPeoplePosts, fetchPeoplePosts, PEOPLE_POSTS_SHOWN } from "./discover-edition-data";

const post = (id: string, pubkey: string, created_at: number, content = "hello", tags: string[][] = []) =>
  ({ id, pubkey, created_at, content, tags, kind: 1, sig: "" });

describe("pickPeoplePosts", () => {
  it("shows the newest first, one post per person", () => {
    const got = pickPeoplePosts([post("a1", "A", 10), post("b1", "B", 30), post("a2", "A", 20), post("c1", "C", 5)]);
    expect(got.map((e) => e.id)).toEqual(["b1", "a2", "c1"]);
  });

  it("leaves out replies and posts with nothing in them", () => {
    const got = pickPeoplePosts([
      post("r", "A", 50, "a reply", [["e", "x", "", "root"]]),
      post("blank", "B", 40, "   "),
      post("ok", "C", 30),
    ]);
    expect(got.map((e) => e.id)).toEqual(["ok"]);
  });

  it("stops at the number the section shows", () => {
    const many = Array.from({ length: 9 }, (_, i) => post(`p${i}`, `author${i}`, 100 - i));
    expect(pickPeoplePosts(many)).toHaveLength(PEOPLE_POSTS_SHOWN);
  });

  it("drops the same post arriving twice", () => {
    expect(pickPeoplePosts([post("a", "A", 10), post("a", "A", 10)])).toHaveLength(1);
  });
});

describe("fetchPeoplePosts", () => {
  it("asks nobody and claims nothing unreachable when you follow no one", async () => {
    queryAnswered.mockClear();
    expect(await fetchPeoplePosts([])).toEqual({ data: [], reached: true });
    expect(queryAnswered).not.toHaveBeenCalled();
  });

  it("asks only for posts by the people you follow", async () => {
    queryAnswered.mockResolvedValueOnce({ events: [post("a", "A", 10)], answered: true });
    const got = await fetchPeoplePosts(["A", "B"]);
    expect(got.reached).toBe(true);
    expect(got.data.map((e) => e.id)).toEqual(["a"]);
    const filter = queryAnswered.mock.calls.at(-1)![1] as { kinds: number[]; authors: string[] };
    expect(filter.kinds).toEqual([1]);
    expect(filter.authors).toEqual(["A", "B"]);
  });

  it("says it could not ask when no relay answered", async () => {
    queryAnswered.mockResolvedValueOnce({ events: [], answered: false });
    expect(await fetchPeoplePosts(["A"])).toEqual({ data: [], reached: false });
  });

  it("says it could not ask when the lookup throws", async () => {
    queryAnswered.mockRejectedValueOnce(new Error("socket"));
    expect(await fetchPeoplePosts(["A"])).toEqual({ data: [], reached: false });
  });
});
