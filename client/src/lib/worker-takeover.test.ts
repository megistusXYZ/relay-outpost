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

describe("who reloads when a worker takes over", () => {
  const read = (...p: string[]) => readFileSync(join(__dirname, ...p), "utf8");

  it("main.tsx does not: it has no reload of its own for a takeover", () => {
    const src = read("..", "main.tsx");
    expect(src).not.toMatch(/addEventListener\(\s*['"]controllerchange['"]/);
    expect(src).not.toMatch(/reloadOntoFreshShell/);
  });

  it("app-update.ts reports it as an update only when it is one", () => {
    const src = read("app-update.ts");
    expect(src).toMatch(/if \(takeoverIsUpdate\(\)\) reportUpdate\("sw", null\)/);
  });
});
