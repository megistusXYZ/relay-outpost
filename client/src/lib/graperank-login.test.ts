/**
 * The sign-in event Brainstorm accepts. The expected values come from
 * Brainstorm's own authentication guide (NosFabrica/brainstorm_server,
 * docs/authentication.md): a session login is a kind 22242 event with empty
 * content and the tags `t=brainstorm_login`, `challenge` and an optional
 * `client`. Kind 27235 is NIP-98 and is refused at sign-in ("Invalid event").
 */
import { describe, expect, it } from "vitest";
import { brainstormLoginTemplate } from "./graperank";

describe("Brainstorm sign-in event", () => {
  const t = brainstormLoginTemplate("abc123", 1_800_000_000);

  it("is a kind 22242 event with empty content", () => {
    expect(t.kind).toBe(22242);
    expect(t.content).toBe("");
    expect(t.created_at).toBe(1_800_000_000);
  });

  it("answers the challenge it was given and names the app", () => {
    expect(t.tags).toEqual([
      ["t", "brainstorm_login"],
      ["challenge", "abc123"],
      ["client", "Relay Outpost"],
    ]);
  });
});
