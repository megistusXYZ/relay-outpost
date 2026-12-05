import { describe, it, expect } from "vitest";
import { lookForSaved, syncOnce, turnOn, type Saved, type SyncDeps } from "./discover-sync-engine";
import type { LocalSetup, SetupDoc } from "./discover-setup-doc";

const feed = (name: string) => ({ name, url: `https://${name.toLowerCase()}.test/rss`, category: "World" });
const A = feed("Alpha"), B = feed("Bravo"), C = feed("Charlie"), D = feed("Delta");

/** Your relays, as far as these tests care: one saved copy, reachable or not. */
function relays() {
  const r = { doc: null as SetupDoc | null, up: true, readable: true, writes: 0, accepts: true };
  return r;
}

let clock = 1000;
function device(net: ReturnType<typeof relays>, library = [A, B], off: string[] = []) {
  const state = { setup: { library, off } as LocalSetup, ledger: null as SetupDoc | null };
  const deps: SyncDeps = {
    async fetchSaved(): Promise<Saved> {
      if (!net.up) return { kind: "unreached" };
      if (!net.doc) return { kind: "none" };
      return net.readable ? { kind: "found", doc: JSON.parse(JSON.stringify(net.doc)) } : { kind: "unreadable" };
    },
    async publish(doc) {
      if (!net.up || !net.accepts) return false;
      net.doc = JSON.parse(JSON.stringify(doc)); net.writes++;
      return true;
    },
    readLocal: () => state.setup,
    writeLocal: (next) => { state.setup = next; },
    getLedger: () => state.ledger,
    setLedger: (doc) => { state.ledger = doc; },
    now: () => (clock += 10),
  };
  return { deps, state, names: () => state.setup.library.map((f) => f.name) };
}

describe("keeping Discover the same on your devices", () => {
  it("saves this device's setup when nothing is saved yet", async () => {
    const net = relays(); const phone = device(net);
    expect(await syncOnce(phone.deps)).toEqual({ outcome: "saved", changedHere: false });
    expect(net.writes).toBe(1);
  });

  it("does not write again when nothing changed", async () => {
    const net = relays(); const phone = device(net);
    await syncOnce(phone.deps); await syncOnce(phone.deps); await syncOnce(phone.deps);
    expect(net.writes).toBe(1);
  });

  it("carries a change from one device to the other", async () => {
    const net = relays(); const phone = device(net), laptop = device(net);
    await syncOnce(phone.deps); await syncOnce(laptop.deps);
    phone.state.setup = { library: [A, B, C], off: ["people"] };
    await syncOnce(phone.deps);
    expect(await syncOnce(laptop.deps)).toEqual({ outcome: "saved", changedHere: true });
    expect(laptop.names()).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(laptop.state.setup.off).toEqual(["people"]);
  });

  it("keeps both devices' changes made while apart", async () => {
    const net = relays(); const phone = device(net), laptop = device(net);
    await syncOnce(phone.deps); await syncOnce(laptop.deps);
    phone.state.setup = { library: [A, C], off: [] };      // removed Bravo, added Charlie
    laptop.state.setup = { library: [A, B, D], off: [] };  // added Delta
    await syncOnce(phone.deps); await syncOnce(laptop.deps); await syncOnce(phone.deps);
    expect(phone.names().sort()).toEqual(["Alpha", "Charlie", "Delta"]);
    expect(laptop.names().sort()).toEqual(["Alpha", "Charlie", "Delta"]);
  });

  it("when your relays cannot be reached: nothing is written, nothing here changes, and it says not saved", async () => {
    const net = relays(); const phone = device(net);
    await syncOnce(phone.deps);
    net.up = false;
    phone.state.setup = { library: [A], off: [] };
    expect(await syncOnce(phone.deps)).toEqual({ outcome: "not-saved", reason: "unreached" });
    expect(net.writes).toBe(1);
    // Back in reach: the change made meanwhile goes out.
    net.up = true;
    expect((await syncOnce(phone.deps)).outcome).toBe("saved");
    expect(Object.values(net.doc!.sources).filter((e) => e.gone).length).toBe(1);
  });

  it("never overwrites a saved copy it could not read", async () => {
    const net = relays(); const phone = device(net);
    await syncOnce(phone.deps);
    net.readable = false;
    const laptop = device(net, [C]);
    expect(await syncOnce(laptop.deps)).toEqual({ outcome: "not-saved", reason: "unreadable" });
    expect(net.writes).toBe(1);
    expect(laptop.names()).toEqual(["Charlie"]);
  });

  it("says not saved when the relays did not take it", async () => {
    const net = relays(); net.accepts = false; const phone = device(net);
    expect(await syncOnce(phone.deps)).toEqual({ outcome: "not-saved", reason: "refused" });
  });

  it("never saves an empty setup over a real one", async () => {
    const net = relays(); const phone = device(net);
    await syncOnce(phone.deps);
    const wiped = device(net, []);   // a device whose storage was cleared
    expect(await turnOn(wiped.deps, "mine")).toEqual({ outcome: "not-saved", reason: "nothing-to-save" });
    expect(net.writes).toBe(1);
  });
});

describe("turning it on", () => {
  it("just saves when there is no saved copy", async () => {
    const net = relays(); const phone = device(net);
    expect((await turnOn(phone.deps)).outcome).toBe("saved");
  });

  it("asks, and changes nothing, when a different saved copy exists", async () => {
    const net = relays(); const phone = device(net, [A, B, C]); await syncOnce(phone.deps);
    const laptop = device(net, [C, D]);
    expect(await turnOn(laptop.deps)).toEqual({ outcome: "choose", saved: 3, here: 2 });
    expect(net.writes).toBe(1);
    expect(laptop.names()).toEqual(["Charlie", "Delta"]);
    expect(laptop.state.ledger).toBeNull();
  });

  it("does not ask when the saved copy is the same as this device", async () => {
    const net = relays(); const phone = device(net, [A, B]); await syncOnce(phone.deps);
    const laptop = device(net, [A, B]);
    expect((await turnOn(laptop.deps)).outcome).toBe("saved");
  });

  it("combine: both sets, here and saved", async () => {
    const net = relays(); const phone = device(net, [A, B, C]); await syncOnce(phone.deps);
    const laptop = device(net, [C, D]);
    expect(await turnOn(laptop.deps, "combine")).toEqual({ outcome: "saved", changedHere: true });
    expect(laptop.names().sort()).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
    await syncOnce(phone.deps);
    expect(phone.names().sort()).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
  });

  it("use the saved copy: this device takes it, and nothing is written", async () => {
    const net = relays(); const phone = device(net, [A, B, C]); await syncOnce(phone.deps);
    const laptop = device(net, [C, D]);
    expect(await turnOn(laptop.deps, "saved")).toEqual({ outcome: "saved", changedHere: true });
    expect(laptop.names()).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(net.writes).toBe(1);
    // …and it stays that way: Delta is not sent back as a new source.
    await syncOnce(laptop.deps);
    expect(net.writes).toBe(1);
  });

  it("keep this device: the saved copy becomes this device's, everywhere", async () => {
    const net = relays(); const phone = device(net, [A, B, C]); await syncOnce(phone.deps);
    const laptop = device(net, [C, D]);
    expect(await turnOn(laptop.deps, "mine")).toEqual({ outcome: "saved", changedHere: false });
    await syncOnce(phone.deps);
    expect(phone.names()).toEqual(["Charlie", "Delta"]);
  });

  it("cannot be turned on while your relays are out of reach", async () => {
    const net = relays(); net.up = false; const phone = device(net);
    expect(await turnOn(phone.deps)).toEqual({ outcome: "not-saved", reason: "unreached" });
    expect(phone.state.ledger).toBeNull();
  });
});

describe("a device where it is off", () => {
  it("finds a saved copy without changing or writing anything", async () => {
    const net = relays(); const phone = device(net, [A, B, C]); await syncOnce(phone.deps);
    const laptop = device(net, [D]);
    expect(await lookForSaved(laptop.deps)).toEqual({ saved: 3 });
    expect(net.writes).toBe(1);
    expect(laptop.names()).toEqual(["Delta"]);
    expect(laptop.state.ledger).toBeNull();
  });

  it("finds nothing when there is none, when it cannot ask, and when the copy cannot be read", async () => {
    const net = relays(); const laptop = device(net);
    expect(await lookForSaved(laptop.deps)).toBeNull();
    net.up = false; expect(await lookForSaved(laptop.deps)).toBeNull();
  });
});
