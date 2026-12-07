/**
 * The post the Create studio makes from a photo or a video.
 *
 * Publish and the preview build it from here. Before Publish the file is
 * still on the device: `onDevice` keeps its local address out of the words
 * (it is not a web address a reader could open) while the imeta tag still
 * says what the file is, so the preview draws the same picture or player.
 */
export function studioPost(o: {
  type: "photo" | "video";
  /** The caption, with mentions already turned into references. */
  text: string;
  url: string;
  mime: string;
  /** A video's cover picture, when one was added. */
  coverUrl?: string;
  /** Client and mention tags, in the order they go out. */
  extraTags: string[][];
  onDevice?: boolean;
}): { kind: 1; content: string; tags: string[][] } {
  const content = o.onDevice ? o.text : (o.text ? `${o.text}\n${o.url}` : o.url);
  if (o.type === "photo") {
    return { kind: 1, content, tags: [...o.extraTags, ["imeta", `url ${o.url}`, `m ${o.mime}`]] };
  }
  const imeta = ["imeta", `url ${o.url}`, `m ${o.mime}`, ...(o.coverUrl ? [`image ${o.coverUrl}`] : [])];
  return {
    kind: 1,
    content,
    tags: [...o.extraTags, ...(o.onDevice ? [] : [["r", o.url]]), imeta, ...(o.coverUrl ? [["image", o.coverUrl]] : [])],
  };
}

/**
 * The post the profile's "Upload video" makes. The video is already hosted by
 * the time it is built, so Publish and the preview use the very same post.
 */
export function uploadedVideoPost(o: {
  caption: string;
  videoUrl: string;
  orientation: "portrait" | "landscape" | null;
  dimensions: { width: number; height: number } | null;
  thumbUrl: string;
  extraTags: string[][];
}): { kind: 1; content: string; tags: string[][] } {
  const caption = o.caption.trim();
  const shape = o.orientation || "landscape";
  const tags: string[][] = [
    ["r", o.videoUrl],
    ["orientation", shape],
  ];
  if (o.dimensions && o.dimensions.width > 0) tags.push(["dim", `${o.dimensions.width}x${o.dimensions.height}`]);
  if (o.thumbUrl) tags.push(["r", o.thumbUrl]);
  tags.push(...o.extraTags);
  return { kind: 1, content: caption ? `${caption}\n\n${o.videoUrl}` : o.videoUrl, tags };
}
