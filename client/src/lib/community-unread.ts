/**
 * "Is there chat I have not read in this community?"
 *
 * One rule, used by the Chats list (per room) and by Discover (per community):
 * a room is unread when the newest message we actually heard about is newer
 * than the mark left the last time it was open (lib/room-read.ts). It covers
 * rooms you joined or pinned. Posts have no read marks, so a new post is never
 * called unread here.
 *
 * A relay that could not be asked says nothing either way: no "unread", and no
 * "all read" (RELAY_REACHABILITY.md).
 */
import { fetchSimpleGroupsList } from "@/lib/nip29";
import { fetchRoomActivity } from "@/lib/community-activity";
import { readChannelLastRead } from "@/lib/room-read";
import { getPinnedFeeds, normalizeUrl } from "@/lib/pinned-feeds";

import { relayRoomUnread, type RelayUnread } from "@/lib/room-unread";

export type { RelayUnread };

/**
 * Relay url (normalized) → whether one of your rooms there has unread chat.
 * A relay missing from the result was not asked or did not answer.
 */
export async function fetchCommunityUnread(pubkey: string, relayUrls: string[]): Promise<Map<string, RelayUnread>> {
  const wanted = new Map(relayUrls.map((u) => [normalizeUrl(u), u]));
  const rooms = new Map<string, Set<string>>();
  const add = (relayUrl: string, id: string | undefined) => {
    const k = normalizeUrl(relayUrl);
    if (!id || !wanted.has(k)) return;
    if (!rooms.has(k)) rooms.set(k, new Set());
    rooms.get(k)!.add(id);
  };
  for (const p of getPinnedFeeds()) if (p.tab === "channels") add(p.relayUrl, p.channelId);
  for (const e of await fetchSimpleGroupsList(pubkey).catch(() => [])) add(e.relayUrl, e.groupId);

  const out = new Map<string, RelayUnread>();
  await Promise.all([...rooms].map(async ([k, ids]) => {
    const url = wanted.get(k)!;
    const activity = await fetchRoomActivity(url, [...ids]).catch(() => null);
    const answer = relayRoomUnread({ roomIds: [...ids], activity, lastReadOf: (id) => readChannelLastRead(url, id) });
    if (answer) out.set(k, answer);
  }));
  return out;
}
