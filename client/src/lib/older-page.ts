/**
 * Paging a feed backwards.
 *
 * A relay's "until" includes the cursor's own second, so every older page
 * hands back the post the cursor was taken from. If that counts as progress,
 * the end of a feed is never recognised and the page is asked for again
 * without pause. A post counts only the first time it is seen, and only if
 * the app did not already hold it. Pure, apart from remembering what it saw.
 */
export function isNewOlderEvent(seen: Set<string>, id: string, alreadyHeld: boolean): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  return !alreadyHeld;
}
