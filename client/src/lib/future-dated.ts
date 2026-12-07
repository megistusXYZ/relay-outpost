/**
 * A post dated in the future is a wrong clock or bait: sorted by its own date
 * it sits on top of a feed for as long as the date is ahead, reading "now".
 * A feed that sorts by date holds such posts back until their date has passed.
 *
 * Ten minutes of allowance covers a device whose clock runs a little fast.
 */
export const FUTURE_SLACK_S = 10 * 60;

export function isFutureDated(e: { created_at: number }, nowMs: number = Date.now()): boolean {
  return e.created_at > Math.floor(nowMs / 1000) + FUTURE_SLACK_S;
}

export function withoutFutureDated<T extends { created_at: number }>(events: T[], nowMs: number = Date.now()): T[] {
  return events.filter((e) => !isFutureDated(e, nowMs));
}
