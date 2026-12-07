import { describe, expect, it } from "vitest";
import { encryptionNotice } from "./encryption-notice";

describe("Chats, signed in with something that cannot encrypt messages", () => {
  it("says nothing when the sign-in can encrypt", () => {
    expect(encryptionNotice({ signedIn: true, hasSigner: true, canEncrypt: true, somethingToList: true })).toBe("none");
    expect(encryptionNotice({ signedIn: true, hasSigner: true, canEncrypt: true, somethingToList: false })).toBe("none");
  });

  it("with communities to list: a card above the list, never instead of it", () => {
    expect(encryptionNotice({ signedIn: true, hasSigner: true, canEncrypt: false, somethingToList: true })).toBe("card");
  });

  it("with nothing to list: the notice stands alone, with no offers to start a chat it cannot send", () => {
    expect(encryptionNotice({ signedIn: true, hasSigner: true, canEncrypt: false, somethingToList: false })).toBe("alone");
  });

  it("makes no claim about a sign-in it has not seen yet", () => {
    expect(encryptionNotice({ signedIn: true, hasSigner: false, canEncrypt: false, somethingToList: true })).toBe("none");
    expect(encryptionNotice({ signedIn: false, hasSigner: false, canEncrypt: false, somethingToList: false })).toBe("none");
  });
});
