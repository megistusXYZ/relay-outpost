/**
 * The daily edition (owner, 2026-12-04): Discover is one finite page built
 * from a person's own people, sources and communities, and it ends. The wider
 * network, when it is on, adds one section at the end and never the lead.
 *
 * This module holds the edition's own rules and what a person turned off.
 * Kept on this device, per account. Pure apart from localStorage.
 */
import { useMemo, useSyncExternalStore } from "react";

export const EDITION_SECTIONS = ["lead", "people", "sources", "communities", "wider"] as const;
export type EditionSection = (typeof EDITION_SECTIONS)[number];

export const EDITION_CHANGED = "relay-outpost:discover-edition-changed";

/** The page offers the wider-network switch on this many visits, then stops asking. */
export const WIDER_OFFER_VISITS = 3;

interface Stored {
  off: EditionSection[];
  visits: number;
}

const keyFor = (pubkey: string) => `ro_discover_edition:${pubkey}`;
const isSection = (v: unknown): v is EditionSection => typeof v === "string" && (EDITION_SECTIONS as readonly string[]).includes(v);

function read(pubkey: string | null | undefined): Stored {
  if (!pubkey) return { off: [], visits: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(pubkey)) ?? "null") as { off?: unknown; visits?: unknown } | null;
    return {
      off: Array.isArray(raw?.off) ? raw.off.filter(isSection) : [],
      visits: typeof raw?.visits === "number" && raw.visits > 0 ? Math.floor(raw.visits) : 0,
    };
  } catch {
    return { off: [], visits: 0 };
  }
}

function write(pubkey: string, next: Stored): void {
  try { localStorage.setItem(keyFor(pubkey), JSON.stringify(next)); } catch { /* storage full or blocked: the choice lasts this visit */ }
  try { window.dispatchEvent(new Event(EDITION_CHANGED)); } catch { /* no window */ }
}

/** Sections this account turned off. A damaged value reads as none. */
export function loadHiddenSections(pubkey: string | null | undefined): Set<EditionSection> {
  return new Set(read(pubkey).off);
}

/** Turn one section on or off for one account. Never publishes. */
export function setSectionShown(pubkey: string | null | undefined, section: EditionSection, shown: boolean): void {
  if (!pubkey) return;
  const now = read(pubkey);
  const off = new Set(now.off);
  if (shown) off.delete(section); else off.add(section);
  write(pubkey, { ...now, off: EDITION_SECTIONS.filter((s) => off.has(s)) });
}

/** Set every switch at once (a setup arriving from another device). Never publishes. */
export function setHiddenSections(pubkey: string | null | undefined, off: readonly string[]): void {
  if (!pubkey) return;
  write(pubkey, { ...read(pubkey), off: EDITION_SECTIONS.filter((s) => off.includes(s)) });
}

/** The sections on the page, in order. The wider network shows only while it is on. */
export function shownSections(hidden: ReadonlySet<EditionSection>, widerNetworkOn: boolean): EditionSection[] {
  return EDITION_SECTIONS.filter((s) => !hidden.has(s) && (s !== "wider" || widerNetworkOn));
}

export function thingsLine(n: number): string {
  if (n <= 0) return "";
  return n === 1 ? "1 thing" : `${n} things`;
}

export function readingMinutes(n: number): number {
  return Math.max(1, Math.round(n * 0.65));
}

/**
 * The page's title. "A quiet day" is a claim about the day, so it waits until
 * every section has answered and none of them failed to ask.
 */
export function editionTitle(day: { settled: boolean; things: number; startingOut: boolean; unreachable?: boolean }): string {
  if (day.startingOut) return "Your first edition";
  if (day.settled && !day.unreachable && day.things <= 1) return "A quiet day";
  return "Today's edition";
}

/** Whether the page still offers the wider-network switch in its opening line. */
export function offersWiderNetwork(pubkey: string | null | undefined): boolean {
  return read(pubkey).visits < WIDER_OFFER_VISITS;
}

/** Count one visit to the edition. Call once per mount. */
export function noteEditionVisit(pubkey: string | null | undefined): void {
  if (!pubkey) return;
  const now = read(pubkey);
  if (now.visits >= WIDER_OFFER_VISITS) return;
  try { localStorage.setItem(keyFor(pubkey), JSON.stringify({ ...now, visits: now.visits + 1 })); } catch { /* blocked: keep offering */ }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(EDITION_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EDITION_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Reactive read of the sections this account turned off. */
export function useHiddenSections(pubkey: string | null | undefined): Set<EditionSection> {
  const key = useSyncExternalStore(subscribe, () => read(pubkey).off.join(","), () => "");
  return useMemo(() => new Set(key ? (key.split(",") as EditionSection[]) : []), [key]);
}
