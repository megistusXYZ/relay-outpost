/**
 * What counts as a hashtag in text someone wrote. One rule, used to link
 * hashtags when reading (lib/post-text.ts), to tag them when posting
 * (extractHashtags) and to colour them while typing. Pure.
 *
 * "#" then letters, digits, marks or underscores, in any script, not glued to
 * a word, another "#" or a path before it. What follows is not checked, so
 * "#nostr," is the hashtag "nostr". A bare number ("#1", "issue #42") is a
 * number, not a topic.
 */
const HASHTAG_SOURCE = "(?<=^|[^\\p{L}\\p{N}_#\\/])#([\\p{L}\\p{N}\\p{M}_]+)";
const ONLY_DIGITS = /^[\p{N}_]+$/u;

/** A fresh pattern each time: a shared global one would carry its position between callers. */
export function hashtagPattern(): RegExp {
  return new RegExp(HASHTAG_SOURCE, "gu");
}

export function isHashtagName(name: string): boolean {
  return !ONLY_DIGITS.test(name);
}

/** Each hashtag as written, with where its "#" sits. Web addresses should be taken out first. */
export function hashtagsIn(text: string): { name: string; index: number }[] {
  const out: { name: string; index: number }[] = [];
  for (const m of text.matchAll(hashtagPattern())) {
    if (isHashtagName(m[1])) out.push({ name: m[1], index: m.index ?? 0 });
  }
  return out;
}
