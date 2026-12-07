/**
 * Chats, signed in with something that cannot encrypt messages (a browser
 * extension without NIP-44). Private messages cannot be sent or read, but
 * communities and their rooms need no such encryption, so the notice must not
 * stand in for the list.
 *
 * - "card": a compact notice above the list.
 * - "alone": nothing to list, so the notice is the page, and the usual offers
 *   to start a chat are left out because this sign-in could not send one.
 */
export type EncryptionNotice = "none" | "card" | "alone";

export function encryptionNotice(a: {
  signedIn: boolean;
  /** False until the sign-in has been seen: no claim is made about it before then. */
  hasSigner: boolean;
  canEncrypt: boolean;
  somethingToList: boolean;
}): EncryptionNotice {
  if (!a.signedIn || !a.hasSigner || a.canEncrypt) return "none";
  return a.somethingToList ? "card" : "alone";
}
