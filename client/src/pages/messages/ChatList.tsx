import { useState, useRef, useEffect, useCallback, useMemo, Fragment } from "react";
import { createPortal } from "react-dom";
import { useHeaderIdentitySlot } from "@/hooks/use-header-identity-slot";
import { OttoEmpty } from "@/components/OttoEmpty";
import { useIaCollapsed } from "@/lib/ia-prefs";
import { Button } from "@/components/ui/button";
import { SearchPill } from "@/components/SearchPill";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Nip05Badge } from "@/components/Nip05Badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { RelayOutpostInlineLoader } from "@/components/RelayOutpostLoader";
import { ChatListSkeleton } from "./ChatListSkeleton";
import { RelayEmpty } from "@/components/relay/RelayEmpty";
import { RelayReachStatus, reachState } from "@/components/relay/RelayReachStatus";

import { ConcordPendingInvites } from "@/components/concord/ConcordPendingInvites";
import {
  ArrowLeft,
  Archive,
  BookUser,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Pin as PinOff,
  Plus,
  RefreshCw,
  ShieldCheck,
  Undo2,
  Users, MoreHorizontal, SquarePen, } from "lucide-react";
import { nip19 } from "nostr-tools";
import type { ISigner } from "applesauce-signers";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useLocation } from "wouter";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { indicatorHeight, pullArmed } from "@/lib/pull-to-refresh";
import { ChatListRow } from "./ChatListRow";
import { buildCreateActions } from "./create-actions";
import { getDMDisplayName, formatMessageTime, sectionChatEntries, communitiesForTab, chatFilterOptions, applyChatFilter, resolveChatFilter, firstUnreadChat, chatHomeMenu, type ChatFilter, type ChatEntry, type ConversationPreview, type DmTab, type OutpostPreview, type ProfileInfo } from "./helpers";
import { refreshOutcome, emptyChatsWords, olderCanExist, type RefreshOutcome } from "./refresh-outcome";
import { isNewAccount } from "@/lib/local-account";
import { getOutpostRelays, getOutpostMeta, saveOutpostMeta, type OutpostRelay } from "@/lib/outpost-relays";
import { getPinnedFeeds, groupPinsByRelay, pinUrl, normalizeUrl, type PinnedFeed } from "@/lib/pinned-feeds";
import { unpinRoomEverywhere } from "@/lib/room-pins";
import { usePrivateMasked, usePrivateModePending, togglePrivateMasked, revealPrivateMasked, ensurePrivateModeRearm, maskChips, getPrivateModeSetting } from "@/lib/private-mode";
import { onTabRetap } from "@/lib/tab-retap";
import { PrivateModeShield } from "@/components/PrivateModeShield";
import { KeyBackupNudge } from "@/components/KeyBackupNudge";
import { InstallFirstCard } from "@/components/InstallFirstCard";
import { displayNameWith, getPetname, matchesQueryWith, usePetnamesVersion, isShowingRealNames, toggleShowRealNames, hasAnyPetnames, type PetnameKind } from "@/lib/petnames";
import { petnameImageUrlSync } from "@/lib/petname-images";
import { PetnameDialog } from "@/components/PetnameDialog";
import { fetchCommunityActivity, fetchRoomActivity } from "@/lib/community-activity";
import { encryptionNotice } from "./encryption-notice";
import { fetchSimpleGroupsList, type SimpleGroupEntry } from "@/lib/nip29";
import { buildRoomRows } from "@/lib/room-entries";
import { readChannelLastRead } from "@/lib/room-read";
import { TAB_ICON, TAB_LABEL, pinDisplayLabel } from "@/lib/pin-meta";
import { relayDisplayName } from "@/lib/outpost-directory";
import { fetchNip11, type Nip11Document } from "@/lib/nip11";

/** Same placeholder the Outposts cards use, so one community looks identical in
 *  both lists. */

/**
 * A pinned ROOM, as opposed to a pin of the whole Chat tab.
 *
 * `tab === "channels"` alone is not enough: pinning a community's Chat TAB
 * stores the same tab with no `channelId`, and that pin's destination is the
 * room list — which is exactly where the parent row already goes. Rendering it
 * would put a second row under the first that opens the same screen.
 */
const isRoomPin = (p: PinnedFeed) => p.tab === "channels" && !!p.channelId;

/**
 * "Some people you don't know are trying to reach you."
 *
 * This replaces the Requests TAB. A tab implied requests were a peer view of
 * your inbox — half the header, permanently, for a folder most people open
 * rarely — and it hid Groups and Communities whenever you were in it.
 *
 * Styled unlike a conversation row on purpose. A row that looked like a chat
 * would put a stranger a mis-tap away from reading as a friend, and the whole
 * reason this set is separated is that its senders are unvouched.
 */
function RequestsRow({ total, unread, onOpen }: { total: number; unread: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full flex items-center gap-3 px-3 min-h-[56px] text-left transition-colors hover:bg-primary/[0.04] active:bg-primary/[0.06]"
      data-testid="row-message-requests"
    >
      <span className="w-10 h-10 shrink-0 rounded-full bg-muted/60 border border-border/50 flex items-center justify-center">
        <Users className="w-4 h-4 text-muted-foreground" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">
          {total === 1 ? "1 request" : `${total} requests`}
        </span>
        <span className="block text-xs text-muted-foreground truncate">
          From people not yet in your network
        </span>
      </span>
      {unread > 0 && (
        <span className="shrink-0 text-[13px] font-medium text-brand tabular-nums" data-testid="requests-unread-count">
          {unread > 99 ? "99+" : unread} new
        </span>
      )}
      <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground/40" />
    </button>
  );
}

/** A message found by the search box, with its chat and writer already named. */
export interface DmMessageHit {
  id: string;
  room: string;
  /** The chat's name. */
  chat: string;
  /** Who wrote it: "You", or their name. */
  author: string;
  timestamp: number;
  before: string;
  match: string;
  after: string;
}

export interface DmUserSearchResult {
  pubkey: string;
  name: string;
  displayName?: string;
  picture?: string;
  nip05?: string;
}

interface ChatListProps {
  pubkey: string;
  signer: ISigner | null;
  conversations: ConversationPreview[];
  /** Merged DM + group entries for the active tab, recency-sorted desc. */
  entries: ChatEntry[];
  /** How many group chats exist (search-box gate counts them alongside DMs). */
  groupCount: number;
  /** True while a thread covers the list (the parent display:none's us) — the
   *  cue to put the reader's scroll position back when they return. */
  hidden?: boolean;
  /** Refresh group chats (invite accepted from the pending-invites card). */
  onReloadGroups: () => void;
  /** Concord enabled + signed-in — gates the "New group chat" menu item. */
  canCreateGroup: boolean;
  onNewGroupChat: () => void;
  /** Start a private chat with several people, picked by name. */
  onNewSeveral: () => void;
  /** Channel id rides along while the group is unread (first-unread deep-link). */
  onOpenGroup: (communityId: string, channelId?: string) => void;
  profiles: Map<string, ProfileInfo>;
  /** Privacy: swap every row's message preview for a generic line. */
  hidePreviews: boolean;
  selectedPubkey: string | null;
  dmTab: DmTab;
  setDmTab: (tab: DmTab) => void;
  requestUnreadCount: number;
  totalRequestCount: number;
  /** Requests from senders your network has flagged: kept out of the Requests
   *  view until asked for. */
  flaggedRequestCount: number;
  showFlaggedRequests: boolean;
  setShowFlaggedRequests: (value: boolean) => void;
  loading: boolean;
  /** Has a relay answered the inbox query: null = not asked yet, false = asked and nobody answered. */
  inboxAnswered?: boolean | null;
  loadingTooLong: boolean;
  loadConversations: (forceDecrypt?: boolean) => Promise<boolean>;
  searchFilter: string;
  setSearchFilter: (value: string) => void;
  showNewChat: boolean;
  setShowNewChat: (value: boolean) => void;
  /** QR-scan + join-via-link sheets are owned by Messages so the empty-state
      actions and the "+" menu drive the same single render (no double-mount). */
  showQrScan: boolean;
  setShowQrScan: (value: boolean) => void;
  showJoinLink: boolean;
  setShowJoinLink: (value: boolean) => void;
  newChatInput: string;
  setNewChatInput: (value: string) => void;
  handleNewChat: () => void;
  userSearchResults: DmUserSearchResult[];
  setUserSearchResults: (results: DmUserSearchResult[]) => void;
  userSearching: boolean;
  handleSelectSearchResult: (pubkey: string) => void;
  /** Messages matching the search box (lib/dm-search.ts), ready to draw. Null
   *  while there is nothing to search for. */
  messageSearch: { hits: DmMessageHit[]; searched: number; more: number } | null;
  onOpenMessageHit: (room: string, messageId: string) => void;
  pendingDecryptCount: number;
  decrypting: boolean;
  decryptPending: () => void;
  showDeleted: boolean;
  setShowDeleted: (value: boolean) => void;
  hiddenConvos: Set<string>;
  hiddenMsgIds: Set<string>;
  onPreviewDeletedConversation: (pubkey: string) => void;
  handleRestoreConversation: (pubkey: string) => void;
  onRestoreAllHiddenMessages: () => void;
  handleClearAllHidden: () => void;
  navigateToConversation: (pubkey: string) => void;
  /**
   * Older messages (lib/dm-history.ts). The first load brings only the newest;
   * this is the way back to the rest. Absent when messages can't be opened
   * here (no signer). `backTo` is the time everything is known to be loaded
   * back to, when that can be said.
   */
  olderMessages?: { status: "idle" | "loading" | "unreached" | "done"; backTo: number | null; opening: number; onLoad: () => void };
  /** The person's pins and muted chats (lib/dm-prefs.ts), and how a row changes them. */
  chatPrefs?: { pinned: readonly string[]; muted: readonly string[]; onTogglePin: (key: string) => void; onToggleMute: (key: string) => void };
  onOpenProfile: (pubkey: string) => void;
  handlePromoteToPrimary: (pubkey: string) => void;
  handleDemoteToRequests: (pubkey: string) => void;
  onRemoveConversation: (pubkey: string) => void;
}

/**
 * The conversation list pane: 1:1 DMs and Concord group chats merged into one
 * recency-sorted list (groups join the Primary tab only). Owns no state:
 * everything it reads — including the new-chat / QR-scan / join-via-link sheet
 * toggles — arrives via props from Messages.tsx.
 */
export function ChatList({
  pubkey,
  signer,
  conversations,
  entries,
  groupCount,
  hidden,
  onReloadGroups,
  canCreateGroup,
  onNewGroupChat,
  onNewSeveral,
  onOpenGroup,
  profiles,
  hidePreviews,
  selectedPubkey,
  dmTab,
  setDmTab,
  requestUnreadCount,
  totalRequestCount,
  flaggedRequestCount,
  showFlaggedRequests,
  setShowFlaggedRequests,
  loading,
  inboxAnswered,
  loadingTooLong,
  loadConversations,
  searchFilter,
  setSearchFilter,
  showNewChat,
  setShowNewChat,
  showQrScan,
  setShowQrScan,
  showJoinLink,
  setShowJoinLink,
  newChatInput,
  setNewChatInput,
  handleNewChat,
  userSearchResults,
  setUserSearchResults,
  userSearching,
  handleSelectSearchResult,
  messageSearch,
  onOpenMessageHit,
  pendingDecryptCount,
  decrypting,
  decryptPending,
  showDeleted,
  setShowDeleted,
  hiddenConvos,
  hiddenMsgIds,
  onPreviewDeletedConversation,
  handleRestoreConversation,
  onRestoreAllHiddenMessages,
  handleClearAllHidden,
  navigateToConversation,
  olderMessages,
  chatPrefs,
  onOpenProfile,
  handlePromoteToPrimary,
  handleDemoteToRequests,
  onRemoveConversation,
}: ChatListProps) {
  // Remembering where you were is most of what "getting back to your chats"
  // means. The wrapper around this list is display:none'd while a thread is
  // open (Messages.tsx), which zeroes the scroll box — so without this the list
  // snapped to the top every time you backed out of a conversation.
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  // Search-focus expansion (owner call, 2026-08-18): while the search is in
  // use its pill owns the whole row — the trailing controls collapse away and
  // a Cancel appears (the iOS search-bar idiom). "In use" is focused OR
  // non-empty: focus alone must not be the gate, or tapping a filtered result
  // (which blurs the input) would snap the row shut under the finger.
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchExpanded = searchFocused || searchFilter.length > 0;
  const listScrollTop = useRef(0);
  const rememberListScroll = useCallback(() => {
    if (listScrollRef.current) listScrollTop.current = listScrollRef.current.scrollTop;
  }, []);
  // The element keeps its identity across the hide (it is only display:none'd),
  // so the offset can be written straight back once it has a box again.
  useEffect(() => {
    const el = listScrollRef.current;
    if (!el || hidden || !listScrollTop.current) return;
    if (el.scrollTop !== listScrollTop.current) el.scrollTop = listScrollTop.current;
  }, [hidden, entries.length]);
  const isMobile = useIsMobile();
  const [, setLocation] = useLocation();
  const iaCollapsed = useIaCollapsed();
  // The communities you've joined, read straight from the same store the
  // Outposts page and the desktop rail's flyout use — so the order here is the
  // order you set by dragging there, and joining or leaving updates all three
  // without a reload. Same event contract SidebarOutposts listens on.
  // A community's icon and display name live in its NIP-11 document, not in the
  // joined record — so read the cached copy synchronously (real avatars on the
  // first frame) and refresh from the relay behind it.
  const toPreview = (r: OutpostRelay): OutpostPreview => {
    const meta = getOutpostMeta(r.url);
    return {
      url: r.url,
      label: relayDisplayName(r.url, meta.name ? ({ name: meta.name } as Nip11Document) : null, r.label),
      icon: meta.icon,
      private: r.access === "private",
    };
  };
  const [joinedCommunities, setJoinedCommunities] = useState<OutpostPreview[]>(() =>
    getOutpostRelays().map(toPreview),
  );
  /**
   * Rooms the user pinned, so Chats stops being the one place they don't appear.
   *
   * The pin button writes TWO stores (CommsTab handleTogglePin): a per-relay
   * localStorage list that floats the room up its own community's room list, and
   * this shared one, which the Outposts hub and the sidebar both read to nest the
   * room under its community. Chats read neither, so a room pinned specifically
   * to be reached fast was reachable everywhere except the list of chats.
   *
   * A pin is NOT promoted to a ChatEntry, and that is the whole design. Every
   * member of that union carries a clock; a PinnedFeed carries none, so it could
   * only enter the recency sort by inventing one — the same reason joined
   * outposts are passed to sectionChatEntries separately. `isCommunityEntry`'s
   * note anticipates NIP-29 rooms landing in Communities "when they become chat
   * entries", i.e. when they bring a real address AND real activity. Filling that
   * slot now with a permanently clockless stand-in would occupy the space the
   * real thing is meant to take.
   *
   * `channelId` is what separates a pinned ROOM from a pin of the whole Chat tab
   * — the same predicate Outposts uses to build quickAccessChannelIds. Pins of
   * Posts / Discussions / Articles are views, not chats, and stay on the hub.
   */
  const [roomPins, setRoomPins] = useState<PinnedFeed[]>(() => getPinnedFeeds().filter(isRoomPin));
  useEffect(() => {
    const sync = () => {
      setJoinedCommunities(getOutpostRelays().map(toPreview));
      setRoomPins(getPinnedFeeds().filter(isRoomPin));
    };
    window.addEventListener("outpost-relays-changed", sync);
    // Dispatched by savePinnedFeeds, so pinning in a room updates this list in
    // the same tick it updates the sidebar. Same three-listener contract
    // SidebarOutposts uses — this is the third consumer, not a new dialect.
    window.addEventListener("pinned-feeds-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("outpost-relays-changed", sync);
      window.removeEventListener("pinned-feeds-changed", sync);
      window.removeEventListener("storage", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // NOT cleanupPinnedFeeds(). It WRITES — a filtered store saved over the base —
  // and getOutpostRelays() can be briefly empty during hydration, so a display
  // surface calling it could persist the empty read as a deletion. Declining to
  // RENDER an orphan is not the same act as PRUNING one, and only one of them is
  // destructive. The hub already prunes, on a surface that owns the data.
  const roomsByRelay = useMemo(() => groupPinsByRelay(roomPins), [roomPins]);

  /**
   * The rooms this member is actually IN — their kind-10009, read with the
   * display-safe fetch. NEVER republished from here: fetchSimpleGroupsList
   * resolves [] for an unreachable relay set, and building a replaceable event
   * on that wipes the list (loadSimpleGroupsBase + its blocked flag exist for
   * the write path; this surface only renders).
   *
   * This is the Stage-3 "rooms as first-class entries" item: pinned rooms have
   * rendered under their community since Stage 2.8, but a room you JOINED and
   * never pinned was invisible here — reachable only by opening the community
   * and its Chat tab, which is exactly the burial the Chats list exists to end.
   */
  const [joinedRooms, setJoinedRooms] = useState<SimpleGroupEntry[]>([]);
  useEffect(() => {
    if (!iaCollapsed || !pubkey) return;
    let cancelled = false;
    fetchSimpleGroupsList(pubkey).then((entries) => {
      if (!cancelled) setJoinedRooms(entries);
    });
    return () => { cancelled = true; };
  }, [iaCollapsed, pubkey]);
  const joinedRoomsByRelay = useMemo(() => {
    const m = new Map<string, SimpleGroupEntry[]>();
    for (const e of joinedRooms) {
      const k = normalizeUrl(e.relayUrl);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    return m;
  }, [joinedRooms]);

  /**
   * A parent row for rooms whose relay is NOT in Your Outposts.
   *
   * Real case, not an edge: joining a room never used to add its relay to the
   * outposts list (joinOutpost has exactly one caller — an explicit button), so
   * a member who followed a room link and knocked is in the room while the
   * relay is nowhere in their communities. The join path now heals this going
   * forward (CommsTab calls joinOutpostWithEnrichment on add), but memberships
   * that predate that fix still need a parent to render under.
   *
   * DISPLAY-ONLY synthesis, deliberately not a durable self-heal: writing the
   * relay into the outposts store from a render surface would re-add a
   * community the user explicitly left while keeping the room — a fight the
   * user always loses. Rendering claims only what is true: you are in this
   * room, on this relay.
   */
  const [orphanParents, setOrphanParents] = useState<OutpostPreview[]>([]);
  const joinedCommunitiesKey = joinedCommunities.map((c) => c.url).join(",");
  useEffect(() => {
    const have = new Set(joinedCommunitiesKey ? joinedCommunitiesKey.split(",").map((u) => normalizeUrl(u)) : []);
    const orphans = [...joinedRoomsByRelay.values()]
      .map((rooms) => rooms[0].relayUrl)
      .filter((url) => !have.has(normalizeUrl(url)));
    if (orphans.length === 0) {
      // Keep the same [] reference when already empty — a fresh array here
      // would re-render the whole list every time the deps tick over.
      setOrphanParents((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const hostOf = (url: string) => {
      try { return new URL(url).hostname || url; } catch { return url.replace(/^wss?:\/\//i, ""); }
    };
    // Paint from the meta cache immediately; enrich from NIP-11 in the
    // background (fetchNip11 is cached, so revisits cost nothing).
    setOrphanParents(orphans.map((url) => {
      const meta = getOutpostMeta(url);
      return { url, label: meta.name || hostOf(url), icon: meta.icon };
    }));
    let cancelled = false;
    Promise.all(orphans.map(async (url) => {
      const doc = await fetchNip11(url).catch(() => null);
      if (doc) saveOutpostMeta(url, { icon: doc.icon, name: doc.name });
      return { url, doc };
    })).then((results) => {
      if (cancelled) return;
      setOrphanParents((prev) => prev.map((o) => {
        const hit = results.find((r) => r.url === o.url && r.doc);
        return hit?.doc
          ? { ...o, icon: hit.doc.icon || o.icon, label: relayDisplayName(o.url, hit.doc, o.label) }
          : o;
      }));
    });
    return () => { cancelled = true; };
  }, [joinedRoomsByRelay, joinedCommunitiesKey]);

  /**
   * Newest activity per ROOM (pinned + joined), per relay — the honest clock
   * behind the timestamps and unread dots on the nested rows.
   *
   * `null` for a relay means we never reached it (or it refused us), and
   * buildRoomRows renders those rows silent: no timestamp, no dot. This is the
   * distinction the Stage-2.8 comment refused to fake with a naive
   * fetchLastActivityBatch call — the batch resolves on oneose, and a relay
   * that FAILS to connect fires oneose in ~150ms with zero events. Gating on
   * the connection (withReach inside fetchRoomActivity) is what makes the
   * timestamp a claim we can stand behind.
   */
  const [roomActivity, setRoomActivity] = useState<Map<string, Record<string, number> | null>>(new Map());
  const roomTargets = useMemo(() => {
    const byRelay = new Map<string, { key: string; url: string; ids: Set<string> }>();
    const add = (relayUrl: string, id: string | undefined) => {
      if (!id) return;
      const k = normalizeUrl(relayUrl);
      if (!byRelay.has(k)) byRelay.set(k, { key: k, url: relayUrl, ids: new Set() });
      byRelay.get(k)!.ids.add(id);
    };
    for (const p of roomPins) add(p.relayUrl, p.channelId);
    for (const e of joinedRooms) add(e.relayUrl, e.groupId);
    return [...byRelay.values()]
      .map(({ key, url, ids }) => ({ key, url, ids: [...ids].sort() }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [roomPins, joinedRooms]);
  // JSON, not hand-rolled separators: relay urls and group ids are external
  // strings, and a "+" or ";" inside one would silently corrupt a split.
  const roomTargetsKey = JSON.stringify(roomTargets);
  useEffect(() => {
    if (!iaCollapsed || roomTargets.length === 0) return;
    let cancelled = false;
    Promise.all(roomTargets.map(async ({ key, url, ids }) => {
      const map = await fetchRoomActivity(url, ids).catch(() => null);
      return [key, map] as const;
    })).then((entries) => {
      if (!cancelled) setRoomActivity(new Map(entries));
    });
    return () => { cancelled = true; };
    // roomTargets is exactly what roomTargetsKey serializes: when the key
    // changes, this closure was created in the same render as the new value,
    // so it is never stale. (No ESLint here — see no-eslint-stale-hook-deps.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iaCollapsed, roomTargetsKey]);

  /**
   * Newest activity per joined community, so a busy one rises.
   *
   * Only relays that ANSWERED land in this map — see community-activity.ts. An
   * absent entry means "we did not get to ask", and the ordering treats that as
   * a reason to leave the row exactly where the user dragged it rather than to
   * rank it as dead.
   *
   * Fired once per set of joined communities, not on every render, and never
   * awaited by anything the list needs to paint: the sections render
   * immediately in saved order and re-sort when answers arrive.
   */
  const [communityActivity, setCommunityActivity] = useState<Map<string, number>>(new Map());
  const communityUrlKey = joinedCommunities.map((c) => c.url).join(",");
  useEffect(() => {
    if (!iaCollapsed) return; // communities only render in the sectioned list
    const urls = communityUrlKey ? communityUrlKey.split(",") : [];
    if (urls.length === 0) return;
    let cancelled = false;
    fetchCommunityActivity(urls).then((map) => {
      if (!cancelled) setCommunityActivity(map);
    });
    return () => { cancelled = true; };
  }, [communityUrlKey, iaCollapsed]);
  // Refresh each community's look from its relay. fetchNip11 is cached 5m in
  // memory, so revisiting Chats costs nothing; a cold load costs one small HTTP
  // request per community, resolved in parallel and written through to the
  // cache so the NEXT cold load paints instantly.
  const communityUrls = joinedCommunities.map((c) => c.url).join(",");
  useEffect(() => {
    if (!communityUrls) return;
    let cancelled = false;
    const urls = communityUrls.split(",");
    Promise.all(
      urls.map(async (url) => {
        const doc = await fetchNip11(url).catch(() => null);
        if (!doc) return null;
        saveOutpostMeta(url, { icon: doc.icon, name: doc.name });
        return { url, doc };
      }),
    ).then((results) => {
      if (cancelled) return;
      const resolved = new Map(
        results.filter((r): r is { url: string; doc: Nip11Document } => !!r).map((r) => [r.url, r.doc]),
      );
      if (!resolved.size) return;
      setJoinedCommunities((prev) =>
        prev.map((c) => {
          const doc = resolved.get(c.url);
          if (!doc) return c;
          // Keep the cached icon if this response has none — a relay that
          // stops advertising one shouldn't blank an avatar we already show.
          return { ...c, icon: doc.icon || c.icon, label: relayDisplayName(c.url, doc, c.label) };
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [communityUrls]);
  // ── Petnames (lib/petnames.ts): YOUR names win in lists; real names stay on
  // the profile and in the rename dialog. The version ticks on any change so
  // rows re-read without per-subject subscriptions. Declared ABOVE the memos
  // that list it as a dependency.
  const petnamesVersion = usePetnamesVersion();
  const [petnameTarget, setPetnameTarget] = useState<{ kind: PetnameKind; id: string; realName: string } | null>(null);

  // Joined outposts plus the synthesized parents for orphan rooms. Dedup on the
  // normalized url with the REAL outpost winning — during the tick where a
  // relay graduates from orphan to joined, both lists briefly hold it.
  const allCommunities = useMemo(() => {
    if (orphanParents.length === 0) return joinedCommunities;
    const have = new Set(joinedCommunities.map((c) => normalizeUrl(c.url)));
    return [...joinedCommunities, ...orphanParents.filter((o) => !have.has(normalizeUrl(o.url)))];
  }, [joinedCommunities, orphanParents]);
  // `entries` arrives already filtered by the search box; joined communities are
  // ours to filter, or typing a name would leave every community on screen and
  // make the search look broken.
  const visibleCommunities = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return allCommunities;
    // A community also stays when one of ITS rooms matches — pinned or joined.
    // Without this the search actively hides what you searched for: typing a
    // room's name drops its community — the row that carries it — so the one
    // thing you asked for is the one thing that disappears.
    const relaysWithMatchingRoom = new Set([
      ...roomPins
        .filter((p) => pinDisplayLabel(p).toLowerCase().includes(q))
        .map((p) => normalizeUrl(p.relayUrl)),
      ...joinedRooms
        .filter((e) => (e.name ?? "").toLowerCase().includes(q))
        .map((e) => normalizeUrl(e.relayUrl)),
    ]);
    return allCommunities.filter(
      (c) =>
        c.label.toLowerCase().includes(q)
        || c.url.toLowerCase().includes(q)
        // Petname too — renaming a community must not make it unfindable by
        // EITHER name (yours or the real one).
        || matchesQueryWith("community", c.url, c.label, q)
        || relaysWithMatchingRoom.has(normalizeUrl(c.url)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allCommunities, searchFilter, roomPins, joinedRooms, petnamesVersion]);
  const sections = useMemo(
    () => (iaCollapsed ? sectionChatEntries(entries, communitiesForTab(dmTab, visibleCommunities), communityActivity) : []),
    [iaCollapsed, entries, dmTab, visibleCommunities, communityActivity],
  );
  // The communities, in the order sectionChatEntries settles (by activity
  // where known, saved order underneath); the chats themselves come from
  // `entries`, already merged and ordered (helpers.mergeChatEntries).
  const communityEntries = useMemo(() => sections.find((s) => s.title === "Communities")?.entries ?? [], [sections]);
  // Under the collapsed IA a joined community IS content, so "nothing here" has
  // to count it. Gating on `entries` alone showed the "No conversations yet"
  // empty state to someone in a dozen communities who simply had no DMs yet.
  /**
   * Does PEOPLE exist as a heading right now?
   *
   * It is omitted when you have no primary DMs — a heading over nothing reads
   * as a bug. But the Requests row lives INSIDE that section, so the first
   * version of this made requests unreachable the moment your last primary DM
   * was demoted: People disappeared and took the only door to Requests with it.
   * The tab row it replaced was always on screen, so this was a regression the
   * restructure introduced rather than one it inherited.
   *
   * Requests are people. If there are any, PEOPLE exists.
   */
  const needsPeopleForRequests = dmTab === "primary" && totalRequestCount > 0;

  /** Requests is a view WITHIN the list, and owns the back control while it is
   *  open. Named once because three things now key off it. */
  const inRequestsView = dmTab === "requests" && !showDeleted;

  // ── The chat-home filter ───────────────────────────────────────────────────
  // Chips are derived from what is on screen, so the row appears only once
  // there are two kinds of chat to choose between and never offers a category
  // you have none of. `resolveChatFilter` is what keeps a stale choice — filter
  // to Communities, then leave your last one — from stranding you on a blank
  // page whose escape chip has vanished too.
  const [chatFilter, setChatFilter] = useState<ChatFilter>("all");
  const filterOptions = useMemo(
    () => chatFilterOptions([...entries, ...communityEntries], dmTab === "primary" ? totalRequestCount : 0),
    [entries, communityEntries, dmTab, totalRequestCount],
  );
  const activeFilter = resolveChatFilter(chatFilter, filterOptions);
  // ONE list (owner, 2026-10-02): your chats — people and groups alike — in
  // the order you last spoke, pinned ones first, the way every messenger
  // lists them; no PEOPLE / GROUPS headings to scroll past. The chips above
  // filter that list. Communities are places rather than conversations, so
  // they follow the chats under one quiet label.
  const chatsShown = useMemo(() => applyChatFilter(entries, activeFilter), [entries, activeFilter]);
  const communitiesShown = useMemo(() => applyChatFilter(communityEntries, activeFilter), [communityEntries, activeFilter]);
  // Requests are people: their row leads the list under All and People.
  const showRequestsRow = needsPeopleForRequests && (activeFilter === "all" || activeFilter === "people");

  // ── Refresh ────────────────────────────────────────────────────────────────
  // `loading` is the WRONG signal for this button and always was. It flips false
  // the moment the IndexedDB cache paints — measured at 4ms — while the actual
  // refresh (querying the DM relays for new gift wraps, then decrypting them)
  // runs for up to 15 seconds afterward with nothing on screen to say so. The
  // spinner reported the cache read, so pressing Refresh looked like pressing a
  // dead button. `loadConversations` already resolves when the relay pass is
  // done; awaiting it is all that was needed to report the real operation.
  const [refreshing, setRefreshing] = useState(false);
  // The refresh result the header shows: null = idle, else the honest
  // outcome (was any DM relay actually reached?). See refresh-outcome.ts.
  const [refreshResult, setRefreshResult] = useState<RefreshOutcome | null>(null);
  const doRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshResult(null);
    const started = Date.now();
    // "Up to date" is a claim that a relay ANSWERED the inbox query, which
    // loadConversations now reports (queryAnswered). An open socket was the
    // old bar, and it said "Up to date" while an invite sat unfetched.
    let reached = false;
    try {
      reached = await loadConversations();
    } finally {
      // A DISPLAY FLOOR, NOT A FAKE DURATION. The spin above now covers the real
      // operation and ends when it ends; this only holds the last frame long
      // enough to be seen, for the case where the whole pass resolves in a
      // couple of hundred milliseconds. Extending a finished state is a
      // legibility choice; ending one early would be a lie, and is what the old
      // `loading` flag did.
      const held = Math.max(0, 550 - (Date.now() - started));
      setTimeout(() => {
        setRefreshing(false);
        // The list usually looks IDENTICAL after a successful refresh, because
        // usually nothing new has arrived — so a confirmation is needed or the
        // honest all-clear is indistinguishable from a broken button. But the
        // confirmation must itself be honest: "Up to date" ONLY when a relay
        // answered; offline it says "Couldn't reach", never a silent all-clear.
        setRefreshResult(refreshOutcome(reached));
        setTimeout(() => setRefreshResult(null), 2200);
      }, held);
    }
  }, [refreshing, loadConversations, pubkey]);

  // On touch the SAME doRefresh is driven by the native pull idiom instead of
  // a button (the header refresh is desktop-only). The gesture math is pure
  // and pinned in lib/pull-to-refresh.test.ts; reach-honesty is unchanged —
  // the outcome line ("Up to date" / "Couldn't reach") renders either way.
  const { pullPx, pulling } = usePullToRefresh({
    targetRef: listScrollRef,
    enabled: isMobile,
    refreshing,
    onTrigger: doRefresh,
  });

  // Requests alone are enough to have something to show — otherwise an inbox
  // holding nothing BUT requests renders "no conversations yet" over five
  // people trying to reach you.
  const emptyWords = emptyChatsWords({ loading, inboxAnswered: inboxAnswered ?? null });
  // The same three stories in the logo's terms: no result yet, never reached, or answered with nothing.
  const chatsReach = reachState(emptyWords === "checking" ? undefined : { reached: emptyWords === "none" }, true);
  const nothingToShow = iaCollapsed
    ? sections.length === 0 && !needsPeopleForRequests
    : entries.length === 0;
  const noEncryption = encryptionNotice({ signedIn: !!pubkey, hasSigner: !!signer, canEncrypt: !!signer?.nip44, somethingToList: !nothingToShow });
  // ── Private mode (the screen-share shield; lib/private-mode.ts) ────────────
  // Masked, the list isn't drawn at all: one branded panel stands in for it
  // (components/PrivateModeShield) and the chips lose their numbers. It was a
  // 6px blur over the rows, and avatars, colours, verified dots and row shapes
  // all read through it (owner, 2026-09-12). Rows that aren't drawn can't be
  // read through, guessed from their shape, or pulled from the page.
  ensurePrivateModeRearm();
  const privateMasked = usePrivateMasked();
  const privatePending = usePrivateModePending();

  // A second tap on the Chats tab, already at the top, opens your first unread
  // chat (lib/footer-nav.ts): the first unread row as the list shows them,
  // opened exactly as a tap on the row would. With none in the list but
  // unread requests waiting, it opens Requests. Never while private mode
  // hides the rows.
  const shownEntries = iaCollapsed ? [...chatsShown, ...communitiesShown] : entries;
  const openFirstUnread = () => {
    if (privateMasked) return;
    const chat = firstUnreadChat(shownEntries);
    if (chat?.kind === "dm") navigateToConversation(chat.pubkey);
    else if (chat?.kind === "group") onOpenGroup(chat.communityId, chat.channelId);
    else if (dmTab === "primary" && requestUnreadCount > 0) setDmTab("requests");
  };
  const openFirstUnreadRef = useRef(openFirstUnread);
  openFirstUnreadRef.current = openFirstUnread;
  useEffect(() => onTabRetap("chats", "first-unread", () => openFirstUnreadRef.current()), []);

  // One row, rendered the same whether the list is flat or sectioned.
  const renderEntry = (entry: ChatEntry) => {
                // A joined relay community. Deliberately quieter than the rows
                // above: no timestamp, no unread dot, because OutpostRelay
                // carries neither and inventing them would be a lie about
                // freshness. These rows answer "which places am I in", and they
                // sit in the order the user set by dragging on the Outposts
                // page — the same order they already know.
                if (entry.kind === "outpost") {
                  const o = entry.outpost;
                  // Whole set when the community itself matches (you asked for
                  // the place, so you get the place); only the matching rooms
                  // when it survived the filter BECAUSE of a room.
                  const q = searchFilter.trim().toLowerCase();
                  const relayKey = normalizeUrl(o.url);
                  const allPins = roomsByRelay.get(relayKey) ?? [];
                  const allJoined = joinedRoomsByRelay.get(relayKey) ?? [];
                  const communityMatches =
                    !q || o.label.toLowerCase().includes(q) || o.url.toLowerCase().includes(q);
                  const pins = communityMatches
                    ? allPins
                    : allPins.filter((p) => pinDisplayLabel(p).toLowerCase().includes(q));
                  const joinedScoped = communityMatches
                    ? allJoined
                    : allJoined.filter((e) => (e.name ?? "").toLowerCase().includes(q));
                  // Pins first in pin order, then the rooms you're in by
                  // recency; unread and timestamps only where the relay
                  // actually answered. All the rules live in room-entries.ts.
                  const { rows: roomRows, overflow: roomOverflow } = buildRoomRows({
                    pins: pins
                      .filter((p) => pinDisplayLabel(p) !== TAB_LABEL.channels)
                      .map((p) => ({ channelId: p.channelId!, id: p.id, label: pinDisplayLabel(p) })),
                    joined: joinedScoped,
                    activity: roomActivity.get(relayKey) ?? null,
                    lastReadOf: (gid) => readChannelLastRead(o.url, gid),
                  });
                  const pinByPinId = new Map(pins.map((p) => [p.id, p]));
                  const outpostBlock = (
                    <>
                    <button
                      type="button"
                      onClick={() => setLocation(`/outposts/${encodeURIComponent(o.url)}`)}
                      className="w-full flex items-center gap-3 px-3 min-h-[56px] text-left transition-colors hover:bg-primary/[0.04] active:bg-primary/[0.06]"
                      data-testid={`chat-outpost-${o.url}`}
                    >
                      {(() => {
                        const showReal = isShowingRealNames();
                        const pet = showReal ? undefined : getPetname("community", o.url);
                        const photo = showReal ? undefined : petnameImageUrlSync("community", o.url);
                        if (photo) {
                          return (
                            <img
                              src={photo}
                              alt=""
                              className="w-10 h-10 shrink-0 rounded-full object-cover border border-primary/20 select-none"
                              data-testid={`petname-photo-community-${normalizeUrl(o.url).slice(0, 16)}`}
                            />
                          );
                        }
                        return pet && (pet.emoji || pet.color) ? (
                          <span
                            className="w-10 h-10 shrink-0 rounded-full border border-primary/20 flex items-center justify-center text-lg select-none"
                            style={{ backgroundColor: pet.color ?? "hsl(var(--muted))" }}
                            data-testid={`petname-avatar-community-${normalizeUrl(o.url).slice(0, 16)}`}
                          >
                            {pet.emoji ?? o.label.slice(0, 1).toUpperCase()}
                          </span>
                        ) : (
                          <Avatar className="w-10 h-10 shrink-0 border border-primary/20">
                            <AvatarImage src={o.icon || undefined} alt="" />
                            <AvatarFallback className="bg-foreground/[0.08] text-foreground/80 text-[11px]">
                              {o.label.slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                        );
                      })()}
                      {/* Name + lock only, exactly like the Outposts card. The
                          relay hostname is deliberately absent: every other row
                          in this list puts a message teaser on the second line,
                          and a URL there reads as noise, not as content. */}
                      <span className="min-w-0 flex-1 flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">{displayNameWith("community", o.url, o.label)}</span>
                        {o.private && (
                          <Lock className="w-3 h-3 shrink-0 text-amber-600/70 dark:text-amber-400/70" />
                        )}
                      </span>
                    </button>
                    {/* The rooms inside THIS community, nested under it: the
                        member's pins first (Stage 2.8), then every room they
                        are actually in (kind-10009) by recency — the Stage-3
                        "rooms as first-class entries" item. Rendered inside the
                        parent's own return rather than as sibling entries in
                        the section array, so parent and child cannot be
                        separated by a future re-sort or by the virtualization
                        in the perf plan: they were never two items to reorder.

                        DELIBERATELY the community branch only, never the group
                        branch below. A group row opens a Concord community via
                        onOpenGroup; these rooms live on a relay and open
                        /outposts/<url>?tab=channels. Hanging them under a
                        Concord row would put two different chat systems in one
                        visual container and claim a containment that isn't real.
                        The cost is honest and worth naming: when a Concord space
                        claims a relay it suppresses that relay's bare row, so a
                        room pinned there has no parent here and stays absent —
                        today's behaviour, preserved in that one case rather than
                        replaced by a wrong one.

                        Timestamps and unread dots appear ONLY when the relay
                        answered (fetchRoomActivity is connection-gated); an
                        unreached relay renders these rows silent, exactly as
                        the Stage-2.8 comment demanded before trusting a clock
                        here. Silence that says nothing still beats a confident
                        lie — the difference is we can now tell the two apart. */}
                    {roomRows.map((row) => {
                      const Icon = TAB_ICON.channels;
                      const pin = row.pinId ? pinByPinId.get(row.pinId) : undefined;
                      return (
                        <div
                          key={row.groupId}
                          className="group flex items-center border-b border-border/10"
                        >
                          {/* The indent gutter carries the rule, so "inside"
                              reads as containment rather than as a shorter row
                              that happens to sit below. Same treatment and same
                              brand ink as the hub card and the sidebar tree. */}
                          <span className="w-[52px] shrink-0 self-stretch flex items-center justify-end pr-2" aria-hidden="true">
                            <span className="h-full w-px bg-border/40" />
                          </span>
                          <button
                            type="button"
                            onClick={() => setLocation(pin ? pinUrl(pin) : `/outposts/${encodeURIComponent(o.url)}?tab=channels&channel=${encodeURIComponent(row.groupId)}`)}
                            className="flex-1 min-w-0 flex items-center gap-2 py-2.5 pr-1 text-left transition-colors hover:bg-primary/[0.04] active:bg-primary/[0.06]"
                            // The parent name lives in the accessible name, not
                            // in a subtitle: these Communities rows are all one
                            // line, which is what keeps them visually distinct
                            // from the two-line "what just happened" rows above.
                            aria-label={`${row.name} — room in ${o.label}${row.unread ? ", new messages" : ""}`}
                            title={`${row.name} — room in ${o.label}`}
                            data-testid={`chat-room-${row.groupId.slice(0, 32)}`}
                          >
                            <Icon className="w-3 h-3 shrink-0 text-foreground/60" />
                            <span className={`truncate text-sm ${row.unread ? "font-semibold text-foreground" : "text-foreground"}`}>{row.name}</span>
                            {row.unread && (
                              <span className="w-2 h-2 shrink-0 rounded-full bg-brand" data-testid={`chat-room-unread-${row.groupId.slice(0, 32)}`} />
                            )}
                          </button>
                          {typeof row.lastActivity === "number" && (
                            <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums pr-1">
                              {formatMessageTime(row.lastActivity)}
                            </span>
                          )}
                          {/* Unpin, here, because here is where the row appeared.
                              The only other pin control is back inside the
                              community's own room list, in another tab — so
                              without this the row arrives unbidden and cannot be
                              dismissed from where it showed up.

                              unpinRoomEverywhere, not unpinFeed: one pin press
                              writes TWO stores, and clearing only the shared one
                              removed this row while leaving the room pinned at
                              the top of its own list with a filled pin icon. A
                              half-unpin reads as the app ignoring you. It ends
                              by dispatching pinned-feeds-changed, which the
                              effect above already listens for, so the row
                              removes itself with no local state and the hub and
                              sidebar update in the same tick. Joined-but-unpinned
                              rows have no control here on purpose: their exit is
                              leaving the room, a decision that belongs on the
                              room's own screen, not a hover glyph in a list. */}
                          {pin && (
                            <button
                              type="button"
                              onClick={() => unpinRoomEverywhere(pin.relayUrl, pin.channelId!, pin.id)}
                              className="reveal-on-hover touch-target p-2 mr-1 shrink-0 text-muted-foreground hover:text-foreground"
                              aria-label={`Unpin ${row.name}`}
                              title="Unpin"
                              data-testid={`chat-room-unpin-${pin.id.slice(0, 32)}`}
                            >
                              <PinOff className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {roomOverflow > 0 && (
                      // An honest count, not a lie of completeness: the cap
                      // keeps a 30-room membership from burying the list, and
                      // the way in to the rest is the room list this row opens.
                      <div className="flex items-center border-b border-border/10">
                        <span className="w-[52px] shrink-0 self-stretch flex items-center justify-end pr-2" aria-hidden="true">
                          <span className="h-full w-px bg-border/40" />
                        </span>
                        <button
                          type="button"
                          onClick={() => setLocation(`/outposts/${encodeURIComponent(o.url)}?tab=channels`)}
                          className="flex-1 min-w-0 py-2 pr-1 text-left text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                          data-testid={`chat-room-overflow-${normalizeUrl(o.url).slice(0, 24)}`}
                        >
                          {roomOverflow === 1 ? "1 more room" : `${roomOverflow} more rooms`}
                        </button>
                      </div>
                    )}
                    </>
                  );
                  return <Fragment key={`outpost-${o.url}`}>{outpostBlock}</Fragment>;
                }
                if (entry.kind === "group") {
                  const g = entry.group;
                  const groupRow = (
                    <ChatListRow
                      key={`group-${g.communityId}`}
                      item={{ kind: "group", ...g, name: displayNameWith("group", g.communityId, g.name) }}
                      myPubkey={pubkey}
                      onOpenGroup={onOpenGroup}
                    />
                  );
                  return groupRow;
                }
                const conv = entry.conv;
                const profile = profiles.get(conv.pubkey) || null;
                const name = getDMDisplayName(profile, conv.pubkey);
                const isRequest = dmTab === "requests";
                const dmRow = (
                  <ChatListRow
                    key={conv.pubkey}
                    item={{ kind: "dm", ...conv }}
                    name={displayNameWith("person", conv.pubkey, name)}
                    profileName={profile?.display_name || profile?.name}
                    picture={profile?.picture}
                    nip05={profile?.nip05}
                    isSelected={selectedPubkey === conv.pubkey}
                    myPubkey={pubkey}
                isRequest={isRequest}
                    hidePreviews={hidePreviews}
                    avatarOverride={isShowingRealNames() ? undefined : { ...getPetname("person", conv.pubkey), imageUrl: petnameImageUrlSync("person", conv.pubkey) }}
                    onOpen={navigateToConversation}
                    onOpenProfile={onOpenProfile}
                    onPromote={handlePromoteToPrimary}
                    onDemote={handleDemoteToRequests}
                    onRemove={onRemoveConversation}
                    onNickname={(pk) => setPetnameTarget({ kind: "person", id: pk, realName: name })}
                    pinned={chatPrefs?.pinned.includes(conv.pubkey)}
                    onTogglePin={chatPrefs?.onTogglePin}
                    mutedChat={chatPrefs?.muted.includes(conv.pubkey)}
                    onToggleMuteChat={chatPrefs?.onToggleMute}
                  />
                );
                return dmRow;
  };

  // Four surfaces render this list: this file's desktop dropdown, mobile sheet
  // and empty state, plus the Messages page's "Your messages" card. It lives in
  // create-actions.ts so none of them can quietly fall behind the others.
  const [createOpen, setCreateOpen] = useState(false);
  const createActions = buildCreateActions({
    canCreateGroup,
    onNewChat: () => setShowNewChat(true),
    onNewSeveral,
    onNewGroup: onNewGroupChat,
    onJoinLink: () => setShowJoinLink(true),
    onScanQr: () => setShowQrScan(true),
    onFindCommunity: () => setLocation("/outposts"),
  });

  // "New chat" (menu or sheet) focuses the one search box; the keyboard and
  // the people results below it are the whole affordance.
  useEffect(() => {
    if (!showNewChat) return;
    searchInputRef.current?.focus();
    // The intent is spent once the box has focus; left set, a second
    // "New chat" would change nothing and focus nothing.
    setShowNewChat(false);
  }, [showNewChat, setShowNewChat]);
  // A pasted address is a person too: offered as a row to start the chat.
  const searchQuery = searchFilter.trim();
  const keyQuery = searchQuery.startsWith("npub1") || /^[0-9a-f]{64}$/i.test(searchQuery);
  const showPeopleResults = !privateMasked && searchQuery.length > 0 && (keyQuery || userSearchResults.length > 0 || userSearching);
  // The ⋯ menu (helpers.chatHomeMenu): every utility that used to be its own
  // control on the rail or the filter row.
  const deletedCount = hiddenConvos.size + hiddenMsgIds.size;
  const homeMenu = chatHomeMenu({ isMobile, privateMasked, hasPetnames: hasAnyPetnames(), showingRealNames: isShowingRealNames(), deletedCount });
  const headerSlot = useHeaderIdentitySlot();
  const newInTopBar = isMobile && !!headerSlot && !selectedPubkey;
  const runHomeMenu = (key: (typeof homeMenu)[number]["key"]) => {
    if (key === "private") togglePrivateMasked();
    else if (key === "refresh") doRefresh();
    else if (key === "real-names") toggleShowRealNames();
    else if (key === "deleted") setShowDeleted(true);
  };

  // The utilities menu: beside the search field on wide screens, inside its
  // right end on a phone.
  const homeMenuControl = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 touch-target"
          aria-label={privateMasked ? "Chats are hidden — more" : "More"}
          title="More"
          data-testid="button-chat-home-menu"
        >
          {privateMasked
            ? <Eye className="w-4 h-4 text-foreground" />
            : <MoreHorizontal className="w-4 h-4 text-muted-foreground/70" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="glass-dropdown min-w-[220px]">
        {homeMenu.map((item) => (
          <DropdownMenuItem
            key={item.key}
            className="gap-2.5 cursor-pointer py-2"
            onClick={() => runHomeMenu(item.key)}
            disabled={item.key === "refresh" && refreshing}
            data-testid={`menu-chat-home-${item.key}`}
          >
            {item.key === "private" && (privateMasked ? <Eye className="w-4 h-4 text-foreground" /> : <EyeOff className="w-4 h-4" />)}
            {item.key === "refresh" && (
              refreshResult === "up-to-date"
                ? <Check className="w-4 h-4 text-emerald-500" data-testid="icon-refresh-done" />
                : refreshResult === "unreachable"
                  ? <RefreshCw className="w-4 h-4 text-amber-500" data-testid="icon-refresh-unreachable" />
                  : <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            )}
            {item.key === "real-names" && <BookUser className="w-4 h-4" />}
            {item.key === "deleted" && <Archive className="w-4 h-4" />}
            <span className="text-sm">{item.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <>
      {/* No "Messages" title — the bottom nav labels this tab. Back, the
          Primary/Requests filter, refresh, and compose share ONE row (below). */}
      {/* No second search box. "New chat" used to open a "Start a new
          conversation" strip ABOVE the list's own search — two search fields
          stacked on one screen (owner, 2026-10-01: "I don't like how this
          opens up an extra search section"). The one search box now finds
          chats AND people: New chat simply focuses it. */}
      {pendingDecryptCount > 0 && (
        <div className="p-2 border-b border-border/20">
          <button
            onClick={decryptPending}
            disabled={decrypting}
            className="w-full flex items-center justify-center gap-2 rounded-full border border-foreground/25 hover:bg-foreground/[0.06] px-4 h-10 text-[14px] font-medium text-foreground transition-colors disabled:opacity-60"
            data-testid="button-decrypt-pending"
          >
            <Lock className={`w-3.5 h-3.5 ${decrypting ? "animate-pulse" : ""}`} />
            {decrypting
              ? "Decrypting…"
              : `Decrypt ${pendingDecryptCount} ${pendingDecryptCount === 1 ? "message" : "messages"}`}
          </button>
        </div>
      )}

      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-border/20 shrink-0">
        {/* NO page-level back arrow here (owner call, 2026-08-18): Chats is a
            bottom-bar root tab, and the arrow only did goBack("/") — a place
            the tab bar already goes in one tap. No messenger puts a back on
            its chat home; the one-arrow-per-screen doctrine caps at one, and a
            root tab's number is zero. Requests (a view WITHIN this list) keeps
            its own "← Requests" below — that one leaves Requests, not the
            page, and remains this screen's single arrow while it's open. */}
        {/* The Primary/Requests tab row used to live here.
            It was removed because it described the list wrongly: the body is
            already sectioned PEOPLE / GROUPS / COMMUNITIES, while the header
            offered two words that name neither. Worse, the split is a SAFETY
            boundary — "Requests" is DMs from outside your web of trust — so a
            tab row put a spam filter and a taxonomy on the same rail, and hid
            two thirds of the list to do it.
            The sections are the structure now, and requests are one row at the
            top of PEOPLE (see RequestsRow). `dmTab` survives as state, not as a
            tab: `dmTab === "requests"` is what renders the impersonation chip
            on a stranger's row, and losing that would be a silent safety
            regression rather than a layout change. */}
        {inRequestsView && !searchExpanded && (
          <button
            type="button"
            onClick={() => setDmTab("primary")}
            className="flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-2 py-1 -ml-1 rounded-lg text-sm font-medium text-foreground hover:bg-muted/50 transition-colors"
            data-testid="button-requests-back"
          >
            <ArrowLeft className="w-4 h-4" />
            Requests
          </button>
        )}
        {/* Search lives IN this row now (was its own row above it, leaving the
            two buttons floating alone in a dead band on desktop). One row:
            search stretches, refresh stays a quiet utility inboard, and New —
            the button adoption depends on — keeps the corner every messenger
            trains people to reach for. Same gate as before: the pill only
            renders once there are enough rows to be worth searching
            (communities count — someone in a dozen communities with no DMs yet
            still needs the box); below that, a spacer holds the layout. */}
        {/* Always rendered (owner call, 2026-08-15): the old ">3 rows" gate
            swapped in an invisible spacer, which read as the controls floating
            right of a dead band on fresh accounts. Every messenger shows its
            search box from day one. */}
        <SearchPill
            ref={searchInputRef}
            containerClassName="flex-1 min-w-0"
            // Search results would surface names straight through the blur —
            // the one bypass that defeats the whole shield. Disabled, and says
            // why, until revealed.
            // "Search" fits the box at rest on every width; once focused the box grows
            // and says what it finds (the full hint clipped on phones and iPads).
            placeholder={privateMasked ? "Private mode" : searchFocused ? "Chats or people…" : "Search"}
            disabled={privateMasked}
            value={privateMasked ? "" : searchFilter}
            // One value, two readers: the list filters its rows on it, and
            // Messages' people search (debounced, follows first, then the
            // network) runs on the mirror.
            onChange={(e) => { setSearchFilter(e.target.value); setNewChatInput(e.target.value); }}
            onKeyDown={(e) => { if (e.key === "Enter" && keyQuery) handleNewChat(); }}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            // Phones: the menu sits inside the field's right end, so the field
            // runs the full width of the row.
            trailing={isMobile && !searchExpanded ? homeMenuControl : undefined}
            data-testid="input-search-conversations"
          />
        {/* The way OUT of the expanded state: clears and collapses in one tap.
            onMouseDown preventDefault so the tap doesn't blur-then-miss — on
            touch the synthetic mousedown precedes both blur and click, and
            without this the button could collapse away before its own click
            lands (the ChatListRow touch-swallow lesson, from the other side). */}
        {searchExpanded && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setSearchFilter("");
              setNewChatInput("");
              setUserSearchResults([]);
              setShowNewChat(false);
              setSearchFocused(false);
              searchInputRef.current?.blur();
            }}
            className="shrink-0 min-h-[44px] md:min-h-0 px-2 text-sm font-medium text-brand hover:text-brand transition-colors"
            data-testid="button-search-cancel"
          >
            Cancel
          </button>
        )}
        {/* While the search is in use this whole cluster stands down: width,
            opacity, AND visibility collapse (visibility so the hidden buttons
            leave the focus order and a11y tree, not just the paint). -ml-1.5
            swallows the row gap so Cancel sits flush at the edge. */}
        <div
          className={`flex items-center gap-1.5 min-w-0 overflow-hidden transition-[max-width,opacity,margin,visibility] duration-200 ${
            searchExpanded ? "max-w-0 opacity-0 invisible -ml-1.5" : "max-w-72 opacity-100 visible"
          }`}
        >
          {/* min-w-0 + truncate, not shrink-0: this text shares a row with
              the search pill, and the 2.2s confirmation must never push the New
              button off-screen on a phone. */}
          {refreshResult === "up-to-date" && (
            <span className="text-[12px] text-muted-foreground min-w-0 truncate" data-testid="text-refresh-done">Up to date</span>
          )}
          {refreshResult === "unreachable" && (
            <span className="text-[12px] text-warning min-w-0 truncate" data-testid="text-refresh-unreachable">Couldn't reach — try again</span>
          )}
          {/* ONE menu for the utilities (owner call, 2026-10-01: the rail was
              "too much and clutter"). The private-mode eye, refresh, the
              real-names glance and the Deleted folder each used to be their
              own control — four rows of chrome before the first chat. The
              list of items and their order is helpers.chatHomeMenu. While
              chats are hidden the trigger wears the eye, so the way back is
              visible without opening anything. */}
          {!isMobile && homeMenuControl}
          {/* A LABELLED, FILLED CTA — not a ghost "+".
              Starting a conversation is the single most important action on an
              empty or near-empty chat home, and it was rendered as the lowest-
              emphasis control on the screen: a borderless icon in the top-right
              corner, the hardest spot to reach on a phone, with no word on it
              saying what it does. The behaviour behind it is unchanged (bottom
              drawer on touch, anchored dropdown on desktop); only its weight
              and its label are. */}
          {isMobile ? (
            // Phones: starting something new is a compose icon in the app's
            // top bar, beside search (owner, 2026-11-22: no white button on the
            // right of the search field). Only while this list is the screen:
            // it stays mounted, hidden, behind an open chat.
            newInTopBar
              ? createPortal(
                  <div className="ml-auto flex items-center">
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      aria-label="New chat"
                      title="New chat"
                      className="hit-area flex items-center justify-center w-9 h-9 rounded-full text-foreground/70 hover:text-foreground hover:bg-muted/50 transition-colors"
                      data-testid="button-new-chat"
                    >
                      <SquarePen className="w-5 h-5" />
                    </button>
                  </div>,
                  headerSlot!,
                )
              : selectedPubkey ? null : (
                <Button
                  size="sm"
                  className="h-9 gap-1.5 px-3 shrink-0 bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm"
                  onClick={() => setCreateOpen(true)}
                  data-testid="button-new-chat"
                >
                  <Plus className="w-4 h-4" />
                  New
                </Button>
              )
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="h-9 gap-1.5 px-3 shrink-0 bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm" data-testid="button-new-chat">
                  <Plus className="w-4 h-4" />
                  New
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="glass-dropdown min-w-[230px]">
                {createActions.map(({ key, testId, Icon, label, desc, run }) => (
                  <DropdownMenuItem key={key} className="items-start gap-2.5 cursor-pointer py-2" onClick={run} data-testid={`menu-${testId}`}>
                    <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-tight">{label}</span>
                      <span className="block text-xs text-muted-foreground leading-snug">{desc}</span>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* People who match the search, above the chats that do. Inline, in
          the list's own section style — not a floating box over the rows. */}
      {showPeopleResults && (
        <div className="border-b border-border/20 shrink-0 max-h-[320px] overflow-y-auto" data-testid="container-user-search-results">
          <div className="px-3 pt-3 pb-1 text-[12px] font-medium text-muted-foreground" data-testid="chat-section-people-results">People</div>
          {keyQuery && (
            <button
              type="button"
              className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] hover:bg-muted/50 transition-colors text-left cursor-pointer"
              onClick={handleNewChat}
              data-testid="button-start-chat"
            >
              <span className="w-8 h-8 rounded-full border border-border bg-muted flex items-center justify-center shrink-0"><Plus className="w-4 h-4 text-muted-foreground" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Start a chat</span>
                <span className="block text-[12px] text-muted-foreground font-mono truncate">{searchQuery.slice(0, 24)}…</span>
              </span>
            </button>
          )}
          {userSearchResults.map((result) => (
            <button
              key={result.pubkey}
              type="button"
              className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] hover:bg-muted/50 transition-colors text-left cursor-pointer"
              onClick={() => handleSelectSearchResult(result.pubkey)}
              data-testid={`button-search-result-${result.pubkey.slice(0, 8)}`}
            >
              <Avatar className="w-8 h-8 border border-border shrink-0">
                <AvatarImage src={result.picture} alt={result.displayName || result.name} />
                <AvatarFallback className="text-[10px] bg-muted text-muted-foreground">
                  {(result.displayName || result.name || "?").slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">{result.displayName || result.name || "Unknown"}</div>
                {result.nip05 ? (
                  <Nip05Badge nip05={result.nip05} pubkey={result.pubkey} className="truncate" textClassName="text-xs text-primary/60" iconClassName="w-3 h-3" />
                ) : (
                  <div className="text-[12px] text-muted-foreground font-mono truncate">
                    {nip19.npubEncode(result.pubkey).slice(0, 20)}...
                  </div>
                )}
              </div>
            </button>
          ))}
          {userSearching && (
            <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
              <RelayOutpostInlineLoader className="w-3 h-3" />
              Searching the network...
            </div>
          )}
        </div>
      )}

      {/* Messages that match, under the people who do. The search runs over
          what this device has opened, and says how many messages that was. */}
      {!privateMasked && messageSearch && (messageSearch.hits.length > 0 || searchQuery.length >= 2) && (
        <div className="border-b border-border/20 shrink-0 max-h-[360px] overflow-y-auto" data-testid="container-message-search-results">
          <div className="px-3 pt-3 pb-1 text-[12px] font-medium text-muted-foreground" data-testid="chat-section-message-results">Messages</div>
          {messageSearch.hits.map((hit) => (
            <button
              key={hit.id}
              type="button"
              className="w-full px-3 py-2 min-h-[44px] hover:bg-muted/50 transition-colors text-left cursor-pointer"
              onClick={() => onOpenMessageHit(hit.room, hit.id)}
              data-testid={`button-message-hit-${hit.id.slice(0, 8)}`}
            >
              <span className="flex items-baseline gap-2">
                <span className="text-sm font-medium truncate flex-1">{hit.chat}</span>
                <span className="text-[12px] text-muted-foreground shrink-0">{formatMessageTime(hit.timestamp)}</span>
              </span>
              <span className="block text-[12px] text-muted-foreground line-clamp-2 break-words">
                <span className="text-muted-foreground">{hit.author}: </span>
                {hit.before}<mark className="rounded-sm bg-brand/25 text-foreground px-0.5">{hit.match}</mark>{hit.after}
              </span>
            </button>
          ))}
          <p className="px-3 py-2 text-[12px] text-muted-foreground" data-testid="message-search-reach">
            {messageSearch.hits.length === 0 ? "No messages match. " : messageSearch.more > 0 ? `${messageSearch.more} more match. Type more to narrow it down. ` : ""}
            Searched {messageSearch.searched.toLocaleString()} message{messageSearch.searched === 1 ? "" : "s"} loaded on this device.
          </p>
        </div>
      )}

      {/* THE CHAT-HOME FILTER. One line, identical on desktop and mobile — the
          same chips, the same order; the line scrolls sideways rather than
          wrapping, so it can never grow into a second or third row of chrome
          (the counted chips plus the real-names toggle used to wrap into
          three). A chip carries its unread badge and nothing else: on a chat
          home the question is "where is something waiting for me", not "how
          many rows are down there". Self-hiding: `chatFilterOptions` returns
          nothing below two categories. Hidden inside Requests and the deleted
          view, both already a filtered slice. */}
      {filterOptions.length > 0 && dmTab === "primary" && !showDeleted && (
        <div
          className="flex items-center gap-1 px-3 py-2 border-b border-border/20 shrink-0 overflow-x-auto no-scrollbar md:flex-wrap md:overflow-visible"
          role="tablist"
          aria-label="Filter chats"
          data-testid="chat-filter-row"
        >
          {maskChips(filterOptions, privateMasked).map((opt) => {
            const active = activeFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setChatFilter(opt.key)}
                className={`shrink-0 flex items-center gap-1 rounded-full border px-2 min-h-[36px] text-xs font-medium transition-colors ${
                  active
                    ? "border-primary/40 bg-primary/15 text-foreground"
                    : "border-border/40 text-muted-foreground hover:text-foreground hover:bg-muted/40"
                }`}
                data-testid={`chat-filter-${opt.key}`}
              >
                {opt.label}
                {opt.unread > 0 && opt.key === "unread" && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold tabular-nums">
                    {opt.unread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* The deleted folder is a view WITHIN this list, opened from the ⋯ menu;
          this line is its single way out (the Requests view has the same
          shape). It replaced a permanent Messages/Deleted tab bar that gave a
          folder most people never open half the header. */}
      {showDeleted && (
        <div className="flex items-center gap-1 px-3 py-1.5 border-b border-border/20 shrink-0">
          <button
            type="button"
            onClick={() => setShowDeleted(false)}
            className="flex items-center gap-1.5 min-h-[44px] md:min-h-[36px] px-2 -ml-2 rounded-lg text-sm font-medium text-foreground hover:bg-muted/50 transition-colors"
            data-testid="button-deleted-back"
          >
            <ArrowLeft className="w-4 h-4" />
            Deleted
            <span className="bg-muted text-muted-foreground rounded-full px-1.5 py-0.5 text-xs leading-none tabular-nums">{deletedCount}</span>
          </button>
        </div>
      )}

      {/* Remembering where you were is most of what "getting back to your chats"
          means. The wrapper around this list is display:none'd while a thread is
          open (Messages.tsx), which zeroes the scroll box — so without this the
          list snapped to the top every single time you backed out of a
          conversation, and you had to re-find your place. Save on scroll,
          restore when the list comes back. */}
      {/* Pull-to-refresh strip: tracks the finger (no transition while the
          pull is live — the strip must feel attached to it), springs on
          release, and holds a fixed height while the refresh runs. The icon
          flips at the commit point so "far enough" is visible before letting
          go. Feedback after the collapse is the header's existing outcome
          line — same reach-honest states as the desktop button. */}
      {isMobile && (
        <div
          style={{ height: `${indicatorHeight(pullPx, refreshing)}px` }}
          className={`shrink-0 overflow-hidden flex items-end justify-center ${pulling && !refreshing ? "" : "transition-[height] duration-200"}`}
          aria-hidden="true"
          data-testid="pull-refresh-strip"
        >
          <RefreshCw
            className={`w-4 h-4 mb-3 transition-transform duration-150 ${
              refreshing
                ? "animate-spin text-foreground"
                : pullArmed(pullPx)
                  ? "rotate-180 text-foreground"
                  : "text-muted-foreground"
            }`}
          />
        </div>
      )}
      <div
        ref={listScrollRef}
        onScroll={rememberListScroll}
        className="flex-1 overflow-y-auto overscroll-contain"
        data-testid="container-conversation-list"
      >
        {/* A key that lives only in this browser, not yet backed up (never while masked). */}
        {!privateMasked && <KeyBackupNudge />}
        {/* Then, once after onboarding on a phone: get the app (it waits while the key nudge shows). */}
        {!privateMasked && pubkey && <InstallFirstCard pubkey={pubkey} className="m-3" />}
        {privateMasked ? (
          // Ahead of everything else the list can show (the deleted view, the
          // loader, notices, invites, rows): masked, none of it is drawn.
          <PrivateModeShield onShow={revealPrivateMasked} rearms={getPrivateModeSetting()} pending={privatePending} />
        ) : showDeleted ? (
          <div className="p-3 space-y-3">
            {hiddenConvos.size > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Removed conversations</p>
                <div className="space-y-1">
                  {Array.from(hiddenConvos).map((cpk) => {
                    const profile = profiles.get(cpk) || null;
                    const name = getDMDisplayName(profile, cpk);
                    return (
                      <div
                        key={cpk}
                        className="flex items-center gap-3 rounded-lg bg-muted/30 border border-border/20 overflow-hidden"
                        data-testid={`deleted-conv-${cpk.slice(0, 8)}`}
                      >
                        <button
                          className="flex-1 flex items-center gap-3 px-3 py-2.5 hover:bg-muted/50 transition-colors text-left min-w-0 cursor-pointer"
                          onClick={() => onPreviewDeletedConversation(cpk)}
                          data-testid={`button-preview-conv-${cpk.slice(0, 8)}`}
                        >
                          <Avatar className="w-8 h-8 border border-border shrink-0">
                            <AvatarImage src={profile?.picture} alt={name} />
                            <AvatarFallback className="text-[10px] bg-muted text-muted-foreground">
                              {name.slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <span className="text-sm truncate block">{name}</span>
                            <span className="text-[12px] text-muted-foreground">Tap to preview</span>
                          </div>
                        </button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="shrink-0 gap-1.5 text-xs h-7 mr-2"
                          onClick={() => handleRestoreConversation(cpk)}
                          data-testid={`button-restore-conv-${cpk.slice(0, 8)}`}
                        >
                          <Undo2 className="w-3 h-3" />
                          Restore
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {hiddenMsgIds.size > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Hidden messages</p>
                <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-muted/30 border border-border/20">
                  <EyeOff className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span className="text-sm flex-1">{hiddenMsgIds.size} message{hiddenMsgIds.size !== 1 ? "s" : ""} hidden</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0 gap-1.5 text-xs h-7"
                    onClick={onRestoreAllHiddenMessages}
                    data-testid="button-restore-all-messages"
                  >
                    <Undo2 className="w-3 h-3" />
                    Restore all
                  </Button>
                </div>
              </div>
            )}

            <div className="pt-2">
              <Button
                variant="outline"
                size="sm"
                className="w-full text-xs gap-1.5"
                onClick={handleClearAllHidden}
                data-testid="button-restore-all-deleted"
              >
                <Undo2 className="w-3 h-3" />
                Restore everything
              </Button>
            </div>
          </div>
        ) : noEncryption === "alone" ? (
          <div className="text-center py-12 px-4" data-testid="chats-no-encryption">
            <ShieldCheck className="w-10 h-10 mx-auto text-warning mb-3" />
            <p className="text-[15px] font-semibold text-foreground mb-1">This sign-in can't send private messages</p>
            <p className="text-[13px] text-muted-foreground max-w-[300px] mx-auto leading-relaxed">
              Private messages are end-to-end encrypted, and the browser extension you signed in with can't do that encryption. Sign in with one that can, such as Alby, nos2x or Nostore.
            </p>
          </div>
        ) : loading && entries.length === 0 && noEncryption === "none" ? (
          // Only take over the pane with the loader on a COLD load (nothing to
          // show yet). Once entries exist, a background refresh — the ⟳ button,
          // a reconnect, or an effect re-fire flipping `loading` true again —
          // must never blank the populated list; the spinning refresh icon is
          // the only "refreshing" signal. This is the mobile "list flashes then
          // goes blank" fix: keep cached conversations sticky across refreshes.
          // Rows the shape of real ones, so the list fills in place.
          <div className="flex flex-col">
            <ChatListSkeleton />
            {loadingTooLong && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4 self-center"
                onClick={() => loadConversations()}
                data-testid="button-retry-conversations"
              >
                <RefreshCw className="w-3 h-3 mr-1" />
                Retry
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Received group-chat invites — Accept lands you in the group and
                refreshes the merged list. Self-hides when there are none. */}
            {/* The communities stay listed for a sign-in that cannot encrypt
                messages; the notice is a card above them, not a stand-in. */}
            {noEncryption === "card" && (
              <div className="m-3 rounded-xl border border-border/40 px-4 py-3 flex items-start gap-3" data-testid="chats-no-encryption">
                <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-warning" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">This sign-in can't send private messages</p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground leading-relaxed">Your communities still work. For private messages, sign in with an extension that can encrypt, such as Alby, nos2x or Nostore.</p>
                </div>
              </div>
            )}
            {dmTab === "primary" && (
              <div className="p-2 pb-0 empty:hidden">
                {/* In Chats on every navigation (owner, 2026-10-10): the toast
                    said "Open Chats to accept it" and, under the simplified
                    navigation, the card was only in Activity. Activity keeps its
                    copy; both read one store and refresh on its change event, so
                    an invite accepted in one place leaves the other at once. */}
                <ConcordPendingInvites onAccepted={onReloadGroups} />
              </div>
            )}
            {/* People were found for this search: "No matches" under them would
                contradict the rows just above it. */}
            {nothingToShow && showPeopleResults ? null : nothingToShow ? (
              <div className="text-center py-12 px-4">
                {dmTab === "primary" ? (
                  searchFilter ? (
                    <>
                      <OttoEmpty mood="quiet" size={88} className="mx-auto mb-2 text-foreground/70" />
                      <p className="text-sm text-muted-foreground mb-1" data-testid="text-chats-empty">No matches</p>
                      <p className="text-xs text-muted-foreground">Try a different search</p>
                    </>
                  ) : (() => {
                    const startHere = (
                      <>
                        {/* Two panes, two jobs. This one is the INVENTORY, so
                            when it is empty it says what will live here — the
                            same shape the Requests tab beside it already uses.
                            The five ways to start belong to the detail pane,
                            which is the canvas and has the room for them.

                            They used to render in BOTH, so a desktop user saw
                            the identical five-item list twice, side by side, a
                            few hundred pixels apart. Not a styling slip: this
                            block was written for the phone, where the list IS
                            the whole screen and there is no second pane to
                            defer to. Which is why it stays below md. */}
                        <p className="hidden md:block max-w-xs text-sm text-muted-foreground">
                          Your chats, groups and communities will appear here
                        </p>
                        <div className="mx-auto mt-3 flex w-full max-w-[300px] flex-col gap-2 md:hidden">
                          {createActions.map(({ key, testId, Icon, label, desc, run }) => (
                            <button
                              key={key}
                              type="button"
                              onClick={run}
                              className="flex items-center gap-3 min-h-11 rounded-lg border border-border/50 bg-card/50 px-3.5 py-3 text-left transition-colors hover:bg-muted/50 cursor-pointer"
                              data-testid={`button-${testId}-empty`}
                            >
                              <Icon className="w-4 h-4 shrink-0 text-muted-foreground" />
                              <span className="min-w-0">
                                <span className="block text-sm font-medium text-foreground">{label}</span>
                                <span className="block text-xs text-muted-foreground">{desc}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </>
                    );
                    // Three stories for an empty list, never one confident one:
                    // still asking, nobody answered, or answered and empty
                    // (pages/messages/refresh-outcome.ts). Relay rests only for
                    // the third; the other two are a status, never an empty state.
                    return (
                      <div data-testid="text-chats-empty" data-reach={chatsReach}>
                        {chatsReach === "empty" ? (
                          <RelayEmpty className="px-0 py-0" title="No conversations yet" action={startHere} />
                        ) : chatsReach === "unreachable" ? (
                          <RelayReachStatus
                            status="unreachable"
                            stacked
                            className="px-0 py-0"
                            text="Couldn't reach your relays"
                            action={
                              <>
                                <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" onClick={() => loadConversations()} data-testid="button-retry-conversations-empty">
                                  <RefreshCw className="w-3 h-3 mr-1" />
                                  Try again
                                </Button>
                                {startHere}
                              </>
                            }
                          />
                        ) : (
                          <RelayReachStatus status="connecting" stacked className="px-0 py-0" text="Checking for messages…" action={startHere} />
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <>
                    <OttoEmpty mood="looking" size={88} className="mx-auto mb-3 text-foreground/70" />
                    <p className="text-sm text-muted-foreground mb-1">
                      {searchFilter ? "No matches" : "No message requests"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {searchFilter ? "Try a different search" : "Messages from people outside your network will appear here"}
                    </p>
                  </>
                )}
              </div>
            ) : (
            iaCollapsed ? (
              <>
              {/* Requests lead the list, because that is what they are: people
                  trying to reach you who are not yet in your web of trust.
                  Deliberately ONE row that opens a filtered view rather than
                  an inline section — a stranger's name and message preview
                  rendered among your friends is the thing the split exists
                  to prevent, and it is a spam-and-abuse surface. */}
              {showRequestsRow && (
                <RequestsRow
                  total={totalRequestCount}
                  unread={requestUnreadCount}
                  onOpen={() => setDmTab("requests")}
                />
              )}
              {chatsShown.map(renderEntry)}
              {communitiesShown.length > 0 && (
                <div key="communities">
                  {/* The label is dropped when the chip has already named the
                      category — the same word twice. Under All it is what
                      separates places from conversations, so it stays. */}
                  {activeFilter === "all" && (
                    <div className="px-3 pt-3 pb-1 text-[12px] font-medium text-muted-foreground" data-testid="chat-section-communities">
                      Communities
                    </div>
                  )}
                  {communitiesShown.map(renderEntry)}
                </div>
              )}
              </>
            ) : (
              entries.map(renderEntry)
            )
            )}
          </>
        )}
        {/* Requests from senders your network has flagged are not listed until
            asked for, and then without what they wrote. */}
        {inRequestsView && !privateMasked && flaggedRequestCount > 0 && (
          <div className="px-3 py-3 flex flex-col items-center gap-1 text-center border-t border-border/20" data-testid="requests-flagged">
            <button
              type="button"
              onClick={() => setShowFlaggedRequests(!showFlaggedRequests)}
              className="min-h-[44px] md:min-h-[36px] px-3 rounded-full border border-border/60 text-[12px] text-muted-foreground hover:text-foreground hover:border-border transition-colors"
              aria-expanded={showFlaggedRequests}
              data-testid="button-requests-flagged"
            >
              {showFlaggedRequests ? "Hide" : "Show"} {flaggedRequestCount} from {flaggedRequestCount === 1 ? "a sender" : "senders"} your network flagged
            </button>
            {!showFlaggedRequests && (
              <p className="text-[12px] text-muted-foreground">People you trust have reported {flaggedRequestCount === 1 ? "this account" : "these accounts"}.</p>
            )}
          </div>
        )}
        {/* The way back to older messages: the list above is the newest only.
            Never while masked or in the deleted view. Three honest endings:
            more to load, relays that didn't answer, and the real beginning. */}
        {olderMessages && !privateMasked && !showDeleted && olderCanExist({ createdHere: isNewAccount(pubkey), nothingToShow, reach: chatsReach }) && (
          <div className="px-3 py-4 flex flex-col items-center gap-1 text-center" data-testid="chats-older">
            {olderMessages.status === "done" ? (
              <p className="text-[12px] text-muted-foreground" data-testid="chats-older-done">That's all your messages.</p>
            ) : olderMessages.status === "loading" ? (
              <p className="text-xs text-muted-foreground" data-testid="chats-older-loading">
                {olderMessages.opening > 0 ? `Opening ${olderMessages.opening} message${olderMessages.opening === 1 ? "" : "s"}…` : "Looking further back…"}
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={olderMessages.onLoad}
                  className="min-h-[44px] px-4 rounded-full border border-border/60 text-sm text-muted-foreground hover:text-foreground hover:border-border transition-colors"
                  data-testid="button-chats-older"
                >
                  {olderMessages.status === "unreached" ? "Try again" : "Load older messages"}
                </button>
                <p className="text-[12px] text-muted-foreground" data-testid="chats-older-note">
                  {olderMessages.status === "unreached"
                    ? "Your relays didn't answer, so nothing older could be checked."
                    : olderMessages.backTo
                      ? `Everything since ${new Date(olderMessages.backTo * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} is here.`
                      : "Only your newest messages are loaded."}
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Mobile: the same options as desktop, but brought down to the thumb.
          The "+" lives in the top-right corner — the hardest place to reach on a
          phone — so the CHOICES open at the bottom rather than under the finger
          that opened them. Desktop keeps its anchored dropdown.

          Drawer, not Sheet. A bottom Sheet only closes via its X or the overlay
          — no drag — so the sheet felt stuck to anyone who reached for the swipe
          every other app has trained them to use. vaul's Drawer gives
          drag-to-dismiss (and the grab handle that advertises it) for free, and
          the app already uses it for the invite picker, so this adopts the
          existing convention rather than inventing one. */}
      {isMobile && (
        <Drawer open={createOpen} onOpenChange={setCreateOpen}>
          <DrawerContent className="max-h-[85vh] overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]" data-testid="chat-create-sheet">
            {/* Same treatment as every other section header in the app
                (DETAILS · CIRCLE · CONNECT WITH …): small, tracked, accent ink.
                It was reading as a page title in plain white, which made a
                sheet of five equal choices look like a screen of its own. */}
            <DrawerTitle className="text-[17px] font-semibold text-foreground mb-3">Start something new</DrawerTitle>
            <div className="flex flex-col gap-2">
              {createActions.map(({ key, testId, Icon, label, desc, run }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setCreateOpen(false); run(); }}
                  className="flex items-center gap-3 min-h-[52px] rounded-xl border border-border/50 bg-card/50 px-3.5 py-3 text-left transition-colors active:bg-muted/60"
                  data-testid={`sheet-${testId}`}
                >
                  {/* dark: variants are not optional here. In dark mode
                      --primary is 0 0% 95% — near-white, which is right for a
                      solid button (the white Follow) and wrong for an accent:
                      bare text-primary rendered these five icons as grey discs
                      with white glyphs. Outpost brand (2026-11-16): grey discs, ink glyphs. */}
                  <span className="flex items-center justify-center w-9 h-9 shrink-0 rounded-full bg-foreground/[0.06] text-foreground">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{label}</span>
                    <span className="block text-xs text-muted-foreground">{desc}</span>
                  </span>
                </button>
              ))}
            </div>
          </DrawerContent>
        </Drawer>
      )}

      {petnameTarget && (
        <PetnameDialog
          open={!!petnameTarget}
          onOpenChange={(open) => { if (!open) setPetnameTarget(null); }}
          kind={petnameTarget.kind}
          id={petnameTarget.id}
          realName={petnameTarget.realName}
        />
      )}
    </>
  );
}
