import { describe, it, expect } from "vitest";
import { replyPlace, replyRaisesBadge, isReplyBait, holdsBackInThread , isPitchWithLink, repeatedPitchSites } from "./reply-standing";

const base = { standing: "outside" as const, followed: false, addressed: false, shown: false, content: "loved your post about relays" };

describe("replyPlace: where a reply or mention goes in Activity", () => {
  it("someone you follow comes through, whatever they say", () => {
    expect(replyPlace({ ...base, followed: true, standing: "new", content: "did you see that fake ETH giveaway?" })).toBe("activity");
  });
  it("someone your network trusts or knows comes through", () => {
    expect(replyPlace({ ...base, standing: "trusted" })).toBe("activity");
    expect(replyPlace({ ...base, standing: "known" })).toBe("activity");
  });
  it("someone followed by people you follow has ties, and comes through", () => {
    expect(replyPlace({ ...base, standing: "new" })).toBe("activity");
  });
  it("a stranger with ordinary words is kept in the no-ties row, not Activity", () => {
    expect(replyPlace(base)).toBe("no-ties");
  });
  it("a stranger is not let through just because the network has not answered yet", () => {
    expect(replyPlace({ ...base, standing: "unknown" })).toBe("no-ties");
  });
  it("someone you wrote to first comes through: you started it", () => {
    expect(replyPlace({ ...base, addressed: true })).toBe("activity");
  });
  it("someone you chose to show comes through from then on", () => {
    expect(replyPlace({ ...base, shown: true })).toBe("activity");
  });
  it("an account your network has concerns about is filtered, even if you wrote to it or chose to show it", () => {
    expect(replyPlace({ ...base, standing: "concerns", addressed: true, shown: true })).toBe("filtered");
  });
  it("bait from a stranger is filtered", () => {
    expect(replyPlace({ ...base, content: "🎁 Exclusive ETH Giveaway: Instant check for eligibility" })).toBe("filtered");
  });
  it("bait from someone with only loose ties is filtered too", () => {
    expect(replyPlace({ ...base, standing: "new", content: "⚡ Claim your ETH Bonus! See if you are eligible" })).toBe("filtered");
  });
  it("only what is in Activity raises the badge", () => {
    expect(replyRaisesBadge("activity")).toBe(true);
    expect(replyRaisesBadge("no-ties")).toBe(false);
    expect(replyRaisesBadge("filtered")).toBe(false);
  });
});

describe("isReplyBait: the words reply spam uses", () => {
  it.each([
    "🎁 Exclusive ETH Giveaway: Instant check for holders",
    "⚡ Claim your ETH Bonus! See if you are eligible now",
    "💎 Private AI Liquidity Bond — Eligibility Check",
    "📊 Eligibility confirmed. Damus Airdrop is ready. https://damus.live/",
    "Check if you're eligible for the BTC bonus",
  ])("catches %s", (text) => { expect(isReplyBait(text)).toBe(true); });
  it.each([
    "thanks",
    "loved your post about relays!",
    "I'm not eligible to vote there, sadly",
    "we gave away the old couch last week",
    "what's the bond between those two characters?",
  ])("leaves %s alone", (text) => { expect(isReplyBait(text)).toBe(false); });
});

describe("holdsBackInThread", () => {
  const BAIT = "💎 Free ETH Drop is LIVE.\nVerify your on-chain activity to claim your allocation.\n\nVerify here:\nhttps://ai.evmnest.cc/?ref=etvegk";
  const base = { standing: "outside" as const, followed: false, mine: false, content: BAIT };

  it("holds back the bait a stranger leaves under anyone's post", () => {
    expect(holdsBackInThread(base)).toBe(true);
    expect(holdsBackInThread({ ...base, standing: "unknown" })).toBe(true);
    expect(holdsBackInThread({ ...base, standing: "new" })).toBe(true);
  });

  it("leaves a stranger's ordinary reply to the trust level", () => {
    expect(holdsBackInThread({ ...base, content: "Emphasis on the \"most\" of the stack?" })).toBe(false);
  });

  it("never holds back you, someone you follow, or someone your network knows", () => {
    expect(holdsBackInThread({ ...base, mine: true })).toBe(false);
    expect(holdsBackInThread({ ...base, followed: true })).toBe(false);
    expect(holdsBackInThread({ ...base, standing: "known" })).toBe(false);
    expect(holdsBackInThread({ ...base, standing: "trusted" })).toBe(false);
  });
});

// The family seen on 2026-12-06: the headline changes every time, the shape does not.
const REWARD = "🔥 ETH Reward Alert:\nVerify your on-chain activity to claim your allocation.\n\nScan wallet:\nhttps://ai.evmnest.cc/?ref=fzpezy";
const SNAPSHOT = "🚨 Wallet Snapshot Ready:\nCheck if your wallet qualifies for the latest reward pool.\n\nClaim now:\nhttps://ai.evmnest.cc/?ref=indlye";

describe("isReplyBait: the shape of a pitch, whatever its words", () => {
  it.each([REWARD, SNAPSHOT])("catches a reworded pitch: %s", (text) => { expect(isReplyBait(text)).toBe(true); });

  it("catches a short pitch whose one link carries a referral code, in words never seen before", () => {
    expect(isReplyBait("🌙 Moonpass is open for early members.\n\nJoin here:\nhttps://moonpass.example/?ref=abc123")).toBe(true);
    expect(isReplyBait("Fresh round just opened 👉 https://quickround.example/start?referral=zz91")).toBe(true);
  });

  it("catches claim-and-wallet talk that ends in a link, with no referral code", () => {
    expect(isReplyBait("Your wallet qualifies for the reward pool. Claim now: https://pool.example/")).toBe(true);
  });

  it.each([
    "Here is the talk I mentioned: https://example.org/talks/relays",
    "I wrote about my wallet setup here https://blog.example/wallet-setup",
    "which wallet do you use? I lost my rewards card again",
    "claim your allocation of patience, this thread is long",
    "Docs: https://example.org/a and the issue: https://example.org/b",
  ])("leaves %s alone", (text) => { expect(isReplyBait(text)).toBe(false); });

  it("a long piece of writing with a referral link is not a pitch", () => {
    const long = "I have used this for two years and here is everything I learned about it. ".repeat(8) + "https://shop.example/?ref=me";
    expect(isPitchWithLink(long)).toBe(false);
  });
});

describe("repeatedPitchSites: the same site from several strangers in one thread", () => {
  const stranger = (author: string, content: string) => ({ author, content, noTies: true });

  it("names a site two different strangers both link to its front door", () => {
    const sites = repeatedPitchSites([
      stranger("a", "Look at this https://newsite.example/"),
      stranger("b", "so good!! https://newsite.example"),
      stranger("c", "unrelated https://other.example/"),
    ]);
    expect([...sites]).toEqual(["newsite.example"]);
  });

  it("one stranger posting it twice is not a repeat", () => {
    expect(repeatedPitchSites([stranger("a", "https://newsite.example/"), stranger("a", "again https://newsite.example/")]).size).toBe(0);
  });

  it("people with ties do not count toward it", () => {
    expect(repeatedPitchSites([stranger("a", "https://newsite.example/"), { author: "b", content: "https://newsite.example/", noTies: false }]).size).toBe(0);
  });

  it("two strangers linking different pages of one site are just talking about it", () => {
    expect(repeatedPitchSites([stranger("a", "https://video.example/watch?v=1"), stranger("b", "https://video.example/watch?v=2")]).size).toBe(0);
  });
});

describe("holdsBackInThread: a repeated site", () => {
  const base = { standing: "outside" as const, followed: false, mine: false, content: "so good!! https://newsite.example" };
  it("holds back a stranger's reply linking a site the thread's strangers repeat", () => {
    expect(holdsBackInThread({ ...base, repeatedSites: new Set(["newsite.example"]) })).toBe(true);
  });
  it("does not without the repeat, and never for someone you follow", () => {
    expect(holdsBackInThread(base)).toBe(false);
    expect(holdsBackInThread({ ...base, followed: true, repeatedSites: new Set(["newsite.example"]) })).toBe(false);
  });
});
