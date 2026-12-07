import { describe, it, expect } from "vitest";
import { tidyLinks } from "./tidy-links";

describe("tidyLinks: a web address in a one-line summary reads as its site", () => {
  it("shows a link as the site's name", () => {
    expect(tidyLinks("https://cornychat.com/theorangesun")).toBe("cornychat.com");
  });
  it("drops www and keeps the words around the link", () => {
    expect(tidyLinks("Check the calendar: https://www.sovereignai.club/calendar before you go")).toBe("Check the calendar: sovereignai.club before you go");
  });
  it("keeps the full stop or bracket that follows a link", () => {
    expect(tidyLinks("Details (http://example.org/a/b?c=1).")).toBe("Details (example.org).");
  });
  it("handles several links", () => {
    expect(tidyLinks("https://a.example/x and https://b.example/y")).toBe("a.example and b.example");
  });
  it("leaves text with no link, and a street address, alone", () => {
    expect(tidyLinks("The Meteor, 2110 S Congress Ave, Austin, TX")).toBe("The Meteor, 2110 S Congress Ave, Austin, TX");
  });
  it("never throws on a broken link: it just loses the scheme", () => {
    expect(tidyLinks("https://")).toBe("https://");
    expect(tidyLinks("http://[bad")).toBe("[bad");
  });
});
