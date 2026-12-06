import { describe, it, expect } from "vitest";
import { plainTitle } from "./plain-title";

describe("plainTitle: a feed headline is plain text", () => {
  it("drops markup a feed put in its headline", () => {
    expect(plainTitle("<em>SNL </em>Gets Why the Scandal Is So Funny")).toBe("SNL Gets Why the Scandal Is So Funny");
  });
  it("decodes entities once", () => {
    expect(plainTitle("Q&amp;A: Tom &#8217;n&#x27; Jerry&nbsp;return")).toBe("Q&A: Tom ’n' Jerry return");
    expect(plainTitle("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
  });
  it("keeps a less-than sign that is not a tag", () => {
    expect(plainTitle("Why 1 < 2 and 3 > 2")).toBe("Why 1 < 2 and 3 > 2");
  });
  it("is empty for nothing", () => {
    expect(plainTitle(undefined)).toBe("");
    expect(plainTitle("  ")).toBe("");
  });
});
