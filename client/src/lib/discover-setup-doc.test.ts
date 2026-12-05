import { describe, it, expect } from "vitest";
import { docFromLocal, isSetupDoc, keepThisDevice, liveCount, localFromDoc, mergeDocs, type LocalSetup, type SetupDoc } from "./discover-setup-doc";

const feed = (name: string, category = "World") => ({ name, url: `https://${name.toLowerCase()}.test/rss`, category });
const A = feed("Alpha"), B = feed("Bravo"), C = feed("Charlie"), D = feed("Delta");
const setup = (library = [A, B], off: string[] = []): LocalSetup => ({ library, off });
const names = (doc: SetupDoc) => localFromDoc(doc).library.map((f) => f.name);

/** One device: it has a setup, and remembers the last doc it agreed on. */
function device(start: LocalSetup, at: number) {
  let local = start;
  let ledger: SetupDoc | null = null;
  return {
    change(next: LocalSetup) { local = next; },
    /** What this device sends now. A device remembers what it sent. */
    doc(now: number) { ledger = docFromLocal(local, ledger, now); return ledger; },
    /** Take in another device's doc: merge, apply, remember. */
    receive(remote: SetupDoc, now: number) {
      const merged = mergeDocs(docFromLocal(local, ledger, now), remote);
      local = localFromDoc(merged);
      ledger = merged;
      return merged;
    },
    get setup() { return local; },
    first: at,
  };
}

describe("two devices keeping one Discover setup", () => {
  it("keeps what each device added", () => {
    const phone = device(setup([A, B]), 1), laptop = device(setup([A, B]), 1);
    const shared = phone.receive(laptop.doc(1), 2); laptop.receive(shared, 2);
    phone.change(setup([A, B, C]));
    laptop.change(setup([A, B, D]));
    const fromPhone = phone.doc(10);
    const onLaptop = laptop.receive(fromPhone, 11);
    phone.receive(onLaptop, 12);
    expect(phone.setup.library.map((f) => f.name).sort()).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
    expect(laptop.setup.library.map((f) => f.name)).toEqual(phone.setup.library.map((f) => f.name));
  });

  it("remembers a removal, so the other device does not bring the source back", () => {
    const phone = device(setup([A, B, C]), 1), laptop = device(setup([A, B, C]), 1);
    const shared = phone.receive(laptop.doc(1), 2); laptop.receive(shared, 2);
    phone.change(setup([A, C]));
    // The laptop changes something else, still holding Bravo.
    laptop.change(setup([A, B, C, D]));
    const onLaptop = laptop.receive(phone.doc(10), 11);
    expect(names(onLaptop)).toEqual(["Alpha", "Charlie", "Delta"]);
    phone.receive(onLaptop, 12);
    expect(phone.setup.library.map((f) => f.name)).toEqual(["Alpha", "Charlie", "Delta"]);
  });

  it("lets you add a source back after removing it", () => {
    const phone = device(setup([A, B]), 1), laptop = device(setup([A, B]), 1);
    const shared = phone.receive(laptop.doc(1), 2); laptop.receive(shared, 2);
    phone.change(setup([A]));
    laptop.receive(phone.doc(10), 11);
    laptop.change(setup([A, B]));
    phone.receive(laptop.doc(20), 21);
    expect(phone.setup.library.map((f) => f.name)).toEqual(["Alpha", "Bravo"]);
  });

  it("takes the most recent order", () => {
    const phone = device(setup([A, B, C]), 1), laptop = device(setup([A, B, C]), 1);
    const shared = phone.receive(laptop.doc(1), 2); laptop.receive(shared, 2);
    phone.change(setup([C, A, B]));
    const early = phone.doc(10);
    laptop.change(setup([B, A, C]));
    const late = laptop.doc(20);
    expect(names(mergeDocs(early, late))).toEqual(["Bravo", "Alpha", "Charlie"]);
    expect(names(mergeDocs(late, early))).toEqual(["Bravo", "Alpha", "Charlie"]);
  });

  it("does not read a new source as a change of order", () => {
    const phone = device(setup([A, B, C]), 1), laptop = device(setup([A, B, C]), 1);
    const shared = phone.receive(laptop.doc(1), 2); laptop.receive(shared, 2);
    phone.change(setup([C, A, B]));
    const reordered = phone.doc(10);
    // Later, the laptop only adds a source: its old order must not win.
    laptop.change(setup([A, B, C, D]));
    expect(names(laptop.receive(reordered, 20))).toEqual(["Charlie", "Alpha", "Bravo", "Delta"]);
  });

  it("takes the most recent section switches", () => {
    const phone = device(setup([A], []), 1), laptop = device(setup([A], []), 1);
    const shared = phone.receive(laptop.doc(1), 2); laptop.receive(shared, 2);
    phone.change(setup([A], ["people"]));
    const early = phone.doc(10);
    laptop.change(setup([A], ["communities"]));
    expect(localFromDoc(mergeDocs(early, laptop.doc(20))).off).toEqual(["communities"]);
  });

  it("gives the same answer whichever way two docs are merged, and merging twice changes nothing", () => {
    const one = docFromLocal(setup([A, B], ["people"]), null, 5);
    const two = docFromLocal(setup([B, C]), null, 5);
    expect(mergeDocs(one, two)).toEqual(mergeDocs(two, one));
    const merged = mergeDocs(one, two);
    expect(mergeDocs(merged, two)).toEqual(merged);
    expect(mergeDocs(merged, merged)).toEqual(merged);
  });

  it("sends nothing new when nothing changed", () => {
    const phone = device(setup([A, B]), 1);
    const first = phone.receive(phone.doc(1), 1);
    expect(phone.doc(99)).toEqual(first);
  });
});

describe("the first time, with a saved copy from another device", () => {
  const saved = docFromLocal(setup([A, B, C], ["people"]), null, 5);

  it("combine: keeps both sets", () => {
    const merged = mergeDocs(docFromLocal(setup([C, D]), null, 50), saved);
    expect(names(merged).sort()).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
  });

  it("keep this device: the saved copy's other sources are removed everywhere", () => {
    const mine = keepThisDevice(setup([C, D]), saved, 50);
    expect(names(mine)).toEqual(["Charlie", "Delta"]);
    // A device still holding the old copy takes the removal.
    expect(names(mergeDocs(saved, mine))).toEqual(["Charlie", "Delta"]);
    expect(localFromDoc(mergeDocs(saved, mine)).off).toEqual([]);
  });
});

describe("reading a saved copy", () => {
  it("accepts a doc it wrote", () => {
    expect(isSetupDoc(JSON.parse(JSON.stringify(docFromLocal(setup([A, B], ["people"]), null, 5))))).toBe(true);
  });

  it("refuses anything else", () => {
    for (const bad of [null, "x", {}, { v: 2, sources: {}, order: { urls: [], at: 0 }, sections: { off: [], at: 0 } }, { v: 1, sources: [], order: {}, sections: {} },
      { v: 1, sources: { "javascript:alert(1)": { at: 1, feed: { name: "x", url: "javascript:alert(1)", category: "" } } }, order: { urls: [], at: 0 }, sections: { off: [], at: 0 } }]) {
      expect(isSetupDoc(bad)).toBe(false);
    }
  });

  it("counts the sources that are still there", () => {
    const phone = device(setup([A, B, C]), 1);
    phone.receive(phone.doc(1), 1);
    phone.change(setup([A]));
    expect(liveCount(phone.doc(9))).toBe(1);
  });
});
