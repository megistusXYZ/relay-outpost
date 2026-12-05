/**
 * The story your own sources agree on (owner, 2026-12-05): when two or more
 * of them run the same story today, that story leads Discover's edition,
 * ahead of a newer story only one of them has. The same headline matching
 * News uses for trending (shared/news-corroboration.ts), but asked only of
 * the sources you chose: no outside outlet can put a story on your page.
 */
import { clusterNews } from "@shared/news-corroboration";
import type { MergeableItem, MergedItem } from "./rss-merge";

/** How many of your sources must run a story before it leads. */
export const AGREED_MIN_SOURCES = 2;
/** An agreement older than this is yesterday's news, not today's lead. */
const FRESH_MS = 24 * 60 * 60 * 1000;

export interface AgreedLead<T extends MergeableItem> {
  /** The version to show: one you have not read, with a picture if any has it. */
  lead: MergedItem<T>;
  /** Every source's version of the story, one per source, newest first. */
  agreed: MergedItem<T>[];
}

function timeOf(item: MergeableItem): number {
  const t = item.pubDate ? new Date(item.pubDate).getTime() : NaN;
  return Number.isNaN(t) ? 0 : t;
}

export function pickAgreedLead<T extends MergeableItem & { title?: string }>(
  pool: MergedItem<T>[],
  isRead: (item: T) => boolean,
  now: number = Date.now(),
): AgreedLead<T> | null {
  const clusters = clusterNews(
    pool
      .map((m, i) => ({ source: m.source.url, title: m.item.title ?? "", link: String(i), pubDateMs: timeOf(m.item) }))
      .filter((n) => n.pubDateMs > 0),
    { now },
  );
  const stories = clusters
    .filter((c) => c.outletCount >= AGREED_MIN_SOURCES)
    .map((c) => c.items.map((n) => pool[Number(n.link)]))
    .filter((agreed) => now - timeOf(agreed[0].item) <= FRESH_MS && agreed.some((m) => !isRead(m.item)))
    .sort((a, b) => b.length - a.length || timeOf(b[0].item) - timeOf(a[0].item));
  const agreed = stories[0];
  if (!agreed) return null;
  const unread = agreed.filter((m) => !isRead(m.item));
  return { lead: unread.find((m) => !!m.item.thumbnail) ?? unread[0], agreed };
}
