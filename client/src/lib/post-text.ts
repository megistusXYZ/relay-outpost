/**
 * How post text is read into parts, for every surface that shows it.
 *
 * One difference from the library's own reading: a hashtag is whatever the
 * author wrote as one. The library links "#word" only when the post also
 * carries a matching "t" tag, and many posts do not (some apps never write
 * the tag, some write it for only part of the text), so their hashtags showed
 * as plain words. The tag, when there is one, still rides along on the part.
 */
import { textNoteTransformers, hashtags as libraryHashtags } from "applesauce-content/text";
import { findAndReplace } from "applesauce-content/nast";
import { hashtagPattern, isHashtagName } from "./hashtag-text";

type Transformer = (typeof textNoteTransformers)[number];

// The rule itself is lib/hashtag-text.ts, shared with posting and typing. Web
// addresses are already their own parts by the time this runs.

const hashtagsAsWritten: Transformer = () => (tree) => {
  const tags = tree.event?.tags ?? [];
  findAndReplace(tree, [
    [
      hashtagPattern(),
      (_: string, name: string) => {
        if (!isHashtagName(name)) return false;
        const lower = name.toLowerCase();
        const tag = tags.find((t) => t[0] === "t" && t[1]?.toLowerCase() === lower) as ["t", ...string[]] | undefined;
        return { type: "hashtag", tag, name, hashtag: lower };
      },
    ],
  ]);
};

/** Pass as `transformers` wherever post, reply or chat text is rendered. */
export const postTextTransformers: Transformer[] = textNoteTransformers.map((t) => (t === libraryHashtags ? hashtagsAsWritten : t));
