/**
 * "Mute this site" (owner, 2026-12-07).
 *
 * A scam reply changes its words and its sender; the site it points at stays.
 * Muting the site hides everything that links it, from anyone the reader does
 * not follow. The site is kept as a muted word in the reader's own mute list,
 * so it follows them to their other devices and apps.
 *
 * The mute takes hold at once and can be undone for a few seconds. Only after
 * that is it saved, so an undone mute is never written to the list.
 */
import { linksIn } from "./reply-standing";
import { siteNameOf, isSiteEntry } from "./site-name";
import { addMutedKeyword, holdMutedKeyword, releaseMutedKeyword } from "./spam-filter";

export { isSiteEntry };
export const UNDO_MS = 5000;

/** The one site this text links, by the name to mute; null when it links none, or more than one. */
export function siteToMute(content: string): string | null {
  const names = new Set(linksIn(content).map((u) => siteNameOf(u.hostname)));
  if (names.size !== 1) return null;
  const [name] = names;
  return isSiteEntry(name) ? name : null;
}

export function muteSiteWithUndo(site: string): { undo(): void } {
  const name = site.toLowerCase().trim();
  holdMutedKeyword(name);
  const timer = setTimeout(() => {
    addMutedKeyword(name);
    releaseMutedKeyword(name);
  }, UNDO_MS);
  return {
    undo() {
      clearTimeout(timer);
      releaseMutedKeyword(name);
    },
  };
}
