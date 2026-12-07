/**
 * The name a site goes by, for muting it. Pure.
 *
 * "ai.evmnest.cc" and "app2.evmnest.cc" are one site with two sub-names, so
 * the name is "evmnest.cc". A host that many unrelated people share
 * (someone.github.io) keeps its whole name: muting it must not mute the rest.
 */
const SHARED_HOSTS = [
  "github.io", "gitlab.io", "pages.dev", "vercel.app", "netlify.app", "web.app", "firebaseapp.com",
  "herokuapp.com", "substack.com", "medium.com", "wordpress.com", "blogspot.com", "tumblr.com",
  "notion.site", "carrd.co", "wixsite.com", "weebly.com", "neocities.org", "npub.pro",
];
// Country endings written in two parts: example.co.uk, example.com.au.
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "edu", "ac"]);

export function siteNameOf(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  const labels = host.split(".");
  if (labels.length <= 2) return host;
  for (const shared of SHARED_HOSTS) {
    if (host.endsWith("." + shared)) return labels.slice(-(shared.split(".").length + 1)).join(".");
  }
  const tld = labels[labels.length - 1];
  const keep = tld.length === 2 && SECOND_LEVEL.has(labels[labels.length - 2]) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

/** Is this muted word a site name ("evmnest.cc") and not an ordinary word? */
export function isSiteEntry(word: string): boolean {
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(word);
}
