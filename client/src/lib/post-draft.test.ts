/**
 * What a post will say once it goes out.
 *
 * Publish, Schedule and Preview all ask the same two functions, so the
 * preview cannot show one thing while the post says another.
 */
import { describe, it, expect } from "vitest";
import { noteContent, pollTags } from "./post-draft";

describe("noteContent", () => {
  it("leaves plain words alone", () => {
    expect(noteContent("Hello there", {})).toBe("Hello there");
  });

  it("puts each attachment on its own line: sound, then pictures and video, then the GIF", () => {
    expect(noteContent("Look", {
      audioUrl: "https://files.example/a.mp3",
      mediaUrls: ["https://files.example/1.jpg", "https://files.example/2.mp4"],
      gifUrl: "https://files.example/g.gif",
    })).toBe("Look\nhttps://files.example/a.mp3\nhttps://files.example/1.jpg\nhttps://files.example/2.mp4\nhttps://files.example/g.gif");
  });

  it("starts with the attachment when there are no words", () => {
    expect(noteContent("", { mediaUrls: ["https://files.example/1.jpg"] })).toBe("https://files.example/1.jpg");
    expect(noteContent("   ", { gifUrl: "https://files.example/g.gif" })).toBe("   https://files.example/g.gif");
  });

  it("is empty when there is nothing to post", () => {
    expect(noteContent("", {}).trim()).toBe("");
  });
});

describe("pollTags", () => {
  it("numbers the answers that were filled in, trimmed", () => {
    expect(pollTags([" Tea ", "", "Coffee"], "", 1000)).toEqual([
      ["option", "0", "Tea"],
      ["option", "1", "Coffee"],
    ]);
  });

  it("ends the poll that long after it is posted", () => {
    expect(pollTags(["A", "B"], "1d", 1000)).toEqual([
      ["option", "0", "A"],
      ["option", "1", "B"],
      ["expiration", "87400"],
    ]);
    expect(pollTags(["A", "B"], "1h", 0).at(-1)).toEqual(["expiration", "3600"]);
    expect(pollTags(["A", "B"], "7d", 0).at(-1)).toEqual(["expiration", "604800"]);
  });

  it("an unknown length sets no end", () => {
    expect(pollTags(["A", "B"], "forever", 1000)).toHaveLength(2);
  });
});
