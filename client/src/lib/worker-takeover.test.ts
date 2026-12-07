import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { takeoverWatcher } from "./worker-takeover";

describe("takeoverWatcher", () => {
  it("a first visit: the first worker claiming the page is not an update", () => {
    const isUpdate = takeoverWatcher(false);
    expect(isUpdate()).toBe(false);
  });

  it("a first visit: a later worker replacing the first one is an update", () => {
    const isUpdate = takeoverWatcher(false);
    isUpdate();
    expect(isUpdate()).toBe(true);
  });

  it("a page a worker already served: any takeover is an update", () => {
    const isUpdate = takeoverWatcher(true);
    expect(isUpdate()).toBe(true);
    expect(isUpdate()).toBe(true);
  });
});

describe("main.tsx", () => {
  it("asks whether a takeover is an update before it schedules a reload", () => {
    const src = readFileSync(join(__dirname, "..", "main.tsx"), "utf8");
    expect(src).toMatch(/takeoverWatcher\(!!navigator\.serviceWorker\.controller\)/);
    expect(src).not.toMatch(/addEventListener\('controllerchange', scheduleSafeReload\)/);
    expect(src).toMatch(/if \(takeoverIsUpdate\(\)\) scheduleSafeReload\(\)/);
  });
});
