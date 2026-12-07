/**
 * A music track as it is published: built once, used by Publish and by the
 * "Ready to publish" preview, so what is shown is what is sent.
 */
import { KIND_MUSIC_TRACK } from "./music";

export interface TrackPost {
  kind: typeof KIND_MUSIC_TRACK;
  content: string;
  tags: string[][];
}

export function trackPost(o: {
  title: string;
  /** What was typed in the Artist box; may be blank. */
  artist: string;
  /** The account's own name, used when no artist was typed. */
  fallbackArtist: string;
  genre: string;
  description: string;
  audioUrl: string;
  coverUrl: string;
  /** Length in seconds; 0 when it could not be read. */
  duration: number;
  /** Seconds since 1970; part of the track's address. */
  postedAt: number;
  extraTags: string[][];
}): TrackPost {
  const title = o.title.trim();
  const description = o.description.trim();
  const artist = o.artist.trim() || o.fallbackArtist.trim() || "Unknown Artist";
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  const tags: string[][] = [
    ["d", `${slug}-${o.postedAt}`],
    ["title", title],
    ["subject", title],
    ["artist", artist],
    ["media", o.audioUrl],
    ["url", o.audioUrl],
  ];
  if (o.coverUrl) {
    tags.push(["cover", o.coverUrl]);
    tags.push(["image", o.coverUrl]);
  }
  if (o.genre) tags.push(["t", o.genre.toLowerCase()]);
  if (o.duration > 0) tags.push(["duration", String(o.duration)]);
  tags.push(["t", "music"]);
  tags.push(...o.extraTags);
  if (description) tags.push(["summary", description]);

  return { kind: KIND_MUSIC_TRACK, content: description, tags };
}
