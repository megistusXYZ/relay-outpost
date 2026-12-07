/**
 * The one rule for "unread" in a room, with no imports so the Chats list's row
 * builder (lib/room-entries.ts) and Discover (lib/community-unread.ts) can both
 * stand on it: a room is unread when the newest message we actually heard about
 * is newer than the mark left the last time it was open.
 */
/** Both in seconds, as the relay and the read marks keep them. */
export function isRoomUnread(activityAt: number | undefined, lastRead: number): boolean {
  return typeof activityAt === "number" && activityAt > 0 && activityAt > lastRead;
}

export interface RelayUnread { unread: boolean; /** Newest unread message, in ms. */ at?: number }

export function relayRoomUnread(a: {
  roomIds: string[];
  /** groupId → newest message in seconds; null = the relay could not be asked. */
  activity: Record<string, number> | null;
  lastReadOf: (groupId: string) => number;
}): RelayUnread | undefined {
  if (a.activity === null) return undefined;
  let newest = 0;
  for (const id of a.roomIds) {
    const t = a.activity[id];
    if (isRoomUnread(t, a.lastReadOf(id)) && t > newest) newest = t;
  }
  return newest > 0 ? { unread: true, at: newest * 1000 } : { unread: false };
}
