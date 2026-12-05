import { describe, it, expect } from "vitest";
import { storedFromLibrary } from "./discover-sync";
import { STARTER_URLS_V2, applySourceOrder, deriveLibrary } from "./news-library";

describe("writing another device's setup onto this one", () => {
  const starter = deriveLibrary(STARTER_URLS_V2, { custom: [], hidden: new Set() });
  const blog = { name: "Harbour Blog", url: "https://harbour.test/feed", category: "Local" };

  it("stores a library so that it reads back exactly, in the same order", () => {
    // Two starter sources dropped, one of your own added, and your own first.
    const library = [blog, starter[3], starter[0], ...starter.slice(4)];
    const stored = storedFromLibrary(library);
    const back = applySourceOrder(deriveLibrary(STARTER_URLS_V2, stored), stored.order);
    expect(back.map((f) => f.url)).toEqual(library.map((f) => f.url));
    expect(stored.custom).toEqual([blog]);
    expect([...stored.hidden].sort()).toEqual([starter[1].url, starter[2].url].sort());
  });
});
