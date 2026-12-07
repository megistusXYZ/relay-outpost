/**
 * Settings are sent when they change, not whenever something was written.
 *
 * Any write to a watched storage key schedules a settings sync
 * (lib/storage-write-hook.ts), and many writes change nothing that travels: the
 * same value again, or a key that is not part of the portable copy. Each one
 * used to publish a fresh, identical event, differing only in its date. A new
 * account sent its settings twice in its first minute that way.
 *
 * The ledger remembers what was last sent for each account, without the date.
 * Kept in memory only: after a reload the first sync goes out as before, which
 * is also how a send that reached nobody gets its second chance.
 */
export interface SentLedger {
  /** Is this copy different from the one last sent for the account? */
  differs(pubkey: string, settings: { lastModified: number }): boolean;
  /** This copy went out. */
  sent(pubkey: string, settings: { lastModified: number }): void;
}

function withoutDate(settings: { lastModified: number }): string {
  return JSON.stringify({ ...settings, lastModified: 0 });
}

export function sentLedger(): SentLedger {
  const last = new Map<string, string>();
  return {
    differs: (pubkey, settings) => last.get(pubkey) !== withoutDate(settings),
    sent: (pubkey, settings) => { last.set(pubkey, withoutDate(settings)); },
  };
}
