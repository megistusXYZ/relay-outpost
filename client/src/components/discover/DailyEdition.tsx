/**
 * The daily edition (owner, 2026-12-04; lib/discover-edition.ts). Discover is
 * one finite page: a lead story, your people, your sources, your communities,
 * then an end. With the wider network on, one more section sits last.
 *
 * Every section has three answers and says which one it got: something to
 * show, nothing new, or "we couldn't ask" (RELAY_REACHABILITY.md). The title
 * calls the day quiet only once every section has answered.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useQueries } from "@tanstack/react-query";
import { use$ } from "applesauce-react/hooks";
import type { Event, Filter } from "nostr-tools";
import { format, formatDistanceToNowStrict } from "date-fns";
import { SlidersHorizontal } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { TILE_TITLE } from "@/components/discover-tile-title";
import { WiderNetworkDoor } from "@/components/wider-network/WiderNetworkDoor";
import { openWiderNetworkSheet } from "@/components/wider-network/open-sheet";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSpamFilter } from "@/hooks/use-spam-filter";
import { useFollowsOfFollows } from "@/hooks/use-follows-of-follows";
import { articleBand } from "@/lib/article-band";
import { useGrapeRankScores } from "@/contexts/GrapeRankScoresContext";
import { useWiderNetwork } from "@/lib/network-mode";
import { FOCUS_RING } from "@/lib/a11y";
import {
  EDITION_SECTIONS, type EditionSection, useHiddenSections, setSectionShown, shownSections,
  thingsLine, readingMinutes, editionTitle, offersWiderNetwork, noteEditionVisit,
} from "@/lib/discover-edition";
import { fetchPeoplePosts } from "@/lib/discover-edition-data";
import { discoverNewsFeeds, feedSnippet } from "@/lib/discover-data";
import { freshCount, loadSeen, stampTiles } from "@/lib/discover-freshness";
import { mergeFeedItems, pickHero, sortMergedItems, capPerSource, type MergedItem } from "@/lib/rss-merge";
import { AGREED_MIN_SOURCES, pickAgreedLead } from "@/lib/edition-lead";
import { loadEdition } from "@/lib/news-edition";
import { loadRssReadLedger, rssItemKey, type RssCachedItemLite } from "@/lib/orbit-stories";
import { loadNewsAlertPrefs } from "@/lib/news-alert-settings";
import { stripHtml } from "@/lib/podcast-index";
import { laneFeeds } from "@/lib/news-library";
import { addFeedToLibrary } from "@/lib/rss-feeds";
import { announceLibraryChanged } from "@/lib/news-library-edit";
import { useLibraryFeeds } from "@/hooks/use-news-library";
import { AddRssFeedDialog } from "@/components/rss/AddRssFeedDialog";
import { EditionSources, EDITION_SHOWS } from "@/components/discover/EditionSources";
import { EditionSync } from "@/components/discover/EditionSync";
import { acceptDiscoverSyncOffer, dismissDiscoverSyncOffer, useDiscoverSync } from "@/lib/discover-sync";
import { getOutpostRelays, getOutpostMeta, type OutpostRelay } from "@/lib/outpost-relays";
import { fetchCommunityPulse } from "@/lib/community-activity";
import { editionEnding } from "@/lib/edition-ending";
import { fetchCommunityUnread, type RelayUnread } from "@/lib/community-unread";
import { communityLine, communityState, rankCommunityRows, type CommunityState } from "@/lib/community-line";
import { normalizeUrl } from "@/lib/pinned-feeds";
import { useGroupChats, useGroupIdentities } from "@/pages/messages/useGroupChats";
import { useConcordActivity, useConcordUnread } from "@/lib/concord/concord-unread";
import { eventStore, fetchProfilesCached, feedBaseRelays } from "@/lib/nostr";
import { getOptimalRelaysForFeed } from "@/lib/outbox";
import { queryAnswered, type Reached } from "@/lib/relay-reach";
import { fetchCircleTrending } from "@/lib/circle-trending-source";
import { rankCircleTrending, type Interaction, type TrendingRow } from "@/lib/circle-trending";
import { fallbackVoices, shouldFallBack } from "@/lib/trending-fallback";
import { useExcludedTiers } from "@/lib/trust-filter";
import { getDisplayName, getAvatarUrl } from "@/lib/nostr-helpers";
import { useDeletedEvents, deletedByAuthor } from "@/lib/deleted-events";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long the communities card waits to learn of unread rooms before settling without the word. */
const UNREAD_BUDGET_MS = 4500;
const ACTION = `text-brand hover:text-brand-strong font-medium ${FOCUS_RING}`;
const ROW = "flex gap-3 py-3 first:pt-0 last:pb-0 min-h-[44px] text-left w-full";

/** What a section tells the page about itself, for the title and the count. */
interface Report {
  /** Things worth a reader's time in this section today. */
  count: number;
  settled: boolean;
  unreachable: boolean;
}
const WAITING: Report = { count: 0, settled: false, unreachable: false };

type FrontItem = RssCachedItemLite & { thumbnail?: string };

// ── Small shared pieces ──────────────────────────────────────────────────────

function Section({ id, title, fresh, href, hrefLabel, children }: {
  id: EditionSection; title: string; fresh?: number; href?: string; hrefLabel?: string; children: ReactNode;
}) {
  return (
    <Card className="glass-card rounded-[20px] p-4 sm:p-5" data-testid={`edition-${id}`}>
      <div className="flex items-center justify-between gap-3 -mt-2.5 mb-0.5">
        <h2 className="flex items-baseline gap-2 min-w-0">
          <span className={TILE_TITLE}>{title}</span>
          {!!fresh && fresh > 0 && (
            <span className="fresh-chip text-brand text-[13px] font-medium tabular-nums" data-testid={`edition-${id}-new`}>{fresh} new</span>
          )}
        </h2>
        {href && hrefLabel && (
          <Link href={href} className={`${ACTION} text-[13px] inline-flex items-center min-h-[44px] shrink-0`} data-testid={`edition-${id}-open`}>{hrefLabel}</Link>
        )}
      </div>
      {children}
    </Card>
  );
}

function Waiting({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3 animate-pulse" aria-hidden="true" data-testid="edition-waiting">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <div className="h-4 w-4/5 rounded bg-muted/50" />
          <div className="h-3 w-2/5 rounded bg-muted/40" />
        </div>
      ))}
    </div>
  );
}

/** A plain statement, with one optional next step. */
function Note({ head, children, action, testId }: { head: string; children?: ReactNode; action?: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId}>
      <p className="text-[15px] font-semibold text-foreground">{head}</p>
      {children && <p className="text-sm text-muted-foreground mt-0.5">{children}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

function Unreached({ what, onRetry, testId }: { what: string; onRetry: () => void; testId: string }) {
  return (
    <Note
      head={`We couldn't reach ${what}.`}
      testId={testId}
      action={<Button variant="outline" size="sm" className="h-11 sm:h-9 mt-1" onClick={onRetry} data-testid={`${testId}-retry`}>Try again</Button>}
    >
      That is a connection problem, not an empty day.
    </Note>
  );
}

const ago = (ms: number) => formatDistanceToNowStrict(new Date(ms), { addSuffix: true });

// ── News: the lead and "From your sources" ───────────────────────────────────

function useEditionNews() {
  const library = useLibraryFeeds();
  const feeds = useMemo(() => discoverNewsFeeds(library), [library]);
  // The News page's own keys and brief answers (shared/rss-brief.ts), so the
  // two pages share one cache. Throws on an HTTP error: caching an error body
  // as a success would leave News silently empty for the whole stale time.
  const queries = useQueries({
    queries: feeds.map((f) => ({
      queryKey: ["/api/rss", f.url],
      queryFn: async () => {
        const res = await fetch(`/api/rss?url=${encodeURIComponent(f.url)}&brief=1`);
        if (!res.ok) throw new Error(`rss ${res.status}`);
        return res.json();
      },
      staleTime: 10 * 60_000,
      gcTime: 30 * 60_000,
      retry: 1,
    })),
  });
  const updKey = queries.map((q) => `${q.status}:${q.dataUpdatedAt}`).join(",");
  const settled = queries.every((q) => !q.isPending);
  const noFeeds = feeds.length === 0;

  return useMemo(() => {
    const answered = queries
      .map((q, i) => ({ q, f: feeds[i] }))
      .filter(({ q }) => q.isSuccess && Array.isArray((q.data as { items?: unknown[] })?.items));
    const live = answered.length > 0;
    const merged = mergeFeedItems<FrontItem>(answered.map(({ q, f }) => {
      const data = q.data as { title?: string; image?: string; link?: string; items: FrontItem[] };
      return { source: { url: f.url, name: f.name || data.title, feedImage: f.feedImage || data.image, siteUrl: f.siteUrl || data.link }, items: data.items };
    }));
    const ledger = loadRssReadLedger();
    const isRead = (item: FrontItem) => ledger.has(rssItemKey(item));
    // The reader's News mutes apply here as they do on News.
    const prefs = loadNewsAlertPrefs();
    const mutedSources = new Set(prefs.mutedSources);
    const mutedWords = prefs.mutedKeywords.map((k) => k.toLowerCase()).filter(Boolean);
    const allowed = (m: MergedItem<FrontItem>) => {
      if (m.source.url && mutedSources.has(m.source.url)) return false;
      const hay = `${m.item.title ?? ""} ${m.item.description ?? ""}`.toLowerCase();
      return !mutedWords.some((k) => hay.includes(k));
    };
    // The remembered front page only ever shows content: it proves nothing about now.
    const pool = (live ? merged : (loadEdition() as MergedItem<FrontItem>[])).filter(allowed);
    // The story two or more of your sources are running leads; else the newest.
    const story = pickAgreedLead(pool, isRead);
    const lead = story?.lead ?? pickHero(pool, isRead);
    const agreedBy = story ? story.agreed.map((m) => m.source.name || hostOf(m.source.url)) : [];
    // Every source's version of the lead story is the lead: none repeats below it.
    const told = new Set<MergedItem<FrontItem>>(story ? story.agreed : lead ? [lead] : []);
    const rest = capPerSource(
      sortMergedItems(pool.filter((m) => !told.has(m)), "unread-first", isRead),
      (m) => m.source.url,
      1,
    ).slice(0, 3);
    return {
      lead, agreedBy, rest, isRead, live, settled, noFeeds,
      allFailed: settled && !live && !noFeeds,
      hasBaseline: ledger.size > 0,
      retry: () => queries.forEach((q) => q.refetch()),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updKey, feeds, settled, noFeeds]);
}
type EditionNews = ReturnType<typeof useEditionNews>;

/**
 * Where one story or episode opens: News, with that item in the reader. An
 * episode names its show too, because News only loads shows on request.
 */
function storyHref(item: FrontItem, showUrl?: string): string {
  const key = rssItemKey(item);
  const show = showUrl ? `feed=${encodeURIComponent(showUrl)}` : "";
  if (!key) return show ? `/news?${show}` : "/news";
  return `/news?${show ? `${show}&` : ""}item=${encodeURIComponent(key)}`;
}

/** The newest episode from the shows the reader keeps in News. */
function useNewestEpisode() {
  const library = useLibraryFeeds();
  const shows = useMemo(() => laneFeeds(library, "listen").slice(0, EDITION_SHOWS), [library]);
  const queries = useQueries({
    queries: shows.map((f) => ({
      queryKey: ["/api/rss", f.url],
      queryFn: async () => {
        const res = await fetch(`/api/rss?url=${encodeURIComponent(f.url)}&brief=1`);
        if (!res.ok) throw new Error(`rss ${res.status}`);
        return res.json();
      },
      staleTime: 10 * 60_000,
      retry: 1,
    })),
  });
  const updKey = queries.map((q) => `${q.status}:${q.dataUpdatedAt}`).join(",");
  return useMemo(() => {
    let best: { title: string; show: string; at: number; href: string } | null = null;
    queries.forEach((q, i) => {
      const data = q.data as { title?: string; items?: FrontItem[] } | undefined;
      const first = q.isSuccess ? data?.items?.[0] : undefined;
      const at = first?.pubDate ? Date.parse(first.pubDate) : NaN;
      if (first?.title && Number.isFinite(at) && (!best || at > best.at)) best = { title: first.title, show: shows[i].name || data?.title || "", at, href: storyHref(first, shows[i].url) };
    });
    return best as { title: string; show: string; at: number; href: string } | null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updKey, shows]);
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

/** "A and B", "A, B and C". */
function listNames(names: string[]): string {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function Lead({ news }: { news: EditionNews }) {
  const [, setLocation] = useLocation();
  const { lead, agreedBy, settled, noFeeds, allFailed } = news;
  const item = lead?.item;
  const img = item?.thumbnail || lead?.source.feedImage;
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [img]);
  // The picture's place is held from the first render so the page below it does not move.
  const picture = !!(item && img && !broken);
  const holdPicture = picture || (!settled && !noFeeds);
  const dek = item?.description ? stripHtml(item.description).slice(0, 200) : "";
  const when = item?.pubDate ? Date.parse(item.pubDate) : NaN;
  if (!item && (settled || noFeeds)) return null;

  return (
    <Card className="glass-card rounded-[20px] overflow-hidden" data-testid="edition-lead">
      <div
        role="link"
        tabIndex={0}
        onClick={() => setLocation(item ? storyHref(item) : "/news")}
        onKeyDown={(e) => { if (e.key === "Enter") setLocation(item ? storyHref(item) : "/news"); }}
        aria-label={item ? `Read the story: ${item.title}` : "Open News"}
        className={`grid ${holdPicture ? "grid-cols-[minmax(0,1fr)_92px] md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" : "grid-cols-1"} gap-x-3.5 p-4 md:p-0 cursor-pointer ${FOCUS_RING}`}
      >
        {/* The words' place is held at its full size from the first render, like the
            picture's: one line of kicker, three of headline, the action at the foot.
            A lead that grew when its story arrived pushed the whole page down. */}
        <div className="min-w-0 min-h-[160px] md:min-h-0 md:p-6 md:pb-4 flex flex-col">
          {item ? (
            <>
              <p className="text-[13px] text-muted-foreground line-clamp-1" data-testid="edition-lead-kicker">
                {agreedBy.length >= AGREED_MIN_SOURCES
                  ? <>{agreedBy.length} of your sources are running this<span className="hidden md:inline">: {listNames(agreedBy)}</span></>
                  : <>Newest from {lead?.source.name}{Number.isFinite(when) ? ` · ${ago(when)}` : ""}</>}
              </p>
              <h2 className="mt-1 md:mt-2 text-xl md:text-[30px] md:leading-[1.14] font-semibold tracking-tight text-balance line-clamp-3" data-testid="edition-lead-title">{item.title}</h2>
              {dek && <div className="hidden md:block mt-2"><p className="text-[15px] text-muted-foreground line-clamp-2">{dek}</p></div>}
              {allFailed && <p className="mt-2 text-[13px] text-muted-foreground" data-testid="edition-lead-stale">We couldn't refresh. This is the last front page we saw.</p>}
              <p className={`${ACTION} mt-auto pt-2 md:pt-3 inline-flex items-center min-h-[44px] text-sm`}>Read the story</p>
            </>
          ) : <Waiting lines={2} />}
        </div>
        {holdPicture ? (
          <div className="h-[92px] md:h-auto md:min-h-[300px] rounded-xl md:rounded-none overflow-hidden bg-muted/40" data-testid="edition-lead-picture">
            {picture && (
              <img
                src={`/api/rss/image-proxy?url=${encodeURIComponent(img ?? "")}`}
                alt=""
                loading="eager"
                fetchPriority="high"
                className="w-full h-full object-cover"
                onError={() => setBroken(true)}
              />
            )}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function Sources({ news, episode }: { news: EditionNews; episode: ReturnType<typeof useNewestEpisode> }) {
  const { rest, isRead, settled, noFeeds, allFailed, live, hasBaseline, retry } = news;
  const unread = hasBaseline ? rest.filter((m) => !isRead(m.item)).length : 0;
  let body: ReactNode;
  if (noFeeds) {
    body = <Note head="Choose where your news comes from." testId="edition-sources-none" action={<Link href="/news" className={`${ACTION} inline-flex items-center min-h-[44px]`}>Pick sources in News</Link>}>Nothing is picked for you once you hide the starters.</Note>;
  } else if (allFailed && rest.length === 0) {
    body = <Unreached what="your sources" onRetry={retry} testId="edition-sources-unreached" />;
  } else if (!settled && rest.length === 0) {
    body = <Waiting />;
  } else if (rest.length === 0 && !episode) {
    body = <Note head="Nothing else new from your sources today." testId="edition-sources-quiet" />;
  } else {
    body = (
      <div className="divide-y divide-border">
        {rest.map((m) => {
          const at = m.item.pubDate ? Date.parse(m.item.pubDate) : NaN;
          return (
            <Link key={rssItemKey(m.item) || m.item.title} href={storyHref(m.item)} className={`${ROW} flex-col !gap-0.5 ${FOCUS_RING}`} data-testid="edition-source-row">
              <span className={`text-[15px] leading-snug line-clamp-2 ${isRead(m.item) ? "text-muted-foreground" : "font-semibold text-foreground"}`}>{m.item.title}</span>
              <span className="text-[13px] text-muted-foreground">{m.source.name}{Number.isFinite(at) ? ` · ${ago(at)}` : ""}</span>
            </Link>
          );
        })}
        {episode && (
          <Link href={episode.href} className={`${ROW} flex-col !gap-0.5 ${FOCUS_RING}`} data-testid="edition-episode-row">
            <span className="text-[15px] leading-snug font-semibold text-foreground line-clamp-2">{episode.title}</span>
            <span className="text-[13px] text-muted-foreground">Episode · {episode.show} · {ago(episode.at)}</span>
          </Link>
        )}
        {allFailed && !live && <p className="pt-3 text-[13px] text-muted-foreground">We couldn't refresh. These are from the last front page we saw.</p>}
      </div>
    );
  }
  return <Section id="sources" title="From your sources" fresh={unread} href="/news" hrefLabel="Open News">{body}</Section>;
}

// ── From your people ─────────────────────────────────────────────────────────

function usePeople(pubkey: string | null, follows: string[]) {
  const [answer, setAnswer] = useState<Reached<Event[]> | null>(null);
  const followsKey = follows.join(",");
  // Sequence-guarded: a retry or a follow-list arrival can overlap a lookup in flight.
  const seq = useRef(0);
  const load = useCallback(() => {
    const id = ++seq.current;
    setAnswer(null);
    fetchPeoplePosts(followsKey ? followsKey.split(",") : []).then((r) => { if (seq.current === id) setAnswer(r); });
  }, [followsKey]);
  useEffect(() => { if (pubkey) load(); return () => { seq.current++; }; }, [pubkey, load]);
  return { answer, load };
}

function PersonRow({ post, reason }: { post: Event; reason?: string }) {
  const profile = use$(() => eventStore.replaceable(0, post.pubkey), [post.pubkey]);
  const name = getDisplayName(profile, "Someone");
  const avatar = getAvatarUrl(profile);
  return (
    <Link href={`/thread/${post.id}`} className={`${ROW} ${FOCUS_RING}`} data-testid="edition-person-row">
      <Avatar className="w-9 h-9 shrink-0">
        {avatar && <AvatarImage src={avatar} alt="" />}
        <AvatarFallback className="text-[13px] font-semibold">{name.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <span className="min-w-0 flex-1">
        <span className="block text-sm"><span className="font-semibold text-foreground">{name}</span><span className="text-muted-foreground"> · {ago(post.created_at * 1000)}</span></span>
        <span className="block text-[15px] text-foreground line-clamp-2">{feedSnippet(post.content, 220) || "Shared media"}</span>
        {reason && <span className="block text-[13px] text-muted-foreground mt-0.5" data-testid="edition-wider-reason">{reason}</span>}
      </span>
    </Link>
  );
}

function People({ posts, status, fresh, onRetry }: { posts: Event[]; status: "loading" | "none" | "unreached" | "quiet" | "ready"; fresh: number; onRetry: () => void }) {
  let body: ReactNode;
  if (status === "loading") body = <Waiting />;
  else if (status === "none") body = <Note head="You don't follow anyone yet." testId="edition-people-none" action={<Link href="/search?tab=people" className={`${ACTION} inline-flex items-center min-h-[44px]`}>Find people</Link>}>Follow a few people and their posts start your edition each morning.</Note>;
  else if (status === "unreached") body = <Unreached what="your people's posts" onRetry={onRetry} testId="edition-people-unreached" />;
  else if (status === "quiet") body = <Note head="Nothing new from your people today." testId="edition-people-quiet">We asked. They have not posted in the last day.</Note>;
  else body = <div className="divide-y divide-border">{posts.map((p) => <PersonRow key={p.id} post={p} />)}</div>;
  return <Section id="people" title="From your people" fresh={fresh} href="/" hrefLabel="Open Home">{body}</Section>;
}

// ── Your communities ─────────────────────────────────────────────────────────

interface CommunityRow { key: string; name: string; icon?: string; href: string; state: CommunityState; at?: number }

function useCommunityRows(pubkey: string | null) {
  const [joined, setJoined] = useState<OutpostRelay[]>(() => getOutpostRelays());
  useEffect(() => {
    const sync = () => setJoined(getOutpostRelays());
    window.addEventListener("outpost-relays-changed", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("outpost-relays-changed", sync); window.removeEventListener("storage", sync); };
  }, []);
  const urlsKey = joined.map((r) => r.url).join(",");
  // null = still asking. A community missing from the answer was not reached
  // (lib/community-activity.ts leaves it out rather than calling it silent).
  const [activity, setActivity] = useState<Map<string, number | null> | null>(null);
  // Unread chat in your rooms there (lib/community-unread.ts). Asked beside the
  // pulse and given a short budget, so the rows settle once and a slow room
  // list costs the unread word, never the card.
  const [roomUnread, setRoomUnread] = useState<Map<string, RelayUnread>>(new Map());
  const seq = useRef(0);
  const load = useCallback(() => {
    const id = ++seq.current;
    setActivity(null);
    const urls = urlsKey ? urlsKey.split(",") : [];
    if (urls.length === 0) { setActivity(new Map()); setRoomUnread(new Map()); return; }
    const none = new Map<string, RelayUnread>();
    const unread = pubkey
      ? Promise.race([fetchCommunityUnread(pubkey, urls), new Promise<Map<string, RelayUnread>>((res) => setTimeout(() => res(none), UNREAD_BUDGET_MS))]).catch(() => none)
      : Promise.resolve(none);
    Promise.all([fetchCommunityPulse(urls).catch(() => new Map<string, number | null>()), unread])
      .then(([m, u]) => { if (seq.current === id) { setRoomUnread(u); setActivity(m); } });
  }, [urlsKey, pubkey]);
  useEffect(() => { load(); return () => { seq.current++; }; }, [load]);

  const { groups } = useGroupChats(pubkey);
  const identities = useGroupIdentities(groups, pubkey);
  const unreadGroups = useConcordUnread();
  const groupActivity = useConcordActivity();

  const rows = useMemo<CommunityRow[]>(() => {
    const now = Date.now();
    const out: CommunityRow[] = [];
    for (const g of groups) {
      const at = groupActivity.get(g.community_id) ?? 0;
      out.push({
        key: `g:${g.community_id}`,
        name: identities.get(g.community_id)?.name || "Group chat",
        href: `/outposts/c/${g.community_id}`,
        state: communityState({ unread: unreadGroups.has(g.community_id), pulse: at || undefined, now, group: true }),
        at: at || undefined,
      });
    }
    for (const r of joined) {
      const meta = getOutpostMeta(r.url);
      const pulse = activity?.get(normalizeUrl(r.url));
      const unread = roomUnread.get(normalizeUrl(r.url));
      // An unread room is a time too: the row carries the newer of the two.
      const at = unread?.unread && unread.at ? Math.max(unread.at, pulse ?? 0) : pulse;
      let name = meta.name || r.label;
      if (!name) { try { name = new URL(r.url.replace(/^ws/, "http")).hostname; } catch { name = r.url; } }
      out.push({
        key: `o:${r.url}`,
        name,
        icon: meta.icon,
        href: `/outposts/${encodeURIComponent(r.url)}`,
        state: communityState({ unread: !!unread?.unread, pulse: at, now }),
        at: at ?? undefined,
      });
    }
    return rankCommunityRows(out);
  }, [groups, identities, unreadGroups, groupActivity, joined, activity, roomUnread]);

  return { rows, settled: activity !== null, retry: load, total: groups.length + joined.length };
}

function Communities({ rows, settled, total, onRetry }: { rows: CommunityRow[]; settled: boolean; total: number; onRetry: () => void }) {
  const shown = rows.slice(0, 4);
  const allUnreached = settled && total > 0 && rows.every((r) => r.state === "unreached");
  let body: ReactNode;
  if (total === 0) body = <Note head="You haven't joined a community yet." testId="edition-communities-none" action={<Link href="/outposts" className={`${ACTION} inline-flex items-center min-h-[44px]`}>See communities</Link>}>Communities are where your people gather. Join with an invite, or start your own.</Note>;
  else if (!settled) body = <Waiting />;
  else if (allUnreached) body = <Unreached what="your communities" onRetry={onRetry} testId="edition-communities-unreached" />;
  else body = (
    <div className="divide-y divide-border">
      {shown.map((r) => (
        <Link key={r.key} href={r.href} className={`${ROW} items-center ${FOCUS_RING}`} data-testid="edition-community-row">
          <span className="w-9 h-9 rounded-[10px] overflow-hidden bg-muted shrink-0 flex items-center justify-center">
            {r.icon ? <img src={r.icon} alt="" className="w-full h-full object-cover" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} /> : <span className="text-[13px] font-semibold text-muted-foreground">{r.name.slice(0, 1).toUpperCase()}</span>}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-foreground truncate">{r.name}</span>
            <span className="block text-[13px] text-muted-foreground" data-testid="edition-community-state">
              {r.state === "new" ? <span className="text-brand font-medium">{communityLine({ state: r.state, at: r.at, now: Date.now() })}</span> : communityLine({ state: r.state, at: r.at, now: Date.now() })}
            </span>
          </span>
        </Link>
      ))}
      {rows.length > shown.length && <Link href="/messages" className={`${ACTION} inline-flex items-center min-h-[44px] pt-1 text-[13px]`} data-testid="edition-communities-more">{rows.length - shown.length} more in Chats</Link>}
    </div>
  );
  return <Section id="communities" title="Your communities" href={total > 0 ? "/messages" : undefined} hrefLabel="Open Chats">{body}</Section>;
}

// ── From the wider network ───────────────────────────────────────────────────

const WIDER_SHOWN = 3;

/** How long the wider section waits for follow lists before it calls the day quiet. */
const VOUCH_GRACE_MS = 8000;

function useWider(enabled: boolean, pubkey: string | null, follows: string[]) {
  const [got, setGot] = useState<{ reached: boolean; posts: Event[]; interactions: Interaction[] } | null>(null);
  const followsKey = follows.join(",");
  const seq = useRef(0);
  const load = useCallback(() => {
    const id = ++seq.current;
    setGot(null);
    const mine = followsKey ? followsKey.split(",") : [];
    if (mine.length === 0) { setGot({ reached: true, posts: [], interactions: [] }); return; }
    const relays = Array.from(new Set([...feedBaseRelays(), ...getOptimalRelaysForFeed(mine.slice(0, 300), 6)]));
    fetchCircleTrending({
      follows: mine,
      since: Math.floor((Date.now() - DAY_MS) / 1000),
      relays,
      query: (r: string[], f: Record<string, unknown>) => queryAnswered(r, f as Filter, 12_000),
      maxPages: 2,
    }).then((res) => {
      if (seq.current !== id) return;
      for (const e of res.posts) eventStore.add(e);
      fetchProfilesCached(res.posts.map((e) => e.pubkey));
      setGot({ reached: res.reached, posts: res.posts, interactions: res.interactions });
    }).catch(() => { if (seq.current === id) setGot({ reached: false, posts: [], interactions: [] }); });
  }, [followsKey]);
  useEffect(() => { if (enabled && pubkey) load(); return () => { seq.current++; }; }, [enabled, pubkey, load]);

  const { filter: spamFilter } = useSpamFilter();
  const noFollows = useMemo<string[]>(() => [], []);
  const { fofSet, fofCounts } = useFollowsOfFollows(enabled ? follows : noFollows);
  const { scores, flaggedPubkeys, wotEnabled, wotReady, getAuthorTier, requestScoresBulk } = useGrapeRankScores();
  const { excludedTiers } = useExcludedTiers();
  // Who follows whom arrives a list at a time, after the posts. Until it has
  // had a fair chance, a post we can't place yet is "not known", not "nothing".
  const [graceOver, setGraceOver] = useState(false);
  useEffect(() => {
    setGraceOver(false);
    if (!got?.reached) return;
    const t = window.setTimeout(() => setGraceOver(true), VOUCH_GRACE_MS);
    return () => window.clearTimeout(t);
  }, [got]);
  const { rows, undecided } = useMemo<{ rows: TrendingRow<Event>[]; undecided: boolean }>(() => {
    if (!got?.reached) return { rows: [], undecided: false };
    const followSet = new Set(follows);
    // The same circle as Home's Trending (lib/article-band.ts), less the people
    // you follow: their posts are "From your people" above. What is left is a
    // post by someone your network vouches for that two of your people reacted to.
    const vouched = (pk: string) => articleBand(pk, {
      me: pubkey,
      isFollowed: (p) => followSet.has(p),
      followedByFollows: (p) => fofSet.has(p),
      trustScore: (p) => scores?.get(p),
      flagged: (p) => !!flaggedPubkeys?.has(p),
      widerNetworkOn: true,
    }) === "circle";
    // Mutes, reports and muted words apply as everywhere.
    const candidates = spamFilter(got.posts, { follows: followSet, followsOfFollows: fofSet, reachDepth: "off" });
    // A reaction counts when it comes from someone you follow; the author must be vouched for.
    const signals = { me: pubkey, isFollowed: (p: string) => followSet.has(p), inCircle: (p: string) => followSet.has(p) || vouched(p) };
    const now = Math.floor(Date.now() / 1000);
    const shown = rankCircleTrending(candidates.filter((e) => vouched(e.pubkey)), got.interactions, signals, now).slice(0, WIDER_SHOWN);
    // Posts two of your people reacted to whose author nobody has vouched for yet.
    const strangers = candidates.filter((e) => e.pubkey !== pubkey && !followSet.has(e.pubkey) && !vouched(e.pubkey) && !flaggedPubkeys?.has(e.pubkey));
    const waiting = rankCircleTrending(strangers, got.interactions, { ...signals, inCircle: (p: string) => followSet.has(p) || strangers.some((e) => e.pubkey === p) }, now).length > 0;
    return { rows: shown, undecided: waiting };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [got, followsKey, pubkey, spamFilter, fofSet, scores, flaggedPubkeys]);
  const settled = got !== null && (!got.reached || rows.length > 0 || !undecided || graceOver);

  // A small circle seldom has two people reacting to one post. When yours has
  // nothing, the same question goes one step out (lib/trending-fallback.ts).
  const hiddenByChoice = useCallback(
    (p: string) => wotEnabled && wotReady && !!scores?.has(p) && excludedTiers.has(getAuthorTier(p)),
    [wotEnabled, wotReady, scores, excludedTiers, getAuthorTier],
  );
  const voices = useMemo(() => fallbackVoices({
    fofCounts,
    me: pubkey,
    isFollowed: (p) => follows.includes(p),
    isFlagged: (p) => !!flaggedPubkeys?.has(p),
    isExcluded: hiddenByChoice,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [fofCounts, pubkey, followsKey, flaggedPubkeys, hiddenByChoice]);
  const voicesRef = useRef(voices);
  voicesRef.current = voices;
  const wantFallback = enabled && shouldFallBack({ widerNetworkOn: true, circleReached: got?.reached ?? false, circleLoading: !settled, circleRows: rows.length, voices: voices.length });
  const [fallback, setFallback] = useState<{ state: "loading" | "done" | "unreached"; posts: Event[]; interactions: Interaction[] } | null>(null);
  // One ask per circle answer. A newer circle answer makes an older ask stale.
  const fallbackSeq = useRef(0);
  const fallbackAskedFor = useRef<unknown>(null);
  useEffect(() => { fallbackSeq.current++; fallbackAskedFor.current = null; setFallback(null); }, [got]);
  useEffect(() => {
    if (!wantFallback || fallbackAskedFor.current === got) return;
    fallbackAskedFor.current = got;
    const id = ++fallbackSeq.current;
    const stale = () => fallbackSeq.current !== id;
    const asked = voicesRef.current;
    setFallback({ state: "loading", posts: [], interactions: [] });
    const relays = Array.from(new Set([...feedBaseRelays(), ...getOptimalRelaysForFeed(asked.slice(0, 300), 6)]));
    fetchCircleTrending({
      follows: asked,
      since: Math.floor((Date.now() - DAY_MS) / 1000),
      relays,
      query: (r: string[], f: Record<string, unknown>) => queryAnswered(r, f as Filter, 12_000),
      maxPages: 1,
    }).then((res) => {
      if (stale()) return;
      for (const e of res.posts) eventStore.add(e);
      const writers = Array.from(new Set(res.posts.map((e) => e.pubkey)));
      fetchProfilesCached(writers);
      if (writers.length > 0) requestScoresBulk(writers);
      setFallback({ state: res.reached ? "done" : "unreached", posts: res.posts, interactions: res.interactions });
    }).catch(() => { if (!stale()) setFallback({ state: "unreached", posts: [], interactions: [] }); });
  }, [wantFallback, got, requestScoresBulk]);
  const fallbackRows = useMemo<TrendingRow<Event>[]>(() => {
    if (!wantFallback || fallback?.state !== "done") return [];
    const followSet = new Set(follows);
    const voiceSet = new Set(voices);
    const vouched = (pk: string) => articleBand(pk, {
      me: pubkey,
      isFollowed: (p) => followSet.has(p),
      followedByFollows: (p) => fofSet.has(p),
      trustScore: (p) => scores?.get(p),
      flagged: (p) => !!flaggedPubkeys?.has(p),
      widerNetworkOn: true,
    }) === "circle";
    // The trust choice applies here as on Home: "no score" hides only once trust is ready.
    const hidden = (pk: string) => wotEnabled && wotReady && excludedTiers.size > 0
      && excludedTiers.has(flaggedPubkeys?.has(pk) ? "flagged" : getAuthorTier(pk));
    const candidates = spamFilter(fallback.posts, { follows: followSet, followsOfFollows: fofSet, reachDepth: "off" })
      .filter((e) => vouched(e.pubkey) && !hidden(e.pubkey));
    return rankCircleTrending(candidates, fallback.interactions, {
      me: pubkey,
      isFollowed: (p) => followSet.has(p),
      inCircle: (p) => voiceSet.has(p) || vouched(p),
      circleWords: "people your network trusts",
    }, Math.floor(Date.now() / 1000)).slice(0, WIDER_SHOWN);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantFallback, fallback, followsKey, voices, pubkey, spamFilter, fofSet, scores, flaggedPubkeys, wotEnabled, wotReady, excludedTiers, getAuthorTier]);
  const fallbackWaiting = wantFallback && (fallback === null || fallback.state === "loading");
  const usingFallback = rows.length === 0 && fallbackRows.length > 0;
  return {
    rows: usingFallback ? fallbackRows : rows,
    fromNetwork: usingFallback,
    settled: settled && !fallbackWaiting,
    reached: got?.reached ?? false,
    retry: load,
  };
}

function Wider({ wider }: { wider: ReturnType<typeof useWider> }) {
  let body: ReactNode;
  if (!wider.settled) body = <Waiting />;
  else if (!wider.reached) body = <Unreached what="the wider network" onRetry={wider.retry} testId="edition-wider-unreached" />;
  else if (wider.rows.length === 0) body = <Note head="Nothing stood out today." testId="edition-wider-quiet">This section shows posts that at least two people you follow reacted to.</Note>;
  else body = (
    <>
      <p className="text-[13px] text-muted-foreground mb-2.5" data-testid={wider.fromNetwork ? "edition-wider-fallback" : undefined}>
        {wider.fromNetwork
          ? "Nothing stood out in your circle today. These are popular with people your network trusts."
          : "Three at most, chosen by what your circle is reading."}
      </p>
      <div className="divide-y divide-border md:divide-y-0 md:grid md:grid-cols-3 md:gap-6">
        {wider.rows.map((r) => <PersonRow key={r.post.id} post={r.post} reason={r.reason} />)}
      </div>
    </>
  );
  return <Section id="wider" title="From the wider network" href="/" hrefLabel="Open Home">{body}</Section>;
}

// ── The sheet ────────────────────────────────────────────────────────────────

const SECTION_COPY: Record<EditionSection, [string, string]> = {
  lead: ["Lead story", "The story your sources agree on, or the newest one"],
  people: ["From your people", "Posts by people you follow"],
  sources: ["From your sources", "News and shows you chose"],
  communities: ["Your communities", "What is new where you belong"],
  wider: ["From the wider network", "Three at most, at the end"],
};

function EditionSheet({ open, onOpenChange, pubkey, hidden, widerOn, onAddSource }: {
  open: boolean; onOpenChange: (o: boolean) => void; pubkey: string | null; hidden: ReadonlySet<EditionSection>; widerOn: boolean;
  onAddSource: () => void;
}) {
  const isMobile = useIsMobile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={isMobile ? "rounded-t-2xl max-h-[88dvh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]" : "overflow-y-auto"}
        data-testid="edition-sheet"
      >
        <SheetHeader className="text-left">
          <SheetTitle>What's on your Discover</SheetTitle>
          <SheetDescription>Turn off anything you don't want in your edition. Kept on this device unless you choose otherwise below.</SheetDescription>
        </SheetHeader>
        <div className="mt-3 divide-y divide-border">
          {EDITION_SECTIONS.map((s) => {
            const off = s === "wider" && !widerOn;
            return (
              <label key={s} className="flex items-center gap-3 min-h-[52px] py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] text-foreground">{SECTION_COPY[s][0]}</span>
                  <span className="block text-[13px] text-muted-foreground">{off ? "The wider network is off" : SECTION_COPY[s][1]}</span>
                </span>
                <Switch
                  checked={!off && !hidden.has(s)}
                  disabled={off}
                  onCheckedChange={(on) => setSectionShown(pubkey, s, on)}
                  aria-label={SECTION_COPY[s][0]}
                  data-testid={`edition-switch-${s}`}
                />
              </label>
            );
          })}
        </div>
        <EditionSources onAdd={onAddSource} />
        {pubkey && <EditionSync />}
        <div className="mt-3 space-y-1">
          <p className="text-[13px] font-semibold text-foreground">The wider network</p>
          <p className="text-[13px] text-muted-foreground">{widerOn ? "On. It adds one short section at the end, never the lead." : "Off. Your edition is built only from what you chose."}</p>
          <button type="button" className={`${ACTION} inline-flex items-center min-h-[44px]`} onClick={() => { onOpenChange(false); openWiderNetworkSheet(); }} data-testid="edition-sheet-wider">
            {widerOn ? "Change this" : "See what it adds"}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── The page ─────────────────────────────────────────────────────────────────

const LANES_OPEN: [string, string][] = [
  ["Articles", "/articles"], ["Live", "/live"], ["Audio", "/search?tab=media&type=audio"], ["Events", "/search?tab=events"],
  ["Videos", "/search?tab=media&type=videos"], ["Photos", "/search?tab=media&type=images"], ["Marketplace", "/marketplace"], ["People", "/search?tab=people"],
];
const LANES_YOUR_SPACE: [string, string][] = [["News", "/news"], ["Communities", "/outposts"], ["Invite a friend", "/account?invite=1"]];
const LANES_GUEST: [string, string][] = [["News", "/news"]];

export function DailyEdition() {
  const { pubkey, follows } = useNostrAuth();
  const widerOn = useWiderNetwork(pubkey);
  const sync = useDiscoverSync();
  const hidden = useHiddenSections(pubkey);
  // A visitor who is not signed in reads the news; the rest needs an account.
  const shown = useMemo(() => shownSections(hidden, widerOn).filter((s) => pubkey || s === "lead" || s === "sources"), [hidden, widerOn, pubkey]);
  const has = (s: EditionSection) => shown.includes(s);
  const [sheetOpen, setSheetOpen] = useState(false);
  // "Use it" on a device with its own changes needs an answer: the sheet has the choices.
  useEffect(() => { if (sync.phase === "choose") setSheetOpen(true); }, [sync.phase]);
  // Adding a source is its own full surface (search, preview). An open sheet
  // makes everything outside it untouchable, so the sheet steps aside for it
  // and comes back when it closes, with the new source in the list.
  const [addOpen, setAddOpen] = useState(false);
  const library = useLibraryFeeds();
  const libraryUrls = useMemo(() => new Set(library.map((f) => f.url)), [library]);

  // The offer is decided once per visit, then the visit is counted.
  const [offerWider] = useState(() => offersWiderNetwork(pubkey));
  useEffect(() => { noteEditionVisit(pubkey); }, [pubkey]);

  const news = useEditionNews();
  const episode = useNewestEpisode();

  // Whether "nobody followed" is known: the contact list has arrived, or we
  // waited long enough that showing the first step is kinder than a skeleton.
  const contacts = use$(() => (pubkey ? eventStore.replaceable(3, pubkey) : undefined), [pubkey]);
  const [waitedForFollows, setWaitedForFollows] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaitedForFollows(true), 6000); return () => clearTimeout(t); }, []);
  const followsKnown = follows.length > 0 || !!contacts || waitedForFollows;

  const people = usePeople(has("people") ? pubkey : null, follows);
  const deleted = useDeletedEvents();
  const posts = useMemo(() => (people.answer?.reached ? people.answer.data.filter((p) => !deletedByAuthor(deleted, p.id, p.pubkey)) : []), [people.answer, deleted]);
  useEffect(() => { if (posts.length) fetchProfilesCached(posts.map((p) => p.pubkey)); }, [posts]);
  const peopleStatus = !followsKnown ? "loading" as const
    : follows.length === 0 ? "none" as const
    : !people.answer ? "loading" as const
    : !people.answer.reached ? "unreached" as const
    : posts.length === 0 ? "quiet" as const : "ready" as const;

  // "N new" counts against what the last visit showed; the first visit claims nothing.
  const seenAtMount = useMemo(() => loadSeen().feed, []);
  const peopleFresh = useMemo(() => freshCount(posts.map((p) => ({ id: p.id, timeMs: p.created_at * 1000 })), seenAtMount, Date.now()), [posts, seenAtMount]);
  const postsRef = useRef<Event[]>([]);
  postsRef.current = posts;
  useEffect(() => {
    const stamp = () => { if (postsRef.current.length) stampTiles([{ tile: "feed", ids: postsRef.current.map((p) => p.id) }]); };
    const onHide = () => { if (document.visibilityState === "hidden") stamp(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { document.removeEventListener("visibilitychange", onHide); stamp(); };
  }, []);

  const communities = useCommunityRows(pubkey);
  const wider = useWider(has("wider"), pubkey, follows);

  const reports: Partial<Record<EditionSection, Report>> = {
    lead: { count: news.lead ? 1 : 0, settled: news.settled || !!news.lead, unreachable: news.allFailed && !news.lead },
    sources: { count: news.rest.length + (episode ? 1 : 0), settled: news.settled || news.noFeeds, unreachable: news.allFailed && news.rest.length === 0 },
    people: peopleStatus === "loading" ? WAITING : { count: posts.length, settled: true, unreachable: peopleStatus === "unreached" },
    communities: !communities.settled ? WAITING : {
      count: communities.rows.filter((r) => r.state === "new" || r.state === "active").length,
      settled: true,
      unreachable: communities.total > 0 && communities.rows.every((r) => r.state === "unreached"),
    },
    wider: !wider.settled ? WAITING : { count: wider.rows.length, settled: true, unreachable: !wider.reached },
  };
  const live = shown.map((s) => reports[s] ?? WAITING);
  const things = live.reduce((n, r) => n + r.count, 0);
  const settled = live.every((r) => r.settled);
  const startingOut = !!pubkey && followsKnown && follows.length === 0 && communities.total === 0;
  const title = editionTitle({ settled, things, startingOut, unreachable: live.some((r) => r.unreachable) });
  const ending = editionEnding({ startingOut, settled, someUnreached: live.some((r) => r.unreachable) });

  return (
    <div data-testid="daily-edition" data-settled={settled ? "1" : "0"}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] md:text-[30px] leading-tight font-semibold tracking-tight" data-testid="edition-title">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground" data-testid="edition-dateline">
            {format(new Date(), "EEEE d MMMM")}
            {settled && things > 0 && <> · {thingsLine(things)} · about {readingMinutes(things)} {readingMinutes(things) === 1 ? "minute" : "minutes"}</>}
            {peopleFresh > 0 && <> · <span className="text-brand font-medium">{peopleFresh} new since you last looked</span></>}
          </p>
        </div>
        {pubkey && (
          <Button variant="outline" className="h-11 rounded-full shrink-0 px-0 w-11 md:w-auto md:px-4 gap-2" onClick={() => setSheetOpen(true)} aria-label="What's on your Discover" data-testid="edition-open-sheet">
            <SlidersHorizontal className="w-[18px] h-[18px]" />
            <span className="hidden md:inline">What's on your Discover</span>
          </Button>
        )}
      </div>

      {pubkey && (
        <p className="mt-2 text-sm text-muted-foreground" data-testid="edition-netline">
          {widerOn
            ? "Your people, your communities and your sources come first. The wider network adds one short section at the end."
            : <>Built from your people, your communities and the sources you chose. The wider network is off.{offerWider && <> <button type="button" className={`${ACTION} py-3`} onClick={openWiderNetworkSheet} data-testid="edition-turn-on">Turn it on</button></>}</>}
        </p>
      )}

      {pubkey && sync.offer !== undefined && !sync.on && sync.phase !== "choose" && (
        <div className="mt-2 text-sm text-muted-foreground" data-testid="edition-sync-offer">
          <p>You have a saved setup from another device ({sync.offer} {sync.offer === 1 ? "source" : "sources"}). Use it here?</p>
          <div className="flex items-center gap-x-5">
            <button type="button" className={`${ACTION} inline-flex items-center min-h-[44px]`} disabled={sync.phase === "working"} onClick={() => void acceptDiscoverSyncOffer()} data-testid="edition-sync-offer-use">Use it</button>
            <button type="button" className={`${ACTION} inline-flex items-center min-h-[44px]`} onClick={dismissDiscoverSyncOffer} data-testid="edition-sync-offer-no">Not now</button>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-4 md:gap-5">
        {has("lead") && <Lead news={news} />}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5 items-start">
          {has("people") && <People posts={posts} status={peopleStatus} fresh={peopleFresh} onRetry={people.load} />}
          {has("sources") && <Sources news={news} episode={episode} />}
          {has("communities") && <Communities rows={communities.rows} settled={communities.settled} total={communities.total} onRetry={communities.retry} />}
          {has("wider") && <div className="md:col-span-3"><Wider wider={wider} /></div>}
        </div>
      </div>

      <div className="text-center pt-8 pb-2" data-testid="edition-end">
        <div className="mx-auto mb-6 h-px w-full bg-border" aria-hidden="true" />
        <h2 className="text-base font-semibold tracking-tight">{ending.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{ending.line}</p>
        <p className="mt-7 text-[13px] font-medium text-muted-foreground">More to explore</p>
        <nav className="mt-1 flex flex-wrap justify-center gap-x-1.5 gap-y-1" aria-label="More to explore" data-testid="edition-lanes">
          {(!pubkey ? LANES_GUEST : widerOn ? LANES_OPEN : LANES_YOUR_SPACE).map(([label, href]) => (
            <Link key={href} href={href} className={`inline-flex items-center min-h-[44px] px-3 rounded-full text-sm text-foreground hover:bg-muted ${FOCUS_RING}`}>{label}</Link>
          ))}
        </nav>
      </div>

      {pubkey && !widerOn && <div className="mt-4"><WiderNetworkDoor compact testId="wider-network-door-discover" /></div>}

      <EditionSheet open={sheetOpen} onOpenChange={setSheetOpen} pubkey={pubkey} hidden={hidden} widerOn={widerOn} onAddSource={() => { setSheetOpen(false); setAddOpen(true); }} />
      <AddRssFeedDialog
        trigger={null}
        open={addOpen}
        onOpenChange={(o) => { setAddOpen(o); if (!o) setSheetOpen(true); }}
        onAdd={(feed) => { if (addFeedToLibrary(feed)) announceLibraryChanged(); }}
        existingUrls={libraryUrls}
        autoFocusSearch
      />
    </div>
  );
}
