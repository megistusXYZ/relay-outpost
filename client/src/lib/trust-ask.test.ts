import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { someoneToAskAbout } from "./trust-ask";

const me = "a".repeat(64);
const friend = "b".repeat(64);

describe("when the trust service is asked", () => {
  it("not while the account follows nobody and the wider network is off", () => {
    expect(someoneToAskAbout({ pubkey: me, follows: [], widerNetworkOn: false })).toBe(false);
  });

  it("following only yourself is still nobody", () => {
    expect(someoneToAskAbout({ pubkey: me, follows: [me], widerNetworkOn: false })).toBe(false);
  });

  it("once the account follows someone", () => {
    expect(someoneToAskAbout({ pubkey: me, follows: [me, friend], widerNetworkOn: false })).toBe(true);
  });

  it("once the wider network is on, even with nobody followed", () => {
    expect(someoneToAskAbout({ pubkey: me, follows: [], widerNetworkOn: true })).toBe(true);
  });

  it("never without an account", () => {
    expect(someoneToAskAbout({ pubkey: null, follows: [friend], widerNetworkOn: true })).toBe(false);
  });
});

// Backstop for the browser check: every path that starts a lookup goes through
// the one rule, so a new path cannot ask early by reading the plain switch.
describe("the trust lookups wait for the rule", () => {
  const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8");

  it("the scores provider reads the plain switch only to derive the rule", () => {
    const src = read("contexts", "GrapeRankScoresContext.tsx");
    expect(src).toMatch(/const asking = wotEnabled && someoneToAskAbout\(/);
    const body = src.slice(src.indexOf("const asking = "));
    const plain = body.match(/\(!pubkey \|\| !wotEnabled\)|!wotEnabled \|\| !pubkey|!pubkey \|\| !wotEnabled\)/g) ?? [];
    expect(plain).toEqual([]);
  });

  it("a profile and its trust card ask only when the provider does", () => {
    expect(read("pages", "Profile.tsx")).toMatch(/useGrapeRank\(trustAsking \? /);
    const card = read("components", "NetworkSignalCard.tsx");
    expect(card).toMatch(/prefetchedScore !== undefined \|\| !trustAsking \? null : targetPubkey/);
    expect(card).toMatch(/isOwnProfile && trustAsking \? observerPubkey : null/);
  });
});
