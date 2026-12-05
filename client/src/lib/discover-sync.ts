/**
 * Discover, the same on your devices (owner, 2026-12-05). Off until you turn
 * it on. Your sources, their order and the section switches are saved as one
 * record, encrypted to yourself, on your own relays only (kind 30078, the
 * pattern read marks use: lib/read-state-sync.ts, lib/app-data-relays.ts).
 *
 * This file is the outside world for discover-sync-engine.ts: this device's
 * storage, your relays, and the state the sheet shows. The rules live in the
 * engine and in discover-setup-doc.ts.
 */
import { useSyncExternalStore } from "react";
import type { ISigner } from "applesauce-signers";
import type { NostrEvent } from "nostr-tools";
import { isSetupDoc, type LocalSetup, type SetupDoc } from "./discover-setup-doc";
import { lookForSaved, syncOnce, turnOn, type FirstChoice, type NotSavedReason, type Saved, type SyncDeps, type SyncOutcome } from "./discover-sync-engine";
import { EDITION_CHANGED, loadHiddenSections, setHiddenSections } from "./discover-edition";
import { NEWS_STARTER_KEPT_KEY, STARTER_URLS_V2, loadLibraryFeeds, saveSourceOrder } from "./news-library";
import { NEWS_LIBRARY_CHANGED, announceLibraryChanged } from "./news-library-edit";
import { saveCustomFeeds, saveHiddenDefaults, type SavedFeed } from "./rss-feeds";

export const DISCOVER_SETUP_D_TAG = "relay-outpost-discover-setup";
const KIND_APP_DATA = 30078;
const KIND_DELETE = 5;
const FETCH_TIMEOUT_MS = 10_000;
const DEBOUNCE_MS = 3_000;
/** After a save that did not land, try again by itself: a change must not wait for the next edit. */
const RETRY_MS = 30_000;

const onKey = (pk: string) => `ro_discover_sync_on:${pk}`;
const ledgerKey = (pk: string) => `ro_discover_sync_ledger:${pk}`;
const offeredKey = (pk: string) => `ro_discover_sync_offered:${pk}`;

// ── This device ──────────────────────────────────────────────────────────────

/** A library, as this device stores one: starter sources it lacks are hidden, the rest are its own, and the order is kept beside them. */
export function storedFromLibrary(library: readonly SavedFeed[]): { custom: SavedFeed[]; hidden: Set<string>; order: string[] } {
  const here = new Set(library.map((f) => f.url));
  return {
    custom: library.filter((f) => !STARTER_URLS_V2.has(f.url)),
    hidden: new Set([...STARTER_URLS_V2].filter((url) => !here.has(url))),
    order: library.map((f) => f.url),
  };
}

function readLocal(pubkey: string): LocalSetup {
  return { library: loadLibraryFeeds(), off: [...loadHiddenSections(pubkey)] };
}

/** True while a setup from another device is being written here, so that write is not taken for a change to send. */
let applying = false;

function writeLocal(pubkey: string, setup: LocalSetup): void {
  applying = true;
  try {
    const stored = storedFromLibrary(setup.library);
    saveCustomFeeds(stored.custom);
    saveHiddenDefaults(stored.hidden);
    saveSourceOrder(stored.order);
    // A setup you chose on another device is yours, not a suggestion.
    try { localStorage.setItem(NEWS_STARTER_KEPT_KEY, "1"); } catch { /* storage blocked */ }
    announceLibraryChanged();
    setHiddenSections(pubkey, setup.off);
  } finally {
    applying = false;
  }
}

function getLedger(pubkey: string): SetupDoc | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ledgerKey(pubkey)) ?? "null");
    return isSetupDoc(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function isDiscoverSyncOn(pubkey: string | null | undefined): boolean {
  try { return !!pubkey && localStorage.getItem(onKey(pubkey)) === "1"; } catch { return false; }
}

// ── Your relays ──────────────────────────────────────────────────────────────

async function fetchSaved(pubkey: string, signer: ISigner): Promise<Saved> {
  const [{ queryAnswered }, { appDataRelaysFor }] = await Promise.all([import("./relay-reach"), import("./read-state-sync")]);
  const relays = await appDataRelaysFor("read");
  const { events, answered } = await queryAnswered(relays, { kinds: [KIND_APP_DATA], authors: [pubkey], "#d": [DISCOVER_SETUP_D_TAG] }, FETCH_TIMEOUT_MS);
  // No event from a relay that answered is "none". No event and no answer is "we never got to ask".
  if (events.length === 0) return answered ? { kind: "none" } : { kind: "unreached" };
  const newest = events.reduce((a, b) => (b.created_at > a.created_at ? b : a));
  lastCreatedAt = Math.max(lastCreatedAt, newest.created_at);
  try {
    if (!signer.nip44) return { kind: "unreadable" };
    const parsed: unknown = JSON.parse(await signer.nip44.decrypt(pubkey, newest.content));
    return isSetupDoc(parsed) ? { kind: "found", doc: parsed } : { kind: "unreadable" };
  } catch {
    return { kind: "unreadable" };
  }
}

/** The newest record seen or sent. A replaceable event only replaces an older one, so each send is stamped after it. */
let lastCreatedAt = 0;

async function signAndSend(signer: ISigner, template: { kind: number; tags: string[][]; content: string }): Promise<boolean> {
  const [{ signWithTimeout }, { publishEventDetailed }, { appDataRelaysFor }] = await Promise.all([import("./signer-timeout"), import("./nostr"), import("./read-state-sync")]);
  const created_at = Math.max(Math.floor(Date.now() / 1000), lastCreatedAt + 1);
  const signed = await signWithTimeout(signer, { ...template, created_at } as Parameters<ISigner["signEvent"]>[0]);
  if (!signed) return false;
  // Your own relays only, never a community's (lib/app-data-relays.ts); kept out of the local event store.
  const { ok } = await publishEventDetailed(signed, await appDataRelaysFor("write"), undefined, true, true, true);
  if (ok) lastCreatedAt = created_at;
  return ok;
}

async function publish(pubkey: string, signer: ISigner, doc: SetupDoc): Promise<boolean> {
  try {
    if (!signer.nip44) return false;
    const content = await signer.nip44.encrypt(pubkey, JSON.stringify(doc));
    return await signAndSend(signer, { kind: KIND_APP_DATA, tags: [["d", DISCOVER_SETUP_D_TAG]], content });
  } catch {
    return false;
  }
}

function depsFor(pubkey: string, signer: ISigner): SyncDeps {
  return {
    fetchSaved: () => fetchSaved(pubkey, signer),
    publish: (doc) => publish(pubkey, signer, doc),
    readLocal: () => readLocal(pubkey),
    writeLocal: (setup) => writeLocal(pubkey, setup),
    getLedger: () => getLedger(pubkey),
    setLedger: (doc) => { try { localStorage.setItem(ledgerKey(pubkey), JSON.stringify(doc)); } catch { /* storage full: the next round stamps again */ } },
    now: () => Date.now(),
  };
}

// ── What the sheet shows ─────────────────────────────────────────────────────

export interface DiscoverSyncState {
  /** False when this sign-in cannot encrypt to itself, so nothing can be saved privately. */
  available: boolean;
  on: boolean;
  phase: "idle" | "working" | "saved" | "not-saved" | "choose";
  reason?: NotSavedReason;
  /** When the saved copy last matched this device, ms. */
  savedAt?: number;
  /** A different saved copy exists: how many sources it has, and how many are here. */
  choose?: { saved: number; here: number };
  /** With sync off: a saved copy from another device, offered once. */
  offer?: number;
  /** Said once, after "Delete the saved copy". */
  deleted?: "asked" | "failed";
}

const OFF: DiscoverSyncState = { available: false, on: false, phase: "idle" };
const CHANGED = "relay-outpost:discover-sync-changed";
let state: DiscoverSyncState = OFF;
let session: { pubkey: string; signer: ISigner } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let again = false;
let liveSub: { close(): void } | null = null;
let stopListening: (() => void) | null = null;

function set(next: Partial<DiscoverSyncState>): void {
  state = { ...state, ...next };
  try { window.dispatchEvent(new Event(CHANGED)); } catch { /* no window */ }
}

function show(result: SyncOutcome): void {
  if (result.outcome === "saved") set({ phase: "saved", savedAt: Date.now(), reason: undefined, choose: undefined });
  else if (result.outcome === "choose") set({ phase: "choose", choose: { saved: result.saved, here: result.here }, reason: undefined });
  else set({ phase: "not-saved", reason: result.reason, choose: undefined });
}

async function round(): Promise<void> {
  const s = session;
  if (!s || !state.on) return;
  if (running) { again = true; return; }
  running = true;
  set({ phase: "working" });
  try {
    const result = await syncOnce(depsFor(s.pubkey, s.signer));
    if (session === s && state.on) show(result);
  } catch {
    if (session === s && state.on) set({ phase: "not-saved", reason: "unreached" });
  } finally {
    running = false;
    if (again) { again = false; schedule(); }
    else if (session === s && state.on && state.phase === "not-saved" && (state.reason === "unreached" || state.reason === "refused")) schedule(RETRY_MS);
  }
}

function schedule(delay = DEBOUNCE_MS): void {
  if (!session || !state.on) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void round(); }, delay);
}

async function listenLive(): Promise<void> {
  const s = session;
  if (!s || liveSub) return;
  const [{ pool }, { appDataRelaysFor }] = await Promise.all([import("./nostr"), import("./read-state-sync")]);
  const relays = await appDataRelaysFor("read");
  if (session !== s || liveSub || !state.on) return;
  liveSub = pool.subscribeMany(
    relays,
    { kinds: [KIND_APP_DATA], authors: [s.pubkey], "#d": [DISCOVER_SETUP_D_TAG], since: Math.floor(Date.now() / 1000) - 60 } as never,
    // Another device saved a change (our own saves echo here too: the round that follows finds nothing to do).
    { onevent(event: NostrEvent) { if (event.created_at > lastCreatedAt) schedule(500); } },
  );
}

function stopLive(): void {
  if (liveSub) { try { liveSub.close(); } catch { /* already closed */ } liveSub = null; }
}

/** Called at sign-in. Looks for a saved copy to offer when sync is off; runs a round when it is on. */
export function initDiscoverSync(pubkey: string, signer: ISigner): void {
  teardownDiscoverSync();
  session = { pubkey, signer };
  state = { available: !!signer.nip44, on: !!signer.nip44 && isDiscoverSyncOn(pubkey), phase: "idle" };
  set({});
  const onLocalChange = () => { if (!applying) schedule(); };
  window.addEventListener(NEWS_LIBRARY_CHANGED, onLocalChange);
  window.addEventListener(EDITION_CHANGED, onLocalChange);
  stopListening = () => {
    window.removeEventListener(NEWS_LIBRARY_CHANGED, onLocalChange);
    window.removeEventListener(EDITION_CHANGED, onLocalChange);
  };
  if (!state.available) return;
  if (state.on) { schedule(); void listenLive(); return; }
  let offered = false;
  try { offered = localStorage.getItem(offeredKey(pubkey)) === "1"; } catch { /* storage blocked */ }
  if (offered) return;
  const s = session;
  timer = setTimeout(() => {
    timer = null;
    void lookForSaved({ fetchSaved: () => fetchSaved(pubkey, signer) }).then((found) => {
      if (found && session === s && !state.on) set({ offer: found.saved });
    }).catch(() => {});
  }, 4_000);
}

export function teardownDiscoverSync(): void {
  if (timer) { clearTimeout(timer); timer = null; }
  stopLive();
  stopListening?.();
  stopListening = null;
  session = null;
  running = false;
  again = false;
  lastCreatedAt = 0;
  state = OFF;
  try { window.dispatchEvent(new Event(CHANGED)); } catch { /* no window */ }
}

/** Turn it on (or answer the first-time question with `choice`). Stays off until a round has really saved. */
export async function turnOnDiscoverSync(choice?: FirstChoice): Promise<void> {
  const s = session;
  if (!s || !state.available || running) return;
  running = true;
  set({ phase: "working", offer: undefined, deleted: undefined });
  try {
    const result = await turnOn(depsFor(s.pubkey, s.signer), choice);
    if (session !== s) return;
    if (result.outcome === "saved") {
      try { localStorage.setItem(onKey(s.pubkey), "1"); localStorage.setItem(offeredKey(s.pubkey), "1"); } catch { /* storage blocked */ }
      set({ on: true });
      void listenLive();
    }
    show(result);
  } catch {
    if (session === s) set({ phase: "not-saved", reason: "unreached" });
  } finally {
    running = false;
  }
}

/** This device stops sending and receiving. The saved copy stays for your other devices. */
export function turnOffDiscoverSync(): void {
  const s = session;
  if (!s) return;
  if (timer) { clearTimeout(timer); timer = null; }
  stopLive();
  try { localStorage.removeItem(onKey(s.pubkey)); localStorage.removeItem(ledgerKey(s.pubkey)); } catch { /* storage blocked */ }
  set({ on: false, phase: "idle", reason: undefined, choose: undefined });
}

export function cancelDiscoverSyncChoice(): void {
  if (state.phase === "choose") set({ phase: "idle", choose: undefined });
}

export function dismissDiscoverSyncOffer(): void {
  const s = session;
  if (s) { try { localStorage.setItem(offeredKey(s.pubkey), "1"); } catch { /* storage blocked */ } }
  set({ offer: undefined });
}

/**
 * Ask your relays to delete the saved copy, and turn sync off here. A relay
 * may keep it anyway; it stays encrypted to you.
 */
export async function deleteSavedDiscoverSetup(): Promise<void> {
  const s = session;
  if (!s) return;
  turnOffDiscoverSync();
  let ok = false;
  try {
    ok = await signAndSend(s.signer, { kind: KIND_DELETE, tags: [["a", `${KIND_APP_DATA}:${s.pubkey}:${DISCOVER_SETUP_D_TAG}`], ["k", String(KIND_APP_DATA)]], content: "" });
  } catch { /* said below */ }
  if (session === s) set({ deleted: ok ? "asked" : "failed" });
}

export function retryDiscoverSync(): void {
  schedule(0);
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

export function useDiscoverSync(): DiscoverSyncState {
  return useSyncExternalStore(subscribe, () => state, () => OFF);
}

/**
 * "Use it" on the offer. A device still on the untouched starter simply takes
 * the saved copy; one with its own changes is asked how to combine them.
 */
export async function acceptDiscoverSyncOffer(): Promise<void> {
  const { loadCustomFeeds, loadHiddenDefaults } = await import("./rss-feeds");
  const { loadSourceOrder } = await import("./news-library");
  const untouched = loadCustomFeeds().length === 0 && loadHiddenDefaults().size === 0 && loadSourceOrder().length === 0;
  await turnOnDiscoverSync(untouched ? "saved" : undefined);
}
