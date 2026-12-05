/**
 * /discover: the daily edition under one universal search bar.
 *
 * The page used to be a bento of live tiles, one per lane. The owner found it
 * too much (2026-12-04), and most accounts start with the wider network off,
 * so the page is now one finite edition built from the reader's own people,
 * sources and communities (components/discover/DailyEdition.tsx,
 * lib/discover-edition.ts). The other lanes are plain links under its end.
 *
 *  - GUESTS read the news here; the rest of the edition needs an account.
 *  - The page must NOT mark news read: opening /news is what clears it.
 */
import { useState, useEffect, useMemo, useRef } from "react";
import { guestCanBrowse } from "@/lib/guest-limits";
import { GuestLookingAround } from "@/components/GuestLookingAround";
import { useLocation } from "wouter";
import { nip19 } from "nostr-tools";
import { SearchPill } from "@/components/SearchPill";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { GuestWall } from "@/components/GuestWall";
import { useOutpostDirectorySearch } from "@/hooks/use-outpost-directory-search";
import { FOCUS_RING } from "@/lib/a11y";
import { usePeopleTypeahead } from "@/hooks/use-people-typeahead";
import { DailyEdition } from "@/components/discover/DailyEdition";
import { onTabRetap } from "@/lib/tab-retap";
import { getDisplayName, getAvatarUrl, getProfileContent } from "@/lib/nostr-helpers";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";

// ── Small shared pieces ──────────────────────────────────────────────────────

/** npub/nprofile (with optional nostr: prefix) → canonical npub, else null. */
function detectProfileTarget(raw: string): string | null {
  const t = raw.trim().replace(/^nostr:/i, "");
  if (!/^(npub1|nprofile1)[a-z0-9]+$/i.test(t)) return null;
  try {
    const d = nip19.decode(t.toLowerCase());
    if (d.type === "npub") return t.toLowerCase();
    if (d.type === "nprofile") return nip19.npubEncode((d.data as { pubkey: string }).pubkey);
  } catch { /* not decodable */ }
  return null;
}

// ── Universal search bar ─────────────────────────────────────────────────────

function UniversalBar() {
  const [, setLocation] = useLocation();
  const { pubkey } = useNostrAuth();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const raw = query.trim();
  const { joinedMatches, dirMatches, loading, looksLikeUrl, urlToOpen, groupInvite } =
    useOutpostDirectorySearch(query, { active: focused || !!raw });
  const profileTarget = useMemo(() => detectProfileTarget(raw), [raw]);
  // The placeholder promised people; until this, the dropdown only searched
  // communities and the promise was only kept for a pasted npub. Shared hook
  // (same machinery as Search's People tab + the launcher): instant cached
  // rows, one debounced remote pass, stale-cancel — `enabled` tracks the
  // dropdown so a dismissed bar stops firing relay searches per keystroke.
  const { results: peopleResults, loading: peopleLoading } =
    usePeopleTypeahead(query, focused && !!raw, 4);

  const go = (path: string) => {
    setQuery("");
    setFocused(false);
    setLocation(path);
  };
  // A community DETAIL page is behind the account gate (joining needs keys),
  // so for a guest that link is a locked door: the route guard bounces it to
  // the signup funnel. Send guests to the hub seeded with their query instead
  // — same information, honest destination. Signed-in goes straight in.
  const goCommunity = (url: string, name: string) =>
    go(pubkey ? `/outposts/${encodeURIComponent(url)}` : `/outposts?q=${encodeURIComponent(name)}`);
  const openPerson = (pk: string) => {
    try { go(`/profile/${nip19.npubEncode(pk)}`); } catch { /* malformed pubkey — ignore */ }
  };
  // Enter priority mirrors the Outposts command bar: an invite is checked
  // FIRST so the looks-like-a-URL branch can't swallow it; a person comes next
  // (Outposts has no people lane — here "find a person" is half the point of a
  // universal bar); then link, then community matches, then plain search.
  const submit = () => {
    if (!raw) return;
    if (groupInvite) return go(groupInvite.path);
    if (profileTarget) return go(`/profile/${profileTarget}`);
    if (looksLikeUrl) return goCommunity(urlToOpen, raw);
    // Enter follows the DROPDOWN'S VISUAL ORDER — people rows render above
    // community rows, so Enter must pick what the eye reads first. (The first
    // draft preferred a joined community over a person and the review caught
    // the mismatch: Enter activated a row that was visibly ranked second.)
    if (peopleResults[0]) return openPerson(peopleResults[0].pubkey);
    if (joinedMatches[0]) return goCommunity(joinedMatches[0].url, joinedMatches[0].name);
    if (dirMatches[0]) return goCommunity(dirMatches[0].url, dirMatches[0].name);
    return go(`/search?q=${encodeURIComponent(raw)}`);
  };

  const rows = useMemo(
    () => [...joinedMatches, ...dirMatches].slice(0, peopleResults.length > 0 ? 3 : 5),
    [joinedMatches, dirMatches, peopleResults.length],
  );
  const open = focused && !!raw;

  // A second tap on the Discover tab, already at the top, puts you here
  // (lib/footer-nav.ts). Focused inside the tap itself: iOS only opens the
  // keyboard for a focus() made while the tap is still being handled.
  useEffect(() => onTabRetap("discover", "focus-search", () => inputRef.current?.focus()), []);

  return (
    <div className="relative" data-testid="discover-command-bar">
      <SearchPill
        ref={inputRef}
        placeholder="Search people, communities — or paste any link…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setQuery(""); inputRef.current?.blur(); return; }
          if (e.key === "Enter") { e.preventDefault(); submit(); }
        }}
        enterKeyHint="go"
        data-testid="input-discover-universal"
      />
      {open && (
        <div
          className="absolute left-0 right-0 top-full mt-1 z-30 rounded-lg border border-border/40 bg-background/95 backdrop-blur-md shadow-lg overflow-hidden"
          // Without this, the input's blur fires before a row's onClick and the
          // dropdown vanishes out from under the tap (Outposts.tsx precedent).
          onMouseDown={(e) => e.preventDefault()}
          data-testid="discover-search-results"
        >
          {groupInvite && (
            <ResultRow label="Join this group chat" hint="Invite link" onPick={() => go(groupInvite.path)} testId="row-discover-invite" />
          )}
          {profileTarget && (
            <ResultRow label="Open profile" hint={`${profileTarget.slice(0, 16)}…`} onPick={() => go(`/profile/${profileTarget}`)} testId="row-discover-profile" />
          )}
          {!groupInvite && !profileTarget && looksLikeUrl && (
            <ResultRow label="Open as community" hint={urlToOpen} onPick={() => goCommunity(urlToOpen, raw)} testId="row-discover-url" />
          )}
          {/* Guests keep the LINK flows above (a pasted invite/profile/community
              link is the share path and must always resolve) — but name-search
              is exploration, and exploration is for members. One calm row, not
              a wall card in a dropdown. */}
          {!pubkey && (
            <ResultRow
              label="Search is for members — get started"
              hint="Takes a minute"
              onPick={() => go("/login")}
              testId="row-discover-guest-gate"
            />
          )}
          {pubkey && peopleResults.map((ev) => {
            const name = getDisplayName(ev);
            const nip05 = getProfileContent(ev)?.nip05;
            const avatar = getAvatarUrl(ev);
            return (
              <button
                key={ev.pubkey}
                type="button"
                onClick={() => openPerson(ev.pubkey)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-muted/50 transition-colors text-left cursor-pointer min-h-[44px] ${FOCUS_RING}`}
                data-testid={`row-discover-person-${ev.pubkey.slice(0, 8)}`}
              >
                <Avatar className="w-7 h-7 shrink-0 border border-border/40">
                  {avatar && <AvatarImage src={avatar} alt="" />}
                  <AvatarFallback className="text-[10px] bg-muted/50">{name.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="text-sm font-medium truncate">{name}</span>
                {nip05 && <span className="ml-auto shrink-0 text-[12px] text-muted-foreground truncate max-w-[45%]">{nip05}</span>}
              </button>
            );
          })}
          {pubkey && peopleLoading && peopleResults.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">Looking for people…</div>
          )}
          {pubkey && rows.map((m) => (
            <ResultRow
              key={m.url}
              label={m.name}
              hint={"activeUserCount" in m && m.activeUserCount ? `~${m.activeUserCount} active` : "Community"}
              onPick={() => goCommunity(m.url, m.name)}
              testId={`row-discover-community-${m.url.slice(6, 20)}`}
              // Show the relay's own NIP-11 icon when it has one, exactly like
              // the people rows show avatars; fall back to its initials.
              avatar={{ src: m.icon, fallback: m.name.replace(/^wss?:\/\//, "").slice(0, 2).toUpperCase() }}
            />
          ))}
          {pubkey && loading && rows.length === 0 && (
            <div className="px-3 py-2.5 text-xs text-muted-foreground">Searching the directory…</div>
          )}
          {pubkey && (
            <ResultRow label={`Search everything for "${raw}"`} hint="Posts, people, media" onPick={() => go(`/search?q=${encodeURIComponent(raw)}`)} testId="row-discover-search-all" />
          )}
        </div>
      )}
    </div>
  );
}

function ResultRow({ label, hint, onPick, testId, avatar }: {
  label: string;
  hint?: string;
  onPick: () => void;
  testId: string;
  /** A leading icon — the relay's NIP-11 image for community rows, so they read
   *  like the people rows above them. `src` null ⇒ initials fallback. */
  avatar?: { src: string | null; fallback: string };
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={`w-full flex ${avatar ? "items-center" : "items-baseline"} gap-2.5 px-3 py-2.5 hover:bg-muted/50 transition-colors text-left cursor-pointer ${FOCUS_RING}`}
      data-testid={testId}
    >
      {avatar && (
        // rounded-md, not full — a relay/community reads as an app icon, the
        // people rows read as round avatars, so the two are told apart at a glance.
        <Avatar className="w-7 h-7 shrink-0 rounded-md border border-border/40">
          {avatar.src && <AvatarImage src={avatar.src} alt="" className="rounded-md" />}
          <AvatarFallback className="rounded-md text-[10px] bg-muted/50">{avatar.fallback}</AvatarFallback>
        </Avatar>
      )}
      <span className="text-sm font-medium truncate">{label}</span>
      {hint && <span className="ml-auto shrink-0 text-[12px] text-muted-foreground truncate max-w-[45%]">{hint}</span>}
    </button>
  );
}

export default function Discover() {
  useDocumentTitle("Discover");
  const { pubkey } = useNostrAuth();

  // Hard wall (owner decision, 2026-08-14): browse surfaces are membership.
  // Shared deep links (a post, an article, an invite, a channel preview) are
  // separate routes and stay open; guests meet the wall in place, with the
  // URL intact for the post-signup return.
  if (!pubkey && !guestCanBrowse(window.location.pathname)) {
    return (
      <div className="max-w-5xl mx-auto px-3 sm:px-4 py-4 pb-24" data-testid="page-discover">
        <div className="max-w-2xl mx-auto pt-8">
          <GuestWall context="Discover is for members" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-4 pb-24 space-y-4" data-testid="page-discover">
      {!pubkey && <GuestLookingAround />}
      <UniversalBar />
      <DailyEdition />
    </div>
  );
}
