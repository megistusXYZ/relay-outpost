/**
 * A web address in a one-line summary reads as its site: "cornychat.com", not
 * "https://cornychat.com/theorangesun". For text that is shown but not
 * clickable (a list row that opens the whole thing); the full link stays on
 * the item itself.
 */
const LINK = /https?:\/\/[^\s<>"']+/gi;
const TRAILING = /[.,;:!?)\]]+$/;

export function tidyLinks(text: string): string {
  return text.replace(LINK, (raw) => {
    const tail = TRAILING.exec(raw)?.[0] ?? "";
    const link = tail ? raw.slice(0, -tail.length) : raw;
    const rest = link.replace(/^https?:\/\//i, "");
    if (!rest) return raw;
    try {
      const host = new URL(link).hostname.replace(/^www\./i, "");
      return (host || rest) + tail;
    } catch {
      return rest + tail;
    }
  });
}
