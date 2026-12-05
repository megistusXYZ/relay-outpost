/**
 * Changing your sources from anywhere: News, or the sheet on Discover. One
 * stored library (lib/rss-feeds.ts, lib/news-library.ts), and one event so
 * every open page shows the change without a reload. Kept on this device.
 */
import { addFeedToLibrary, loadCustomFeeds, loadHiddenDefaults, saveCustomFeeds, saveHiddenDefaults, type SavedFeed } from "./rss-feeds";
import { removeFromLibrary, restoreSource, type NewsLane, type StoredLibrary } from "./news-library";

export const NEWS_LIBRARY_CHANGED = "relay-outpost:news-library-changed";

function announce(): void {
  try { window.dispatchEvent(new Event(NEWS_LIBRARY_CHANGED)); } catch { /* no window */ }
}

const stored = (): StoredLibrary => ({ custom: loadCustomFeeds(), hidden: loadHiddenDefaults() });

/** Tell open pages the library changed (for a caller that saved it itself). */
export function announceLibraryChanged(): void {
  announce();
}

/**
 * Add sources to one lane. A source already in the library is counted, not
 * added again. A list brought into Listen is filed as shows.
 */
export function addSources(sources: readonly { name: string; url: string; siteUrl?: string }[], lane: NewsLane): { added: number; already: number } {
  let added = 0;
  let already = 0;
  for (const s of sources) {
    const feed: SavedFeed = { name: s.name, url: s.url, category: lane === "listen" ? "Podcast" : "News", ...(s.siteUrl ? { siteUrl: s.siteUrl } : {}) };
    if (addFeedToLibrary(feed)) added++; else already++;
  }
  if (added > 0) announce();
  return { added, already };
}

/** Remove one source. Returns the library as it was, for undo. */
export function removeSource(url: string): StoredLibrary {
  const before = stored();
  const next = removeFromLibrary(before, url);
  saveCustomFeeds(next.custom);
  saveHiddenDefaults(next.hidden);
  announce();
  return before;
}

/** Bring back one removed source as it was, leaving later changes alone. */
export function undoRemoveSource(before: StoredLibrary, url: string): void {
  const restored = restoreSource(stored(), before, url);
  saveCustomFeeds(restored.custom);
  saveHiddenDefaults(restored.hidden);
  announce();
}
