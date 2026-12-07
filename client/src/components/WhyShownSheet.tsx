/**
 * "Why this is shown": opened from a reply's menu. Says what ties the
 * author to the reader, names the people the reader follows who follow the
 * author, and lets the reader cut any of those follows or mute the author.
 */
import { useEffect } from "react";
import { use$ } from "applesauce-react/hooks";
import { Link } from "wouter";
import { nip19 } from "nostr-tools";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { eventStore, fetchProfilesCached } from "@/lib/nostr";
import { KIND_METADATA, getAvatarUrl, getDisplayName, formatNpub, shortenNpub } from "@/lib/nostr-helpers";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { useFollowerStanding } from "@/hooks/use-follower-standing";
import { useFollowAction } from "@/hooks/use-follow-action";
import { whyShown } from "@/lib/why-shown";

function PersonRow({ pubkey, action, onOpen }: { pubkey: string; action: React.ReactNode; onOpen: () => void }) {
  const profile = use$(() => eventStore.replaceable(KIND_METADATA, pubkey), [pubkey]);
  const fallback = shortenNpub(formatNpub(pubkey));
  const name = profile ? (getDisplayName(profile, fallback) ?? fallback) : fallback;
  return (
    <li className="flex items-center gap-3 min-h-11 py-1.5" data-testid={`why-shown-person-${pubkey.slice(0, 8)}`}>
      {/* The person is the door to their profile; Unfollow stays its own button. */}
      <Link href={`/profile/${nip19.npubEncode(pubkey)}`} onClick={onOpen} className="min-w-0 flex-1 flex items-center gap-3 min-h-11" data-testid={`link-why-shown-profile-${pubkey.slice(0, 8)}`}>
        <Avatar className="w-8 h-8 shrink-0">
          <AvatarImage src={getAvatarUrl(profile)} alt="" />
          <AvatarFallback className="text-xs bg-muted text-muted-foreground">{name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <span className="min-w-0 truncate text-sm font-medium">{name}</span>
      </Link>
      {action}
    </li>
  );
}

export function WhyShownSheet({ open, onOpenChange, pubkey, displayName, onMute, where = "thread", repostedBy }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The author of the post or reply. */
  pubkey: string;
  displayName: string;
  /** Opens the caller's own mute confirmation. */
  onMute: () => void;
  /** A reply in a thread, or a post in a feed: the wording differs. */
  where?: "thread" | "feed";
  /** Who reposted it into the feed, when someone did. */
  repostedBy?: string;
}) {
  const { follows } = useNostrAuth();
  const { standingOf, sharedOf, ready } = useFollowerStanding();
  const { unfollow, pending, isFollowing, canFollow } = useFollowAction();
  // Only the ones still followed: a follow cut here drops off the list.
  const shared = sharedOf(pubkey).filter((pk) => (follows ?? []).includes(pk));
  const followed = isFollowing(pubkey);
  const repostedByFollow = !!repostedBy && isFollowing(repostedBy);
  const why = whyShown({ followed, standing: standingOf(pubkey), sharedCount: shared.length, ready, repostedByFollow });
  const thing = where === "feed" ? "post" : "reply";

  useEffect(() => { if (open && repostedBy) fetchProfilesCached([repostedBy]); }, [open, repostedBy]);
  useEffect(() => { if (open && shared.length > 0) fetchProfilesCached(shared); }, [open, shared.join(",")]); // the list itself is new on every render

  const unfollowButton = (pk: string) => canFollow ? (
    <Button variant="outline" size="sm" className="shrink-0 h-9" disabled={pending.has(pk)} onClick={() => { void unfollow(pk); }} data-testid={`button-why-unfollow-${pk.slice(0, 8)}`}>
      Unfollow
    </Button>
  ) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[85vh] overflow-y-auto" data-testid="sheet-why-shown">
        <DialogHeader>
          <DialogTitle className="text-base">Why this is shown</DialogTitle>
          <DialogDescription className="text-sm text-foreground" data-testid="text-why-shown">{why.line}</DialogDescription>
        </DialogHeader>

        {why.tie === "you-follow" && (
          <ul><PersonRow pubkey={pubkey} action={unfollowButton(pubkey)} onOpen={() => onOpenChange(false)} /></ul>
        )}

        {why.tie === "reposted" && repostedBy && (
          <div>
            <p className="text-[13px] text-muted-foreground mb-1">Unfollowing them stops their reposts reaching you.</p>
            <ul data-testid="list-why-shown-reposter"><PersonRow pubkey={repostedBy} action={unfollowButton(repostedBy)} onOpen={() => onOpenChange(false)} /></ul>
          </div>
        )}

        {why.tie === "shared" && (
          <div>
            <p className="text-[13px] text-muted-foreground mb-1">Unfollowing them loosens the tie. It does not remove this {thing}.</p>
            <ul className="divide-y divide-border/60" data-testid="list-why-shown-shared">
              {shared.map((pk) => <PersonRow key={pk} pubkey={pk} action={unfollowButton(pk)} onOpen={() => onOpenChange(false)} />)}
            </ul>
          </div>
        )}

        {(why.tie === "none" || why.tie === "checking" || why.tie === "network") && (
          <p className="text-[13px] text-muted-foreground">
            {where === "feed"
              ? "A feed wider than Following can show posts from anyone unless they look like spam or your trust level holds them back. There is no follow of yours to remove here."
              : "A thread shows replies from anyone unless they look like spam or your trust level holds them back. There is no follow of yours to remove here."}
          </p>
        )}

        {!followed && (
          <Button variant="outline" className="w-full text-destructive" onClick={() => { onOpenChange(false); setTimeout(onMute, 0); }} data-testid="button-why-mute">
            Mute {displayName}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
