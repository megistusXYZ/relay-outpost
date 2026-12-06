import { describe, it, expect } from "vitest";
import { nip19 } from "nostr-tools";
import { bandPeople, hashtagBands, pastedTarget } from "./search-bands";

const signals = {
  me: "me",
  isFollowed: (p: string) => p.startsWith("friend"),
  isVouched: (p: string) => p.startsWith("known"),
  isFlagged: (p: string) => p.startsWith("bad"),
  widerNetworkOn: true,
};
const person = (pubkey: string, name = pubkey, address = "") => ({ pubkey, name, address });

describe("bandPeople: your people, then vouched, then the rest folded away", () => {
  it("orders the bands and folds people with no ties", () => {
    const got = bandPeople([person("stranger"), person("known1"), person("friend1")], "ana", signals);
    expect(got.shown.map((r) => [r.pubkey, r.band])).toEqual([["friend1", "yours"], ["known1", "vouched"]]);
    expect(got.folded.map((r) => r.pubkey)).toEqual(["stranger"]);
  });
  it("puts vouched people someone you follow follows ahead of the rest, keeping the given order inside each", () => {
    const shared = new Set(["known2", "known4"]);
    const got = bandPeople(
      [person("known1"), person("known2"), person("friend1"), person("known3"), person("known4")],
      "ana",
      { ...signals, isSharedFollow: (p: string) => shared.has(p) },
    );
    expect(got.shown.map((r) => r.pubkey)).toEqual(["friend1", "known2", "known4", "known1", "known3"]);
  });
  it("never shows a flagged account, folded or not", () => {
    const got = bandPeople([person("bad1"), person("friend1")], "x", signals);
    expect([...got.shown, ...got.folded].map((r) => r.pubkey)).toEqual(["friend1"]);
  });
  it("shows an exact name or address match even with no ties, and says so", () => {
    const got = bandPeople([person("s1", "Ana Ruiz"), person("s2", "Anabel"), person("s3", "x", "ana@example.com")], "ana ruiz", signals);
    expect(got.shown.map((r) => [r.pubkey, r.noTies])).toEqual([["s1", true]]);
    const byAddress = bandPeople([person("s3", "x", "ana@example.com")], "Ana@Example.com", signals);
    expect(byAddress.shown.map((r) => r.pubkey)).toEqual(["s3"]);
  });
  it("shows the person an address was pasted for, whatever their name", () => {
    const got = bandPeople([person("s9", "Someone")], "npub1whatever", signals, "s9");
    expect(got.shown.map((r) => [r.pubkey, r.noTies])).toEqual([["s9", true]]);
  });
  it("with the wider network off, shows only your people and folds everyone else", () => {
    const got = bandPeople([person("known1"), person("friend1"), person("stranger")], "x", { ...signals, widerNetworkOn: false });
    expect(got.shown.map((r) => r.pubkey)).toEqual(["friend1"]);
    expect(got.folded.map((r) => r.pubkey)).toEqual(["known1", "stranger"]);
  });
});

describe("hashtagBands: a hashtag shows your people, then vouched writers, and no strangers", () => {
  const post = (id: string, pubkey: string, created_at: number) => ({ id, pubkey, created_at });
  const s = { ...signals, isHiddenByChoice: (p: string) => p === "known-hidden" };
  it("keeps the two bands apart, newest first in each, and drops strangers", () => {
    const got = hashtagBands([post("a", "stranger", 9), post("b", "known1", 5), post("c", "friend1", 1), post("d", "friend2", 3), post("e", "known2", 7)], s);
    expect(got.yours.map((p) => p.id)).toEqual(["d", "c"]);
    expect(got.vouched.map((p) => p.id)).toEqual(["e", "b"]);
  });
  it("applies the trust choice to vouched writers, never to people you follow", () => {
    const got = hashtagBands([post("a", "known-hidden", 1), post("b", "bad1", 2), post("c", "friend1", 3)], s);
    expect(got.vouched).toEqual([]);
    expect(got.yours.map((p) => p.id)).toEqual(["c"]);
  });
  it("shows only your people with the wider network off", () => {
    const got = hashtagBands([post("a", "known1", 1), post("b", "friend1", 2)], { ...s, widerNetworkOn: false });
    expect(got.vouched).toEqual([]);
    expect(got.yours.map((p) => p.id)).toEqual(["b"]);
  });
});

describe("pastedTarget: what a pasted link or address points to", () => {
  const pk = "a".repeat(64);
  const id = "b".repeat(64);
  it("reads a post, alone or inside a link", () => {
    const note = nip19.noteEncode(id);
    expect(pastedTarget(note)).toEqual({ kind: "post", href: `/thread/${note}`, label: "Post" });
    expect(pastedTarget(`https://example.com/e/${note}?x=1`)).toEqual({ kind: "post", href: `/thread/${note}`, label: "Post" });
    const nevent = nip19.neventEncode({ id });
    expect(pastedTarget(`nostr:${nevent}`)?.href).toBe(`/thread/${nevent}`);
  });
  it("reads a community and an article from their addresses", () => {
    const community = nip19.naddrEncode({ kind: 34550, pubkey: pk, identifier: "garden" });
    expect(pastedTarget(community)).toEqual({ kind: "community", href: `/community/${community}`, label: "Community" });
    const article = nip19.naddrEncode({ kind: 30023, pubkey: pk, identifier: "essay" });
    expect(pastedTarget(article)?.kind).toBe("article");
  });
  it("leaves a person's address to the people search, and plain words alone", () => {
    expect(pastedTarget(nip19.npubEncode(pk))).toBeNull();
    expect(pastedTarget("ana ruiz")).toBeNull();
    expect(pastedTarget("note1notreal")).toBeNull();
  });
});
