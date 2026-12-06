/**
 * What Search shows before anything is typed (owner, 2026-12-06): your recent
 * searches, who is live, the hashtags your circle uses, and people to meet.
 * In that order, and a row with nothing in it is left out. Every row is built
 * from the reader's own people; with the wider network off, nobody else.
 */

/** A tag longer than this is a sentence someone put a # in front of. */
const MAX_TAG_LENGTH = 30;
/** One person using a tag is a habit; two is a topic. */
const MIN_PEOPLE = 2;
/** Below this many follows, two of them agreeing is too much to ask. */
const SMALL_CIRCLE = 10;

/** How many of your people it takes: two, or one while your circle is small. */
export function minPeopleFor(followCount: number): number {
  return followCount < SMALL_CIRCLE ? 1 : MIN_PEOPLE;
}

export function circleHashtags(
  events: readonly { pubkey: string; tags: string[][] }[],
  opts: { me: string | null | undefined; limit: number; minPeople?: number },
): { tag: string; people: number }[] {
  const users = new Map<string, Set<string>>();
  for (const e of events) {
    if (e.pubkey === opts.me) continue;
    for (const t of e.tags) {
      if (t[0] !== "t" || typeof t[1] !== "string") continue;
      const tag = t[1].trim().toLowerCase();
      if (!tag || tag.length > MAX_TAG_LENGTH) continue;
      let s = users.get(tag);
      if (!s) { s = new Set(); users.set(tag, s); }
      s.add(e.pubkey);
    }
  }
  return Array.from(users.entries())
    .filter(([, s]) => s.size >= (opts.minPeople ?? MIN_PEOPLE))
    .map(([tag, s]) => ({ tag, people: s.size }))
    .sort((a, b) => b.people - a.people)
    .slice(0, opts.limit);
}

export function peopleToMeet(
  /** Person -> how many of the people you follow follow them. */
  fofCounts: ReadonlyMap<string, number>,
  opts: {
    me: string | null | undefined;
    isFollowed: (pk: string) => boolean;
    isHidden: (pk: string) => boolean;
    limit: number;
    minPeople?: number;
    /** Trust score, when known: breaks a tie between people equally followed. */
    scoreOf?: (pk: string) => number | undefined;
  },
): string[] {
  const min = opts.minPeople ?? MIN_PEOPLE;
  const score = (pk: string) => opts.scoreOf?.(pk) ?? 0;
  return Array.from(fofCounts.entries())
    .filter(([pk, n]) => n >= min && pk !== opts.me && !opts.isFollowed(pk) && !opts.isHidden(pk))
    .sort((a, b) => b[1] - a[1] || score(b[0]) - score(a[0]))
    .slice(0, opts.limit)
    .map(([pk]) => pk);
}

/** 0 = someone you follow, 1 = someone your network vouches for, null = not shown. */
export function liveRank(
  host: string,
  s: { isFollowed: (pk: string) => boolean; isVouched: (pk: string) => boolean; widerNetworkOn: boolean },
): 0 | 1 | null {
  if (s.isFollowed(host)) return 0;
  if (s.widerNetworkOn && s.isVouched(host)) return 1;
  return null;
}

/** "Followed by Bo and 3 others": names are of people you follow, total is how many of them. */
export function sharedLine(names: readonly string[], total: number): string {
  if (total <= 0) return "";
  if (names.length === 0) return `Followed by ${total} ${total === 1 ? "person" : "people"} you follow`;
  if (total === 1) return `Followed by ${names[0]}`;
  if (total === 2 && names.length >= 2) return `Followed by ${names[0]} and ${names[1]}`;
  const rest = total - 1;
  return `Followed by ${names[0]} and ${rest} ${rest === 1 ? "other" : "others"}`;
}

export type LandingRow = "recent" | "live" | "hashtags" | "people";
const ORDER: LandingRow[] = ["recent", "live", "hashtags", "people"];

export function landingRows(counts: Record<LandingRow, number>): LandingRow[] {
  return ORDER.filter((r) => counts[r] > 0);
}
