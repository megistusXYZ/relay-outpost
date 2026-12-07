/**
 * Which events Search shows, in what order, and where they come from.
 *
 * Events come in the same three bands as people: your people's, then events
 * your network vouches for or that sit in one of your communities, and the
 * rest folded away until asked for. A flagged host's event is never shown.
 * With the wider network off there is no third band and no second one beyond
 * your communities.
 *
 * Inside a band events run by date: happening now, today, this week, later.
 * Nothing upcoming is cut off by a window; past events are kept apart.
 *
 * A search asks the search relay, which matches on its side and ranks through
 * the reader's own network. Ordinary relays do not search, so they are asked
 * for what they hold and matched here: that is the backup, and it stays
 * incomplete (a relay hands over its newest few hundred, not all of them).
 */
import type { Event, Filter } from "nostr-tools";
import type { CalendarEventData } from "./calendar-events";
import { DEFAULT_LENS } from "@shared/default-lens";

export type FoundEvent = Pick<
  CalendarEventData,
  "id" | "pubkey" | "dTag" | "kind" | "title" | "description" | "hashtags" | "location" | "startDate" | "startTime" | "endDate" | "endTime"
> & { createdAt: number };

export interface EventSignals {
  me: string | null | undefined;
  isFollowed: (pubkey: string) => boolean;
  /** Followed by your people, or trusted by your own network. */
  isVouched: (pubkey: string) => boolean;
  isFlagged: (pubkey: string) => boolean;
  /** The event is held by one of the reader's communities. */
  inCommunity: (eventId: string) => boolean;
  widerNetworkOn: boolean;
}

export function bandEvents<T extends FoundEvent>(
  events: readonly T[],
  s: EventSignals,
): { yours: T[]; shown: T[]; folded: T[] } {
  // An event is addressable: an edit replaces it. Keep the latest copy, in the
  // place the first one arrived.
  const latest = new Map<string, T>();
  for (const e of events) {
    const key = `${e.kind}:${e.pubkey}:${e.dTag}`;
    const have = latest.get(key);
    if (!have || e.createdAt > have.createdAt) latest.set(key, e);
  }
  const yours: T[] = [];
  const shown: T[] = [];
  const folded: T[] = [];
  latest.forEach((e) => {
    if (s.isFlagged(e.pubkey)) return;
    if (e.pubkey === s.me || s.isFollowed(e.pubkey)) yours.push(e);
    else if (s.inCommunity(e.id) || (s.widerNetworkOn && s.isVouched(e.pubkey))) shown.push(e);
    else if (s.widerNetworkOn) folded.push(e);
  });
  return { yours, shown, folded };
}

const DAY_MS = 86_400_000;

function localMidnight(day: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(day.trim());
  if (!m) return null;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Number.isNaN(t) ? null : t;
}

/** When an event starts and ends, in ms. Null when it carries no usable date. */
export function eventSpan(e: FoundEvent): { start: number; end: number } | null {
  if (e.startTime) {
    const start = e.startTime * 1000;
    const end = e.endTime && e.endTime * 1000 > start ? e.endTime * 1000 : start;
    return { start, end };
  }
  if (e.startDate) {
    const start = localMidnight(e.startDate);
    if (start === null) return null;
    // NIP-52: a date event's end is exclusive; without one it lasts its day.
    const end = e.endDate ? localMidnight(e.endDate) : null;
    return { start, end: end !== null && end > start ? end : start + DAY_MS };
  }
  return null;
}

export interface EventSections<T> { happening: T[]; today: T[]; week: T[]; later: T[]; past: T[] }

export function eventSections<T extends FoundEvent>(events: readonly T[], now: number): EventSections<T> {
  const d = new Date(now);
  const tomorrow = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const weekEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getTime();
  const out: EventSections<T> = { happening: [], today: [], week: [], later: [], past: [] };
  const undated: T[] = [];
  const startOf = new Map<T, number>();
  for (const e of events) {
    const span = eventSpan(e);
    if (!span) { undated.push(e); continue; }
    startOf.set(e, span.start);
    if (span.start <= now && now < span.end) out.happening.push(e);
    else if (span.start <= now) out.past.push(e);
    else if (span.start < tomorrow) out.today.push(e);
    else if (span.start < weekEnd) out.week.push(e);
    else out.later.push(e);
  }
  const soonest = (a: T, b: T) => startOf.get(a)! - startOf.get(b)!;
  out.happening.sort(soonest);
  out.today.sort(soonest);
  out.week.sort(soonest);
  out.later.sort(soonest);
  out.past.sort((a, b) => soonest(b, a));
  // An event with no date is not lost: it closes the list.
  out.later.push(...undated);
  return out;
}

/**
 * One host with a long programme would otherwise fill the list: each host's
 * first few lead, in the order given, and the rest are held back until asked
 * for. Nothing is dropped.
 */
export function leadPerHost<T extends { pubkey: string }>(events: readonly T[], perHost: number): { lead: T[]; held: T[] } {
  const seen = new Map<string, number>();
  const lead: T[] = [];
  const held: T[] = [];
  for (const e of events) {
    const n = seen.get(e.pubkey) ?? 0;
    seen.set(e.pubkey, n + 1);
    (n < perHost ? lead : held).push(e);
  }
  return { lead, held };
}

/** Every typed word is somewhere in the title, description, place or hashtags. */
export function matchesEventText(e: FoundEvent, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).map((w) => w.replace(/^#+/, "")).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [e.title, e.description, e.location ?? "", ...e.hashtags].join("\n").toLowerCase();
  return words.every((w) => hay.includes(w));
}

// ── Where the events come from ─────────────────────────────────────────────

export const EVENT_KINDS = [31922, 31923];
const HEX64 = /^[0-9a-f]{64}$/;
const ASK_LIMIT = 500;
const AUTHOR_CHUNK = 200;
const YEAR_S = 365 * 24 * 60 * 60;

/**
 * What we send to the search relay. Tokens it treats as instructions are
 * stripped from typed text: whose trust ranks a search is ours to say.
 */
export function eventSearchFilter(query: string, observer: string | null, authors?: string[]): Filter {
  const words = query
    .split(/\s+/)
    .filter((w) => w && !/^(observer|include|sort|filter):/i.test(w))
    .join(" ");
  const lens = observer && HEX64.test(observer) ? observer : DEFAULT_LENS;
  const filter: Filter = { kinds: EVENT_KINDS, search: `${words} observer:${lens}`.trim(), limit: ASK_LIMIT };
  if (authors?.length) filter.authors = authors;
  return filter;
}

export interface EventSearchAsk {
  query: string;
  /** Only events by these people (a picked or pasted host). */
  authors?: string[];
  viewer: string | null;
  follows: readonly string[];
  widerNetworkOn: boolean;
}

export interface EventSearchDeps {
  searchRelay: string;
  /** The reader's everyday relays. */
  ownRelays: () => string[];
  /** Relays of the communities the reader is in. */
  communityRelays: () => string[];
  reach: (relay: string) => Promise<boolean>;
  ask: (relays: string[], filter: Filter) => Promise<{ events: Event[]; answered: boolean }>;
  parse: (event: Event) => CalendarEventData | null;
  now: () => number;
}

export type SearchedEvent = CalendarEventData & { createdAt: number };

export interface EventSearchResult {
  events: SearchedEvent[];
  /** Ids of events one of the reader's communities holds. */
  communityIds: Set<string>;
  /** Somebody answered. False: nothing may be said about what exists. */
  reached: boolean;
  /** The search relay answered. False with the wider network on: the list
   *  came from ordinary relays alone and is likely missing events. */
  searched: boolean;
}

export async function findEvents(ask: EventSearchAsk, deps: EventSearchDeps): Promise<EventSearchResult> {
  // To the hour, so the same browse a moment later asks the same question
  // and an answer already in hand can be reused (rememberAsks).
  const since = Math.floor(deps.now() / 3_600_000) * 3600 - YEAR_S;
  const text = ask.query.trim();
  const own = deps.ownRelays();
  const community = deps.communityRelays();
  const mine = ask.viewer ? [ask.viewer, ...ask.follows] : [...ask.follows];
  const mineSet = new Set(mine);

  const byId = new Map<string, SearchedEvent>();
  const communityIds = new Set<string>();
  let reached = false;
  let searched = false;

  const take = (events: Event[], opts: { matchHere: boolean; community?: boolean }) => {
    for (const ev of events) {
      if (!EVENT_KINDS.includes(ev.kind)) continue;
      if (ask.authors?.length && !ask.authors.includes(ev.pubkey)) continue;
      const parsed = deps.parse(ev);
      if (!parsed) continue;
      const found: SearchedEvent = { ...parsed, createdAt: ev.created_at };
      if (opts.matchHere && !matchesEventText(found, text)) continue;
      if (opts.community) communityIds.add(found.id);
      if (!byId.has(found.id)) byId.set(found.id, found);
    }
  };
  const plain = (authors?: string[]): Filter => ({ kinds: EVENT_KINDS, since, limit: ASK_LIMIT, ...(authors ? { authors } : {}) });
  const chunks = (list: string[]) => {
    const out: string[][] = [];
    for (let i = 0; i < list.length; i += AUTHOR_CHUNK) out.push(list.slice(i, i + AUTHOR_CHUNK));
    return out;
  };
  const askPlain = async (relays: string[], filter: Filter, isCommunity = false) => {
    if (relays.length === 0) return;
    const got = await deps.ask(relays, filter);
    if (got.answered) reached = true;
    take(got.events, { matchHere: true, community: isCommunity });
  };

  const jobs: Promise<void>[] = [];

  // 1. The search relay: it matches the words itself and ranks through the
  //    reader's network. Wider network only.
  if (ask.widerNetworkOn) {
    jobs.push((async () => {
      if (!(await deps.reach(deps.searchRelay))) return;
      const got = await deps.ask([deps.searchRelay], eventSearchFilter(text, ask.viewer, ask.authors));
      if (!got.answered) return;
      searched = true;
      reached = true;
      take(got.events, { matchHere: false });
    })());
    // 2. The backup: what the reader's everyday relays hold, matched here.
    jobs.push(askPlain(own, plain(ask.authors)));
  }

  // 3. The reader's people, by name: a general ask returns the newest few
  //    hundred from anyone, which can leave a friend's event out.
  const people = ask.authors?.length ? ask.authors.filter((a) => mineSet.has(a)) : mine;
  const peopleRelays = Array.from(new Set([...own, ...community]));
  for (const chunk of chunks(people)) jobs.push(askPlain(peopleRelays, plain(chunk)));

  // 4. What the reader's communities hold.
  jobs.push(askPlain(community, plain(ask.authors), true));

  await Promise.all(jobs);
  return { events: Array.from(byId.values()), communityIds, reached, searched };
}

type Ask = EventSearchDeps["ask"];

/**
 * Typing re-runs the search on every pause, and most of what it asks is the
 * same each time: what the reader's own relays hold. An answer is kept for a
 * short while and shared by askers who arrive together. Silence is never
 * kept: "nobody answered" must be asked again, not remembered as an answer.
 */
export function rememberAsks(ask: Ask, ttlMs: number, now: () => number = Date.now, max = 24): Ask {
  const kept = new Map<string, { at: number; answer: ReturnType<Ask> }>();
  return (relays, filter) => {
    const key = JSON.stringify([[...relays].sort(), filter]);
    const have = kept.get(key);
    if (have && now() - have.at < ttlMs) return have.answer;
    const answer = ask(relays, filter);
    kept.set(key, { at: now(), answer });
    answer.then((got) => { if (!got.answered && kept.get(key)?.answer === answer) kept.delete(key); }, () => { if (kept.get(key)?.answer === answer) kept.delete(key); });
    while (kept.size > max) kept.delete(kept.keys().next().value as string);
    return answer;
  };
}

let sharedAsk: Ask | null = null;

/** The real thing: the app's relays, its reach check and its event parser. */
export async function searchEvents(ask: EventSearchAsk): Promise<EventSearchResult> {
  const [reach, cal, outposts, people, nostr] = await Promise.all([
    import("./relay-reach"), import("./calendar-events"), import("./outpost-relays"), import("./people-search"), import("./nostr"),
  ]);
  const found = await findEvents(ask, {
    searchRelay: people.PEOPLE_SEARCH_RELAY,
    ownRelays: () => cal.getCalendarRelays(),
    communityRelays: () => nostr.filterBlockedRelays(outposts.getOutpostRelays().map((r) => r.url)),
    reach: (relay) => reach.canReachRelay(relay, 4_000),
    ask: (sharedAsk ??= rememberAsks((relays, filter) => reach.queryAnswered(relays, filter, 12_000), 60_000)),
    parse: cal.parseCalendarEvent,
    now: () => Date.now(),
  });
  const hosts = Array.from(new Set(found.events.map((e) => e.pubkey)));
  if (hosts.length > 0) void nostr.fetchProfilesCached(hosts);
  return found;
}
