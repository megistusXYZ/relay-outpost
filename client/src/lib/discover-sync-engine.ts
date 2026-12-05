/**
 * The decisions of Discover sync, with the outside world passed in: what to
 * do with this device's setup and the saved copy on your relays. The record
 * and its merge rules are in discover-setup-doc.ts; storage and relays are in
 * discover-sync.ts. See discover-sync-engine.test.ts.
 *
 * Reading the saved copy has four outcomes, and only two of them allow a
 * write: a copy was found, or your relays answered that there is none. When
 * they could not be reached, or hold a copy we cannot read, nothing is
 * written: saving then would replace a copy we never saw.
 */
import { docFromLocal, keepThisDevice, liveCount, localFromDoc, mergeDocs, type LocalSetup, type SetupDoc } from "./discover-setup-doc";

export type Saved =
  | { kind: "found"; doc: SetupDoc }
  | { kind: "none" }
  | { kind: "unreached" }
  | { kind: "unreadable" };

export interface SyncDeps {
  fetchSaved(): Promise<Saved>;
  /** True once at least one of your relays took it. */
  publish(doc: SetupDoc): Promise<boolean>;
  readLocal(): LocalSetup;
  writeLocal(setup: LocalSetup): void;
  getLedger(): SetupDoc | null;
  setLedger(doc: SetupDoc): void;
  now(): number;
}

export type NotSavedReason = "unreached" | "unreadable" | "refused" | "nothing-to-save";
export type SyncOutcome =
  | { outcome: "saved"; changedHere: boolean }
  | { outcome: "not-saved"; reason: NotSavedReason }
  | { outcome: "choose"; saved: number; here: number };

/** What to do the first time, when a different saved copy already exists. */
export type FirstChoice = "combine" | "saved" | "mine";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameSetup = (a: LocalSetup, b: LocalSetup) =>
  same(a.library.map((f) => [f.url, f.name, f.category]), b.library.map((f) => [f.url, f.name, f.category])) && same([...a.off].sort(), [...b.off].sort());

/** Settle on `doc`: make this device match it, remember it, and save it unless the relays already hold it. */
async function settle(deps: SyncDeps, doc: SetupDoc, saved: SetupDoc | null): Promise<SyncOutcome> {
  if (liveCount(doc) === 0) return { outcome: "not-saved", reason: "nothing-to-save" };
  const before = deps.readLocal();
  const next = localFromDoc(doc);
  const changedHere = !sameSetup(before, next);
  if (changedHere) deps.writeLocal(next);
  deps.setLedger(doc);
  if (saved && same(saved, doc)) return { outcome: "saved", changedHere };
  return (await deps.publish(doc)) ? { outcome: "saved", changedHere } : { outcome: "not-saved", reason: "refused" };
}

/** One round: read the saved copy, merge it with this device, apply and save the result. */
export async function syncOnce(deps: SyncDeps): Promise<SyncOutcome> {
  const saved = await deps.fetchSaved();
  if (saved.kind === "unreached" || saved.kind === "unreadable") return { outcome: "not-saved", reason: saved.kind };
  const mine = docFromLocal(deps.readLocal(), deps.getLedger(), deps.now());
  return saved.kind === "found" ? settle(deps, mergeDocs(mine, saved.doc), saved.doc) : settle(deps, mine, null);
}

/**
 * Turn sync on. If a saved copy exists that differs from this device and no
 * choice was given, nothing happens yet: the answer is "choose".
 */
export async function turnOn(deps: SyncDeps, choice?: FirstChoice): Promise<SyncOutcome> {
  const saved = await deps.fetchSaved();
  if (saved.kind === "unreached" || saved.kind === "unreadable") return { outcome: "not-saved", reason: saved.kind };
  const local = deps.readLocal();
  if (saved.kind === "none") return settle(deps, docFromLocal(local, deps.getLedger(), deps.now()), null);
  if (deps.getLedger() || sameSetup(local, localFromDoc(saved.doc))) return settle(deps, mergeDocs(docFromLocal(local, deps.getLedger() ?? saved.doc, deps.now()), saved.doc), saved.doc);
  if (!choice) return { outcome: "choose", saved: liveCount(saved.doc), here: local.library.length };
  if (choice === "saved") return settle(deps, saved.doc, saved.doc);
  if (choice === "mine") return settle(deps, mergeDocs(keepThisDevice(local, saved.doc, deps.now()), saved.doc), saved.doc);
  return settle(deps, mergeDocs(docFromLocal(local, null, deps.now()), saved.doc), saved.doc);
}

/** With sync off: is there a saved copy worth offering? Reads only. */
export async function lookForSaved(deps: Pick<SyncDeps, "fetchSaved">): Promise<{ saved: number } | null> {
  const saved = await deps.fetchSaved();
  if (saved.kind !== "found") return null;
  const n = liveCount(saved.doc);
  return n > 0 ? { saved: n } : null;
}
