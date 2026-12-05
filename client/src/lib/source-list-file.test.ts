/**
 * Bringing a list of sources in from another reader or podcast app, and taking
 * yours with you. The file is OPML, the format those apps share.
 */
import { describe, it, expect } from "vitest";
import { toOpml, parseOpml, MAX_IMPORTED_SOURCES } from "./source-list-file";

const FEEDS = [
  { name: "Harbour Times", url: "https://harbourtimes.example/rss", category: "News", siteUrl: "https://harbourtimes.example" },
  { name: "Tom & Ana's \"Slow Roads\" <live>", url: "https://slowroads.example/feed?a=1&b=2", category: "Podcast" },
];

describe("taking your list with you", () => {
  it("writes one outline per source, with its address", () => {
    const file = toOpml(FEEDS);
    expect(file).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n<opml version="2\.0">/);
    expect(file.match(/<outline /g)).toHaveLength(2);
    expect(file).toContain('xmlUrl="https://harbourtimes.example/rss"');
    expect(file).toContain('htmlUrl="https://harbourtimes.example"');
  });

  it("escapes names and addresses so the file stays valid", () => {
    const file = toOpml(FEEDS);
    expect(file).toContain('text="Tom &amp; Ana&apos;s &quot;Slow Roads&quot; &lt;live&gt;"');
    expect(file).toContain('xmlUrl="https://slowroads.example/feed?a=1&amp;b=2"');
  });

  it("reads back exactly what it wrote", () => {
    expect(parseOpml(toOpml(FEEDS))).toEqual({
      ok: true,
      sources: [
        { name: "Harbour Times", url: "https://harbourtimes.example/rss", siteUrl: "https://harbourtimes.example" },
        { name: "Tom & Ana's \"Slow Roads\" <live>", url: "https://slowroads.example/feed?a=1&b=2" },
      ],
    });
  });
});

describe("bringing a list in", () => {
  it("reads another app's file: nested folders, single quotes, any attribute order", () => {
    const file = `<?xml version='1.0'?>
<opml version="1.1"><head><title>My feeds</title></head><body>
  <outline text="Tech">
    <outline type="rss" xmlUrl='https://a.example/feed' title="A Title" text="A Text"/>
    <outline htmlUrl="https://b.example" xmlUrl="http://b.example/rss.xml" type="rss"></outline>
  </outline>
</body></opml>`;
    expect(parseOpml(file)).toEqual({
      ok: true,
      sources: [
        { name: "A Text", url: "https://a.example/feed" },
        { name: "b.example", url: "http://b.example/rss.xml", siteUrl: "https://b.example" },
      ],
    });
  });

  it("keeps each address once", () => {
    const file = `<opml><body><outline text="One" xmlUrl="https://a.example/feed"/><outline text="Again" xmlUrl="https://a.example/feed"/></body></opml>`;
    const got = parseOpml(file);
    expect(got.ok && got.sources.map((s) => s.name)).toEqual(["One"]);
  });

  it("takes web addresses only", () => {
    const file = `<opml><body>
      <outline text="Script" xmlUrl="javascript:alert(1)"/>
      <outline text="File" xmlUrl="file:///etc/passwd"/>
      <outline text="Data" xmlUrl="data:text/xml,x"/>
      <outline text="Not an address" xmlUrl="hello"/>
      <outline text="Good" xmlUrl="https://good.example/feed" htmlUrl="javascript:alert(2)"/>
    </body></opml>`;
    expect(parseOpml(file)).toEqual({ ok: true, sources: [{ name: "Good", url: "https://good.example/feed" }] });
  });

  it("stops at a sensible number", () => {
    const many = Array.from({ length: MAX_IMPORTED_SOURCES + 40 }, (_, i) => `<outline text="S${i}" xmlUrl="https://s${i}.example/feed"/>`).join("");
    const got = parseOpml(`<opml><body>${many}</body></opml>`);
    expect(got.ok && got.sources.length).toBe(MAX_IMPORTED_SOURCES);
  });

  it("says a file that is not a list is not a list", () => {
    expect(parseOpml("just some notes")).toEqual({ ok: false });
    expect(parseOpml("{\"feeds\":[]}")).toEqual({ ok: false });
    expect(parseOpml("")).toEqual({ ok: false });
  });

  it("a real list with nothing usable in it is an empty list, not a bad file", () => {
    expect(parseOpml(`<opml version="2.0"><body><outline text="Folder"/></body></opml>`)).toEqual({ ok: true, sources: [] });
  });
});
