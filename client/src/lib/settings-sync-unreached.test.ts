// @vitest-environment jsdom
/**
 * A device that never got to ask must not publish its defaults.
 *
 * Signing in on a second device while its relays are unreachable used to end
 * in "no settings found, publishing what is stored here". What is stored on a
 * fresh device is defaults: the wider network reads as on (absence means on),
 * so the copy it published said so, with a newer date than the real one. The
 * first device then took it as the newer truth and the account's wider
 * network came back on by itself.
 *
 * "Nobody answered" is not "there are none" (RELAY_REACHABILITY.md): only a
 * device that already knows this account's settings, or one whose relays
 * really said there are none, may publish.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let reachable = true;
const publishEvent = vi.fn(async () => true);
vi.mock("@/lib/nostr", () => ({
  pool: {
    subscribeMany: (_relays: string[], _filter: unknown, h: { oneose: () => void }) => {
      // A relay that cannot be reached still "ends" the question at once.
      setTimeout(() => h.oneose(), 0);
      return { close() {} };
    },
    listConnectionStatus: () => new Map([["wss://relay.example", reachable]]),
  },
  publishEvent,
  filterBlockedRelays: (r: string[]) => r,
}));

// One relay holds this account's settings; `reachable` says whether it answers.
vi.mock("./app-data-relays", () => ({ appDataRelays: () => ["wss://relay.example"] }));

const PK = "cd".repeat(32);
const signer = {
  getPublicKey: async () => PK,
  signEvent: async (t: object) => ({ ...t, id: "x", pubkey: PK, sig: "s" }),
  nip44: { decrypt: async () => "{}", encrypt: async (_pk: string, s: string) => s },
};

class MemStorage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

let settings: typeof import("./nip78-settings");
async function signInOnThisDevice() {
  vi.resetModules();
  const s = settings = await import("./nip78-settings");
  s.initSettingsSync(PK, signer as never);
  const load = s.loadSettingsFromRelay(PK, signer as never);
  await vi.advanceTimersByTimeAsync(11_000); // past the fetch
  await load;
  await vi.advanceTimersByTimeAsync(10_000); // past the publish delay
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", new MemStorage());
  publishEvent.mockClear();
  reachable = true;
  // What any device has the moment the app opens: a theme, nothing else.
  localStorage.setItem("relay-outpost-theme", "dark");
});
afterEach(() => { vi.useRealTimers(); });

describe("a device that never got to ask", () => {
  it("publishes nothing when no relay could be reached", async () => {
    reachable = false;
    await signInOnThisDevice();
    expect(publishEvent).not.toHaveBeenCalled();
  });

  it("an edit made there asks again first, and still publishes nothing while unreached", async () => {
    reachable = false;
    await signInOnThisDevice();
    localStorage.setItem("relay-outpost-theme", "light");
    settings.scheduleSyncToRelay();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(publishEvent).not.toHaveBeenCalled();
  });

  it("once a relay answers that there are none, the edit made there is published", async () => {
    reachable = false;
    await signInOnThisDevice();
    reachable = true;
    localStorage.setItem("relay-outpost-theme", "light");
    settings.scheduleSyncToRelay();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(publishEvent).toHaveBeenCalled();
  });

  it("still publishes when relays it reached say there are none (a first device)", async () => {
    await signInOnThisDevice();
    expect(publishEvent).toHaveBeenCalledTimes(1);
  });

  it("still publishes unreached when this device already knows the account's settings", async () => {
    reachable = false;
    localStorage.setItem(`relay-outpost-settings-seen:${PK}`, "1");
    localStorage.setItem(`relay-outpost-settings-ts:${PK}`, String(Date.now() - 86_400_000));
    await signInOnThisDevice();
    expect(publishEvent).toHaveBeenCalledTimes(1);
  });
});
