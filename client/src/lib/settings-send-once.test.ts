import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sentLedger } from "./settings-send-once";

const at = (lastModified: number, more: Record<string, unknown> = {}) => ({ version: 1, lastModified, theme: "dark", ...more });

describe("sentLedger", () => {
  it("nothing sent yet: the first copy goes out", () => {
    const ledger = sentLedger();
    expect(ledger.differs("alice", at(1000))).toBe(true);
  });

  it("the same settings a minute later are not sent again: only the date moved", () => {
    const ledger = sentLedger();
    ledger.sent("alice", at(1000));
    expect(ledger.differs("alice", at(61000))).toBe(false);
  });

  it("a changed setting goes out", () => {
    const ledger = sentLedger();
    ledger.sent("alice", at(1000));
    expect(ledger.differs("alice", at(61000, { theme: "light" }))).toBe(true);
  });

  it("a setting added or removed goes out", () => {
    const ledger = sentLedger();
    ledger.sent("alice", at(1000, { petnames: { a: "Al" } }));
    expect(ledger.differs("alice", at(2000))).toBe(true);
    expect(ledger.differs("alice", at(2000, { petnames: { a: "Al" }, textSize: "large" }))).toBe(true);
  });

  it("each account has its own record", () => {
    const ledger = sentLedger();
    ledger.sent("alice", at(1000));
    expect(ledger.differs("bob", at(1000))).toBe(true);
  });
});

describe("nip78-settings.ts", () => {
  const src = readFileSync(join(__dirname, "nip78-settings.ts"), "utf8");

  it("asks the ledger before each background send and records each send that went out", () => {
    expect(src).toMatch(/if \(!sentSettings\.differs\(currentPubkey, settings\)\) return;/);
    expect(src.match(/sentSettings\.sent\(/g)?.length).toBe(2);
  });
});
