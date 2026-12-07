/**
 * Where a reply or a mention goes in Activity (owner, 2026-12-06).
 *
 * A post can be answered by anyone, and the first answers to arrive are often
 * from accounts that answer everybody: giveaways, bonuses, "eligibility
 * checks". So a reply reaches the account's attention (the open sections of
 * Activity, the badge) only from someone with a tie to it:
 *
 *  - someone it follows;
 *  - someone it wrote to first, or chose to show;
 *  - someone its network trusts or knows, or who is followed by people it
 *    follows.
 *
 * Everyone else is kept in one quiet row, "From people with no ties": never
 * deleted, never counted, one tap away. That includes people the network has
 * not answered about yet; they move up by themselves when it does.
 *
 * Likely spam goes to Filtered instead: an account the network has concerns
 * about, whatever it says, and bait wording from anyone who is not followed,
 * trusted or known. Someone the account follows is never filtered.
 *
 * Reactions, reposts, zaps and follows are not decided here. Pure.
 */
import type { FollowerStanding } from "./follower-standing";
import { isPromoBait } from "./discover-curation";

export type ReplyPlace = "activity" | "no-ties" | "filtered";

const REPLY_BAIT = [
  /\bgiveaways?\b/i,
  /\bclaim your\b.{0,30}\b(bonus|prize|eth|btc|usdt|sol|crypto)\b/i,
  /\b(see|check) if you(?:'re| are) eligible\b/i,
  /\beligibility (check|confirmed)\b/i,
  /\b(eth|btc|usdt|sol|crypto|token)s? (bonus|drop)\b/i,
];

/** Does this read as the bait reply spam uses? Only ever applied to people without a strong tie. */
export function isReplyBait(content: string): boolean {
  return isPromoBait(content) || REPLY_BAIT.some((re) => re.test(content));
}

export function replyPlace(o: {
  /** How the account's network sees the sender (lib/follower-standing.ts). */
  standing: FollowerStanding;
  followed: boolean;
  /** The account wrote to this person first. */
  addressed: boolean;
  /** The account chose "Show in Activity" for this person. */
  shown: boolean;
  content: string;
}): ReplyPlace {
  if (o.followed) return "activity";
  if (o.standing === "concerns") return "filtered";
  if (o.standing === "trusted" || o.standing === "known") return "activity";
  if (isReplyBait(o.content)) return "filtered";
  if (o.addressed || o.shown || o.standing === "new") return "activity";
  return "no-ties";
}

export function replyRaisesBadge(place: ReplyPlace): boolean {
  return place === "activity";
}

/**
 * In a thread, under anyone's post: bait from someone with no strong tie to
 * the reader is held back behind a "Show" row. An ordinary reply from a
 * stranger is left to the reader's trust level; this only reads the wording.
 */
export function holdsBackInThread(o: {
  standing: FollowerStanding;
  followed: boolean;
  /** The reader wrote it. */
  mine: boolean;
  content: string;
}): boolean {
  if (o.mine || o.followed) return false;
  if (o.standing === "trusted" || o.standing === "known") return false;
  return isReplyBait(o.content);
}
