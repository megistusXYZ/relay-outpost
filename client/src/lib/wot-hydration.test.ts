import { describe, it, expect } from "vitest";
import { planBulkResults, decideScoreRequest, readinessAfterFetch, personalAnswerEffect, scoresWorthSaving } from "./wot-hydration";

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const D = "d".repeat(64);

const results = (entries: [string, number][]) => new Map(entries);
const resolved = (...pks: string[]) => new Set(pks);

// Regression (July 2026): global Meili misses (-1) were written into the shared
// score map as terminal values → every feed/thread author rendered a sticky
// "No data" verdict until a profile visit injected the per-observer score.
describe("planBulkResults — miss handling", () => {
  it("writes global hits as provisional values", () => {
    const plan = planBulkResults([A, B], results([[A, 0.4], [B, 0.02]]), resolved());
    expect(plan.writes.get(A)).toBe(0.4);
    expect(plan.writes.get(B)).toBe(0.02);
  });

  it("never writes a negative miss marker into the map", () => {
    const plan = planBulkResults([A, B], results([[A, -1], [B, 0.4]]), resolved());
    expect(plan.writes.has(A)).toBe(false);
    expect(plan.writes.size).toBe(1);
  });

  it("treats an absent result (chunk failure / cooldown) like a miss — no write", () => {
    const plan = planBulkResults([A], results([]), resolved());
    expect(plan.writes.size).toBe(0);
  });

  it("a zero score is a real value, not a miss", () => {
    const plan = planBulkResults([A], results([[A, 0]]), resolved());
    expect(plan.writes.get(A)).toBe(0);
  });
});

describe("planBulkResults — per-observer refinement queue", () => {
  it("queues every non-resolved author: misses AND provisional hits", () => {
    const plan = planBulkResults([A, B, C], results([[A, 0.4], [B, -1]]), resolved());
    expect(new Set(plan.refine)).toEqual(new Set([A, B, C]));
  });

  it("puts misses ahead of provisional hits (a miss has no dot at all)", () => {
    const plan = planBulkResults([A, B, C], results([[A, 0.4], [B, -1]]), resolved());
    expect(plan.refine.indexOf(B)).toBeLessThan(plan.refine.indexOf(A));
    expect(plan.refine.indexOf(C)).toBeLessThan(plan.refine.indexOf(A));
  });

  it("caps the queue by room, preferring misses over hit refinements", () => {
    const plan = planBulkResults([A, B, C, D], results([[A, 0.4], [B, 0.5], [C, -1]]), resolved(), 2);
    expect(plan.refine).toHaveLength(2);
    // C and D are misses — they win the limited room over A/B refinements.
    expect(new Set(plan.refine)).toEqual(new Set([C, D]));
  });

  it("room of zero (or negative) queues nothing but still writes hits", () => {
    const plan = planBulkResults([A, B], results([[A, 0.4]]), resolved(), 0);
    expect(plan.refine).toHaveLength(0);
    expect(plan.writes.get(A)).toBe(0.4);
    const planNeg = planBulkResults([A], results([]), resolved(), -3);
    expect(planNeg.refine).toHaveLength(0);
  });
});

describe("planBulkResults — per-observer precedence", () => {
  it("skips already-resolved pubkeys entirely: no write, no re-queue", () => {
    // A late global batch response must never clobber a per-observer score
    // that landed while the batch was in flight.
    const plan = planBulkResults([A, B], results([[A, 0.03], [B, 0.4]]), resolved(A));
    expect(plan.writes.has(A)).toBe(false);
    expect(plan.refine).not.toContain(A);
    expect(plan.writes.get(B)).toBe(0.4);
    expect(plan.refine).toContain(B);
  });

  it("de-duplicates repeated request entries", () => {
    const plan = planBulkResults([A, A, B, B], results([[A, 0.4]]), resolved());
    expect(plan.refine).toHaveLength(2);
    expect(plan.writes.size).toBe(1);
  });
});

const NOW = 1_000_000_000;
const COOLDOWN = 10 * 60 * 1000;

const decide = (over: Partial<Parameters<typeof decideScoreRequest>[0]>) =>
  decideScoreRequest({
    existing: undefined,
    resolved: false,
    missAt: undefined,
    now: NOW,
    cooldownMs: COOLDOWN,
    ...over,
  });

describe("decideScoreRequest", () => {
  it("enqueues an unknown pubkey even when the shared map is null/empty", () => {
    // Regression: requestScore early-returned on a null map, leaving
    // single-badge hydration inert until something else created the store.
    expect(decide({})).toBe("enqueue");
  });

  it("skips when a non-negative score is already present (provisional or authoritative)", () => {
    expect(decide({ existing: 0.4 })).toBe("skip");
    expect(decide({ existing: 0 })).toBe("skip");
  });

  it("skips a resolved pubkey that has a score", () => {
    expect(decide({ existing: 0.4, resolved: true })).toBe("skip");
    expect(decide({ resolved: true })).toBe("skip");
  });

  it("skips a terminal miss during its cooldown", () => {
    expect(decide({ resolved: true, missAt: NOW - COOLDOWN + 1 })).toBe("skip");
  });

  it("retries a terminal miss after the cooldown — misses are never permanent", () => {
    expect(decide({ resolved: true, missAt: NOW - COOLDOWN })).toBe("retry");
    expect(decide({ resolved: true, missAt: NOW - COOLDOWN - 1 })).toBe("retry");
  });

  it("treats a legacy negative marker in the map as a retryable miss", () => {
    expect(decide({ existing: -1 })).toBe("retry");
    expect(decide({ existing: -1, missAt: NOW - 1 })).toBe("skip");
    expect(decide({ existing: -1, missAt: NOW - COOLDOWN })).toBe("retry");
  });
});

// Three outcomes of asking the trust service about the viewer's own
// calculation: it has one, it has none, and we never got to ask (sign-in
// failed or the service is down). The third must not read as the second.
describe("readinessAfterFetch", () => {
  const SAVED = "2026-10-27T07:16:46Z";

  it("takes the calculation date the service answered with", () => {
    expect(readinessAfterFetch({ lastCalculated: "2026-12-01T00:00:00Z" }, SAVED)).toEqual({ lastCalculated: "2026-12-01T00:00:00Z", persist: "save" });
  });

  it("clears readiness when the service answered that there is no calculation", () => {
    expect(readinessAfterFetch({ lastCalculated: null }, SAVED)).toEqual({ lastCalculated: null, persist: "clear" });
    expect(readinessAfterFetch({}, SAVED)).toEqual({ lastCalculated: null, persist: "clear" });
  });

  it("keeps what was saved when the service could not be asked", () => {
    expect(readinessAfterFetch(null, SAVED)).toEqual({ lastCalculated: SAVED, persist: "keep" });
    expect(readinessAfterFetch(null, null)).toEqual({ lastCalculated: null, persist: "keep" });
  });
});

// The shared list is a stand-in for the viewer's own network, never a second
// opinion over it. Once the viewer's own trust is ready and it answers "I
// don't know this account", a shared-list score must not keep showing. Seen
// live on 2026-12-06: a wallet-scam reply rendered as Trusted on a shared
// score of 0.92 while the viewer's own network had no score for the author.
describe("personalAnswerEffect", () => {
  it("writes the viewer's own score over anything provisional", () => {
    expect(personalAnswerEffect({ asked: true, influence: 0.3, viewerReady: true })).toBe("write");
    expect(personalAnswerEffect({ asked: true, influence: 0, viewerReady: true })).toBe("write");
  });

  it("drops the shared score when the viewer's own network answers that it doesn't know the account", () => {
    expect(personalAnswerEffect({ asked: true, influence: null, viewerReady: true })).toBe("drop");
  });

  it("keeps the shared score while the viewer has no calculation of their own: then nobody is known", () => {
    expect(personalAnswerEffect({ asked: true, influence: null, viewerReady: false })).toBe("keep");
  });

  it("keeps the shared score when the viewer's network could not be asked", () => {
    expect(personalAnswerEffect({ asked: false, influence: null, viewerReady: true })).toBe("keep");
  });
});

describe("planBulkResults: accounts the viewer's own network doesn't know", () => {
  it("never writes a shared score for them again, and still asks the viewer's network afresh", () => {
    const plan = planBulkResults(["a", "b"], new Map([["a", 0.92], ["b", 0.5]]), new Set(), Infinity, new Set(["a"]));
    expect(plan.writes.has("a")).toBe(false);
    expect(plan.writes.get("b")).toBe(0.5);
    expect(plan.refine).toContain("a");
  });
});

// Only the viewer's own answers are kept between sessions. A shared-list score
// saved to disk came back next session looking settled, was never checked
// against the viewer's own network again, and so stayed "Trusted" for good.
describe("scoresWorthSaving", () => {
  it("leaves out scores that are still only the shared list's", () => {
    const saved = scoresWorthSaving(new Map([["mine", 0.4], ["shared", 0.92]]), new Set(["shared"]));
    expect([...saved]).toEqual([["mine", 0.4]]);
  });
});
