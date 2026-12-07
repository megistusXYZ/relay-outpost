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
  /\breward pool\b/i,
  /\bwallet (qualifies|snapshot)\b/i,
  /\bscan (your )?wallet\b/i,
  /\bverify your on-?chain\b/i,
];

// Spam rewrites its headline every time; what it cannot change is its shape:
// a few lines that talk about claiming something, ending in one link, often
// with the sender's referral code on it. These read the shape.
const LINK = /https?:\/\/[^\s<>"')\]]+/gi;
const REFERRAL_KEYS = new Set(["ref", "referral", "referrer", "refcode", "ref_code", "aff", "affiliate", "promo"]);
const PITCH_CUES = [/\bclaim/i, /\brewards?\b/i, /\ballocation/i, /\bwallets?\b/i, /\bsnapshot/i, /\bqualif/i, /\beligib/i, /\bon-?chain\b/i, /\bverify\b/i, /\bbonus/i, /\bpayout/i];
/** Longer than this and it is writing, not a pitch. */
const PITCH_MAX_WORDS_LENGTH = 280;

export function linksIn(content: string): URL[] {
  const out: URL[] = [];
  for (const raw of content.match(LINK) ?? []) {
    try { out.push(new URL(raw.replace(/[.,;:!?]+$/, ""))); } catch { /* not a link after all */ }
  }
  return out;
}
const siteOf = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, "");
const isFrontDoor = (u: URL) => u.pathname === "" || u.pathname === "/";

/**
 * A short message that points at exactly one site and either carries a
 * referral code on the link or talks the way claim-your-reward pitches do.
 */
export function isPitchWithLink(content: string): boolean {
  const links = linksIn(content);
  if (new Set(links.map(siteOf)).size !== 1) return false;
  const words = content.replace(LINK, " ").trim();
  if (words.length > PITCH_MAX_WORDS_LENGTH) return false;
  if (links.some((u) => [...u.searchParams.keys()].some((k) => REFERRAL_KEYS.has(k.toLowerCase())))) return true;
  return PITCH_CUES.filter((re) => re.test(words)).length >= 2;
}

/**
 * Sites that two or more different people with no ties link to the front door
 * of in one thread. People discussing a site link its pages; accounts pushing
 * one link its front door, each with their own code.
 */
export function repeatedPitchSites(replies: readonly { author: string; content: string; noTies: boolean }[]): Set<string> {
  const by = new Map<string, Set<string>>();
  for (const r of replies) {
    if (!r.noTies) continue;
    for (const u of linksIn(r.content)) {
      if (!isFrontDoor(u)) continue;
      const site = siteOf(u);
      if (!by.has(site)) by.set(site, new Set());
      by.get(site)!.add(r.author);
    }
  }
  return new Set([...by].filter(([, authors]) => authors.size >= 2).map(([site]) => site));
}

function linksRepeatedSite(content: string, repeated: ReadonlySet<string> | undefined): boolean {
  if (!repeated || repeated.size === 0) return false;
  return linksIn(content).some((u) => isFrontDoor(u) && repeated.has(siteOf(u)));
}

/** Does this read as the bait reply spam uses? Only ever applied to people without a strong tie. */
export function isReplyBait(content: string): boolean {
  return isPromoBait(content) || REPLY_BAIT.some((re) => re.test(content)) || isPitchWithLink(content);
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
 * stranger is left to the reader's trust level; this reads the wording, the
 * shape, and whether the thread's strangers keep linking the same site.
 */
export function holdsBackInThread(o: {
  standing: FollowerStanding;
  followed: boolean;
  /** The reader wrote it. */
  mine: boolean;
  content: string;
  /** From repeatedPitchSites, for the thread being read. */
  repeatedSites?: ReadonlySet<string>;
}): boolean {
  if (o.mine || o.followed) return false;
  if (o.standing === "trusted" || o.standing === "known") return false;
  return isReplyBait(o.content) || linksRepeatedSite(o.content, o.repeatedSites);
}

/** No strong tie to the reader: the people the thread rules above apply to. */
export function hasNoStrongTie(o: { standing: FollowerStanding; followed: boolean; mine: boolean }): boolean {
  return !o.mine && !o.followed && o.standing !== "trusted" && o.standing !== "known";
}
