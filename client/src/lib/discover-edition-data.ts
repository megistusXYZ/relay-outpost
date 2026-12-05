/**
 * Data for the daily edition's "From your people" (lib/discover-edition.ts).
 * Only people the reader follows are asked for, so the section is the same
 * with the wider network on or off; which relays are asked follows that
 * switch (getRelaysForPurpose).
 */
import type { Event, Filter } from "nostr-tools";
import { queryAnswered, type Reached } from "./relay-reach";
import { getRelaysForPurpose } from "./nostr";

export const PEOPLE_POSTS_SHOWN = 3;
const DAY_SECONDS = 24 * 60 * 60;

const isReply = (e: Event) => e.tags.some((t) => t[0] === "e");

/** Newest first, one post per person, no replies, nothing blank. */
export function pickPeoplePosts(events: readonly Event[], max: number = PEOPLE_POSTS_SHOWN): Event[] {
  const seenIds = new Set<string>();
  const seenAuthors = new Set<string>();
  const out: Event[] = [];
  for (const e of [...events].sort((a, b) => b.created_at - a.created_at)) {
    if (seenIds.has(e.id)) continue;
    seenIds.add(e.id);
    if (isReply(e) || !e.content.trim() || seenAuthors.has(e.pubkey)) continue;
    seenAuthors.add(e.pubkey);
    out.push(e);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * The last day's posts by the people you follow. `reached` is false when no
 * relay gave its own answer: an empty list then says nothing about the day.
 */
export async function fetchPeoplePosts(follows: readonly string[]): Promise<Reached<Event[]>> {
  if (follows.length === 0) return { data: [], reached: true };
  try {
    const since = Math.floor(Date.now() / 1000) - DAY_SECONDS;
    const filter: Filter = { kinds: [1], authors: follows.slice(0, 200), since, limit: 60 };
    const { events, answered } = await queryAnswered(getRelaysForPurpose("notes"), filter, 10_000);
    return { data: answered ? pickPeoplePosts(events as Event[]) : [], reached: answered };
  } catch {
    return { data: [], reached: false };
  }
}
