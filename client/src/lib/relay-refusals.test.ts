import { describe, it, expect } from "vitest";
import { relayShortName, refusalNotice, createRefusalMemory, REFUSAL_TTL_MS } from "./relay-refusals";

describe("relayShortName", () => {
  it("is the host alone: no scheme, no key in the path, no query", () => {
    expect(relayShortName("wss://filter.nostr.wine/npub1abcdefghijklmnopqrstuvwxyz?broadcast=true")).toBe("filter.nostr.wine");
    expect(relayShortName("wss://relay.example.com/")).toBe("relay.example.com");
    expect(relayShortName("ws://localhost:7777")).toBe("localhost:7777");
  });
  it("never throws on something that is not an address", () => {
    expect(relayShortName("not a url")).toBe("a relay");
    expect(relayShortName("")).toBe("a relay");
  });
});

describe("refusalNotice", () => {
  const wine = "wss://filter.nostr.wine/npub1abc?broadcast=true";
  it("says nothing when the post landed somewhere", () => {
    expect(refusalNotice({ landed: 3, refused: [wine] })).toBeNull();
    expect(refusalNotice({ landed: 1, refused: [wine, "wss://b.example"] })).toBeNull();
  });
  it("says nothing when no relay asked for a sign-in", () => {
    expect(refusalNotice({ landed: 0, refused: [] })).toBeNull();
  });
  it("names the relay by host, in plain words, when nothing took the post", () => {
    expect(refusalNotice({ landed: 0, refused: [wine] })).toEqual({
      title: "Not sent",
      description: "filter.nostr.wine needs you to sign in before it accepts this, and no other relay took it.",
    });
  });
  it("joins two, counts the rest, and lists a host once", () => {
    expect(refusalNotice({ landed: 0, refused: ["wss://a.example", "wss://b.example/x", "wss://a.example/y"] })?.description)
      .toBe("a.example and b.example need you to sign in before they accept this, and no other relay took it.");
    expect(refusalNotice({ landed: 0, refused: ["wss://a.example", "wss://b.example", "wss://c.example", "wss://d.example"] })?.description)
      .toBe("a.example, b.example and 2 more need you to sign in before they accept this, and no other relay took it.");
  });
});

describe("refusal memory", () => {
  const fake = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
  const T0 = 1_800_000_000_000;
  it("skips a relay that refused, for a day, then asks again", () => {
    const mem = createRefusalMemory(fake());
    mem.remember("wss://paid.example/", T0);
    expect(mem.without(["wss://paid.example", "wss://open.example"], T0 + 1000)).toEqual(["wss://open.example"]);
    expect(mem.without(["wss://paid.example"], T0 + REFUSAL_TTL_MS - 1)).toEqual([]);
    expect(mem.without(["wss://paid.example"], T0 + REFUSAL_TTL_MS + 1)).toEqual(["wss://paid.example"]);
  });
  it("is kept across a reload", () => {
    const store = fake();
    createRefusalMemory(store).remember("wss://paid.example", T0);
    expect(createRefusalMemory(store).without(["wss://paid.example"], T0 + 5)).toEqual([]);
  });
  it("forgets a relay that later accepts", () => {
    const mem = createRefusalMemory(fake());
    mem.remember("wss://paid.example", T0);
    mem.forget("wss://paid.example");
    expect(mem.without(["wss://paid.example"], T0 + 5)).toEqual(["wss://paid.example"]);
  });
  it("works with no storage, and with storage holding rubbish", () => {
    expect(createRefusalMemory(null).without(["wss://a.example"], T0)).toEqual(["wss://a.example"]);
    const store = fake(); store.setItem("ro_relay_refusals", "{not json");
    expect(createRefusalMemory(store).without(["wss://a.example"], T0)).toEqual(["wss://a.example"]);
  });
});
