// Show search asks two directories. Podcast Index is the first: open, and the
// only one that knows about value blocks. When it finds nothing, cannot be
// reached, or is not set up here, a second public directory is asked, so a
// search for a real show does not come back empty because one service is down.
//
// Three outcomes stay apart: shows, a real "nothing found" (a directory
// answered with none), and "we never got to ask" (which throws, so the route
// answers 502 and the page can say it could not search).

export interface ShowSearchResult<T> {
  feeds: T[];
  count: number;
  /** Which directory the answer came from. */
  via: "first" | "second";
}

type Ask<T> = () => Promise<T[]>;

export async function searchShows<T>(ask: { first: Ask<T> | null; second: Ask<T> }): Promise<ShowSearchResult<T>> {
  let firstAnswered = false;
  if (ask.first) {
    try {
      const feeds = await ask.first();
      if (feeds.length > 0) return { feeds, count: feeds.length, via: "first" };
      firstAnswered = true;
    } catch {
      // Not reached: the second directory decides.
    }
  }
  try {
    const feeds = await ask.second();
    return { feeds, count: feeds.length, via: "second" };
  } catch (err) {
    if (firstAnswered) return { feeds: [], count: 0, via: "first" };
    throw err;
  }
}

/** Where the second directory is asked. Public search, no key. */
export function secondDirectoryUrl(query: string, max: number): string {
  return `https://itunes.apple.com/search?media=podcast&entity=podcast&limit=${max}&term=${encodeURIComponent(query)}`;
}

function text(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/**
 * The second directory's answer in the shape show search already returns
 * (routes.ts mapPodcastIndexFeed). Only shows with a web feed are kept: a
 * show without one cannot be added. Ids are negative so they can never be
 * mistaken for a Podcast Index id.
 */
export function fromSecondDirectory(answer: unknown) {
  const results = (answer as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((r: Record<string, unknown>) => {
    const url = text(r?.feedUrl);
    if (!/^https?:\/\//i.test(url) || typeof r.collectionId !== "number") return [];
    const released = Date.parse(text(r.releaseDate));
    const genre = text(r.primaryGenreName);
    return [{
      id: -r.collectionId,
      title: text(r.collectionName),
      author: text(r.artistName),
      description: "",
      image: text(r.artworkUrl600) || text(r.artworkUrl100),
      url,
      episodeCount: typeof r.trackCount === "number" ? r.trackCount : 0,
      language: "",
      categories: (genre ? { "0": genre } : {}) as Record<string, string>,
      value: null,
      lastUpdateTime: 0,
      newestItemPubdate: Number.isFinite(released) ? released / 1000 : 0,
      trendScore: 0,
    }];
  });
}
