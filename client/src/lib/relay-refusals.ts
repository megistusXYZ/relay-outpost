/**
 * A relay that wants a sign-in before it accepts something.
 *
 * A public action is also sent to a few relays the other person reads. Some of
 * those are paid or private and refuse until the sender signs in. When the
 * post landed elsewhere that refusal is not news, so nothing is said; when
 * nothing took it, one calm line names the relay by host. A relay of someone
 * else's that refused is left out for a day instead of being asked, and
 * refused by, on every action.
 *
 * Import-free on purpose: the publish path loads this.
 */

export const REFUSAL_TTL_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = "ro_relay_refusals";

/** The relay's host: never the scheme, a key in the path, or a query string. */
export function relayShortName(url: string): string {
  try {
    const host = new URL(url).host;
    return host || "a relay";
  } catch {
    return "a relay";
  }
}

export interface RefusalNotice { title: string; description: string }

/** What to tell the person, or null when there is nothing worth saying. */
export function refusalNotice({ landed, refused }: { landed: number; refused: string[] }): RefusalNotice | null {
  if (landed > 0 || refused.length === 0) return null;
  const hosts = Array.from(new Set(refused.map(relayShortName)));
  const one = hosts.length === 1;
  const names = one
    ? hosts[0]
    : hosts.length === 2
      ? `${hosts[0]} and ${hosts[1]}`
      : `${hosts[0]}, ${hosts[1]} and ${hosts.length - 2} more`;
  return {
    title: "Not sent",
    description: `${names} ${one ? "needs" : "need"} you to sign in before ${one ? "it accepts" : "they accept"} this, and no other relay took it.`,
  };
}

const key = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();

interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

export interface RefusalMemory {
  /** This relay refused for want of a sign-in. */
  remember(url: string, now?: number): void;
  /** This relay accepted after all. */
  forget(url: string): void;
  /** The list without relays that refused within the last day. */
  without(urls: string[], now?: number): string[];
}

export function createRefusalMemory(store: Store | null): RefusalMemory {
  const read = (): Record<string, number> => {
    try {
      const parsed = JSON.parse(store?.getItem(STORAGE_KEY) || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  };
  let held = read();
  const write = () => { try { store?.setItem(STORAGE_KEY, JSON.stringify(held)); } catch {} };
  return {
    remember(url, now = Date.now()) {
      // Drop what has run out, so the record cannot grow without end.
      held = Object.fromEntries(Object.entries(held).filter(([, at]) => typeof at === "number" && now - at < REFUSAL_TTL_MS));
      held[key(url)] = now;
      write();
    },
    forget(url) {
      if (!(key(url) in held)) return;
      delete held[key(url)];
      write();
    },
    without(urls, now = Date.now()) {
      return urls.filter((u) => {
        const at = held[key(u)];
        return !(typeof at === "number" && now - at < REFUSAL_TTL_MS);
      });
    },
  };
}

let shared: RefusalMemory | null = null;
/** The one record for this browser. */
export function refusalMemory(): RefusalMemory {
  if (!shared) {
    let store: Store | null = null;
    try { store = typeof localStorage === "undefined" ? null : localStorage; } catch {}
    shared = createRefusalMemory(store);
  }
  return shared;
}
