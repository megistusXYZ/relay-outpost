/**
 * The trust service is asked about people, and asking means signing in to it
 * with the account's key. An account that follows nobody, with the wider
 * network off, has nobody to ask about: there is no graph to rank and no
 * stranger on screen. It is not signed in to the service until one of those
 * changes.
 *
 * The follow list arrives after sign-in, so "nobody" can also mean "not heard
 * yet". Both wait: the rule only ever delays the first question.
 */
export function someoneToAskAbout(a: {
  pubkey: string | null | undefined;
  follows: readonly string[] | null | undefined;
  widerNetworkOn: boolean;
}): boolean {
  if (!a.pubkey) return false;
  if (a.widerNetworkOn) return true;
  return (a.follows ?? []).some((pk) => pk !== a.pubkey);
}
