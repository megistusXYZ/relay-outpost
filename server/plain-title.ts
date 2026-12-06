/**
 * A feed headline is plain text. Some feeds put markup in theirs
 * ("<em>SNL</em> Gets..."), and the feed parser hands it over as written, so
 * the headline showed its tags. Every headline the server passes on goes
 * through here once: tags out, entities decoded a single time, spaces tidied.
 */
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};

export function plainTitle(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    // A tag starts with a letter (or "/" then a letter): "1 < 2" is not one.
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    // One pass, so "&amp;lt;" becomes "&lt;" and stops there.
    .replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
      if (body[0] !== "#") return NAMED[body] ?? whole;
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .replace(/\s+/g, " ")
    .trim();
}
