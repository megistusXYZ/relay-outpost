import { useCallback, useMemo } from "react";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { useActivityPeople } from "@/lib/activity-people";
import { replyPlace, type ReplyPlace } from "@/lib/reply-standing";
import type { FollowerStanding } from "@/lib/follower-standing";

/**
 * Where a reply or mention from this person goes in Activity
 * (lib/reply-standing.ts), for the signed-in account. Takes the standing
 * lookup from `useFollowerStanding` so a caller that already has one shares it.
 */
export function useReplyPlace(info: { standingOf: (pubkey: string) => FollowerStanding }) {
  const { pubkey, follows } = useNostrAuth();
  const people = useActivityPeople(pubkey);
  const followSet = useMemo(() => new Set(follows ?? []), [follows]);
  return useCallback((from: string, content: string): ReplyPlace => replyPlace({
    standing: info.standingOf(from),
    followed: followSet.has(from),
    addressed: people.addressed.has(from),
    shown: people.shown.has(from),
    content,
  }), [info, followSet, people]);
}
