/**
 * Two short lists that give a person a tie to the account for Activity
 * (lib/reply-standing.ts):
 *
 *  - SHOWN: people the account chose "Show in Activity" for. Kept on this
 *    device, per account.
 *  - ADDRESSED: people the account wrote to first (named in its own posts).
 *    Learned from the account's own posts each session; not stored.
 *
 * Both only ever ADD attention. A list that is empty because nothing has
 * been heard yet leaves a reply in the quiet row, where it is still kept.
 */
import { useSyncExternalStore } from "react";

const shownKey = (me: string) => `ro_activity_shown:${me}`;
const MAX_SHOWN = 500;

const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

let shownFor = "";
let shown: ReadonlySet<string> = new Set();
function loadShown(me: string): ReadonlySet<string> {
  if (shownFor === me) return shown;
  shownFor = me;
  try {
    const raw = JSON.parse(localStorage.getItem(shownKey(me)) || "[]");
    shown = new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : []);
  } catch { shown = new Set(); }
  return shown;
}

export function showInActivity(me: string, person: string): void {
  const next = new Set(loadShown(me));
  next.add(person);
  shown = new Set([...next].slice(-MAX_SHOWN));
  try { localStorage.setItem(shownKey(me), JSON.stringify([...shown])); } catch { /* storage full or blocked: the choice lasts this session */ }
  emit();
}

let addressedFor = "";
let addressed: Set<string> = new Set();
/** Record the people named in one of the account's own posts. */
export function noteAddressed(me: string, people: readonly string[]): void {
  if (addressedFor !== me) { addressedFor = me; addressed = new Set(); }
  let grew = false;
  for (const p of people) if (p !== me && !addressed.has(p)) { addressed.add(p); grew = true; }
  if (grew) { addressed = new Set(addressed); emit(); }
}

export interface ActivityPeople { shown: ReadonlySet<string>; addressed: ReadonlySet<string> }

let snapshot: { me: string; version: number; value: ActivityPeople } | null = null;
/** The two lists as they stand now. */
export function readActivityPeople(me: string): ActivityPeople {
  if (snapshot && snapshot.me === me && snapshot.version === version) return snapshot.value;
  const value = { shown: loadShown(me), addressed: addressedFor === me ? addressed : new Set<string>() };
  snapshot = { me, version, value };
  return value;
}

const NOBODY: ActivityPeople = { shown: new Set(), addressed: new Set() };
export function useActivityPeople(me: string | null | undefined): ActivityPeople {
  return useSyncExternalStore(subscribe, () => (me ? readActivityPeople(me) : NOBODY));
}
