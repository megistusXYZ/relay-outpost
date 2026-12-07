/**
 * The post the Create studio makes from a photo or a video. Publish and the
 * preview build it from the same function; the preview's copy points at the
 * file still on the device, so its address stays out of the words.
 */
import { describe, it, expect } from "vitest";
import { studioPost } from "./studio-post";

const EXTRA = [["client", "Relay Outpost"], ["p", "a".repeat(64)]];

describe("studioPost", () => {
  it("a photo: caption, then the address; the picture described in an imeta tag", () => {
    expect(studioPost({ type: "photo", text: "Harbour at dawn", url: "https://files.example/h.jpg", mime: "image/jpeg", extraTags: EXTRA })).toEqual({
      kind: 1,
      content: "Harbour at dawn\nhttps://files.example/h.jpg",
      tags: [...EXTRA, ["imeta", "url https://files.example/h.jpg", "m image/jpeg"]],
    });
  });

  it("a photo with no caption is just the address", () => {
    expect(studioPost({ type: "photo", text: "", url: "https://files.example/h.jpg", mime: "image/png", extraTags: [] }).content).toBe("https://files.example/h.jpg");
  });

  it("a video with a cover: an r tag, the cover inside imeta and as its own image tag", () => {
    expect(studioPost({ type: "video", text: "The ferry", url: "https://files.example/f.mp4", mime: "video/mp4", coverUrl: "https://files.example/c.jpg", extraTags: EXTRA })).toEqual({
      kind: 1,
      content: "The ferry\nhttps://files.example/f.mp4",
      tags: [...EXTRA, ["r", "https://files.example/f.mp4"], ["imeta", "url https://files.example/f.mp4", "m video/mp4", "image https://files.example/c.jpg"], ["image", "https://files.example/c.jpg"]],
    });
  });

  it("a video with no cover carries no image", () => {
    expect(studioPost({ type: "video", text: "", url: "https://files.example/f.mp4", mime: "video/mp4", extraTags: [] })).toEqual({
      kind: 1,
      content: "https://files.example/f.mp4",
      tags: [["r", "https://files.example/f.mp4"], ["imeta", "url https://files.example/f.mp4", "m video/mp4"]],
    });
  });

  it("for a file still on the device the words stay clean and the tags still describe it", () => {
    expect(studioPost({ type: "photo", text: "Harbour at dawn", url: "blob:http://localhost/1b2c", mime: "image/jpeg", extraTags: [], onDevice: true })).toEqual({
      kind: 1,
      content: "Harbour at dawn",
      tags: [["imeta", "url blob:http://localhost/1b2c", "m image/jpeg"]],
    });
  });
});

describe("uploadedVideoPost", () => {
  it("caption, a blank line, then the address; orientation, size and cover as tags", async () => {
    const { uploadedVideoPost } = await import("./studio-post");
    expect(uploadedVideoPost({ caption: "  The ferry  ", videoUrl: "https://files.example/f.mp4", orientation: "portrait", dimensions: { width: 720, height: 1280 }, thumbUrl: "https://files.example/c.jpg", extraTags: [["client", "Relay Outpost"]] })).toEqual({
      kind: 1,
      content: "The ferry\n\nhttps://files.example/f.mp4",
      tags: [["r", "https://files.example/f.mp4"], ["orientation", "portrait"], ["dim", "720x1280"], ["r", "https://files.example/c.jpg"], ["client", "Relay Outpost"]],
    });
  });
  it("with nothing but the video it is the address, lying flat", async () => {
    const { uploadedVideoPost } = await import("./studio-post");
    expect(uploadedVideoPost({ caption: "", videoUrl: "https://files.example/f.mp4", orientation: null, dimensions: null, thumbUrl: "", extraTags: [] })).toEqual({
      kind: 1,
      content: "https://files.example/f.mp4",
      tags: [["r", "https://files.example/f.mp4"], ["orientation", "landscape"]],
    });
  });
});
