import { OttoMark } from "@/components/OttoMark";
import { useState, useEffect, useRef, memo } from "react";
import { useTyping } from "@/lib/typing-focus";
import { useChromeHeldOpen, holdChromeOpen, releaseChrome } from "@/lib/chrome-held-open";
import { useMarkInSheet } from "@/lib/mark-sheet";
import { tabTap } from "@/lib/footer-nav";
import { scrollPageToTop, isPageAtTop } from "@/lib/scroll-root";
import { emitTabRetap } from "@/lib/tab-retap";
import { formatNpub } from "@/lib/nostr-helpers";
import { freshScrollState } from "@/lib/scroll-restore";
import { useLocation, useSearch } from "wouter";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { useNotifications } from "@/contexts/NotificationContext";
import { useChatsBadge } from "@/hooks/use-chats-badge";
import { openCreateStudio } from "@/lib/shell-events";
import { useOutpostCompose } from "@/contexts/OutpostComposeContext";

import { isNavDestinationActive, isWritingRoute } from "@/lib/footer-nav";
import { buildFooterTabs, NAV_ICONS, type NavDestination, type NavDestinationId } from "@/lib/nav-destinations";
import { useOperatedRelays } from "@/lib/operated-relays";
import { useIaCollapsed } from "@/lib/ia-prefs";
import { appHistoryIndex } from "@/lib/app-history";
import { useNeedsYouCount, useRelaysNeedYou } from "@/contexts/NeedsYouContext";
import { useNewsUnread } from "@/hooks/use-news-unread";

import { YouAvatarIcon } from "@/components/YouAvatarIcon";

/**
 * One tab slot. Was four near-identical 15-line blocks; the differences that
 * actually mattered (icon shape, badge) are now data, so a new destination can
 * never arrive with a subtly different active treatment.
 *
 * Two icon conventions coexist: the footer's bespoke glyphs take an `active`
 * prop and animate with it, while the shared NAV_ICONS take a className. Both
 * are honoured rather than forcing a rewrite of the hand-drawn ones.
 */
function FooterTab({ tab, active, onNavigate, pill = false }: {
  tab: NavDestination;
  active: boolean;
  onNavigate: (tab: NavDestination) => (e: React.MouseEvent) => void;
  /** The collapsed IA's pill: the icon with its name, no beam or dot. */
  pill?: boolean;
}) {
  const path = tab.path ?? "/";
  const testId = FOOTER_TESTIDS[tab.id] ?? tab.id;
  const Bespoke = FOOTER_BESPOKE_ICONS[tab.id];
  const Shared = NAV_ICONS[tab.id];
  if (pill) {
    return (
      <a
        href={path}
        onClick={onNavigate(tab)}
        aria-label={`Navigate to ${tab.title}`}
        aria-current={active ? "page" : undefined}
        className={`mobile-nav-pill-item ${active ? "is-active" : ""}`}
        data-testid={`mobile-nav-${testId}`}
      >
        <span className="relative [&_svg]:h-6 [&_svg]:w-6" data-testid={`mobile-nav-icon-${testId}`}>
          {Bespoke ? <Bespoke active={active} /> : <Shared className="w-6 h-6" />}
          {!!tab.count && tab.count > 0 && (
            <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 flex items-center justify-center rounded-full bg-foreground text-background text-xs font-bold px-1" data-testid={`mobile-nav-${testId}-badge`}>
              {tab.count > 9 ? "9+" : tab.count}
            </span>
          )}
        </span>
        <span className="text-[12px] leading-none">{tab.title}</span>
      </a>
    );
  }
  return (
    <a
      href={path}
      onClick={onNavigate(tab)}
      aria-label={`Navigate to ${tab.title}`}
      className={`mobile-nav-item ${active ? "mobile-nav-active" : ""}`}
      data-testid={`mobile-nav-${testId}`}
    >
      {active && <div className="mobile-nav-active-beam" />}
      {/* Bigger now that the caption is gone: the tab freed ~12px of height, so
          the icon takes some of it back. Sized on the wrapper with a CSS rule
          rather than per-icon, because the bespoke glyphs hardcode width/height
          on the <svg> and CSS wins over that attribute — one place, both kinds. */}
      <div className={`relative z-10 [&_svg]:h-7 [&_svg]:w-7 ${active ? "mobile-nav-icon-glow" : ""}`} data-testid={`mobile-nav-icon-${testId}`}>
        <div className="relative">
          {Bespoke
            ? <Bespoke active={active} />
            : <Shared className={`w-[24px] h-[24px] ${active ? "opacity-100" : "opacity-85"}`} />}
          {!!tab.count && tab.count > 0 && (
            <span
              className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 flex items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground px-1"
              data-testid={`mobile-nav-${testId}-badge`}
            >
              {tab.count > 9 ? "9+" : tab.count}
            </span>
          )}
        </div>
      </div>
      {active && <div className="mobile-nav-dot" />}
    </a>
  );
}

function FeedIcon({ active }: { active: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <line x1="12" y1="22" x2="12" y2="11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity={active ? 1 : 0.85} />
      <circle cx="12" cy="9" r="2" stroke="currentColor" strokeWidth="1.4" fill={active ? "currentColor" : "none"} opacity={active ? 0.9 : 0.85} />
      <path d="M7.5 6.5C9 4.5 10.5 3.5 12 3.5s3 1 4.5 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" fill="none" opacity={active ? 0.8 : 0.65} />
      <path d="M5 4.5C7.5 1.5 9.8 0.5 12 0.5s4.5 1 7 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity={active ? 0.6 : 0.45} />
      <line x1="8" y1="22" x2="16" y2="22" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity={active ? 0.7 : 0.6} />
      {active && (
        <circle cx="12" cy="9" r="4.5" stroke="currentColor" strokeWidth="0.8" opacity="0.2" strokeDasharray="2 2" />
      )}
    </svg>
  );
}

// Newspaper glyph in FeedIcon's house style: currentColor strokes, weight
// ~1.3–1.5, opacity stepping up when active (with a subtle fill on the panel).
function NewsIcon({ active }: { active: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="5" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.5" fill={active ? "currentColor" : "none"} fillOpacity={active ? 0.1 : 0} opacity={active ? 1 : 0.85} />
      <path d="M17 9h2.5A1.5 1.5 0 0 1 21 10.5V17a2 2 0 0 1-2 2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={active ? 0.8 : 0.6} />
      <line x1="6" y1="9.5" x2="14" y2="9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity={active ? 0.9 : 0.75} />
      <line x1="6" y1="12.5" x2="14" y2="12.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity={active ? 0.7 : 0.6} />
      <line x1="6" y1="15.5" x2="10.5" y2="15.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity={active ? 0.7 : 0.6} />
    </svg>
  );
}

/** Test ids kept EXACTLY as they were, so existing selectors keep working. */
const FOOTER_TESTIDS: Partial<Record<NavDestinationId, string>> = {
  feed: "feed",
  news: "news",
  communities: "outposts",
  chats: "messages",
};

/** "You" wears the account's own face — see YouAvatarIcon for why, and for the
 *  no-picture fallback. Shared with the desktop rail so the two can't drift. */
function YouIcon({ active }: { active: boolean }) {
  return (
    <YouAvatarIcon
      // Same footprint as its neighbours. The nav glyphs paint at 29.8px
      // ([&_svg]:h-7 on a 17px root); this was a hardcoded 24px box whose
      // border ate two more, so the account's own face landed at 22px — 26%
      // smaller than every icon beside it, which is what "the profile pic
      // seems smaller" was. Matching the Tailwind step rather than another
      // literal is what stops it drifting again.
      className="w-7 h-7"
      glyphClassName={active ? "opacity-100" : "opacity-85"}
      active={active}
    />
  );
}

/** Footer-only hand-drawn glyphs; everything else falls back to NAV_ICONS. */
const FOOTER_BESPOKE_ICONS: Partial<Record<NavDestinationId, ({ active }: { active: boolean }) => JSX.Element>> = {
  feed: FeedIcon,
  news: NewsIcon,
  you: YouIcon,
};

export const MobileFooter = memo(function MobileFooter({ hidden = false }: { hidden?: boolean }) {
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const { pubkey } = useNostrAuth();
  const { unreadCount } = useNotifications();
  const newsUnread = useNewsUnread();
  const { outpostCompose } = useOutpostCompose();
  const [dmThreadOpen, setDmThreadOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setDmThreadOpen(true);
    const onClose = () => setDmThreadOpen(false);
    window.addEventListener("dm-thread-open", onOpen);
    window.addEventListener("dm-thread-close", onClose);
    return () => {
      window.removeEventListener("dm-thread-open", onOpen);
      window.removeEventListener("dm-thread-close", onClose);
    };
  }, []);

  useEffect(() => {
    // Routes that host a full-screen chat overlay (DM thread, Concord outpost
    // chat) manage the hide via dm-thread-open/close; any other route resets it.
    if (!location.startsWith("/messages") && !location.startsWith("/outposts/c/")) setDmThreadOpen(false);
  }, [location]);

  // Typing: the keyboard is up, and the bar would ride on it over the box
  // being typed in (stream chat, the reply box). Native apps step it aside too.
  const typing = useTyping();
  // Two ways out of sight. STEPPED ASIDE (a chat thread is open, the keyboard
  // is up): everything slides away. FOLDED (the collapsed layout, scrolling
  // down a page): the pill folds into the Relay mark, which stays on screen in
  // the corner the pill leaves, so something is always there to bring the menu
  // back (owner, 2026-11-23). A tap on the folded mark re-forms the menu
  // without scrolling; scrolling further down folds it again.
  const steppedAside = dmThreadOpen || typing || isWritingRoute(location);
  // A sheet that opened out of the mark carries the mark as its close control
  // (lib/mark-sheet.ts): this one is not shown meanwhile.
  const markInSheet = useMarkInSheet();
  const iaCollapsed = useIaCollapsed();
  const heldOpen = useChromeHeldOpen();
  useEffect(() => { if (!hidden) releaseChrome(); }, [hidden]);
  useEffect(() => releaseChrome, []);
  useEffect(() => {
    if (!heldOpen) return;
    let last: number | null = null;
    let travelled = 0;
    const onScroll = (e: Event) => {
      const t = e.target as HTMLElement | Document;
      const top = t instanceof Document ? (t.scrollingElement?.scrollTop ?? 0) : t.scrollTop;
      if (last !== null && top > last) travelled += top - last;
      last = top;
      if (travelled > 24) releaseChrome();
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [heldOpen]);
  const folded = iaCollapsed && hidden && !heldOpen && !steppedAside;
  const effectiveHidden = iaCollapsed ? steppedAside || folded : steppedAside || hidden;

  // What the footer covers right now, for bars that ride on it (the thread
  // page's docked reply bar): its height while shown, 0 once it slides away.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = navRef.current;
    const root = document.documentElement;
    const write = () => root.style.setProperty("--ro-footer-h", `${effectiveHidden || !el ? 0 : el.offsetHeight}px`);
    write();
    const ro = el && typeof ResizeObserver !== "undefined" ? new ResizeObserver(write) : null;
    if (el) ro?.observe(el);
    return () => { ro?.disconnect(); };
  }, [effectiveHidden]);
  useEffect(() => () => { document.documentElement.style.removeProperty("--ro-footer-h"); }, []);

  // Native tab-bar navigation: the app's landing tab is the history base.
  // Tapping a tab from the base PUSHES (so Back returns there); tapping a tab
  // from anywhere else REPLACES — switching tabs never stacks, and Back from a
  // tab lands on the base instead of cycling through every tab you visited.
  //
  // The base is IA-dependent, and hardcoding "/" here broke Back when the
  // Discover bento landed: under the collapsed IA no tab points at "/" anymore
  // (Discover moved to /discover, everyone lands on Chats), so `location !==
  // "/"` was true on every tab and switching ALWAYS replaced — Back exited the
  // app instead of returning to Chats.
  const goTab = (tab: NavDestination) => (e: React.MouseEvent) => {
    e.preventDefault();
    const target = tab.path ?? "/";
    // A second tap on the tab you're on: back to its top, as X does, and
    // once there, that tab's next most useful thing (lib/footer-nav.ts).
    // `unread` is what the tab's badge shows.
    const action = tabTap({ tab: tab.id, location, target, atTop: isPageAtTop(), unread: tab.count ?? 0 });
    switch (action) {
      case "scroll-to-top": scrollPageToTop(); return;
      // Your profile, the same place the card at the top of the Account page
      // opens. Pushed, so Back returns to the Account page.
      case "open-profile": if (pubkey) setLocation(`/profile/${formatNpub(pubkey)}`); return;
      // The page answers these itself, in this same tap (lib/tab-retap.ts).
      case "focus-search": emitTabRetap(tab.id, "focus-search"); return;
      case "first-unread": emitTabRetap(tab.id, "first-unread"); return;
      case "nothing": return;
      case "navigate": break;
    }
    // Push only from the BOTTOM of the app's stack (index 0); replace
    // everywhere else. Deciding by pathname (`location !== historyBase`)
    // accumulated one duplicate base entry per base→tab→base round trip — the
    // stack never stopped growing and Back had to chew through copies of the
    // base. The index says what the pathname can't: whether an entry is
    // already beneath us.
    // A fresh scroll token: every tab tap opens its page at the top, never at
    // an offset the (possibly replaced) entry saved earlier.
    setLocation(target, { replace: appHistoryIndex() > 0, state: freshScrollState() });
  };

  // Chats badge (lib/chats-badge): DMs, mentions, one per active group, and
  // nothing at all while private mode masks the chats.
  const chatsUnread = useChatsBadge(pubkey).total;

  // The footer finally reads the SAME source as the rail and the launcher. It
  // used to hardcode its five slots, which is why its order (Feed·News·+·
  // Communities·Chats) silently disagreed with the rail's for so long.
  // (`iaCollapsed` is read above, where goTab derives the history base.)
  const needsYou = useNeedsYouCount();
  const relaysNeedYou = useRelaysNeedYou().total;
  // No Relays tab on a phone: it's "Your relays" under You, and what's waiting
  // on the relays you run is counted on You (lib/nav-destinations.ts).
  const runsRelay = useOperatedRelays().length > 0;
  const tabs = buildFooterTabs({
    loggedIn: !!pubkey,
    counts: { chatsUnread, newsUnread, alertsUnread: unreadCount, needsYou, relaysNeedYou },
    collapsed: iaCollapsed,
    runsRelay,
  });
  // The centre button glowed on Feed or Communities — the two places you
  // compose INTO. Derived from the live tab list so it survives the collapse
  // (where those become Discover and Chats) instead of naming dead ids.
  const centreActive = tabs.some(
    (t) => isNavDestinationActive(t.id, location, search, iaCollapsed)
      && (t.id === "feed" || t.id === "communities" || t.id === "discover" || t.id === "chats"),
  );
  const leading = tabs.slice(0, 2);
  const trailing = tabs.slice(2);
  const composeDisabled = !pubkey || (outpostCompose?.activeTab === "horizon" && !outpostCompose?.canPostHorizon);
  const composeLabel = outpostCompose ? (outpostCompose.activeTab === "topics" ? "New discussion" : outpostCompose.activeTab === "horizon" ? "New article" : "New post") : "Create post";
  const compose = () => {
    if (outpostCompose) {
      if (outpostCompose.activeTab === "horizon") {
        if (outpostCompose.canPostHorizon) window.dispatchEvent(new CustomEvent("horizon-new-entry"));
        return;
      }
      outpostCompose.triggerCompose(outpostCompose.activeTab === "topics" ? "topic" : "note");
      return;
    }
    openCreateStudio();
  };
  const slidAway = iaCollapsed ? steppedAside : effectiveHidden;
  const hiddenCls = slidAway ? "translate-y-full opacity-0 pointer-events-none" : "translate-y-0 opacity-100";
  const motion = "transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.25,0.1,0.25,1)] motion-reduce:transition-none";

  // The collapsed IA (design canvas "App-Home", 2026-11-16): four places in a
  // floating pill with their names, and New post as its own button above it.
  if (iaCollapsed) {
    return (
      <>
        <button
          type="button"
          aria-label={folded ? "Show menu" : composeLabel}
          onClick={folded ? holdChromeOpen : compose}
          className={`mobile-nav-mark fixed right-5 z-50 md:hidden flex h-[58px] w-[58px] items-center justify-center rounded-full bg-foreground text-background shadow-[0_16px_30px_-12px_rgba(13,15,18,0.5)] ${slidAway ? "translate-y-full opacity-0 pointer-events-none" : "opacity-100"} ${markInSheet ? "invisible" : ""}`}
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 104px)" }}
          data-folded={folded || undefined}
          data-testid="mobile-nav-create"
        >
          {/* Otto is the compose button on every screen size (owner, 2026-11-16): the same
              mark as the desktop button and the classic dock, alive (blinks, works, smiles on tap).
              Folded, it is the menu itself, rolled up. */}
          <span className="mobile-nav-mark-roll flex"><OttoMark size={36} className="!size-9" role="post" /></span>
        </button>
        <nav
          // One layer under the mark, so the mark passes in front of the pill as
          // it folds. The mark itself stays on the sheets' layer, never above:
          // raised one higher (2026-11-23) it sat on top of the feed filter.
          className={`fixed bottom-0 left-0 right-0 z-[49] md:hidden px-3 ${motion} ${hiddenCls} ${folded ? "pointer-events-none" : ""}`}
          ref={navRef}
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}
          data-folded={folded || undefined}
          aria-hidden={folded || undefined}
          data-testid="mobile-footer-nav"
        >
          {/* However many places there are, they share the pill evenly: a
              visitor's single place sits in the middle, not in the first of
              four columns (owner, 2026-11-23). */}
          <div className="mobile-nav-pill grid items-center h-[68px] rounded-[34px]" style={{ gridTemplateColumns: `repeat(${Math.max(tabs.length, 1)}, minmax(0, 1fr))` }}>
            {tabs.map((t, i) => (
              // --i: each place's turn, counted from the mark's side, as the pill folds into the mark and unrolls from it.
              <div key={t.id} className="mobile-nav-fold-item" style={{ "--i": 3 - (tabs.length - 1 - i) } as React.CSSProperties}>
                <FooterTab tab={t} active={isNavDestinationActive(t.id, location, search, iaCollapsed)} onNavigate={goTab} pill />
              </div>
            ))}
          </div>
        </nav>
      </>
    );
  }

  return (
    <nav
      className={`fixed bottom-0 left-0 right-0 z-50 md:hidden mobile-nav-dock ${motion} ${hiddenCls}`}
      ref={navRef}
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      data-testid="mobile-footer-nav"
    >
      <div className="mobile-nav-inner">
        <div className="flex items-end justify-around px-1">
          {leading.map((t) => (
            <FooterTab key={t.id} tab={t} active={isNavDestinationActive(t.id, location, search, iaCollapsed)} onNavigate={goTab} />
          ))}

          <div className="mobile-nav-center-wrapper">
            <button
              type="button"
              aria-label={composeLabel}
              onClick={compose}
              className={`mobile-nav-center ${centreActive ? "mobile-nav-center-active" : ""} ${composeDisabled ? "opacity-40 pointer-events-none" : ""}`}
              data-testid="mobile-nav-create"
            >
              <OttoMark size={34} className="!size-[34px]" role="post" />
            </button>
          </div>

          {trailing.map((t) => (
            <FooterTab key={t.id} tab={t} active={isNavDestinationActive(t.id, location, search, iaCollapsed)} onNavigate={goTab} />
          ))}
        </div>
      </div>
    </nav>
  );
});
