/**
 * "Why this is shown": the one sentence that says what ties a reply's
 * author to the reader, and which of those ties the reader can cut.
 */
import { describe, it, expect } from "vitest";
import { whyShown } from "./why-shown";

const base = { followed: false, standing: "outside" as const, sharedCount: 0, ready: true };

describe("whyShown", () => {
  it("you follow them: that is the reason, whatever else is true", () => {
    expect(whyShown({ ...base, followed: true, sharedCount: 3, standing: "trusted" })).toEqual({ tie: "you-follow", line: "You follow this account." });
  });
  it("people you follow follow them: says how many", () => {
    expect(whyShown({ ...base, sharedCount: 1, standing: "new" })).toEqual({ tie: "shared", line: "1 person you follow follows this account." });
    expect(whyShown({ ...base, sharedCount: 4, standing: "known" })).toEqual({ tie: "shared", line: "4 people you follow follow this account." });
  });
  it("trusted further out, with nobody you follow following them", () => {
    expect(whyShown({ ...base, standing: "trusted" })).toEqual({ tie: "network", line: "Trusted by your network, through people further out than the ones you follow." });
    expect(whyShown({ ...base, standing: "known" })).toEqual({ tie: "network", line: "Known to your network, through people further out than the ones you follow." });
  });
  it("no ties at all: says so plainly", () => {
    expect(whyShown(base)).toEqual({ tie: "none", line: "No ties to you. Nobody you follow follows this account, and your network does not know it." });
  });
  it("flagged with no ties: names the concern", () => {
    expect(whyShown({ ...base, standing: "concerns" })).toEqual({ tie: "none", line: "No ties to you, and your network has concerns about this account." });
  });
  it("a repost by someone you follow is the reason, ahead of looser ties", () => {
    expect(whyShown({ ...base, repostedByFollow: true, sharedCount: 2, standing: "known" })).toEqual({ tie: "reposted", line: "Someone you follow reposted this." });
  });
  it("you follow the author and a follow reposted it: following the author is the reason", () => {
    expect(whyShown({ ...base, followed: true, repostedByFollow: true })).toEqual({ tie: "you-follow", line: "You follow this account." });
  });
  it("before the network has answered it does not claim there are no ties", () => {
    expect(whyShown({ ...base, standing: "unknown", ready: false })).toEqual({ tie: "checking", line: "Still checking who in your network knows this account." });
  });
});
