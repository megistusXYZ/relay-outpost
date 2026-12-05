/**
 * Your Discover setup as one record two devices can agree on: your sources,
 * the order you put them in, and which sections are switched off.
 *
 * Devices merge item by item (owner, 2026-12-05). Every source carries the
 * time it last changed; a removed source stays in the record as "gone", so a
 * device that still has it does not bring it back. For each source, the order
 * and the switches, the most recent change wins. Merging is the same whichever
 * way round it is done, and doing it twice changes nothing, so devices can
 * exchange records in any order and end up the same.
 *
 * A device keeps no change times of its own. It remembers the last record it
 * agreed on (the ledger) and stamps whatever differs from it with "now"
 * (docFromLocal). Pure: no storage, no network. See discover-setup-doc.test.ts.
 */
import type { SavedFeed } from "./rss-feeds";

export interface SetupEntry {
  /** When this source last changed (added, edited or removed), ms. */
  at: number;
  /** Removed. The entry stays so the removal reaches other devices. */
  gone?: true;
  feed?: SavedFeed;
}

export interface SetupDoc {
  v: 1;
  sources: Record<string, SetupEntry>;
  order: { urls: string[]; at: number };
  sections: { off: string[]; at: number };
}

/** A device's own view: the library in your order, and the sections switched off. */
export interface LocalSetup {
  library: SavedFeed[];
  off: string[];
}

/** Removals remembered. Beyond this the oldest are forgotten. */
const MAX_GONE = 500;
const MAX_ENTRIES = 1500;

const isHttp = (url: unknown): url is string => typeof url === "string" && /^https?:\/\//i.test(url);

function sameFeed(a: SavedFeed | undefined, b: SavedFeed): boolean {
  return !!a && a.name === b.name && a.category === b.category;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The setup a record describes: sources still there, placed ones first, the rest in the order they were added. */
export function localFromDoc(doc: SetupDoc): LocalSetup {
  const live = Object.entries(doc.sources).filter(([, e]) => !e.gone && e.feed);
  const place = new Map(doc.order.urls.map((url, i) => [url, i]));
  const placed = live.filter(([url]) => place.has(url)).sort((a, b) => place.get(a[0])! - place.get(b[0])!);
  const rest = live.filter(([url]) => !place.has(url)).sort((a, b) => a[1].at - b[1].at || (a[0] < b[0] ? -1 : 1));
  return { library: [...placed, ...rest].map(([, e]) => e.feed!), off: [...doc.sections.off] };
}

export function liveCount(doc: SetupDoc): number {
  return Object.values(doc.sources).filter((e) => !e.gone && e.feed).length;
}

/**
 * This device's record now: the ledger, with everything that differs from it
 * stamped `now`. With no ledger, everything is new.
 */
export function docFromLocal(local: LocalSetup, ledger: SetupDoc | null, now: number): SetupDoc {
  const sources: Record<string, SetupEntry> = {};
  const here = new Set(local.library.map((f) => f.url));
  for (const [url, entry] of Object.entries(ledger?.sources ?? {})) {
    // In the ledger and no longer here: removed on this device.
    sources[url] = here.has(url) || entry.gone ? entry : { at: now, gone: true };
  }
  for (const f of local.library) {
    const known = ledger?.sources[f.url];
    sources[f.url] = known && !known.gone && sameFeed(known.feed, f) ? known : { at: now, feed: f };
  }

  // A change of order is a change in how the sources both sides know are arranged.
  // A source added or removed is not one.
  const before = ledger ? localFromDoc(ledger).library.map((f) => f.url) : [];
  const nowUrls = local.library.map((f) => f.url);
  const common = new Set(before.filter((url) => here.has(url)));
  const moved = !ledger || !sameList(before.filter((u) => common.has(u)), nowUrls.filter((u) => common.has(u)));
  const order = moved ? { urls: nowUrls, at: now } : ledger!.order;

  const off = [...local.off].sort();
  const sections = ledger && sameList([...ledger.sections.off].sort(), off) ? ledger.sections : { off, at: now };
  return trim({ v: 1, sources, order, sections });
}

/** Of two values changed at the same moment, a fixed rule picks one, so both devices pick the same. */
function later<T extends { at: number }>(a: T, b: T): T {
  if (a.at !== b.at) return a.at > b.at ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

export function mergeDocs(a: SetupDoc, b: SetupDoc): SetupDoc {
  const sources: Record<string, SetupEntry> = {};
  for (const url of [...new Set([...Object.keys(a.sources), ...Object.keys(b.sources)])].sort()) {
    const x = a.sources[url], y = b.sources[url];
    sources[url] = x && y ? later(x, y) : (x ?? y);
  }
  return trim({ v: 1, sources, order: later(a.order, b.order), sections: later(a.sections, b.sections) });
}

/**
 * "Keep this device's": this setup replaces the saved copy. Whatever the saved
 * copy has that this device does not is marked gone, so every device drops it.
 */
export function keepThisDevice(local: LocalSetup, saved: SetupDoc, now: number): SetupDoc {
  const mine = docFromLocal(local, null, now);
  const sources: Record<string, SetupEntry> = { ...mine.sources };
  for (const url of Object.keys(saved.sources)) if (!sources[url]) sources[url] = { at: now, gone: true };
  return trim({ ...mine, sources });
}

function trim(doc: SetupDoc): SetupDoc {
  const gone = Object.entries(doc.sources).filter(([, e]) => e.gone);
  if (gone.length <= MAX_GONE) return doc;
  const drop = new Set(gone.sort((x, y) => x[1].at - y[1].at).slice(0, gone.length - MAX_GONE).map(([url]) => url));
  return { ...doc, sources: Object.fromEntries(Object.entries(doc.sources).filter(([url]) => !drop.has(url))) };
}

/** A record we can trust the shape of. Anything else is not a saved copy. */
export function isSetupDoc(value: unknown): value is SetupDoc {
  const d = value as SetupDoc | null;
  if (!d || typeof d !== "object" || d.v !== 1) return false;
  if (!d.sources || typeof d.sources !== "object" || Array.isArray(d.sources)) return false;
  const stamped = (x: { at?: unknown } | undefined) => !!x && typeof x.at === "number" && Number.isFinite(x.at);
  if (!stamped(d.order) || !Array.isArray(d.order.urls) || !d.order.urls.every((u) => typeof u === "string")) return false;
  if (!stamped(d.sections) || !Array.isArray(d.sections.off) || !d.sections.off.every((s) => typeof s === "string")) return false;
  const entries = Object.entries(d.sources);
  if (entries.length > MAX_ENTRIES) return false;
  return entries.every(([url, e]) => {
    if (!isHttp(url) || !stamped(e)) return false;
    if (e.gone) return true;
    return !!e.feed && e.feed.url === url && typeof e.feed.name === "string" && typeof e.feed.category === "string";
  });
}
