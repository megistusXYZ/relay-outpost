import { describe, it, expect, beforeEach } from "vitest";
import { showInActivity, noteAddressed, readActivityPeople } from "./activity-people";

const ME = "aa".repeat(32); const OTHER = "bb".repeat(32); const X = "cc".repeat(32); const Y = "dd".repeat(32);

class Mem { private m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
beforeEach(() => { Object.defineProperty(globalThis, "localStorage", { value: new Mem(), configurable: true }); });

describe("activity people", () => {
  it("a person chosen to show is remembered for that account only", () => {
    showInActivity(ME, X);
    expect(readActivityPeople(ME).shown.has(X)).toBe(true);
    expect(JSON.parse(localStorage.getItem(`ro_activity_shown:${ME}`)!)).toEqual([X]);
    expect(readActivityPeople(OTHER).shown.has(X)).toBe(false);
  });
  it("people named in the account's own posts count as written to, never the account itself", () => {
    noteAddressed(ME, [Y, ME]);
    expect(readActivityPeople(ME).addressed.has(Y)).toBe(true);
    expect(readActivityPeople(ME).addressed.has(ME)).toBe(false);
  });
  it("the lists keep one identity until something changes, so readers do not redraw for nothing", () => {
    const a = readActivityPeople(ME);
    expect(readActivityPeople(ME)).toBe(a);
    noteAddressed(ME, [X]);
    expect(readActivityPeople(ME)).not.toBe(a);
  });
});
