/**
 * Small pure helpers behind Discover's daily edition (/discover).
 *
 * Nothing here is imported from pages/ — App.tsx code-splits every page, and a
 * value import from pages/RSSFeed.tsx would merge that chunk into the landing
 * page's bundle.
 */
import type { SavedFeed } from "@/lib/rss-feeds";
import { laneFeeds, loadLibraryFeeds } from "@/lib/news-library";

/**
 * A one-line teaser for a kind-1 post in Discover's edition. Strips the
 * tokens that render as noise on a headline-sized preview: http(s) links AND Nostr
 * references — `nostr:npub1…`, and the bare bech32 entities (npub/nprofile/
 * nevent/note/naddr) that are ubiquitous in post bodies and would otherwise
 * show as a wall of base32 on the app's front door.
 */
const NOSTR_TOKEN = /(?:nostr:)?(?:npub1|nprofile1|nevent1|note1|naddr1|nrelay1)[0-9a-z]+/gi;
export function feedSnippet(content: string, max = 140): string {
  return content
    .replace(/https?:\/\/\S+/g, "")
    .replace(NOSTR_TOKEN, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// ── News (pure set-builder; the fetching is react-query in the page) ─────────
/**
 * The feed set Discover's edition reads: the news sources in your News library,
 * in your order, never a podcast (the lead is a headline, not an
 * episode). It follows the library, not the starter: a library carried over
 * from the old starter hides the new one (lib/news-library.ts). Bounded to 8
 * on purpose: /api/rss shares a 120 req/min/IP budget with the News page.
 */
export function discoverNewsFeeds(library: SavedFeed[] = loadLibraryFeeds()): SavedFeed[] {
  return laneFeeds(library, "news").slice(0, 8);
}
