/**
 * "Why this is shown": what ties a post's or a reply's author to the reader,
 * in one sentence. A thread or a wider feed can hold a stranger's words; this
 * says whether anything of the reader's own brought them closer, and so
 * whether there is a follow they could cut.
 *
 * "Still checking" is its own answer: until the reader's follow lists and
 * network have loaded, having found no tie is not the same as there being none.
 */
import type { FollowerStanding } from "./follower-standing";

export type WhyShownTie = "you-follow" | "reposted" | "shared" | "network" | "none" | "checking";

export function whyShown(o: {
  /** The reader follows the author. */
  followed: boolean;
  standing: FollowerStanding;
  /** How many of the people the reader follows follow the author. */
  sharedCount: number;
  /** The reader's follow lists and network have loaded. */
  ready: boolean;
  /** Someone the reader follows reposted it into the feed being read. */
  repostedByFollow?: boolean;
}): { tie: WhyShownTie; line: string } {
  if (o.followed) return { tie: "you-follow", line: "You follow this account." };
  if (o.repostedByFollow) return { tie: "reposted", line: "Someone you follow reposted this." };
  if (o.sharedCount > 0) {
    return { tie: "shared", line: o.sharedCount === 1 ? "1 person you follow follows this account." : `${o.sharedCount} people you follow follow this account.` };
  }
  if (o.standing === "trusted" || o.standing === "known") {
    return { tie: "network", line: `${o.standing === "trusted" ? "Trusted by" : "Known to"} your network, through people further out than the ones you follow.` };
  }
  if (!o.ready || o.standing === "unknown") return { tie: "checking", line: "Still checking who in your network knows this account." };
  if (o.standing === "concerns") return { tie: "none", line: "No ties to you, and your network has concerns about this account." };
  return { tie: "none", line: "No ties to you. Nobody you follow follows this account, and your network does not know it." };
}
