import { useEffect, useMemo, useState } from "react";
import { use$ } from "applesauce-react/hooks";
import { eventStore, fetchProfilesCached } from "@/lib/nostr";
import { KIND_METADATA, getProfileContent } from "@/lib/nostr-helpers";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { CalendarDays, Check, Clock, MapPin, Radio, Video, ExternalLink } from "lucide-react";
import {
  getCalendarEventDate,
  getCalendarEventEndDate,
  getMeetingLink,
  safeString,
  type CalendarEventData,
} from "@/lib/calendar-events";
import { EventActionBar } from "@/components/EventActionBar";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { useEventRsvps } from "@/hooks/use-event-rsvps";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatEventWhenShort } from "@/lib/event-when-short";
import { tidyLinks } from "@/lib/tidy-links";
import { EventDetails } from "@/components/EventDetails";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

// One event card for every surface: the Search → Events list, the calendar's
// pinned-events sections, and events embedded in feed posts (shared via
// nostr:naddr). Two variants:
//   - "list": full-width row card with description, host, hashtags, meeting
//     link, and an `actions` slot (pin/share/unpin/edit/delete supplied by the
//     caller). On a phone it is a compact row instead (owner, 2026-11-22):
//     small picture, title, one line of time and place, your own answer; the
//     rest is on the event, one tap away.
//   - "embed": compact fixed-structure card for inside posts. Layout is
//     reserved (fixed thumbnail box, single-line rows) so resolving the host
//     profile or loading the image never shifts the feed.

export function formatEventWhen(ce: CalendarEventData): string {
  const start = getCalendarEventDate(ce);
  if (!start) return "No date";
  const end = getCalendarEventEndDate(ce);
  const dateStr = start.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  if (ce.startTime) {
    const timeStr = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (end && ce.endTime) {
      const endTimeStr = end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      return `${dateStr} · ${timeStr} – ${endTimeStr}`;
    }
    return `${dateStr} · ${timeStr}`;
  }
  if (end && ce.endDate && ce.endDate !== ce.startDate) {
    const endDateStr = end.toLocaleDateString([], { month: "short", day: "numeric" });
    return `${dateStr} – ${endDateStr}`;
  }
  return dateStr;
}

function useEventHost(pubkey: string): { name: string; avatar?: string } {
  const profile = use$(() => eventStore.replaceable(KIND_METADATA, pubkey), [pubkey]);
  useEffect(() => {
    if (!profile) fetchProfilesCached([pubkey]);
  }, [profile, pubkey]);
  return useMemo(() => {
    if (profile) {
      const c = getProfileContent(profile);
      // Coerce defensively: a malformed profile can carry an object where a
      // name/picture string is expected, which would crash the text node.
      return {
        name: safeString(c?.display_name) || safeString(c?.name) || pubkey.slice(0, 8) + "...",
        avatar: safeString(c?.picture),
      };
    }
    return { name: pubkey.slice(0, 8) + "...", avatar: undefined };
  }, [profile, pubkey]);
}

// Fixed-size thumbnail box. The box itself always renders when an image tag is
// present — a broken URL hides the <img> but keeps the box, so the card never
// reflows after mount (reserved-box pattern from the feed scroll-stability work).
/**
 * What leads a list row: the event's picture, or its day when it has none (or
 * the picture fails). Every row gets one, the same size, so titles line up
 * down the list and a missing picture never leaves an empty box.
 */
function EventLead({ ce, sizeClass }: { ce: CalendarEventData; sizeClass: string }) {
  const [broken, setBroken] = useState(false);
  if (ce.image && !broken) {
    return (
      <div className={`${sizeClass} rounded-lg overflow-hidden bg-muted/40 shrink-0`}>
        <img src={ce.image} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" onError={() => setBroken(true)} />
      </div>
    );
  }
  const start = getCalendarEventDate(ce);
  return (
    <div className={`${sizeClass} rounded-lg bg-muted/50 shrink-0 flex flex-col items-center justify-center`} aria-hidden="true" data-testid="event-lead-day">
      {start ? (
        <>
          <span className="text-[10px] font-medium uppercase tracking-wide leading-none text-muted-foreground">{start.toLocaleDateString([], { month: "short" })}</span>
          <span className="mt-1 text-[17px] font-semibold leading-none text-foreground tabular-nums">{start.getDate()}</span>
        </>
      ) : (
        <CalendarDays className="w-4 h-4 text-muted-foreground" />
      )}
    </div>
  );
}

function EventThumb({ src, sizeClass }: { src: string; sizeClass: string }) {
  return (
    <div className={`${sizeClass} rounded-lg overflow-hidden bg-muted/40 dark:bg-white/[0.04] shrink-0`}>
      <img
        src={src}
        alt=""
        className="w-full h-full object-cover"
        loading="lazy"
        decoding="async"
        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
      />
    </div>
  );
}

export function MeetingLinkChip({ ce, suppressIfInText }: { ce: CalendarEventData; suppressIfInText?: string }) {
  const meeting = getMeetingLink(ce);
  if (!meeting) return null;
  // A plain link that's already visible inline in the shown description is
  // redundant — suppress it. Match protocol-insensitively (content often writes
  // a bare "domain/path" while the r-tag carries "https://…"). Structured
  // video/stream links keep their distinct "Join"/"Watch" CTA regardless.
  if (meeting.kind === "link" && suppressIfInText) {
    const bare = meeting.url.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (suppressIfInText.includes(meeting.url) || (bare && suppressIfInText.includes(bare))) return null;
  }
  const MIcon = meeting.kind === "stream" ? Radio : meeting.kind === "video" ? Video : ExternalLink;
  return (
    <a
      href={meeting.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
        meeting.kind === "stream"
          ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25"
          : "bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25"
      }`}
      data-testid="event-meeting-link"
    >
      <MIcon className="w-3 h-3" />
      {meeting.label}
    </a>
  );
}

/**
 * The whole event, opened from any EventCard: the full description, time,
 * place and host, the meeting link and the RSVP / calendar / share bar. Clicks
 * inside stop here — React bubbles portal events up to the card, which would
 * otherwise reopen it.
 */
function EventDetailDialog({ ce, host, open, onOpenChange, onShare }: {
  ce: CalendarEventData;
  host: { name: string; avatar?: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShare?: (ce: CalendarEventData) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-lg p-0 gap-0 overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        data-testid={`event-detail-dialog-${ce.id.slice(0, 8)}`}
      >
        <DialogTitle className="sr-only">{ce.title}</DialogTitle>
        <div className="max-h-[85dvh] overflow-y-auto p-5 space-y-4">
          <EventDetails ce={ce} when={formatEventWhen(ce)} host={host} />
          <MeetingLinkChip ce={ce} suppressIfInText={ce.description} />
          <EventActionBar ce={ce} variant="list" onShare={onShare ? () => onShare(ce) : undefined} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export interface EventCardProps {
  ce: CalendarEventData;
  variant?: "list" | "embed";
  /** Dim the card (past events). */
  dimmed?: boolean;
  /** Right-side owner/action cluster (edit/delete/unpin) for the calendar
   *  DayDetail. Browsing surfaces (Search events, feed embed) leave this unset
   *  and rely on the single bottom action row instead. */
  actions?: React.ReactNode;
  /** Tap handler that replaces the built-in detail sheet (either variant). */
  onOpen?: () => void;
  /** Share-to-feed handler. When set, a compact Share icon appears in the
   *  bottom action row. When unset, the icon is hidden. */
  onShare?: (ce: CalendarEventData) => void;
  /** Wider screens: draw the row as a card, for lists whose other items are
   *  cards (the calendar's agenda). A list of only events stays flat. */
  framed?: boolean;
  className?: string;
}

/** Your own answer on a compact row, in words: "Going" or "Maybe". Nothing when you gave none. */
function EventRowAnswer({ ce }: { ce: CalendarEventData }) {
  const { pubkey } = useNostrAuth();
  const { myStatus } = useEventRsvps(ce, pubkey);
  if (myStatus === "accepted") {
    return <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-brand" data-testid="event-row-answer"><Check className="w-3 h-3" aria-hidden="true" />Going</p>;
  }
  if (myStatus === "tentative") {
    return <p className="mt-0.5 text-xs font-medium text-muted-foreground" data-testid="event-row-answer">Maybe</p>;
  }
  return null;
}

export function EventCard({ ce, variant = "list", dimmed = false, actions, onOpen, onShare, framed = false, className = "" }: EventCardProps) {
  const host = useEventHost(ce.pubkey);
  const isMobile = useIsMobile();
  // Tapping a card opens the whole event (EventDetailDialog) unless the caller
  // routes it elsewhere with onOpen.
  const [detailOpen, setDetailOpen] = useState(false);
  const openDetails = () => (onOpen ? onOpen() : setDetailOpen(true));
  const detailDialog = !onOpen && (
    <EventDetailDialog ce={ce} host={host} open={detailOpen} onOpenChange={setDetailOpen} onShare={onShare} />
  );

  if (variant === "embed") {
    return (
      <div
        className={`mt-2 rounded-lg border border-border/30 bg-background/20 overflow-hidden hover-elevate transition-colors cursor-pointer ${className}`}
        onClick={(e) => { e.stopPropagation(); openDetails(); }}
        data-testid={`event-embed-card-${ce.id.slice(0, 8)}`}
      >
        <div className="p-3">
          {/* Fixed-height header row: label left, host right. The host name is a
              single truncated line, so profile resolution can't change height. */}
          <div className="flex items-center gap-1.5 mb-2 h-4">
            <CalendarDays className="w-3.5 h-3.5 text-brand shrink-0" />
            <span className="text-[13px] text-muted-foreground font-medium">Event</span>
            <span className="ml-auto flex items-center gap-1.5 min-w-0">
              <Avatar className="w-4 h-4 shrink-0">
                {host.avatar && <AvatarImage src={host.avatar} alt={host.name} />}
                <AvatarFallback className="text-[7px] bg-muted">{host.name.charAt(0).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="text-xs font-medium text-muted-foreground truncate max-w-[140px]">{host.name}</span>
            </span>
          </div>
          <div className="flex items-start gap-3">
            {ce.image && <EventThumb src={ce.image} sizeClass="w-16 h-16" />}
            <div className="flex-1 min-w-0">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); openDetails(); }}
                className="block w-full text-left text-sm font-semibold leading-snug line-clamp-2 focus-visible:outline-none focus-visible:underline"
                data-testid={`event-card-open-${ce.id.slice(0, 8)}`}
              >
                {ce.title}
              </button>
              <p className="mt-1 text-xs text-muted-foreground flex items-center gap-1.5">
                <Clock className="w-3 h-3 shrink-0" />
                <span className="truncate">{formatEventWhen(ce)}</span>
              </p>
              {ce.location && (
                <p className="mt-0.5 text-xs text-muted-foreground flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">{ce.location}</span>
                </p>
              )}
            </div>
          </div>
          <EventActionBar ce={ce} variant="embed" onShare={onShare ? () => onShare(ce) : undefined} />
        </div>
        {detailDialog}
      </div>
    );
  }

  // Phones: a compact row; everything else is on the event itself, one tap away.
  if (isMobile) {
    return (
      <div
        className={`group flex items-start gap-3 min-h-[56px] py-2.5 border-b border-border/30 cursor-pointer ${dimmed ? "opacity-50" : ""} ${className}`}
        onClick={openDetails}
        data-compact="true"
        data-testid={`card-event-${ce.id.slice(0, 8)}`}
      >
        <EventLead ce={ce} sizeClass="w-12 h-12" />
        <div className="flex-1 min-w-0">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); openDetails(); }}
            className="block w-full text-left text-sm font-semibold text-foreground leading-snug line-clamp-2 focus-visible:outline-none focus-visible:underline"
            data-testid={`event-card-open-${ce.id.slice(0, 8)}`}
          >
            {ce.title}
          </button>
          <p className="mt-0.5 text-xs text-muted-foreground truncate">
            {formatEventWhenShort(ce)}{ce.location ? ` · ${tidyLinks(ce.location)}` : ""}
          </p>
          <EventRowAnswer ce={ce} />
        </div>
        {actions && <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>{actions}</div>}
        {detailDialog}
      </div>
    );
  }

  // Wider screens: the same flat row with one line more of everything, and
  // the answers on its last line. Title, when and where, a line of the
  // description, then the host; the whole text is on the event, one click away.
  const said = ce.description ? tidyLinks(ce.description.replace(/\s+/g, " ").trim().slice(0, 220)) : "";
  // A description that only repeats the place adds a line and no news.
  const brief = said && said !== tidyLinks((ce.location ?? "").trim()) ? said : "";
  return (
    <div
      className={`group flex items-start gap-3 py-3 cursor-pointer ${framed ? "glass-card rounded-xl border px-3" : "border-b border-border/40"} ${dimmed ? "opacity-50" : ""} ${className}`}
      onClick={openDetails}
      data-testid={`card-event-${ce.id.slice(0, 8)}`}
    >
      <EventLead ce={ce} sizeClass="w-14 h-14" />
      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); openDetails(); }}
          className="block w-full text-left text-[15px] font-semibold text-foreground leading-snug truncate group-hover:text-brand transition-colors focus-visible:outline-none focus-visible:underline"
          data-testid={`event-card-open-${ce.id.slice(0, 8)}`}
        >
          {ce.title}
        </button>
        <p className="mt-0.5 text-[13px] text-muted-foreground truncate" data-testid="event-row-meta">
          {formatEventWhen(ce)}{ce.location ? ` · ${tidyLinks(ce.location)}` : ""}
        </p>
        {brief && <p className="mt-0.5 text-[13px] text-foreground/80 truncate" data-testid="event-row-brief">{brief}</p>}
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 min-w-0 text-[13px] text-muted-foreground">
            <Avatar className="w-4 h-4 shrink-0">
              {host.avatar && <AvatarImage src={host.avatar} alt={host.name} />}
              <AvatarFallback className="text-[7px] bg-muted">{host.name.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="truncate">{host.name}</span>
          </span>
          <EventActionBar ce={ce} variant="row" onShare={onShare ? () => onShare(ce) : undefined} />
        </div>
      </div>
      {actions && <div className="flex flex-col items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>{actions}</div>}
      {detailDialog}
    </div>
  );
}

// Same footprint as the corresponding EventCard variant so swapping skeleton →
// card doesn't reflow the page.
export function EventCardSkeleton({ variant = "list" }: { variant?: "list" | "embed" }) {
  const isMobile = useIsMobile();
  if (variant === "embed") {
    return (
      <div className="mt-2 rounded-lg border border-border/30 bg-background/20 p-3" data-testid="event-embed-skeleton">
        <div className="animate-pulse">
          <div className="flex items-center gap-1.5 mb-2 h-4">
            <CalendarDays className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="text-[13px] text-muted-foreground font-medium">Event</span>
            <div className="ml-auto h-3 w-20 rounded bg-muted/40" />
          </div>
          <div className="flex items-start gap-3">
            <div className="w-16 h-16 rounded-lg bg-muted/40 shrink-0" />
            <div className="flex-1 min-w-0 space-y-2 py-0.5">
              <div className="h-4 w-3/4 rounded bg-muted/40" />
              <div className="h-3 w-1/2 rounded bg-muted/30" />
              <div className="h-3 w-2/3 rounded bg-muted/30" />
            </div>
          </div>
        </div>
      </div>
    );
  }
  // Phones: the compact row's size and shape, so the list doesn't jump when
  // the events arrive.
  if (isMobile) {
    return (
      <div className="flex items-start gap-3 min-h-[56px] py-2.5 border-b border-border/30 animate-pulse" data-testid="event-card-skeleton">
        <div className="w-12 h-12 rounded-lg bg-muted/40 shrink-0" />
        <div className="flex-1 min-w-0 space-y-2 py-1">
          <div className="h-4 w-2/3 rounded bg-muted/40" />
          <div className="h-3 w-1/2 rounded bg-muted/30" />
          <div className="h-3 w-1/4 rounded bg-muted/30" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 py-3 border-b border-border/40 animate-pulse" data-testid="event-card-skeleton">
      <div className="w-14 h-14 rounded-lg bg-muted/40 shrink-0" />
      <div className="flex-1 min-w-0 space-y-2 py-0.5">
        <div className="h-4 w-2/3 rounded bg-muted/40" />
        <div className="h-3 w-1/2 rounded bg-muted/30" />
        <div className="h-3 w-3/4 rounded bg-muted/30" />
        <div className="h-3 w-1/4 rounded bg-muted/30" />
      </div>
    </div>
  );
}
