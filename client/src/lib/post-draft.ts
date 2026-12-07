/**
 * What a post will say once it goes out.
 *
 * Publish, Schedule and Preview all build a post from these, so the preview
 * shows the same words and the same attachments the post will carry.
 */

/** A post's words with each attachment's address on its own line after them. */
export function noteContent(text: string, attached: {
  audioUrl?: string | null;
  mediaUrls?: string[];
  gifUrl?: string | null;
}): string {
  let out = text;
  const add = (url: string) => { out = out + (out.trim() ? "\n" : "") + url; };
  if (attached.audioUrl) add(attached.audioUrl);
  for (const url of attached.mediaUrls ?? []) add(url);
  if (attached.gifUrl) add(attached.gifUrl);
  return out;
}

const POLL_SECONDS: Record<string, number> = {
  "1h": 3600,
  "6h": 21600,
  "1d": 86400,
  "3d": 259200,
  "7d": 604800,
};

/** A poll's answers, and when it ends counted from the moment it is posted. */
export function pollTags(options: string[], length: string, postedAt: number): string[][] {
  const tags: string[][] = options.filter(o => o.trim()).map((label, i) => ["option", String(i), label.trim()]);
  const seconds = POLL_SECONDS[length];
  if (seconds) tags.push(["expiration", String(postedAt + seconds)]);
  return tags;
}
