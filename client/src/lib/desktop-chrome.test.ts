import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isClassicSidebar, labelledSidebarOpens, setClassicSidebar, sidebarStartsOpen } from "./desktop-chrome";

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

describe("which menu a desktop browser gets", () => {
  let held: Map<string, string>;
  beforeEach(() => {
    held = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => held.get(k) ?? null,
      setItem: (k: string, v: string) => { held.set(k, v); },
      removeItem: (k: string) => { held.delete(k); },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("the icon menu, when nothing was chosen", () => {
    expect(isClassicSidebar()).toBe(false);
  });

  it("the icon menu, in a browser where sign-up once turned the old one on for everybody", () => {
    held.set("ro_classic_sidebar", "1");
    expect(isClassicSidebar()).toBe(false);
  });

  it("the classic sidebar for someone who turns it on, until they turn it off", () => {
    held.set("ro_classic_sidebar", "1");
    setClassicSidebar(true);
    expect(isClassicSidebar()).toBe(true);
    setClassicSidebar(false);
    expect(isClassicSidebar()).toBe(false);
  });

  it("the classic sidebar is on screen when it is turned on, even if it was once closed by hand", () => {
    held.set("ro_sidebar_closed", "1");
    setClassicSidebar(true);
    expect(sidebarStartsOpen()).toBe(true);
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
