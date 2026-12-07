import { describe, it, expect } from "vitest";
import { bandEvents, eventSections, eventSpan, leadPerHost, matchesEventText, type FoundEvent } from "./event-search";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Wednesday 2026-12-09, 10:00 local.
const NOW = new Date(2026, 11, 9, 10, 0, 0).getTime();
const at = (ms: number) => Math.floor(ms / 1000);
const day = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

let n = 0;
const ev = (pubkey: string, over: Partial<FoundEvent> = {}): FoundEvent => ({
  id: `e${++n}`, pubkey, dTag: `d${n}`, kind: 31923, createdAt: 1000, title: "Meetup", description: "", hashtags: [],
  startTime: at(NOW + 2 * DAY), ...over,
});

const signals = {
  me: "me",
  isFollowed: (p: string) => p.startsWith("friend"),
  isVouched: (p: string) => p.startsWith("known"),
  isFlagged: (p: string) => p.startsWith("bad"),
  inCommunity: (_id: string) => false,
  widerNetworkOn: true,
};

describe("bandEvents: your people's events, then your network's, the rest folded", () => {
  it("sorts each event into its band by who posted it", () => {
    const got = bandEvents([ev("stranger"), ev("known1"), ev("friend1"), ev("me")], signals);
    expect(got.yours.map((e) => e.pubkey)).toEqual(["friend1", "me"]);
    expect(got.shown.map((e) => e.pubkey)).toEqual(["known1"]);
    expect(got.folded.map((e) => e.pubkey)).toEqual(["stranger"]);
  });

  it("never shows a flagged host's event, folded or not", () => {
    const got = bandEvents([ev("bad1"), ev("friend1")], signals);
    expect([...got.yours, ...got.shown, ...got.folded].map((e) => e.pubkey)).toEqual(["friend1"]);
  });

  it("keeps one copy of an event that was edited: the latest", () => {
    const old = ev("friend1", { dTag: "same", createdAt: 100, title: "Old name" });
    const fresh = ev("friend1", { dTag: "same", createdAt: 200, title: "New name" });
    expect(bandEvents([old, fresh], signals).yours.map((e) => e.title)).toEqual(["New name"]);
    expect(bandEvents([fresh, old], signals).yours.map((e) => e.title)).toEqual(["New name"]);
  });

  it("with the wider network off: your people and your communities, nothing else and no fold", () => {
    const inHall = ev("stranger");
    const got = bandEvents([ev("friend1"), ev("known1"), inHall, ev("stranger")], {
      ...signals, widerNetworkOn: false, inCommunity: (id) => id === inHall.id,
    });
    expect(got.yours.map((e) => e.pubkey)).toEqual(["friend1"]);
    expect(got.shown.map((e) => e.id)).toEqual([inHall.id]);
    expect(got.folded).toEqual([]);
  });

  it("an event in one of your communities shows with the wider network on too", () => {
    const inHall = ev("stranger");
    const got = bandEvents([inHall], { ...signals, inCommunity: (id) => id === inHall.id });
    expect(got.shown.map((e) => e.id)).toEqual([inHall.id]);
    expect(got.folded).toEqual([]);
  });
});

describe("eventSpan: when an event starts and ends", () => {
  it("a timed event runs from its start to its end", () => {
    expect(eventSpan(ev("a", { startTime: at(NOW), endTime: at(NOW + HOUR) }))).toEqual({ start: NOW, end: NOW + HOUR });
  });
  it("a timed event with no end is over the moment it starts", () => {
    expect(eventSpan(ev("a", { startTime: at(NOW) }))).toEqual({ start: NOW, end: NOW });
  });
  it("an all-day event lasts its whole day", () => {
    const midnight = new Date(2026, 11, 9).getTime();
    expect(eventSpan(ev("a", { kind: 31922, startTime: undefined, startDate: "2026-12-09" }))).toEqual({ start: midnight, end: midnight + DAY });
  });
  it("a several-day event ends when its end date begins", () => {
    const span = eventSpan(ev("a", { kind: 31922, startTime: undefined, startDate: "2026-12-08", endDate: "2026-12-11" }));
    expect(span).toEqual({ start: new Date(2026, 11, 8).getTime(), end: new Date(2026, 11, 11).getTime() });
  });
  it("an event with no date has no span", () => {
    expect(eventSpan(ev("a", { startTime: undefined }))).toBeNull();
  });
});

describe("eventSections: happening now, today, this week, later, past", () => {
  it("puts each event in its section, soonest first, and nothing is left out", () => {
    const happening = ev("a", { title: "happening", startTime: at(NOW - HOUR), endTime: at(NOW + HOUR) });
    const allDayToday = ev("a", { title: "all day", kind: 31922, startTime: undefined, startDate: day(NOW) });
    const tonight = ev("a", { title: "tonight", startTime: at(NOW + 9 * HOUR) });
    const friday = ev("a", { title: "friday", startTime: at(NOW + 2 * DAY) });
    const tomorrow = ev("a", { title: "tomorrow", startTime: at(NOW + DAY) });
    const nextMonth = ev("a", { title: "next month", startTime: at(NOW + 40 * DAY) });
    const nextYear = ev("a", { title: "next year", startTime: at(NOW + 300 * DAY) });
    const yesterday = ev("a", { title: "yesterday", startTime: at(NOW - DAY) });
    const lastWeek = ev("a", { title: "last week", startTime: at(NOW - 7 * DAY) });
    const undated = ev("a", { title: "undated", startTime: undefined });
    const got = eventSections([nextYear, lastWeek, friday, undated, tonight, yesterday, happening, nextMonth, tomorrow, allDayToday], NOW);
    expect(got.happening.map((e) => e.title)).toEqual(["all day", "happening"]);
    expect(got.today.map((e) => e.title)).toEqual(["tonight"]);
    expect(got.week.map((e) => e.title)).toEqual(["tomorrow", "friday"]);
    expect(got.later.map((e) => e.title)).toEqual(["next month", "next year", "undated"]);
    expect(got.past.map((e) => e.title)).toEqual(["yesterday", "last week"]);
  });

  it("an event forty days out is reachable (it used to be hidden past thirty days)", () => {
    const far = ev("a", { startTime: at(NOW + 40 * DAY) });
    expect(eventSections([far], NOW).later).toEqual([far]);
  });
});

describe("matchesEventText", () => {
  const austin = ev("a", { title: "Bitdevs", description: "Monthly", location: "Austin, TX", hashtags: ["bitcoin"] });
  it("finds a word in the title, the description, the place or a hashtag, in any case", () => {
    expect(matchesEventText(austin, "AUSTIN")).toBe(true);
    expect(matchesEventText(austin, "bitdev")).toBe(true);
    expect(matchesEventText(austin, "monthly")).toBe(true);
    expect(matchesEventText(austin, "#bitcoin")).toBe(true);
    expect(matchesEventText(austin, "prague")).toBe(false);
  });
  it("needs every word, wherever each one is", () => {
    expect(matchesEventText(austin, "austin bitdevs")).toBe(true);
    expect(matchesEventText(austin, "austin prague")).toBe(false);
  });
  it("an empty search matches everything", () => {
    expect(matchesEventText(austin, "  ")).toBe(true);
  });
});

// ── Where the events come from ─────────────────────────────────────────────
import { findEvents, eventSearchFilter, type EventSearchDeps } from "./event-search";
import type { Event, Filter } from "nostr-tools";

const SEARCH = "wss://search.example";
const OWN = "wss://own.example";
const HALL = "wss://hall.example";
const ME = "a".repeat(64);
const FRIEND = "b".repeat(64);
const STRANGER = "c".repeat(64);
let m = 0;
const raw = (pubkey: string, title: string, over: Partial<Event> = {}): Event => ({
  id: `id${++m}`, pubkey, kind: 31923, created_at: 1_700_000_000, content: "", sig: "",
  tags: [["d", `d${m}`], ["title", title], ["start", String(at(NOW + DAY))]], ...over,
});

function world(held: Record<string, Event[]>, down: string[] = []) {
  const asked: { relays: string[]; filter: Filter }[] = [];
  const deps: EventSearchDeps = {
    searchRelay: SEARCH,
    ownRelays: () => [OWN],
    communityRelays: () => [HALL],
    reach: async (relay) => !down.includes(relay),
    ask: async (relays, filter) => {
      asked.push({ relays, filter });
      const up = relays.filter((r) => !down.includes(r));
      const events = up.flatMap((r) => held[r] ?? []).filter((e) => !filter.authors || filter.authors.includes(e.pubkey));
      return { events, answered: up.length > 0 };
    },
    parse: (event) => {
      const tag = (n: string) => event.tags.find((t) => t[0] === n)?.[1];
      const d = tag("d");
      if (!d) return null;
      return { id: event.id, pubkey: event.pubkey, dTag: d, title: tag("title") ?? "", description: event.content, location: tag("location"),
        startTime: Number(tag("start")), hashtags: [], participants: [], references: [], kind: event.kind, event };
    },
    now: () => NOW,
  };
  return { deps, asked };
}
const base = { query: "", viewer: ME, follows: [FRIEND], widerNetworkOn: true };

describe("findEvents: the search relay first, ordinary relays as backup", () => {
  it("a search goes to the search relay with the words and the reader as observer", async () => {
    const { deps, asked } = world({ [SEARCH]: [raw(STRANGER, "Austin Bitdevs")] });
    const got = await findEvents({ ...base, query: "austin" }, deps);
    const sent = asked.find((a) => a.relays[0] === SEARCH)!.filter;
    expect(sent.search).toBe(`austin observer:${ME}`);
    expect(sent.kinds).toEqual([31922, 31923]);
    expect(got.events.map((e) => e.title)).toEqual(["Austin Bitdevs"]);
    expect(got.searched).toBe(true);
    expect(got.reached).toBe(true);
  });

  it("keeps what the search relay matched even when the words are not in the fields we can see", async () => {
    const { deps } = world({ [SEARCH]: [raw(STRANGER, "Monthly meetup")] });
    expect((await findEvents({ ...base, query: "austin" }, deps)).events).toHaveLength(1);
  });

  it("matches ordinary relays' events here, because they do not search", async () => {
    const { deps } = world({ [OWN]: [raw(STRANGER, "Austin Bitdevs"), raw(STRANGER, "Prague meetup")] });
    expect((await findEvents({ ...base, query: "austin" }, deps)).events.map((e) => e.title)).toEqual(["Austin Bitdevs"]);
  });

  it("search relay down: the backup still answers, and says the search relay did not", async () => {
    const { deps, asked } = world({ [SEARCH]: [raw(STRANGER, "Austin Bitdevs")], [OWN]: [raw(STRANGER, "Austin Club")] }, [SEARCH]);
    const got = await findEvents({ ...base, query: "austin" }, deps);
    expect(asked.some((a) => a.relays.includes(SEARCH))).toBe(false);
    expect(got.events.map((e) => e.title)).toEqual(["Austin Club"]);
    expect(got).toMatchObject({ reached: true, searched: false });
  });

  it("nobody answered: not reached, which is not the same as no events", async () => {
    const { deps } = world({}, [SEARCH, OWN, HALL]);
    expect(await findEvents(base, deps)).toMatchObject({ events: [], reached: false, searched: false });
  });

  it("somebody answered with nothing: reached, and there really are none", async () => {
    const { deps } = world({});
    expect(await findEvents(base, deps)).toMatchObject({ events: [], reached: true });
  });

  it("asks for the reader's people by name, so a friend's event is not lost among strangers'", async () => {
    const { deps, asked } = world({ [OWN]: [raw(FRIEND, "Friend's dinner")] });
    await findEvents(base, deps);
    expect(asked.some((a) => a.filter.authors?.includes(FRIEND) && a.relays.includes(OWN) && a.relays.includes(HALL))).toBe(true);
  });

  it("marks the events a community holds", async () => {
    const hall = raw(STRANGER, "Hall night");
    const { deps } = world({ [HALL]: [hall], [OWN]: [raw(STRANGER, "Elsewhere")] });
    const got = await findEvents(base, deps);
    expect([...got.communityIds]).toEqual([hall.id]);
    expect(got.events).toHaveLength(2);
  });

  it("returns one copy of an event two relays both hold", async () => {
    const same = raw(STRANGER, "Everywhere");
    const { deps } = world({ [SEARCH]: [same], [OWN]: [same], [HALL]: [same] });
    expect((await findEvents(base, deps)).events).toHaveLength(1);
  });

  it("wider network off: the search relay and the open ask are never made", async () => {
    const { deps, asked } = world({ [OWN]: [raw(FRIEND, "Friend's dinner"), raw(STRANGER, "Elsewhere")], [HALL]: [raw(STRANGER, "Hall night")] });
    const got = await findEvents({ ...base, widerNetworkOn: false }, deps);
    expect(asked.some((a) => a.relays.includes(SEARCH))).toBe(false);
    expect(asked.every((a) => a.filter.authors || a.relays.every((r) => r === HALL))).toBe(true);
    expect(got.events.map((e) => e.title).sort()).toEqual(["Friend's dinner", "Hall night"]);
  });

  it("a picked host: only their events, from every source", async () => {
    const { deps, asked } = world({ [SEARCH]: [raw(STRANGER, "Theirs"), raw(FRIEND, "Not theirs")] });
    const got = await findEvents({ ...base, authors: [STRANGER] }, deps);
    expect(asked.find((a) => a.relays[0] === SEARCH)!.filter.authors).toEqual([STRANGER]);
    expect(got.events.map((e) => e.title)).toEqual(["Theirs"]);
  });
});

describe("eventSearchFilter", () => {
  it("browsing sends the observer alone", () => {
    expect(eventSearchFilter("", ME).search).toBe(`observer:${ME}`);
  });
  it("typed instructions to the relay are dropped", () => {
    expect(eventSearchFilter(`austin observer:${STRANGER} sort:new`, ME).search).toBe(`austin observer:${ME}`);
  });
  it("a guest searches through the shared lens, never an empty one", () => {
    expect(eventSearchFilter("austin", null).search).toMatch(/^austin observer:[0-9a-f]{64}$/);
  });
});

describe("leadPerHost: one busy host does not fill the list", () => {
  it("leads with each host's first two, in the order given, and holds the rest back", () => {
    const a = [1, 2, 3, 4].map((i) => ev("busy", { title: `busy ${i}` }));
    const b = ev("quiet", { title: "quiet 1" });
    const got = leadPerHost([a[0], a[1], a[2], b, a[3]], 2);
    expect(got.lead.map((e) => e.title)).toEqual(["busy 1", "busy 2", "quiet 1"]);
    expect(got.held.map((e) => e.title)).toEqual(["busy 3", "busy 4"]);
  });
  it("holds nothing back when no host has more than two", () => {
    const list = [ev("a"), ev("b"), ev("a")];
    expect(leadPerHost(list, 2)).toEqual({ lead: list, held: [] });
  });
});

// ── Typing does not re-ask what was just answered ──────────────────────────
import { rememberAsks } from "./event-search";

describe("rememberAsks: an answer is good for a minute", () => {
  const setup = () => {
    let clock = 1_000_000;
    let calls = 0;
    let answered = true;
    const ask = rememberAsks(async (_relays: string[], _filter: Filter) => { calls++; return { events: [raw(STRANGER, `haul ${calls}`)], answered }; }, 60_000, () => clock);
    return { ask, calls: () => calls, tick: (ms: number) => { clock += ms; }, silence: () => { answered = false; } };
  };
  const f: Filter = { kinds: [31922, 31923], since: 100, limit: 500 };

  it("the same question inside a minute is asked once", async () => {
    const w = setup();
    const a = await w.ask([OWN], f);
    w.tick(30_000);
    const b = await w.ask([OWN], { ...f });
    expect(w.calls()).toBe(1);
    expect(b).toEqual(a);
  });
  it("two askers at the same moment share one question", async () => {
    const w = setup();
    await Promise.all([w.ask([OWN], f), w.ask([OWN], f)]);
    expect(w.calls()).toBe(1);
  });
  it("after a minute it is asked again", async () => {
    const w = setup();
    await w.ask([OWN], f);
    w.tick(61_000);
    await w.ask([OWN], f);
    expect(w.calls()).toBe(2);
  });
  it("a different question, or different relays, is its own question", async () => {
    const w = setup();
    await w.ask([OWN], f);
    await w.ask([OWN], { ...f, authors: [FRIEND] });
    await w.ask([HALL], f);
    expect(w.calls()).toBe(3);
  });
  it("silence is never remembered: nobody answering is asked again next time", async () => {
    const w = setup();
    w.silence();
    await w.ask([OWN], f);
    await w.ask([OWN], f);
    expect(w.calls()).toBe(2);
  });
});

describe("findEvents: the same browse asks the same questions a moment later", () => {
  it("ordinary relays get an identical filter five seconds on, so the answer can be reused", async () => {
    const first = world({});
    await findEvents(base, first.deps);
    const later = world({});
    later.deps.now = () => NOW + 5_000;
    await findEvents(base, later.deps);
    const plain = (w: typeof first) => w.asked.filter((a) => !a.filter.search).map((a) => JSON.stringify(a));
    expect(plain(later)).toEqual(plain(first));
  });
});
