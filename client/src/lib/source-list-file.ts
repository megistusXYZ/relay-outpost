/**
 * A list of sources as a file, so a person can bring their list in from
 * another reader or podcast app and take it with them when they leave.
 *
 * The file is OPML: every reader and podcast app writes it. Pure, no DOM: a
 * list is a flat run of <outline> tags, and folders don't matter to us.
 *
 * A file from somewhere else is untrusted. Only web addresses are kept (a
 * source is fetched by our server and opened as a link), each once, and no
 * more than MAX_IMPORTED_SOURCES of them.
 */

/** The most sources one file can add. A reader's list is tens, not thousands. */
export const MAX_IMPORTED_SOURCES = 300;

export interface ListedSource {
  name: string;
  url: string;
  siteUrl?: string;
}

export type ParsedList = { ok: true; sources: ListedSource[] } | { ok: false };

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] !== "#") return NAMED[ref.toLowerCase()] ?? whole;
    const code = ref[1].toLowerCase() === "x" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    try { return Number.isFinite(code) ? String.fromCodePoint(code) : whole; } catch { return whole; }
  });

/** A web address, or nothing. */
function webAddress(raw: string | undefined): string | undefined {
  const t = (raw ?? "").trim();
  if (!t) return undefined;
  try {
    const u = new URL(t);
    return u.protocol === "https:" || u.protocol === "http:" ? t : undefined;
  } catch {
    return undefined;
  }
}

function attributes(tag: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (let m = re.exec(tag); m; m = re.exec(tag)) out.set(m[1].toLowerCase(), unescapeXml(m[2] ?? m[3] ?? ""));
  return out;
}

/** The sources as an OPML file. */
export function toOpml(feeds: readonly { name: string; url: string; siteUrl?: string; category?: string }[]): string {
  const lines = feeds.map((f) => {
    const name = escapeXml(f.name || f.url);
    const site = f.siteUrl ? ` htmlUrl="${escapeXml(f.siteUrl)}"` : "";
    const category = f.category ? ` category="${escapeXml(f.category)}"` : "";
    return `    <outline type="rss" text="${name}" title="${name}" xmlUrl="${escapeXml(f.url)}"${site}${category}/>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "  <head><title>My sources</title></head>",
    "  <body>",
    ...lines,
    "  </body>",
    "</opml>",
    "",
  ].join("\n");
}

/**
 * Read a list. `ok: false` means the file is not a list at all, which is a
 * different thing to tell someone than "a list with nothing we can use".
 */
export function parseOpml(text: string): ParsedList {
  if (!/<opml[\s>]/i.test(text)) return { ok: false };
  const sources: ListedSource[] = [];
  const seen = new Set<string>();
  const re = /<outline\b[^>]*>/gi;
  for (let m = re.exec(text); m && sources.length < MAX_IMPORTED_SOURCES; m = re.exec(text)) {
    const a = attributes(m[0]);
    const url = webAddress(a.get("xmlurl"));
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const siteUrl = webAddress(a.get("htmlurl"));
    const name = (a.get("text") || a.get("title") || "").trim() || new URL(url).hostname;
    sources.push({ name: name.slice(0, 120), url, ...(siteUrl ? { siteUrl } : {}) });
  }
  return { ok: true, sources };
}
