import { describe, it, expect } from "vitest";
import { isHiddenByTrust, foldsUnknownReply } from "./trust-filter";
import type { SignalTier } from "./graperank";

const tiers = (...t: SignalTier[]) => new Set<SignalTier>(t);

// Regression: flagged accounts were leaking through outpost trust filters because
// getSignalTier only maps influence and never returns "flagged", so excluding the
// "flagged" tier did nothing. isHiddenByTrust now takes an explicit `flagged` flag.
describe("isHiddenByTrust — flagged handling", () => {
  it("hides a flagged account when 'flagged' is excluded, even with high influence", () => {
    expect(isHiddenByTrust({ enabled: true, excludedTiers: tiers("flagged"), influence: 0.9, flagged: true, resolved: true })).toBe(true);
  });

  it("hides a flagged account when 'flagged' is excluded even before its score resolves", () => {
    expect(isHiddenByTrust({ enabled: true, excludedTiers: tiers("flagged"), influence: null, flagged: true, resolved: false })).toBe(true);
  });

  it("does NOT hide a flagged account when 'flagged' is not in the excluded set", () => {
    expect(isHiddenByTrust({ enabled: true, excludedTiers: tiers("weak"), influence: 0.9, flagged: true, resolved: true })).toBe(false);
  });

  it("does NOT hide a non-flagged account just because 'flagged' is excluded", () => {
    expect(isHiddenByTrust({ enabled: true, excludedTiers: tiers("flagged"), influence: 0.9, flagged: false, resolved: true })).toBe(false);
  });
});

describe("isHiddenByTrust — guards (unchanged behavior)", () => {
  it("returns false when the filter is disabled", () => {
    expect(isHiddenByTrust({ enabled: false, excludedTiers: tiers("flagged"), influence: null, flagged: true, resolved: true })).toBe(false);
  });

  it("returns false when no tiers are excluded", () => {
    expect(isHiddenByTrust({ enabled: true, excludedTiers: tiers(), influence: null, flagged: true, resolved: true })).toBe(false);
  });

  it("keeps an unresolved unknown-influence account visible (grace window)", () => {
    expect(isHiddenByTrust({ enabled: true, excludedTiers: tiers("none"), influence: null, flagged: false, resolved: false })).toBe(false);
  });

  it("hides a resolved unknown-influence account when 'none' is excluded", () => {
    expect(isHiddenByTrust({ enabled: true, excludedTiers: tiers("none"), influence: null, flagged: false, resolved: true })).toBe(true);
  });
});

// Careful says "Also hides accounts your network doesn't know yet". In a
// thread that means a reply from an account with no trust data at all folds
// away (owner, 2026-12-06): that is where brand-new spam accounts land.
describe("foldsUnknownReply", () => {
  const careful = { excludedTiers: new Set<SignalTier>(["flagged", "none", "weak"]), enabled: true, ready: true };
  const reply = { influence: null, inYourCircle: false };

  it("folds a reply from an account with no trust data on Careful", () => {
    expect(foldsUnknownReply({ ...careful, ...reply })).toBe(true);
  });

  it("never folds you or the people you follow", () => {
    expect(foldsUnknownReply({ ...careful, ...reply, inYourCircle: true })).toBe(false);
  });

  it("leaves a scored account to the trust levels, even a zero", () => {
    expect(foldsUnknownReply({ ...careful, influence: 0, inYourCircle: false })).toBe(false);
    expect(foldsUnknownReply({ ...careful, influence: 0.4, inYourCircle: false })).toBe(false);
  });

  it("does nothing on Balanced or See everything", () => {
    expect(foldsUnknownReply({ ...careful, ...reply, excludedTiers: new Set<SignalTier>(["flagged"]) })).toBe(false);
    expect(foldsUnknownReply({ ...careful, ...reply, excludedTiers: new Set<SignalTier>(), enabled: false })).toBe(false);
  });

  it("does nothing until the viewer's own trust is ready: no data then says nothing about the author", () => {
    expect(foldsUnknownReply({ ...careful, ...reply, ready: false })).toBe(false);
  });
});
