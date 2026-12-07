import { describe, it, expect } from "vitest";
import { getParsedContent } from "applesauce-content/text";
import { postTextTransformers } from "./post-text";

type Node = { type: string; name?: string; hashtag?: string; value?: string; children?: Node[] };

function hashtagsOf(content: string, tags: string[][] = []): string[] {
  const event = { id: "0".repeat(64), pubkey: "1".repeat(64), created_at: 1, kind: 1, tags, content, sig: "" };
  const tree = getParsedContent(event as never, undefined, postTextTransformers, null as never) as { children: Node[] };
  return tree.children.filter((n) => n.type === "hashtag").map((n) => n.name!);
}

describe("hashtags in post text", () => {
  it("links a hashtag the post carries no tag for (seen on about a quarter of public posts)", () => {
    expect(hashtagsOf("#Memestr #Dogstr")).toEqual(["Memestr", "Dogstr"]);
    expect(hashtagsOf("#Asknostr have any of you had a concussion? so what's it like?")).toEqual(["Asknostr"]);
  });

  it("still links one the post does carry a tag for, as written", () => {
    expect(hashtagsOf("GM #Nostr", [["t", "nostr"]])).toEqual(["Nostr"]);
  });

  it("links a hashtag followed by punctuation, without the punctuation", () => {
    expect(hashtagsOf("Loving #nostr, and #bitcoin. Also (#zaps)!")).toEqual(["nostr", "bitcoin", "zaps"]);
  });

  it("keeps an underscore inside a hashtag", () => {
    expect(hashtagsOf("#grow_nostr today")).toEqual(["grow_nostr"]);
  });

  it("links hashtags in other scripts", () => {
    expect(hashtagsOf("おはよう #ビットコイン と #café")).toEqual(["ビットコイン", "café"]);
  });

  it.each([
    "We are #1 again",
    "issue #42 is fixed",
    "see https://example.org/page#section for more",
    "mid#word is not a tag",
    "## heading",
    "old style #[0] mention",
  ])("leaves %s alone", (text) => { expect(hashtagsOf(text)).toEqual([]); });
});

describe("every surface that renders post text reads it the same way", () => {
  it("each useRenderedContent call passes postTextTransformers", async () => {
    const { readFileSync, readdirSync } = await import("fs");
    const path = await import("path");
    const root = path.resolve(import.meta.dirname, "..");
    const calls: string[] = [];
    for (const rel of readdirSync(root, { recursive: true }) as string[]) {
      if (!/\.tsx?$/.test(rel) || / \d+\.tsx?$/.test(rel) || /\.test\.tsx?$/.test(rel)) continue;
      const s = readFileSync(path.join(root, rel), "utf8");
      for (const m of s.matchAll(/useRenderedContent\([^;]*?\}\)/g)) calls.push(`${rel}: ${m[0]}`);
    }
    expect(calls.length).toBeGreaterThanOrEqual(7);
    expect(calls.filter((c) => !c.includes("transformers: postTextTransformers"))).toEqual([]);
  });
});

describe("what the app tags when you post is what it links when you read", () => {
  const SAMPLES = [
    "GM #Nostr #nostr #Bitcoin see https://x.com/p#notatag",
    "おはよう #ビットコイン と #café",
    "Loving #nostr, and #bitcoin. Also (#zaps)!",
    "#grow_nostr today, we are #1 and issue #42 is fixed",
    "mid#word is not a tag, ## heading, old style #[0] mention",
  ];

  it.each(SAMPLES)("%s", async (text) => {
    const { extractHashtags } = await import("./nostr-helpers");
    const linked = [...new Set(hashtagsOf(text).map((n) => n.toLowerCase()))];
    expect(extractHashtags(text).map((t) => t[1])).toEqual(linked);
  });

  it("writes tags for other scripts, punctuation and underscores", async () => {
    const { extractHashtags } = await import("./nostr-helpers");
    expect(extractHashtags("おはよう #ビットコイン と #café")).toEqual([["t", "ビットコイン"], ["t", "café"]]);
    expect(extractHashtags("Loving #nostr, and (#zaps)! #grow_nostr")).toEqual([["t", "nostr"], ["t", "zaps"], ["t", "grow_nostr"]]);
    expect(extractHashtags("We are #1, issue #42")).toEqual([]);
  });
});
