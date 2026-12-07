/**
 * What one row under "Your communities" says, and where it sorts.
 *
 * Every line is a claim about a place, so each one carries the time it rests on
 * or says plainly that there is none. "Nothing new today" was retired: it gave
 * no time, and it was said of communities whose posts had never been asked for.
 *
 * `pulse` is the newest thing a community's relay holds (lib/community-activity
 * `fetchCommunityPulse`): a time, `null` when the relay answered with nothing,
 * `undefined` when it could not be asked. Those stay three states.
 */
import { formatDistanceStrict } from "date-fns";

export type CommunityState = "new" | "active" | "quiet" | "empty" | "unseen" | "unreached";

const DAY_MS = 24 * 60 * 60 * 1000;

export function communityState(a: {
  unread: boolean;
  pulse: number | null | undefined;
  now: number;
  /** A group chat's clock is "since your last visit", so no time is not "unreached". */
  group?: boolean;
}): CommunityState {
  if (a.unread) return "new";
  if (typeof a.pulse === "number" && a.pulse > 0) return a.now - a.pulse < DAY_MS ? "active" : "quiet";
  if (a.group) return "unseen";
  return a.pulse === null ? "empty" : "unreached";
}

const ago = (at: number, now: number) => formatDistanceStrict(new Date(at), new Date(now), { addSuffix: true });

export function communityLine(a: { state: CommunityState; at?: number; now: number }): string {
  switch (a.state) {
    case "new": return a.at ? `New messages · ${ago(a.at, a.now)}` : "New messages";
    case "active": return a.at ? `Active ${ago(a.at, a.now)}` : "Active today";
    case "quiet": return a.at ? `Last active ${ago(a.at, a.now)}` : "Quiet lately";
    case "empty": return "Nothing here yet";
    case "unseen": return "No new messages seen";
    case "unreached": return "We couldn't reach it";
  }
}

/** Unread first, then most recent first; rows with no time last, unreached at the end. */
export function rankCommunityRows<T extends { state: CommunityState; at?: number }>(rows: T[]): T[] {
  const band = (r: T) => (r.state === "new" ? 0 : r.at ? 1 : r.state === "unreached" ? 3 : 2);
  return [...rows].sort((a, b) => band(a) - band(b) || (b.at ?? 0) - (a.at ?? 0));
}
