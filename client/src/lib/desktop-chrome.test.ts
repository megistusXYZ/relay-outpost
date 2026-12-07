import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { labelledSidebarOpens } from "./desktop-chrome";

describe("labelledSidebarOpens", () => {
  it("someone who has the labelled sidebar sees it: it starts open", () => {
    expect(labelledSidebarOpens({ classic: true, closedByHand: false })).toBe(true);
  });

  it("someone who closed it finds it closed next time", () => {
    expect(labelledSidebarOpens({ classic: true, closedByHand: true })).toBe(false);
  });

  it("the icon rail has no drawer to open", () => {
    expect(labelledSidebarOpens({ classic: false, closedByHand: false })).toBe(false);
  });
});

describe("the shell", () => {
  const src = readFileSync(join(__dirname, "..", "App.tsx"), "utf8");

  it("asks the rule when someone signs in or the app opens signed in", () => {
    expect(src.match(/setSidebarOpen\(sidebarStartsOpen\(\)\)/g)?.length).toBe(2);
  });

  it("remembers a sidebar closed or opened by hand", () => {
    expect(src).toMatch(/rememberSidebarClosed\(/);
  });
});
