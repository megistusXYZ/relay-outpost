import { describe, expect, it } from "vitest";
import { FUTURE_SLACK_S, isFutureDated, withoutFutureDated } from "./future-dated";

const NOW_MS = Date.UTC(2026, 11, 7, 12, 0, 0);
const NOW_S = NOW_MS / 1000;
const at = (s: number) => ({ id: String(s), created_at: s });

describe("a post dated in the future", () => {
  it("the allowance for a clock that runs a little fast is ten minutes", () => {
    expect(FUTURE_SLACK_S).toBe(600);
  });

  it("is held back when dated more than ten minutes ahead", () => {
    expect(isFutureDated(at(NOW_S + 2 * 86400), NOW_MS)).toBe(true);
    expect(isFutureDated(at(NOW_S + 601), NOW_MS)).toBe(true);
  });

  it("is kept when dated now, in the past, or within the allowance", () => {
    expect(isFutureDated(at(NOW_S), NOW_MS)).toBe(false);
    expect(isFutureDated(at(NOW_S - 5000), NOW_MS)).toBe(false);
    expect(isFutureDated(at(NOW_S + 600), NOW_MS)).toBe(false);
  });

  it("a feed keeps its order and loses only the future-dated posts", () => {
    const feed = [at(NOW_S + 86400), at(NOW_S - 10), at(NOW_S + 900), at(NOW_S - 20)];
    expect(withoutFutureDated(feed, NOW_MS).map((e) => e.created_at)).toEqual([NOW_S - 10, NOW_S - 20]);
  });

  it("the same post is shown once its date has passed", () => {
    const post = at(NOW_S + 3600);
    expect(withoutFutureDated([post], NOW_MS)).toEqual([]);
    expect(withoutFutureDated([post], NOW_MS + 3600_000)).toEqual([post]);
  });
});
