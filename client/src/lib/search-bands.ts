/**
 * Who and what Search shows, and in what order (owner, 2026-12-06).
 *
 * People come in three bands: your people, people your network vouches for,
 * and the rest. The rest is folded away until asked for; a flagged account is
 * never shown. One exception keeps a real newcomer findable: an exact match on
 * name or address shows, marked as having no ties yet.
 *
 * A hashtag shows posts by your people, then by vouched writers who pass the
 * trust choice. Strangers are not shown at all.
 */
import { nip19 } from "nostr-tools";

export interface BandSignals {
  me: string | null | undefined;
  isFollowed: (pubkey: string) => boolean;
  /** Followed by your people, or trusted by your network. */
  isVouched: (pubkey: string) => boolean;
  isFlagged: (pubkey: string) => boolean;
  widerNetworkOn: boolean;
  /** Someone you follow follows them. Inside the vouched band these come
   *  first: a name you know beats a score. */
  isSharedFollow?: (pubkey: string) => boolean;
}

export type PersonBand = "yours" | "vouched" | "rest";
export interface BandedPerson<T> { pubkey: string; band: PersonBand; noTies: boolean; item: T }

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function bandPeople<T extends { pubkey: string; name: string; address: string }>(
  results: readonly T[],
  query: string,
  s: BandSignals,
  /** The person a pasted address points to, when there is one. */
  exactPubkey?: string | null,
): { shown: BandedPerson<T>[]; folded: BandedPerson<T>[] } {
  const yours: BandedPerson<T>[] = [];
  const vouched: BandedPerson<T>[] = [];
  const exact: BandedPerson<T>[] = [];
  const folded: BandedPerson<T>[] = [];
  const seen = new Set<string>();
  for (const item of results) {
    const pk = item.pubkey;
    if (seen.has(pk)) continue;
    seen.add(pk);
    if (s.isFlagged(pk)) continue;
    const band: PersonBand = pk === s.me || s.isFollowed(pk) ? "yours" : s.isVouched(pk) ? "vouched" : "rest";
    const row = { pubkey: pk, band, noTies: band === "rest", item };
    if (band === "yours") { yours.push(row); continue; }
    if (band === "vouched" && s.widerNetworkOn) { vouched.push(row); continue; }
    const isExact = pk === exactPubkey || (!!item.name && same(item.name, query)) || (!!item.address && same(item.address, query));
    if (isExact) exact.push(row); else folded.push(row);
  }
  const shared = s.isSharedFollow;
  const ordered = shared
    ? [...vouched.filter((r) => shared(r.pubkey)), ...vouched.filter((r) => !shared(r.pubkey))]
    : vouched;
  return { shown: [...yours, ...ordered, ...exact], folded };
}

export function hashtagBands<T extends { id: string; pubkey: string; created_at: number }>(
  posts: readonly T[],
  s: BandSignals & { isHiddenByChoice: (pubkey: string) => boolean },
): { yours: T[]; vouched: T[] } {
  const yours: T[] = [];
  const vouched: T[] = [];
  const seen = new Set<string>();
  for (const p of posts) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    if (p.pubkey === s.me || s.isFollowed(p.pubkey)) { yours.push(p); continue; }
    if (!s.widerNetworkOn || s.isFlagged(p.pubkey) || s.isHiddenByChoice(p.pubkey)) continue;
    if (s.isVouched(p.pubkey)) vouched.push(p);
  }
  const newest = (a: T, b: T) => b.created_at - a.created_at;
  return { yours: yours.sort(newest), vouched: vouched.sort(newest) };
}

export interface PastedTarget { kind: "post" | "community" | "article" | "live"; href: string; label: string }

const KIND_COMMUNITY = 34550;
const KIND_ARTICLE = 30023;
const KIND_LIVE = 30311;

/**
 * What a pasted link or address points to, when it is a post, a community, an
 * article or a stream. A person's address is the people search's to answer.
 */
export function pastedTarget(input: string): PastedTarget | null {
  const found = input.match(/\b(note1|nevent1|naddr1)[02-9ac-hj-np-z]+/i);
  if (!found) return null;
  const code = found[0].toLowerCase();
  try {
    const decoded = nip19.decode(code);
    if (decoded.type === "note" || decoded.type === "nevent") return { kind: "post", href: `/thread/${code}`, label: "Post" };
    if (decoded.type === "naddr") {
      const kind = decoded.data.kind;
      if (kind === KIND_COMMUNITY) return { kind: "community", href: `/community/${code}`, label: "Community" };
      if (kind === KIND_ARTICLE) return { kind: "article", href: `/articles/${code}`, label: "Article" };
      if (kind === KIND_LIVE) return { kind: "live", href: `/live/${code}`, label: "Live stream" };
    }
  } catch {}
  return null;
}
