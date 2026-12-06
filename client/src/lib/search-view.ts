/**
 * The views of Search (owner, 2026-12-06): one box, and under it Top plus four
 * groups. Top shows the best few of each group for what was typed; a chip
 * narrows to one group. Open keyword search over posts is gone, and so are
 * the Posts and Vouches tabs: links to them land on Top.
 */
export type SearchView = "top" | "people" | "hashtags" | "live" | "events";
export type SearchGroup = Exclude<SearchView, "top">;

export const SEARCH_VIEWS: { key: SearchView; label: string }[] = [
  { key: "top", label: "Top" },
  { key: "people", label: "People" },
  { key: "hashtags", label: "Hashtags" },
  { key: "live", label: "Live" },
  { key: "events", label: "Events" },
];

const LEGACY_FILTERS: Record<string, SearchView> = { people: "people", users: "people", hashtags: "hashtags", live: "live", events: "events" };

export function parseSearchView(tab: string | null, filters?: string | null): SearchView {
  if (tab && SEARCH_VIEWS.some((v) => v.key === tab)) return tab as SearchView;
  if (!tab && filters) return LEGACY_FILTERS[filters.toLowerCase()] ?? "top";
  return "top";
}

/** null = still looking; "unreached" = could not ask (RELAY_REACHABILITY.md). */
export type GroupCount = number | null | "unreached";

/**
 * What Top says about the search as a whole. "Nothing" is said only when every
 * group has answered with nothing; a group that could not be asked makes it
 * "unreached" instead, because not reached is not nothing.
 */
export function topVerdict(counts: Partial<Record<SearchGroup, GroupCount>>): "waiting" | "results" | "nothing" | "unreached" {
  const values = Object.values(counts);
  if (values.some((n) => typeof n === "number" && n > 0)) return "results";
  if (values.some((n) => n === null)) return "waiting";
  if (values.some((n) => n === "unreached")) return "unreached";
  return "nothing";
}

/** The tags to offer for what was typed: the word itself, then trending tags containing it. */
export function hashtagMatches(query: string, trending: readonly string[], limit: number): string[] {
  const word = query.trim().replace(/^#/, "").toLowerCase();
  if (!word || !/^[\p{L}\p{N}_]+$/u.test(word)) return [];
  const out = [word];
  for (const t of trending) {
    const tag = t.toLowerCase();
    if (tag !== word && tag.includes(word) && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, limit);
}
