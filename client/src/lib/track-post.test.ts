import { describe, it, expect } from "vitest";
import { trackPost } from "./track-post";
import { parseMusicEvent } from "./music";

const AUDIO = "https://media.example/a1.mp3";
const COVER = "https://media.example/c1.png";

describe("a track, built once for Publish and for the preview", () => {
  it("carries the title, the artist, the sound and the cover the way music apps read them", () => {
    const post = trackPost({
      title: "  Low Tide  ", artist: "Mara Quill", fallbackArtist: "someone else", genre: "Ambient",
      description: " Recorded at the quay. ", audioUrl: AUDIO, coverUrl: COVER, duration: 187,
      postedAt: 1_800_000_000, extraTags: [["client", "Relay Outpost"]],
    });
    expect(post.kind).toBe(31337);
    expect(post.content).toBe("Recorded at the quay.");
    expect(post.tags).toEqual([
      ["d", "low-tide-1800000000"],
      ["title", "Low Tide"],
      ["subject", "Low Tide"],
      ["artist", "Mara Quill"],
      ["media", AUDIO],
      ["url", AUDIO],
      ["cover", COVER],
      ["image", COVER],
      ["t", "ambient"],
      ["duration", "187"],
      ["t", "music"],
      ["client", "Relay Outpost"],
      ["summary", "Recorded at the quay."],
    ]);
  });

  it("leaves out what was not given, and names the account when no artist was typed", () => {
    const post = trackPost({
      title: "Élan & Co!", artist: "  ", fallbackArtist: "Mara Quill", genre: "", description: "",
      audioUrl: AUDIO, coverUrl: "", duration: 0, postedAt: 1_800_000_000, extraTags: [],
    });
    expect(post.content).toBe("");
    expect(post.tags).toEqual([
      ["d", "lan-co-1800000000"],
      ["title", "Élan & Co!"],
      ["subject", "Élan & Co!"],
      ["artist", "Mara Quill"],
      ["media", AUDIO],
      ["url", AUDIO],
      ["t", "music"],
    ]);
  });

  it("says Unknown Artist only when there is no name at all", () => {
    const post = trackPost({ title: "x", artist: "", fallbackArtist: "", genre: "", description: "", audioUrl: AUDIO, coverUrl: "", duration: 0, postedAt: 1, extraTags: [] });
    expect(post.tags.find((t) => t[0] === "artist")).toEqual(["artist", "Unknown Artist"]);
  });

  it("is read back by the library as the same track", () => {
    const post = trackPost({ title: "Low Tide", artist: "Mara Quill", fallbackArtist: "", genre: "Ambient", description: "", audioUrl: AUDIO, coverUrl: COVER, duration: 187, postedAt: 1_800_000_000, extraTags: [] });
    const track = parseMusicEvent({ ...post, id: "0".repeat(64), sig: "", pubkey: "f".repeat(64), created_at: 1_800_000_000 });
    expect(track).toMatchObject({ title: "Low Tide", artist: "Mara Quill", audioUrl: AUDIO, coverUrl: COVER, duration: 187 });
  });
});
