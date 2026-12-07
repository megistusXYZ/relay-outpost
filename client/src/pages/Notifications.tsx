import { useMemo, useState, useCallback, useEffect, useRef, memo, createContext, useContext } from "react";
import { OttoEmpty } from "@/components/OttoEmpty";
import { nip19 } from "nostr-tools";
import { Link, useLocation } from "wouter";
import { use$ } from "applesauce-react/hooks";
import { eventStore } from "@/lib/nostr";
import { useDeletedEvents, deletedByAuthor } from "@/lib/deleted-events";
import { watchDeletionsFor } from "@/lib/deletion-watch-live";
import { KIND_METADATA, KIND_COMMENT, getDisplayName, getAvatarUrl, formatNpub, shortenNpub } from "@/lib/nostr-helpers";
import { extractExternalAnchor } from "@/lib/external-id";
import { useNotifications } from "@/contexts/NotificationContext";
import { isMutedPubkey, isMutedByWord } from "@/lib/spam-filter";
import { useMuteVersion } from "@/hooks/use-mute-version";
import { useReplyPlace } from "@/hooks/use-reply-place";
import { showInActivity } from "@/lib/activity-people";
import { markAcceptedSeen, checkPendingJoins } from "@/lib/join-requests";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { useNostrMuteList } from "@/hooks/use-nostr-mute-list";
import { useToast } from "@/hooks/use-toast";
import { ReportDialog } from "@/components/ReportDialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { PageTabs } from "@/components/PageTabs";
import { onTabRetap } from "@/lib/tab-retap";
import { firstUnreadSection } from "@/lib/activity-first-unread";
import { ConcordActivityMentions } from "@/components/concord/ConcordActivityMentions";
import { MessageSquare, Heart, Repeat, UserPlus, AtSign, CheckCheck, ChevronDown, ChevronRight, LifeBuoy, ShieldAlert, VolumeX, Flag, DoorOpen, Globe } from "lucide-react";
import { AdmissionQueue } from "@/components/AdmissionQueue";
import { SweepNoticeCard } from "@/components/SweepNoticeCard";
import { useNeedsYou } from "@/contexts/NeedsYouContext";
import { ReportsQueue } from "@/components/ReportsQueue";
import { ConcordPendingInvites } from "@/components/concord/ConcordPendingInvites";
import { BadgesWaitingCard } from "@/components/BadgesWaitingCard";
import { useIaCollapsed } from "@/lib/ia-prefs";
import { NAV_TITLES } from "@/lib/nav-destinations";
import { BtcZapIcon } from "@/components/NostrPost";
import { formatDistanceToNow, isToday, isYesterday, isThisWeek, isThisMonth, format } from "date-fns";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { useMentionNames, useKnownNames } from "@/hooks/use-mention-names";
import { useFollowerStanding } from "@/hooks/use-follower-standing";
import { useFollowAction } from "@/hooks/use-follow-action";
import { followerTrustWords, sharedFollowersLine, followerCountsInBadge, offersFollowBack } from "@/lib/follower-standing";
import { notificationPreview } from "@/lib/notification-preview";
import { useWiderNetwork } from "@/lib/network-mode";
import { inYourSpace } from "@/lib/your-space";

const TYPE_CONFIG = {
  accepted: { icon: DoorOpen, label: "accepted you into the community", color: "text-success dark:text-emerald-400", bgAccent: "bg-emerald-500/15 dark:bg-emerald-500/10", borderAccent: "border-emerald-500/30 dark:border-emerald-500/20", dotColor: "bg-emerald-500 dark:bg-emerald-400", chevDark: "dark:text-emerald-400" },
  reply: { icon: MessageSquare, label: "replied to you", color: "text-blue-600 dark:text-blue-400", bgAccent: "bg-blue-500/15 dark:bg-blue-500/10", borderAccent: "border-blue-500/30 dark:border-blue-500/20", dotColor: "bg-blue-500 dark:bg-blue-400", chevDark: "dark:text-blue-400" },
  mention: { icon: AtSign, label: "mentioned you", color: "text-brand", bgAccent: "bg-brand/15 dark:bg-brand/10", borderAccent: "border-brand/30 dark:border-brand/20", dotColor: "bg-brand", chevDark: "" },
  reaction: { icon: Heart, label: "reacted to your post", color: "text-red-600 dark:text-red-400", bgAccent: "bg-red-500/15 dark:bg-red-500/10", borderAccent: "border-red-500/30 dark:border-red-500/20", dotColor: "bg-red-500 dark:bg-red-400", chevDark: "dark:text-red-400" },
  repost: { icon: Repeat, label: "reposted your post", color: "text-success dark:text-green-400", bgAccent: "bg-green-500/15 dark:bg-green-500/10", borderAccent: "border-green-500/30 dark:border-green-500/20", dotColor: "bg-green-500 dark:bg-green-400", chevDark: "dark:text-green-400" },
  zap: { icon: BtcZapIcon, label: "zapped you", color: "text-warning", bgAccent: "bg-amber-500/15 dark:bg-amber-500/10", borderAccent: "border-amber-500/30 dark:border-amber-500/20", dotColor: "bg-amber-500 dark:bg-amber-400", chevDark: "dark:text-amber-400" },
  follow: { icon: UserPlus, label: "followed you", color: "text-cyan-600 dark:text-cyan-400", bgAccent: "bg-cyan-500/15 dark:bg-cyan-500/10", borderAccent: "border-cyan-500/30 dark:border-cyan-500/20", dotColor: "bg-cyan-500 dark:bg-cyan-400", chevDark: "dark:text-cyan-400" },
  ticket: { icon: LifeBuoy, label: "replied to your ticket", color: "text-teal-600 dark:text-teal-400", bgAccent: "bg-teal-500/15 dark:bg-teal-500/10", borderAccent: "border-teal-500/30 dark:border-teal-500/20", dotColor: "bg-teal-500 dark:bg-teal-400", chevDark: "dark:text-teal-400" },
};

type NotifType = keyof typeof TYPE_CONFIG;

// Light mode is calm (owner, 2026-10-08; LIGHT_MODE.md: Ember is for
// actions, links and what's new): a category keeps its colour on its small
// icon only — headers and borders are neutral, "new" markers Ember.
// Dark mode does not change: each of these keeps the category's dark: classes.
const darkOnly = (cls: string) => cls.split(" ").filter((c) => c.startsWith("dark:")).join(" ");

const AGGREGATABLE_TYPES = new Set<string>(["reaction", "repost", "zap"]);

function getTargetEventId(notification: any): string | null {
  const eTag = notification.event?.tags?.find((t: string[]) => t[0] === "e");
  return eTag?.[1] || null;
}

interface AggregatedGroup {
  key: string;
  targetEventId: string;
  items: any[];
  latestTimestamp: number;
  hasUnread: boolean;
}

function aggregateNotifications(items: any[]): (any | AggregatedGroup)[] {
  const result: (any | AggregatedGroup)[] = [];
  const targetGroups = new Map<string, AggregatedGroup>();

  for (const notif of items) {
    if (!AGGREGATABLE_TYPES.has(notif.type)) {
      result.push(notif);
      continue;
    }
    const targetId = getTargetEventId(notif);
    if (!targetId) {
      result.push(notif);
      continue;
    }

    const groupKey = `${notif.type}-${targetId}`;
    if (!targetGroups.has(groupKey)) {
      const group: AggregatedGroup = {
        key: groupKey,
        targetEventId: targetId,
        items: [],
        latestTimestamp: 0,
        hasUnread: false,
      };
      targetGroups.set(groupKey, group);
      result.push(group);
    }
    const group = targetGroups.get(groupKey)!;
    group.items.push(notif);
    if (notif.timestamp > group.latestTimestamp) group.latestTimestamp = notif.timestamp;
    if (!notif.read) group.hasUnread = true;
  }

  return result;
}

function isAggregatedGroup(item: any): item is AggregatedGroup {
  return item && "targetEventId" in item && "items" in item && Array.isArray(item.items);
}

const ProfileName = memo(function ProfileName({ pubkey }: { pubkey: string }) {
  const profile = use$(() => eventStore.replaceable(KIND_METADATA, pubkey), [pubkey]);
  const name = useMemo(() => {
    if (profile) {
      const n = getDisplayName(profile, "");
      if (n) return n;
    }
    return shortenNpub(formatNpub(pubkey));
  }, [profile, pubkey]);
  return <span className="font-medium">{name}</span>;
});

const AggregatedNotificationItem = memo(function AggregatedNotificationItem({ group, type, onRead }: { group: AggregatedGroup; type: NotifType; onRead: (id: string) => void }) {
  const [, setLocation] = useLocation();
  const config = TYPE_CONFIG[type];
  const Icon = config.icon;
  const items = group.items;
  const uniquePubkeys = useMemo(() => {
    const seen = new Set<string>();
    const pks: string[] = [];
    for (const item of items) {
      if (!seen.has(item.fromPubkey)) {
        seen.add(item.fromPubkey);
        pks.push(item.fromPubkey);
      }
    }
    return pks;
  }, [items]);

  const displayPubkeys = uniquePubkeys.slice(0, 3);
  const remainingCount = uniquePubkeys.length - displayPubkeys.length;

  const timeAgo = useMemo(() => {
    try {
      return formatDistanceToNow(new Date(group.latestTimestamp * 1000), { addSuffix: true });
    } catch {
      return "";
    }
  }, [group.latestTimestamp]);

  const threadLink = useMemo(() => {
    const firstItem = items[0];
    const eTag = firstItem?.event?.tags?.find((t: string[]) => t[0] === "e");
    const relayHint = eTag?.[2];
    const base = `/thread/${group.targetEventId}`;
    const params = new URLSearchParams();
    if (relayHint && relayHint.startsWith("wss://")) {
      params.set("relay", relayHint);
    }
    if (type === "reaction" || type === "repost" || type === "zap") {
      params.set("ntype", type);
      if (uniquePubkeys.length === 1) params.set("by", uniquePubkeys[0]);
      else if (firstItem?.fromPubkey) params.set("by", firstItem.fromPubkey);
    }
    if (type === "reaction" && firstItem?.event?.content) {
      params.set("emoji", firstItem.event.content);
    }
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  }, [group.targetEventId, items, type, uniquePubkeys]);

  const actionLabel = useMemo(() => {
    if (type === "reaction") return "reacted to your post";
    if (type === "repost") return "reposted your post";
    if (type === "zap") return "zapped you";
    return config.label;
  }, [type, config.label]);

  // The first repost that carries a copy of the note, with its tagged people named.
  const repostRaw = type === "repost" ? (items.find((item: any) => notificationPreview("repost", item.event?.content, () => null))?.event?.content ?? "") : "";
  const repostNames = useMentionNames(repostRaw);
  const repostedContent = useMemo(
    () => (repostRaw ? notificationPreview("repost", repostRaw, repostNames) : null),
    [repostRaw, repostNames],
  );

  const handleClick = useCallback(() => {
    for (const item of items) {
      if (!item.read) onRead(item.id);
    }
    setLocation(threadLink);
  }, [items, onRead, threadLink, setLocation]);

  return (
    <div
      // Read rows stay at full strength: the unread dot on the avatar tells the two apart.
      className="flex items-start gap-3 p-3 sm:p-3.5 transition-colors cursor-pointer rounded-lg hover:bg-muted/10"
      onClick={handleClick}
      data-unread={group.hasUnread ? "true" : undefined}
      data-testid={`notification-aggregated-${group.key}`}
    >
      <div className="relative shrink-0">
        <div className="flex -space-x-2">
          {displayPubkeys.map((pk) => (
            <AggregatedAvatar key={pk} pubkey={pk} />
          ))}
          {remainingCount > 0 && (
            <div className="w-8 h-8 rounded-full bg-muted border-2 border-background flex items-center justify-center z-10">
              <span className="text-xs font-semibold text-muted-foreground">+{remainingCount}</span>
            </div>
          )}
        </div>
        <div className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full ${config.bgAccent} border ${config.borderAccent} flex items-center justify-center z-20`}>
          <Icon className={`w-2 h-2 ${config.color}`} />
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap text-[13px]">
          {displayPubkeys.map((pk, i) => (
            <span key={pk}>
              <ProfileName pubkey={pk} />
              {i < displayPubkeys.length - 1 && <span className="text-foreground">, </span>}
            </span>
          ))}
          {remainingCount > 0 && (
            <span className="text-foreground">and {remainingCount} other{remainingCount > 1 ? "s" : ""}</span>
          )}
          <span className="text-[13px] text-muted-foreground">{actionLabel}</span>
          {group.hasUnread && (
            <span className={`w-1.5 h-1.5 rounded-full bg-brand ${darkOnly(config.dotColor)} shrink-0`} />
          )}
        </div>
        {repostedContent && (
          <p className="text-[14px] text-foreground mt-0.5 line-clamp-2 leading-relaxed">
            {repostedContent}
          </p>
        )}
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="text-[12px] text-muted-foreground">{timeAgo}</span>
        </div>
      </div>
    </div>
  );
});

/** Where each new follower stands with you; provided by the page (hooks/use-follower-standing.ts). */
const FollowerInfo = createContext<ReturnType<typeof useFollowerStanding> | null>(null);

/**
 * On a "followed you" row (owner, 2026-10-18): how your network sees them, in
 * words, who you follow that follows them too (names and faces), and Follow
 * back for the ones your network trusts or knows.
 */
function FollowerStandingLine({ pubkey }: { pubkey: string }) {
  const info = useContext(FollowerInfo);
  const shared = info ? info.sharedOf(pubkey) : [];
  const nameOf = useKnownNames(shared.slice(0, 2));
  const { follow, isFollowing, pending, canFollow } = useFollowAction();
  if (!info) return null;
  const standing = info.standingOf(pubkey);
  const words = followerTrustWords(standing);
  const line = sharedFollowersLine(shared.slice(0, 2).map((pk) => nameOf(pk) ?? shortenNpub(formatNpub(pk))), shared.length);
  const text = [words, words && line ? line.charAt(0).toLowerCase() + line.slice(1) : line].filter(Boolean).join(" · ");
  const followBack = canFollow && offersFollowBack(standing, isFollowing(pubkey));
  if (!text && !followBack) return null;
  return (
    <div className="mt-1 flex items-center gap-2 flex-wrap" data-testid="follower-standing" data-standing={standing}>
      {shared.length > 0 && (
        <span className="flex -space-x-1.5 shrink-0" aria-hidden="true">
          {shared.slice(0, 3).map((pk) => <SharedFace key={pk} pubkey={pk} />)}
        </span>
      )}
      {text && <span className="text-[13px] text-muted-foreground min-w-0" data-testid="follower-standing-words">{text}</span>}
      {followBack && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); void follow(pubkey); }}
          disabled={pending.has(pubkey)}
          className="min-h-[44px] sm:min-h-0 sm:h-7 px-3 rounded-full border border-border/60 text-[12px] font-medium hover:bg-foreground/[0.05] disabled:opacity-50"
          data-testid="button-follow-back"
        >
          Follow back
        </button>
      )}
    </div>
  );
}

const SharedFace = memo(function SharedFace({ pubkey }: { pubkey: string }) {
  const profile = use$(() => eventStore.replaceable(KIND_METADATA, pubkey), [pubkey]);
  const avatarUrl = profile ? getAvatarUrl(profile) : undefined;
  const name = profile ? getDisplayName(profile, "") : "";
  return (
    <Avatar className="w-4 h-4 border border-background">
      <AvatarImage src={avatarUrl} />
      <AvatarFallback className="text-[7px] bg-muted">{(name || "?")[0]?.toUpperCase()}</AvatarFallback>
    </Avatar>
  );
});

/** Followers with no ties to you whom your network doesn't trust (and flagged
 *  accounts): one folded row, opened by hand, not counted in the badge. */
function OutsideNetworkFollowers({ items, onRead }: { items: any[]; onRead: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="rounded-xl border border-border/25 bg-muted/[0.04]" data-testid="outside-network-followers">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2.5 px-3.5 py-3 text-left min-h-[44px]"
        aria-expanded={open}
        data-testid="button-outside-network-followers"
      >
        <UserPlus className="w-4 h-4 text-muted-foreground shrink-0" />
        <span className="flex-1 text-[12px] text-muted-foreground">
          From outside your network — {items.length} {items.length === 1 ? "new follower" : "new followers"} your network doesn't know
        </span>
        <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground/50 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="px-1 pb-2 space-y-0.5">
          {items.slice(0, 100).map((notif) => (
            <NotificationItem key={notif.id} notification={notif} onRead={onRead} />
          ))}
        </div>
      )}
    </div>
  );
}

const AggregatedAvatar = memo(function AggregatedAvatar({ pubkey }: { pubkey: string }) {
  const profile = use$(() => eventStore.replaceable(KIND_METADATA, pubkey), [pubkey]);
  const name = useMemo(() => {
    if (profile) {
      const n = getDisplayName(profile, "");
      if (n) return n;
    }
    return shortenNpub(formatNpub(pubkey));
  }, [profile, pubkey]);
  const avatarUrl = profile ? getAvatarUrl(profile) : undefined;
  const profileUrl = useMemo(() => {
    try { return `/profile/${nip19.npubEncode(pubkey)}`; } catch { return "#"; }
  }, [pubkey]);

  return (
    <Link href={profileUrl} onClick={(e: React.MouseEvent) => e.stopPropagation()} data-testid={`notification-agg-avatar-${pubkey.slice(0, 8)}`}>
      <Avatar className="w-8 h-8 border-2 border-background">
        <AvatarImage src={avatarUrl} />
        <AvatarFallback className="text-[10px] bg-muted">{name[0]?.toUpperCase()}</AvatarFallback>
      </Avatar>
    </Link>
  );
});

/** Interactions from people outside your space while the wider network is
 *  off: one folded row, opened by hand. Plain words; the rows inside are the
 *  ordinary notification rows. */
function OutsideSpaceSection({ items, onRead }: { items: any[]; onRead: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="rounded-xl border border-border/25 bg-muted/[0.04]" data-testid="outside-space-section">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2.5 px-3.5 py-3 text-left min-h-[44px]"
        aria-expanded={open}
        data-testid="button-outside-space-toggle"
      >
        <Globe className="w-4 h-4 text-muted-foreground/60 shrink-0" />
        <span className="flex-1 text-[12px] text-muted-foreground">
          From outside your space — {items.length} {items.length === 1 ? "interaction" : "interactions"} from people you don't follow
        </span>
        <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground/50 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="px-1 pb-2 space-y-0.5">
          {items.slice(0, 50).map((notif) => (
            <NotificationItem key={notif.id} notification={notif} onRead={onRead} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Replies and mentions from people with no ties to the account
 * (lib/reply-standing.ts): kept, closed by default, never counted. One group
 * per person, with a way to let that person through from now on.
 */
function NoTiesSection({ items, onRead }: { items: any[]; onRead: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const { pubkey } = useNostrAuth();
  if (items.length === 0) return null;
  const byAuthor = new Map<string, any[]>();
  for (const n of items) byAuthor.set(n.fromPubkey, [...(byAuthor.get(n.fromPubkey) || []), n]);
  return (
    <div className="rounded-xl border border-border/25 bg-muted/[0.04]" data-testid="no-ties-section">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2.5 px-3.5 py-3 text-left min-h-[44px]"
        aria-expanded={open}
        data-testid="button-no-ties-toggle"
      >
        <span className="flex-1 text-[12px] text-muted-foreground">
          From people with no ties to you — {items.length} {items.length === 1 ? "reply or mention" : "replies and mentions"}
        </span>
        <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground/50 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="px-1 pb-2">
          {[...byAuthor.entries()].slice(0, 50).map(([author, notifs]) => (
            <div key={author} className="pb-1" data-testid={`no-ties-person-${author.slice(0, 8)}`}>
              <div className="space-y-0.5">
                {notifs.slice(0, 5).map((notif) => (
                  <NotificationItem key={notif.id} notification={notif} onRead={onRead} />
                ))}
              </div>
              <div className="flex justify-end px-2.5">
                <button
                  type="button"
                  onClick={() => { if (pubkey) showInActivity(pubkey, author); }}
                  className="touch-target text-[12px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  data-testid={`button-show-in-activity-${author.slice(0, 8)}`}
                >
                  Show in Activity
                </button>
              </div>
            </div>
          ))}
          <p className="px-2.5 pt-1 text-[12px] text-muted-foreground">
            Kept here and never counted. Following someone, or choosing Show in Activity, lets their replies through.
          </p>
        </div>
      )}
    </div>
  );
}

function FilteredSpamSection({ items }: { items: any[] }) {
  const [open, setOpen] = useState(false);
  const [reportEvent, setReportEvent] = useState<any | null>(null);
  const { mutePubkey: muteAndPublish } = useNostrMuteList();
  const { toast } = useToast();

  if (items.length === 0) return null;

  // One row per AUTHOR (newest content shown) — five identical airdrop blasts
  // from one key are one decision, not five.
  const byAuthor = new Map<string, any[]>();
  for (const n of items) {
    byAuthor.set(n.fromPubkey, [...(byAuthor.get(n.fromPubkey) || []), n]);
  }

  return (
    <div className="rounded-xl border border-border/25 bg-muted/[0.04]" data-testid="filtered-spam-section">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2.5 px-3.5 py-3 text-left min-h-[44px]"
        aria-expanded={open}
        data-testid="button-filtered-spam-toggle"
      >
        <ShieldAlert className="w-4 h-4 text-muted-foreground shrink-0" />
        <span className="flex-1 text-[12px] text-muted-foreground">
          Filtered — {items.length} likely spam {items.length === 1 ? "mention" : "mentions"} from accounts outside your network
        </span>
        <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground/50 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-1.5">
          {[...byAuthor.entries()].map(([author, notifs]) => (
            <FilteredSpamRow
              key={author}
              author={author}
              notifs={notifs}
              onMute={async () => {
                await muteAndPublish(author);
                toast({ title: "Muted", description: "They can't reach your notifications anymore — synced to your mute list." });
              }}
              onReport={() => setReportEvent(notifs[0].event)}
            />
          ))}
          <p className="px-1 pt-1 text-[12px] text-muted-foreground">
            Filtered, never deleted — muting publishes to your mute list so every app you use honors it.
          </p>
        </div>
      )}

      {reportEvent && (
        <ReportDialog open={!!reportEvent} onOpenChange={(o) => { if (!o) setReportEvent(null); }} event={reportEvent} />
      )}
    </div>
  );
}

function FilteredSpamRow({ author, notifs, onMute, onReport }: { author: string; notifs: any[]; onMute: () => Promise<void>; onReport: () => void }) {
  const profile = use$(() => eventStore.replaceable(KIND_METADATA, author), [author]);
  const [muting, setMuting] = useState(false);
  const [muted, setMuted] = useState(false);
  const name = profile ? getDisplayName(profile, shortenNpub(formatNpub(author))) : shortenNpub(formatNpub(author));
  const avatarUrl = profile ? getAvatarUrl(profile) : undefined;
  const newest = notifs[0];
  const spamNames = useMentionNames(newest?.event?.content || "");

  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-border/20 bg-background/40 px-2.5 py-2" data-testid={`filtered-spam-${author.slice(0, 8)}`}>
      <Avatar className="w-7 h-7 shrink-0">
        {avatarUrl && <AvatarImage src={avatarUrl} />}
        <AvatarFallback className="text-[10px]">{name.slice(0, 2)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium truncate">
          {name}
          {notifs.length > 1 && <span className="ml-1.5 text-[12px] text-muted-foreground">×{notifs.length}</span>}
        </p>
        <p className="text-[14px] text-foreground truncate">{notificationPreview(newest.type ?? "mention", newest.event?.content, spamNames)}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {muted ? (
          <span className="text-[13px] text-muted-foreground px-2">Muted</span>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            className="min-h-[36px] px-3 text-[13px]"
            disabled={muting}
            onClick={async () => { setMuting(true); try { await onMute(); setMuted(true); } finally { setMuting(false); } }}
            data-testid={`button-spam-mute-${author.slice(0, 8)}`}
          >
            <VolumeX className="w-3.5 h-3.5 mr-1" />Mute
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="min-h-[36px] px-3 text-[13px] text-muted-foreground hover:text-red-500"
          onClick={onReport}
          data-testid={`button-spam-report-${author.slice(0, 8)}`}
        >
          <Flag className="w-3.5 h-3.5 mr-1" />Report
        </Button>
      </div>
    </div>
  );
}

const NotificationItem = memo(function NotificationItem({ notification, onRead }: { notification: any; onRead: (id: string) => void }) {
  const [, setLocation] = useLocation();
  const { pubkey: myPubkeyForSeen } = useNostrAuth();
  const profile = use$(() => eventStore.replaceable(KIND_METADATA, notification.fromPubkey), [notification.fromPubkey]);

  const displayName = useMemo(() => {
    // Acceptance rows are about a COMMUNITY, not a person — the synthetic
    // event carries the community name as its content.
    if (notification.type === "accepted") return notification.event?.content || "A community";
    if (profile) {
      const name = getDisplayName(profile, "");
      if (name) return name;
    }
    return shortenNpub(formatNpub(notification.fromPubkey));
  }, [profile, notification.fromPubkey, notification.type, notification.event]);

  const avatarUrl = profile ? getAvatarUrl(profile) : undefined;
  const config = TYPE_CONFIG[notification.type as NotifType];
  const Icon = config.icon;

  const zapAmountLabel = useMemo(() => {
    if (notification.type !== "zap") return null;
    const tags = notification.event.tags || [];
    const amountTag = tags.find((t: string[]) => t[0] === "amount");
    if (amountTag?.[1]) {
      const msats = parseInt(amountTag[1], 10);
      if (!isNaN(msats) && msats > 0) return `zapped you ${Math.floor(msats / 1000).toLocaleString()} sats`;
    }
    const bolt11Tag = tags.find((t: string[]) => t[0] === "bolt11");
    if (bolt11Tag?.[1]) {
      const match = bolt11Tag[1].match(/lnbc(\d+)([munp]?)/i);
      if (match) {
        const num = parseInt(match[1]);
        const unit = match[2] || "";
        const btc = unit === "m" ? num / 1000 : unit === "u" ? num / 1000000 : unit === "n" ? num / 1000000000 : unit === "p" ? num / 1000000000000 : num;
        const sats = Math.round(btc * 100_000_000);
        if (sats > 0) return `zapped you ${sats.toLocaleString()} sats`;
      }
    }
    const descTag = tags.find((t: string[]) => t[0] === "description");
    if (descTag?.[1]) {
      try {
        const zapReq = JSON.parse(descTag[1]);
        const amtTag = zapReq.tags?.find((t: string[]) => t[0] === "amount");
        if (amtTag?.[1]) {
          const msats = parseInt(amtTag[1], 10);
          if (!isNaN(msats) && msats > 0) return `zapped you ${Math.floor(msats / 1000).toLocaleString()} sats`;
        }
      } catch {}
    }
    return null;
  }, [notification.type, notification.event.tags]);

  // External-discussion comment (kind-1111): a reply → "replied to your comment
  // on <host>"; a pure @-mention → "mentioned you in a discussion on <host>".
  // The host is derived from the comment's own normalized anchor (its I-tag),
  // never author-supplied text — phishing-safe.
  const externalCommentLabel = useMemo(() => {
    if (notification.event.kind !== KIND_COMMENT) return null;
    if (notification.type !== "reply" && notification.type !== "mention") return null;
    const anchor = extractExternalAnchor(notification.event);
    let host = "";
    try { if (anchor) host = new URL(anchor).hostname.replace(/^www\./, ""); } catch {}
    if (notification.type === "mention") {
      return host ? `mentioned you in a discussion on ${host}` : "mentioned you in a discussion";
    }
    return host ? `replied to your comment on ${host}` : "replied to your comment";
  }, [notification.type, notification.event]);

  const timeAgo = useMemo(() => {
    try {
      return formatDistanceToNow(new Date(notification.timestamp * 1000), { addSuffix: true });
    } catch {
      return "";
    }
  }, [notification.timestamp]);

  const profileUrl = useMemo(() => {
    try {
      return `/profile/${nip19.npubEncode(notification.fromPubkey)}`;
    } catch {
      return "#";
    }
  }, [notification.fromPubkey]);

  const previewNames = useMentionNames(notification.event.content || "");
  const contentPreview = useMemo(
    () => notificationPreview(notification.type, notification.event.content, previewNames),
    [notification.event.content, notification.type, previewNames],
  );

  const destination = useMemo(() => {
    if (notification.type === "accepted") {
      const relay = notification.event.tags?.find((t: string[]) => t[0] === "r")?.[1];
      return relay ? `/outposts/${encodeURIComponent(relay)}?tab=chat` : null;
    }
    if (notification.type === "follow") return profileUrl;
    if (notification.type === "ticket") return `/tickets?id=${notification.event.id}`;
    if ((notification.type === "reply" || notification.type === "mention") && notification.event.kind === KIND_COMMENT) {
      // External-discussion reply OR @-mention → deep-link into the RO discussion
      // for the link this comment is anchored to. The anchor is the comment's own
      // normalized I-tag; the reader shows the LINK's fetched data, never
      // author-supplied tags (phishing-safe).
      const anchor = extractExternalAnchor(notification.event);
      if (anchor) return `/news?discuss=${encodeURIComponent(anchor)}`;
    }
    if (notification.type === "reply" || notification.type === "mention") {
      const eTag = notification.event.tags.find((t: string[]) => t[0] === "e");
      const relayHint = eTag?.[2];
      if (relayHint && relayHint.startsWith("wss://")) {
        return `/thread/${notification.event.id}?relay=${encodeURIComponent(relayHint)}`;
      }
      return `/thread/${notification.event.id}`;
    }
    if (notification.type === "reaction" || notification.type === "repost" || notification.type === "zap") {
      const eTag = notification.event.tags.find((t: string[]) => t[0] === "e");
      if (eTag) {
        const params = new URLSearchParams();
        params.set("ntype", notification.type);
        params.set("by", notification.fromPubkey);
        const relayHint = eTag[2];
        if (relayHint && relayHint.startsWith("wss://")) {
          params.set("relay", relayHint);
        }
        if (notification.type === "reaction" && notification.event.content) {
          params.set("emoji", notification.event.content);
        }
        if (notification.type === "zap") {
          let sats = 0;
          const amountTag = notification.event.tags.find((t: string[]) => t[0] === "amount");
          if (amountTag?.[1]) {
            const msats = parseInt(amountTag[1], 10);
            if (!isNaN(msats) && msats > 0) sats = Math.floor(msats / 1000);
          }
          if (sats <= 0) {
            const bolt11Tag = notification.event.tags.find((t: string[]) => t[0] === "bolt11");
            if (bolt11Tag?.[1]) {
              const match = bolt11Tag[1].match(/lnbc(\d+)([munp]?)/i);
              if (match) {
                const num = parseInt(match[1]);
                const unit = match[2] || "";
                const btc = unit === "m" ? num / 1000 : unit === "u" ? num / 1000000 : unit === "n" ? num / 1000000000 : unit === "p" ? num / 1000000000000 : num;
                sats = Math.round(btc * 100_000_000);
              }
            }
          }
          if (sats <= 0) {
            const descTag = notification.event.tags.find((t: string[]) => t[0] === "description");
            if (descTag?.[1]) {
              try {
                const zapReq = JSON.parse(descTag[1]);
                const amtTag = zapReq.tags?.find((t: string[]) => t[0] === "amount");
                if (amtTag?.[1]) {
                  const msats = parseInt(amtTag[1], 10);
                  if (!isNaN(msats) && msats > 0) sats = Math.floor(msats / 1000);
                }
              } catch {}
            }
          }
          if (sats > 0) params.set("sats", String(sats));
        }
        return `/thread/${eTag[1]}?${params.toString()}`;
      }
    }
    return profileUrl;
  }, [notification, profileUrl]);

  const handleCardClick = useCallback(() => {
    onRead(notification.id);
    if (notification.type === "accepted" && myPubkeyForSeen) {
      const relay = notification.event.tags?.find((t: string[]) => t[0] === "r")?.[1];
      const group = notification.event.tags?.find((t: string[]) => t[0] === "h")?.[1];
      if (relay && group) markAcceptedSeen(myPubkeyForSeen, relay, group);
    }
    if (destination) setLocation(destination);
  }, [notification, destination, onRead, setLocation, myPubkeyForSeen]);

  const handleAvatarClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
  }, []);

  return (
    <div
      // Read rows stay at full strength: the unread dot on the avatar tells the two apart.
      className="flex items-start gap-3 p-3 sm:p-3.5 transition-colors cursor-pointer rounded-lg hover:bg-muted/10"
      onClick={handleCardClick}
      data-unread={notification.read ? undefined : "true"}
      data-testid={`notification-item-${notification.id}`}
    >
      <div className="relative shrink-0" onClick={handleAvatarClick}>
        <Link href={profileUrl} data-testid={`notification-avatar-link-${notification.id}`}>
          <Avatar className="w-8 h-8">
            <AvatarImage src={avatarUrl} />
            <AvatarFallback className="text-[10px] bg-muted">{displayName[0]?.toUpperCase()}</AvatarFallback>
          </Avatar>
        </Link>
        <div className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full ${config.bgAccent} border ${config.borderAccent} flex items-center justify-center`}>
          <Icon className={`w-2 h-2 ${config.color}`} />
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[13px] font-medium" data-testid={`notification-author-${notification.id}`}>{displayName}</span>
          <span className="text-[13px] text-muted-foreground">{zapAmountLabel || externalCommentLabel || config.label}</span>
          {!notification.read && (
            <span className={`w-1.5 h-1.5 rounded-full bg-brand ${darkOnly(config.dotColor)} shrink-0`} />
          )}
        </div>
        {contentPreview && (
          <p className="text-[14px] text-foreground mt-0.5 line-clamp-1" data-testid={`notification-preview-${notification.id}`}>
            {contentPreview}
          </p>
        )}
        {notification.type === "follow" && notification.fromPubkey && <FollowerStandingLine pubkey={notification.fromPubkey} />}
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="text-[12px] text-muted-foreground">{timeAgo}</span>
        </div>
      </div>
    </div>
  );
});

const RenderNotifItem = memo(function RenderNotifItem({ item, type, onRead }: { item: any; type: NotifType; onRead: (id: string) => void }) {
  if (isAggregatedGroup(item)) {
    if (item.items.length === 1) {
      return <NotificationItem notification={item.items[0]} onRead={onRead} />;
    }
    return <AggregatedNotificationItem group={item} type={type} onRead={onRead} />;
  }
  return <NotificationItem notification={item} onRead={onRead} />;
});

const ITEMS_PER_PAGE = 15;

function getDateBucket(timestamp: number): { key: string; label: string; defaultExpanded: boolean; order: number } {
  const date = new Date(timestamp * 1000);
  if (isToday(date)) return { key: "today", label: "Today", defaultExpanded: true, order: 1 };
  if (isYesterday(date)) return { key: "yesterday", label: "Yesterday", defaultExpanded: true, order: 2 };
  if (isThisWeek(date)) return { key: "this-week", label: "This Week", defaultExpanded: false, order: 3 };
  if (isThisMonth(date)) return { key: "this-month", label: "This Month", defaultExpanded: false, order: 4 };
  const monthKey = format(date, "yyyy-MM");
  const monthLabel = format(date, "MMM yyyy");
  return { key: monthKey, label: monthLabel, defaultExpanded: false, order: 5 };
}

const DateSubGroup = memo(function DateSubGroup({ label, bucketKey, items, onRead, defaultExpanded, typeKey }: {
  label: string; bucketKey: string; items: any[]; onRead: (id: string) => void; defaultExpanded: boolean; typeKey: string;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  const prevItemsLen = useRef(items.length);

  const aggregated = useMemo(() => aggregateNotifications(items), [items]);

  useEffect(() => {
    if (items.length !== prevItemsLen.current) {
      prevItemsLen.current = items.length;
      setVisibleCount(ITEMS_PER_PAGE);
    }
  }, [items.length]);

  const SubIcon = expanded ? ChevronDown : ChevronRight;
  const visible = aggregated.slice(0, visibleCount);
  const hasMore = visibleCount < aggregated.length;

  return (
    <div data-testid={`date-group-${typeKey}-${bucketKey}`}>
      <button
        type="button"
        className="flex items-center gap-1.5 px-3 py-1.5 w-full bg-muted/5 dark:bg-muted/3 hover:bg-muted/15 dark:hover:bg-muted/8 transition-colors cursor-pointer"
        onClick={() => setExpanded(e => !e)}
        data-testid={`button-toggle-date-${typeKey}-${bucketKey}`}
      >
        <SubIcon className="w-2.5 h-2.5 text-muted-foreground shrink-0 transition-transform" />
        <span className="text-[13px] text-muted-foreground flex-1 text-left font-medium">
          {label}
        </span>
        <span className="text-[12px] text-muted-foreground tabular-nums" data-testid={`text-date-count-${typeKey}-${bucketKey}`}>
          {items.length}
        </span>
      </button>
      {expanded && (
        <div className="divide-y divide-border/10">
          {visible.map(item => {
            const key = isAggregatedGroup(item) ? item.key : item.id;
            return <RenderNotifItem key={key} item={item} type={typeKey as NotifType} onRead={onRead} />;
          })}
          {hasMore && (
            <button
              type="button"
              className="w-full px-4 py-2.5 text-[13px] text-brand hover:text-brand-strong hover:bg-muted/10 transition-colors cursor-pointer font-medium"
              onClick={() => setVisibleCount(c => c + ITEMS_PER_PAGE)}
              data-testid={`button-show-more-${typeKey}-${bucketKey}`}
            >
              Show more
            </button>
          )}
        </div>
      )}
    </div>
  );
});

const GroupedNotifications = memo(function GroupedNotifications({ notifications, type, onRead, collapsed, onToggle }: { notifications: any[]; type: NotifType; onRead: (id: string) => void; collapsed: boolean; onToggle: (type: string) => void }) {
  const config = TYPE_CONFIG[type];
  const Icon = config.icon;
  const unreadCount = notifications.filter(n => !n.read).length;
  const CollapseIcon = collapsed ? ChevronRight : ChevronDown;
  const [unreadVisible, setUnreadVisible] = useState(ITEMS_PER_PAGE);

  const dateBuckets = useMemo(() => {
    const unread = notifications.filter(n => !n.read);
    const read = notifications.filter(n => n.read);

    const bucketMap = new Map<string, { label: string; items: any[]; defaultExpanded: boolean; order: number }>();

    for (const notif of read) {
      const ts = notif.event?.created_at || notif.timestamp || 0;
      const bucket = getDateBucket(ts);
      if (!bucketMap.has(bucket.key)) {
        bucketMap.set(bucket.key, { label: bucket.label, items: [], defaultExpanded: bucket.defaultExpanded, order: bucket.order });
      }
      bucketMap.get(bucket.key)!.items.push(notif);
    }

    for (const [, bucket] of bucketMap) {
      bucket.items.sort((a: any, b: any) => (b.event?.created_at || 0) - (a.event?.created_at || 0));
    }

    const sorted = Array.from(bucketMap.entries()).sort((a, b) => {
      if (a[1].order !== b[1].order) return a[1].order - b[1].order;
      return b[0].localeCompare(a[0]);
    });

    return { unread, dateBuckets: sorted };
  }, [notifications]);

  const aggregatedUnread = useMemo(() => aggregateNotifications(dateBuckets.unread), [dateBuckets.unread]);

  return (
    <div className="glass-card rounded-[20px] border border-border/60 overflow-hidden" data-testid={`notification-group-${type}`}>
      <button
        type="button"
        className={`flex items-center gap-2 px-4 py-3 w-full ${collapsed ? "" : "border-b border-border/50"} hover-elevate cursor-pointer`}
        onClick={() => onToggle(type)}
        data-testid={`button-toggle-group-${type}`}
      >
        <CollapseIcon className={`w-3 h-3 text-muted-foreground ${config.chevDark} shrink-0 transition-transform`} />
        <Icon className={`w-4 h-4 ${config.color}`} />
        <span className="text-[15px] text-foreground font-semibold flex-1 text-left">
          {TYPE_LABEL[type]}
        </span>
        {unreadCount > 0 && (
          <span className="text-[13px] font-medium text-brand tabular-nums" data-testid={`badge-group-unread-${type}`}>{unreadCount} new</span>
        )}
        <span className="text-[13px] text-muted-foreground tabular-nums" data-testid={`text-group-count-${type}`}>{notifications.length}</span>
      </button>
      {!collapsed && (
        <div className="divide-y divide-border/10">
          {aggregatedUnread.length > 0 && (
            <>
              <div className="px-4 pt-3 pb-1">
                <span className="text-[13px] text-muted-foreground font-medium">
                  New · {dateBuckets.unread.length}
                </span>
              </div>
              {aggregatedUnread.slice(0, unreadVisible).map(item => {
                const key = isAggregatedGroup(item) ? item.key : item.id;
                return <RenderNotifItem key={key} item={item} type={type} onRead={onRead} />;
              })}
              {unreadVisible < aggregatedUnread.length && (
                <button
                  type="button"
                  className="w-full px-4 py-2.5 text-[13px] text-brand hover:text-brand-strong hover:bg-muted/10 transition-colors cursor-pointer font-medium"
                  onClick={() => setUnreadVisible(c => c + ITEMS_PER_PAGE)}
                  data-testid={`button-show-more-${type}-new`}
                >
                  Show more
                </button>
              )}
            </>
          )}
          {dateBuckets.dateBuckets.map(([key, bucket]) => (
            <DateSubGroup
              key={key}
              bucketKey={key}
              label={bucket.label}
              items={bucket.items}
              onRead={onRead}
              defaultExpanded={bucket.defaultExpanded}
              typeKey={type}
            />
          ))}
        </div>
      )}
    </div>
  );
});

const ALL_TYPES: NotifType[] = ["ticket", "mention", "reply", "zap", "reaction", "repost", "follow"];

// Single source of truth for category labels — used by both the section
// headers and the filter tabs so the two always read the same words.
const TYPE_LABEL: Record<NotifType, string> = {
  accepted: "Accepted",
  ticket: "Support",
  mention: "Mentions",
  reply: "Replies",
  zap: "Zaps",
  reaction: "Reactions",
  repost: "Reposts",
  follow: "Follows",
};

// "all" plus whichever category types actually have notifications.
type NotifFilter = "all" | NotifType;

function getInitialCollapsed(notifications: any[]): Set<string> {
  const collapsed = new Set<string>(ALL_TYPES);
  for (const n of notifications) {
    if (!n.read) {
      collapsed.delete(n.type);
    }
  }
  return collapsed;
}

export default function Notifications() {
  const { notifications: allNotifications, markRead, clearAll, loading, updateLastSeen } = useNotifications();
  // A deleted reply, mention or repost leaves Activity too; their authors' deletions are asked once.
  const deletedEvents = useDeletedEvents();
  const notifications = useMemo(() => allNotifications.filter((n: any) => !deletedByAuthor(deletedEvents, n?.event?.id, n?.event?.pubkey)), [allNotifications, deletedEvents]);
  useEffect(() => { watchDeletionsFor(allNotifications.map((n: any) => n?.event?.pubkey).filter(Boolean)); }, [allNotifications]);
  const iaCollapsed = useIaCollapsed();
  const needsYou = useNeedsYou();
  // The nav calls this destination Activity; the tab said "Notifications". A
  // place should answer to one name — NAV_TITLES is where that name lives, so
  // the page reads it rather than keeping its own copy to drift from.
  useDocumentTitle(NAV_TITLES.activity);

  // Mark the list seen on open, and keep it seen as items stream in while the
  // page is mounted, so the badge stays at zero while the user is looking.
  const newestTimestamp = notifications[0]?.timestamp ?? 0;
  useEffect(() => {
    updateLastSeen();
  }, [updateLastSeen, notifications.length, newestTimestamp]);

  const [filter, setFilter] = useState<NotifFilter>("all");
  const hasUnreadItems = useMemo(() => notifications.some(n => !n.read), [notifications]);
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => getInitialCollapsed(notifications));

  const prevUnreadTypesRef = useRef<string>("");
  useEffect(() => {
    const unreadTypes: string[] = [];
    for (const n of notifications) {
      if (!n.read && !unreadTypes.includes(n.type)) unreadTypes.push(n.type);
    }
    const key = unreadTypes.sort().join(",");
    if (key !== prevUnreadTypesRef.current && unreadTypes.length > 0) {
      prevUnreadTypesRef.current = key;
      setCollapsedSections(prev => {
        let changed = false;
        const next = new Set(prev);
        for (let i = 0; i < unreadTypes.length; i++) {
          if (next.has(unreadTypes[i])) {
            next.delete(unreadTypes[i]);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [notifications]);

  const toggleSection = useCallback((type: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  }, []);

  const followerInfo = useFollowerStanding();
  const { follows, pubkey } = useNostrAuth();
  const followSet = useMemo(() => new Set(follows || []), [follows]);
  const widerNetworkOn = useWiderNetwork(pubkey);

  // Pending community join requests: check for acceptances whenever the
  // Activity page opens — an accepted request becomes a bell notification
  // (the context's accepted slice re-derives on the event this fires).
  const checkedJoinsRef = useRef(false);
  useEffect(() => {
    if (!pubkey || checkedJoinsRef.current) return;
    checkedJoinsRef.current = true;
    void checkPendingJoins(pubkey);
  }, [pubkey]);


  // Mention/reply fishing shield: suspect rows leave the main sections for a
  // collapsed "Filtered" bucket at the bottom — never deleted, always
  // reviewable, and the classification is narrow (see notification-spam.ts).
  const placeOf = useReplyPlace(followerInfo);
  const muteVersion = useMuteVersion();
  const { grouped, filteredSpam, outsideSpace, outsideFollowers, noTiesReplies } = useMemo(() => {
    const groups = new Map<NotifType, any[]>();
    const outsideFollows: any[] = [];
    const typeOrder: NotifType[] = ["accepted", "ticket", "mention", "reply", "zap", "reaction", "repost", "follow"];
    const spam: any[] = [];
    const noTies: any[] = [];
    const outside: any[] = [];
    const space = { widerNetworkOn, follows: followSet };

    for (const notif of notifications) {
      if (notif.fromPubkey && isMutedPubkey(notif.fromPubkey)) continue;
      // What someone wrote to you with a word or site you muted, the same as in feeds.
      if ((notif.type === "reply" || notif.type === "mention") && notif.event?.content && isMutedByWord(notif.event.content, !!notif.fromPubkey && followSet.has(notif.fromPubkey))) continue;
      // While the wider network is off, what comes from outside your space
      // folds into one quiet section (lib/your-space.ts) — kept, reviewable,
      // never the first thing a new account sees.
      if (notif.fromPubkey && !inYourSpace(space, notif.fromPubkey)) { outside.push(notif); continue; }
      const type = notif.type as NotifType;
      // New followers with no ties whom your network doesn't trust fold away
      // (lib/follower-standing.ts) — kept, reviewable, not counted.
      if (type === "follow" && notif.fromPubkey && !followerCountsInBadge(followerInfo.standingOf(notif.fromPubkey))) {
        outsideFollows.push(notif);
        continue;
      }
      if ((type === "mention" || type === "reply") && notif.fromPubkey) {
        const place = placeOf(notif.fromPubkey, notif.event?.content || "");
        if (place === "filtered") { spam.push(notif); continue; }
        if (place === "no-ties") { noTies.push(notif); continue; }
      }
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type)!.push(notif);
    }

    return {
      grouped: typeOrder.filter(t => groups.has(t)).map(t => ({
        type: t,
        items: groups.get(t)!.sort((a, b) => b.event.created_at - a.event.created_at),
      })),
      filteredSpam: spam.sort((a, b) => b.event.created_at - a.event.created_at),
      outsideSpace: outside.sort((a, b) => b.timestamp - a.timestamp),
      outsideFollowers: outsideFollows.sort((a, b) => b.timestamp - a.timestamp),
      noTiesReplies: noTies.sort((a, b) => b.timestamp - a.timestamp),
    };
  }, [muteVersion, notifications, followSet, widerNetworkOn, followerInfo, placeOf]);

  // Tabs are derived from the categories that actually have notifications, so
  // they always match the section headers below and never point at nothing.
  //
  // With fewer than two categories there is nothing to filter BETWEEN: the bar
  // renders "All" beside a lone "Follows", both showing the identical single
  // item. That is chrome pretending to be a choice, on the surface whose whole
  // job is separating what needs you from what doesn't — so it stays hidden
  // until a second category actually exists.
  const filterTabs = useMemo(
    () =>
      grouped.length < 2
        ? []
        : [{ value: "all" as NotifFilter, label: "All" }, ...grouped.map(g => ({ value: g.type as NotifFilter, label: TYPE_LABEL[g.type] }))],
    [grouped],
  );

  // If the active category drains away (e.g. items muted), fall back to All.
  useEffect(() => {
    if (filter !== "all" && !grouped.some(g => g.type === filter)) setFilter("all");
  }, [grouped, filter]);

  const visibleGroups = useMemo(
    () => (filter === "all" ? grouped : grouped.filter(g => g.type === filter)),
    [grouped, filter],
  );

  // Which category types still have unread items — drives the per-tab dot.
  const unreadTypes = useMemo(() => {
    const s = new Set<string>();
    for (const g of grouped) {
      if (g.items.some((n: any) => !n.read)) s.add(g.type);
    }
    return s;
  }, [grouped]);

  const activeLabel = filter === "all" ? "notifications" : TYPE_LABEL[filter].toLowerCase();

  // A second tap on the Activity tab, already at the top, takes you to your
  // first unread item (lib/footer-nav.ts): its section is opened if it was
  // collapsed (or filtered out of view), then the item is scrolled to.
  // Nothing is marked as read by getting there.
  const goToFirstUnread = () => {
    const where = firstUnreadSection(grouped, filter);
    if (!where) return;
    if (where.showAll) setFilter("all");
    setCollapsedSections((prev) => {
      if (!prev.has(where.type)) return prev;
      const next = new Set(prev);
      next.delete(where.type);
      return next;
    });
    // After the section has rendered open.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document
        .querySelector(`[data-testid="notification-group-${where.type}"] [data-unread="true"]`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    }));
  };
  const goToFirstUnreadRef = useRef(goToFirstUnread);
  goToFirstUnreadRef.current = goToFirstUnread;
  useEffect(() => onTabRetap("activity", "first-unread", () => goToFirstUnreadRef.current()), []);

  return (
    <div className="max-w-2xl mx-auto px-3 sm:px-6 py-4 sm:py-6" data-testid="page-notifications">
      {/* No page title — the bottom nav labels this tab. One row: filter tabs
          left, Mark read right (unread counts live on the section rows below). */}
      {(filterTabs.length > 1 || hasUnreadItems) && (
        <div className="flex items-center justify-between gap-2 mb-3">
          {filterTabs.length > 1 ? (
            <PageTabs
              className="flex-1 min-w-0"
              testId="tabs-notification-filter"
              ariaLabel="Notification filters"
              active={filter}
              onChange={(v) => setFilter(v as NotifFilter)}
              tabs={filterTabs.map((tab) => {
                const showDot = filter !== tab.value && (tab.value === "all" ? unreadTypes.size > 0 : unreadTypes.has(tab.value));
                return {
                  key: tab.value,
                  label: tab.label,
                  testId: `tab-filter-${tab.value}`,
                  badge: showDot ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-brand shrink-0" aria-hidden="true" />
                  ) : undefined,
                };
              })}
            />
          ) : (
            <div className="flex-1" />
          )}
          {hasUnreadItems && (
            <Button variant="ghost" size="sm" onClick={() => { clearAll(); setCollapsedSections(new Set(ALL_TYPES)); }} className="text-xs shrink-0" data-testid="button-clear-notifications">
              <CheckCheck className="w-3.5 h-3.5 mr-1" />
              Mark read
            </Button>
          )}
        </div>
      )}

      {/* Needs you / Recent — the split is by ACTIONABILITY, not by role. A join
          request to a space you run and an invite addressed to you are the same
          shape of task; a mention is not. Bounded sections rather than one
          interleaved stream is also what stops an operator's ticket volume from
          burying their own mentions.

          Today the only decision-shaped item that exists is a pending community
          invite. Join requests and reports arrive with the Stage 2 operator work
          and slot in here. Nothing renders when there is nothing to decide —
          "Needs you" over an empty box would be worse than no heading. */}
      {iaCollapsed && (
        <div data-testid="activity-needs-you">
          <ConcordPendingInvites />
          {/* Badges given to you, waiting for "Show on my profile". */}
          <BadgesWaitingCard />
          {/* ONE notice for both queue sweeps — names the relays that never
              answered and offers retry / turn off / remove. The per-queue
              lines are gone; this card is the only reach admission here. */}
          {needsYou && (
            <SweepNoticeCard
              className="mt-2"
              entries={[
                { sweep: needsYou.admissions.sweep, subject: "join requests" },
                { sweep: needsYou.reports.sweep, subject: "reports" },
              ]}
              onRetry={needsYou.refresh}
            />
          )}
          {/* Stage 2: people waiting to be let into a space you run, gathered
              from every such space. Self-hides when nobody is waiting. */}
          <AdmissionQueue className="mt-2" />
          {/* Stage 2: everything flagged in any space you run. Sits BELOW the
              admission queue deliberately — somebody kept waiting at the door
              is a person being made to wait, which outranks a decision about
              something already said. Self-hides when nothing is reported. */}
          <ReportsQueue className="mt-2" />
          <p className="px-1 pt-4 pb-2 text-[15px] font-semibold text-foreground" data-testid="activity-section-recent">
            Recent
          </p>
        </div>
      )}

      {/* Group chats: mentions and replies to you, still unread. Encrypted,
          so they never reach the relay-driven sections below. */}
      {(filter === "all" || filter === "mention" || filter === "reply") && <ConcordActivityMentions className="mb-3" />}

      {loading && notifications.length === 0 ? (
        <div className="glass-card rounded-lg border p-10">
          <div className="flex flex-col items-center gap-3 text-center">
            <OttoEmpty mood="looking" size={96} className="text-foreground" />
            <p className="text-sm text-muted-foreground" data-testid="text-loading-notifications">Checking your relays for activity…</p>
            <p className="text-[13px] text-muted-foreground">Replies, reactions, follows and mentions arrive here</p>
          </div>
        </div>
      ) : notifications.length === 0 ? (
        <div className="glass-card rounded-lg border p-10">
          <div className="flex flex-col items-center gap-3 text-center">
            <OttoEmpty mood="quiet" size={96} className="text-foreground" />
            <p className="text-sm text-muted-foreground" data-testid="text-no-notifications">No activity yet</p>
            <p className="text-[13px] text-muted-foreground">When people reply, react, follow or mention you, it shows here</p>
          </div>
        </div>
      ) : (
        <FollowerInfo.Provider value={followerInfo}>
        <div className="space-y-3">
          {loading && (
            <div className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-muted-foreground">
              <div className="w-2 h-2 rounded-full bg-brand/40 animate-pulse" />
              Loading older notifications...
            </div>
          )}
          {visibleGroups.length === 0 ? (
            <div className="glass-card rounded-lg border p-8 text-center" data-testid="text-no-filtered-notifications">
              <p className="text-[12px] text-muted-foreground">No {activeLabel} yet</p>
            </div>
          ) : (
            visibleGroups.map(({ type, items }) => (
              <GroupedNotifications
                key={type}
                notifications={items}
                type={type}
                onRead={markRead}
                collapsed={filter === "all" ? collapsedSections.has(type) : false}
                onToggle={toggleSection}
              />
            ))
          )}
          {(filter === "all" || filter === "follow") && <OutsideNetworkFollowers items={outsideFollowers} onRead={markRead} />}
          {filter === "all" && <OutsideSpaceSection items={outsideSpace} onRead={markRead} />}
          {(filter === "all" || filter === "reply" || filter === "mention") && <NoTiesSection items={noTiesReplies} onRead={markRead} />}
          {filter === "all" && <FilteredSpamSection items={filteredSpam} />}
        </div>
        </FollowerInfo.Provider>
      )}
    </div>
  );
}
