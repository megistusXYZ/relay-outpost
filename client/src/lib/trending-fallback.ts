/**
 * When your own circle has nothing trending (owner, 2026-12-06).
 *
 * Trending is ranked from the people you follow (lib/circle-trending.ts). A
 * new account follows a handful of people, and two of them seldom react to
 * the same post, so the page stayed empty. With the wider network on, the
 * same question is then asked one step out: what did the people YOUR PEOPLE
 * follow react to. The list is named for what it is, and it still passes
 * through the reader's trust choice.
 *
 * Never with the wider network off, and never when the circle was not
 * reached: not reached is not nothing (RELAY_REACHABILITY.md).
 */

/** One relay question's worth of people (lib/circle-trending-source.ts asks 250 at a time). */
export const MAX_VOICES = 250;

export function fallbackVoices(opts: {
  /** Person -> how many of the people you follow follow them. */
  fofCounts: ReadonlyMap<string, number>;
  me: string | null | undefined;
  isFollowed: (pubkey: string) => boolean;
  isFlagged: (pubkey: string) => boolean;
  /** Hidden by the reader's trust choice. */
  isExcluded: (pubkey: string) => boolean;
}): string[] {
  const { fofCounts, me, isFollowed, isFlagged, isExcluded } = opts;
  return Array.from(fofCounts.entries())
    .filter(([pk]) => pk !== me && !isFollowed(pk) && !isFlagged(pk) && !isExcluded(pk))
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_VOICES)
    .map(([pk]) => pk);
}

export function shouldFallBack(s: {
  widerNetworkOn: boolean;
  circleReached: boolean;
  circleLoading: boolean;
  circleRows: number;
  voices: number;
}): boolean {
  return s.widerNetworkOn && s.circleReached && !s.circleLoading && s.circleRows === 0 && s.voices > 0;
}
