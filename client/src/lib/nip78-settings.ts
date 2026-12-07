import type { ISigner } from "applesauce-signers";
import type { NostrEvent } from "nostr-tools";
import { pool, publishEvent, filterBlockedRelays } from "@/lib/nostr";
import { sentLedger } from "@/lib/settings-send-once";
import { signWithTimeout } from "@/lib/signer-timeout";
import { getOutpostRelays, getActiveDefaultRelays, type OutpostRelay } from "@/lib/outpost-relays";
import { appDataRelays } from "@/lib/app-data-relays";
import { armPrivateModeIfSet, privateModeSettingsSettled } from "@/lib/private-mode";
import { nativeSetItem, setStorageWriteListener } from "@/lib/storage-write-hook";
import { isWiderNetworkOn } from "./network-mode";
import { setPublicNostr } from "./public-nostr";
import { BLUR_OUTSIDE_KEY, writeBlurOutside } from "./outside-space-blur";
import { FIRST_OPT_IN_PREFIX, hasFirstOptIn, markFirstOptIn } from "./first-opt-in";
import { CONSENT_PREFIX, adultConsentAt, recordAdultConsent } from "./wider-network-consent";
import {
  IGNORE_PREFIX, DISMISS_PREFIX, readIgnoreMap, writeIgnoreMap, mergeIgnoreMaps,
  readDismissMap, writeDismissMap, mergeDismissMaps, type IgnoreMap, type DismissMap,
} from "./report-moderation-prefs";

const KIND_APP_DATA = 30078;
const D_TAG = "relay-outpost-settings";
const SETTINGS_VERSION = 1;
const SYNC_DEBOUNCE = 3000;
const FETCH_TIMEOUT = 10000;

const FALLBACK_SETTINGS_RELAYS = [
  "wss://relay.damus.io",
  "wss://nos.lol",
  "wss://relay.primal.net",
];

export interface PortableSettings {
  version: number;
  lastModified: number;
  wotEnabled?: boolean;
  reachDepth?: string;
  outpostRelays?: OutpostRelay[];
  theme?: string;
  defaultFeedMode?: string;
  defaultFilter?: string;
  defaultCommentSort?: string;
  defaultLandingPage?: string;
  dmDemotedPubkeys?: string[];
  excludedTiers?: string[];
  tierFilterExpanded?: boolean;
  defaultZapAmount?: number;
  autoplayMedia?: boolean;
  imageLoading?: string;
  sensitiveContent?: string;
  fontStyle?: string;
  textSize?: string;
  feedStyle?: string;
  profileLayout?: string;
  publishRelayPreference?: string;
  zapPresets?: Array<{ emoji: string; label: string; amount: number }>;
  engagementWeights?: { replies: number; reposts: number; likes: number; zaps: number; satsBonus: number };
  pinnedCalendarEvents?: (string | { id: string; kind: number; pubkey: string; dTag: string })[];
  customCalendarHolidays?: Array<{ id: string; name: string; month: number; day: number; note?: string; year?: number; emoji?: string }>;
  hiddenCalendarHolidays?: string[];
  wotBadgeDetailed?: boolean;
  contrastLevel?: string;
  batchDecryptionEnabled?: boolean;
  clientTagEnabled?: boolean;
  translationEnabled?: boolean;
  translateAutoLangs?: string[];
  showClientTag?: boolean;
  crashReportsEnabled?: boolean;
  hideMessagePreviews?: boolean;
  privateMode?: boolean;
  petnames?: Record<string, { name?: string; emoji?: string; color?: string }>;
  newsOnlyPresets?: boolean;
  newsOnlyCreators?: boolean;
  newsDigestOnly?: boolean;
  newsShowWorthYourTime?: boolean;
  /** News alert mute lists — capped small (≤50 each) client-side. */
  newsMutedSources?: string[];
  newsMutedKeywords?: string[];
  /** "The wider network" switch (lib/network-mode.ts). Absent = this copy was
   *  made by a build without the switch, and says nothing about it. */
  widerNetwork?: boolean;
  /** "Blur pictures from people outside your space" (lib/outside-space-blur.ts). Absent = unknown. */
  blurOutsideSpace?: boolean;
  /** This account has opened the wider network once (lib/first-opt-in.ts); never tighten twice. */
  widerFirstOptIn?: boolean;
  /** When this account confirmed it is 18+ before the wider network (lib/wider-network-consent.ts), ISO; absent = never asked here. */
  widerAdultConsentAt?: string;
  /** Reporters whose reports this operator ignores, each with its time (lib/report-moderation-prefs.ts). */
  ignoredReporters?: IgnoreMap;
  /** When each report row was dismissed, per relay (lib/report-moderation-prefs.ts). */
  reportDismissals?: DismissMap;
}

type SettingType = "string" | "boolean" | "number" | "json";

interface SettingsMapping {
  lsKey: string;
  settingsKey: keyof PortableSettings;
  type: SettingType;
}

const LOCAL_SETTINGS_KEYS: SettingsMapping[] = [
  { lsKey: "relay-outpost-wot-enabled", settingsKey: "wotEnabled", type: "boolean" },
  { lsKey: "relay-outpost-reach-depth", settingsKey: "reachDepth", type: "string" },
  { lsKey: "relay-outpost-theme", settingsKey: "theme", type: "string" },
  { lsKey: "relay-outpost-default-feed-mode", settingsKey: "defaultFeedMode", type: "string" },
  { lsKey: "relay-outpost-default-filter", settingsKey: "defaultFilter", type: "string" },
  { lsKey: "relay-outpost-default-comment-sort", settingsKey: "defaultCommentSort", type: "string" },
  { lsKey: "relay-outpost-default-landing-page", settingsKey: "defaultLandingPage", type: "string" },
  { lsKey: "relay-outpost-excluded-tiers", settingsKey: "excludedTiers", type: "json" },
  { lsKey: "relay-outpost-tier-filter-expanded", settingsKey: "tierFilterExpanded", type: "boolean" },
  { lsKey: "defaultZapAmount", settingsKey: "defaultZapAmount", type: "number" },
  { lsKey: "autoplayMedia", settingsKey: "autoplayMedia", type: "boolean" },
  { lsKey: "imageLoading", settingsKey: "imageLoading", type: "string" },
  { lsKey: "sensitiveContent", settingsKey: "sensitiveContent", type: "string" },
  { lsKey: "relay-outpost-font", settingsKey: "fontStyle", type: "string" },
  { lsKey: "relay-outpost-font-size", settingsKey: "textSize", type: "string" },
  { lsKey: "relay-outpost-feed-style", settingsKey: "feedStyle", type: "string" },
  { lsKey: "relay-outpost-profile-layout", settingsKey: "profileLayout", type: "string" },
  { lsKey: "relay-outpost-zap-presets", settingsKey: "zapPresets", type: "json" },
  { lsKey: "relay-outpost-engagement-weights", settingsKey: "engagementWeights", type: "json" },
  { lsKey: "relay-outpost-wot-badge-detailed", settingsKey: "wotBadgeDetailed", type: "boolean" },
  { lsKey: "relay-outpost-contrast-level", settingsKey: "contrastLevel", type: "string" },
  { lsKey: "relay-outpost-batch-decryption", settingsKey: "batchDecryptionEnabled", type: "boolean" },
  { lsKey: "relay-outpost-client-tag-enabled", settingsKey: "clientTagEnabled", type: "boolean" },
  { lsKey: "relay-outpost-translation-enabled", settingsKey: "translationEnabled", type: "boolean" },
  { lsKey: "relay-outpost-translate-auto-langs", settingsKey: "translateAutoLangs", type: "json" },
  { lsKey: "relay-outpost-show-client-tag", settingsKey: "showClientTag", type: "boolean" },
  { lsKey: "relay-outpost-crash-reports-enabled", settingsKey: "crashReportsEnabled", type: "boolean" },
  { lsKey: "relay-outpost-hide-message-previews", settingsKey: "hideMessagePreviews", type: "boolean" },
  { lsKey: "relay-outpost-private-mode", settingsKey: "privateMode", type: "boolean" },
  // Petnames ride the ENCRYPTED settings event — that privacy property is the
  // whole feature (the public kind-3 petname field died of being public).
  { lsKey: "relay-outpost-petnames", settingsKey: "petnames", type: "json" },
  { lsKey: "relay-outpost-news-only-presets", settingsKey: "newsOnlyPresets", type: "boolean" },
  { lsKey: "relay-outpost-news-only-creators", settingsKey: "newsOnlyCreators", type: "boolean" },
  { lsKey: "relay-outpost-news-digest-only", settingsKey: "newsDigestOnly", type: "boolean" },
  { lsKey: "relay-outpost-news-show-worth-your-time", settingsKey: "newsShowWorthYourTime", type: "boolean" },
  { lsKey: "relay-outpost-news-muted-sources", settingsKey: "newsMutedSources", type: "json" },
  { lsKey: "relay-outpost-news-muted-keywords", settingsKey: "newsMutedKeywords", type: "json" },
];

const WATCHED_LS_KEYS = new Set(LOCAL_SETTINGS_KEYS.map(m => m.lsKey));
const WIDER_NETWORK_PREFIX = "ro_public_nostr:";
WATCHED_LS_KEYS.add("nostr_outpost_relays");
WATCHED_LS_KEYS.add("nostr_publish_relay_preference");

const PINNED_EVENTS_PREFIX = "relay-outpost-pinned-calendar-events";
const CUSTOM_HOLIDAYS_PREFIX = "relay-outpost-custom-holidays";
const HIDDEN_HOLIDAYS_PREFIX = "relay-outpost-hidden-holidays";

const ACTIVE_PUBKEY_KEY = "relay-outpost-active-pubkey";

// INVARIANT — DO NOT REMOVE AUTH KEYS HERE.
// `clearUserSpecificStorage` wipes per-account settings/drafts/caches when
// the active account changes. It MUST NEVER remove any of:
//   - "relay-outpost-pubkey"          (PUBKEY_CACHE_KEY)
//   - "relay-outpost-login-method"    (LOGIN_METHOD_KEY)
//   - "relay-outpost-local-account"   (encrypted nsec blob)
//   - "relay-outpost-local-secret"    (LOCAL_SECRET_STORAGE_KEY: plaintext nsec for "stay signed in" path)
//   - "relay-outpost-active-pubkey"   (ACTIVE_PUBKEY_KEY)
// Adding any of those to the static-key list below will silently log users
// out the next time they switch accounts. If you need to clear an auth
// key, do it from `logout()` in NostrAuthContext, not here.
export function clearUserSpecificStorage(oldPubkey?: string): void {
  for (const mapping of LOCAL_SETTINGS_KEYS) {
    try { localStorage.removeItem(mapping.lsKey); } catch {}
  }

  const staticKeys = [
    "nostr_outpost_relays",
    "nostr_publish_relay_preference",
    "nostr_custom_relays",
    "nostr_disabled_relays",
    "nostr_pinned_feeds",
    "defaultZapAmount",
    "relay-outpost-zap-presets",
    "relay-outpost-custom-tier-thresholds",
    "relay-outpost-custom-tiers-enabled",
    "relay-outpost-nwc-uri",
    "relay-outpost-hide-comment-trust",
    "relay-outpost-flagged-detection",
    "relay-outpost-dismissed-flagged",
    "relay-outpost-content-filter",
    "relay-outpost-raw-acknowledged",
    "relay-outpost-auto-mute-flagged",
    "relay-outpost-wot-filter",
    "relay-outpost-wot-choice-set",
    "relay_outpost_drafts",
    "relay_outpost_rss_bookmarks",
    "outpost:private-events",
    "zapPrivacy",
    "walletBalanceHidden",
    "engagement-badge-mode",
    "orbit_view_mode",
    "outpost-banner-index",
    "outpost-wallet-visible",
    "btcTrackerEnabled",
    "btcBadgeMode",
    "people_sort_orbit",
    "people_sort_crew",
    "people_sort_default",
  ];
  for (const key of staticKeys) {
    try { localStorage.removeItem(key); } catch {}
  }

  if (oldPubkey) {
    const prefixedKeys = [
      `relay-outpost-dm-demoted-${oldPubkey}`,
      `relay-outpost-badge-names:${oldPubkey}`,
      `relay-outpost-hidden-badges:${oldPubkey}`,
      `${PINNED_EVENTS_PREFIX}:${oldPubkey}`,
      `${CUSTOM_HOLIDAYS_PREFIX}:${oldPubkey}`,
      `${HIDDEN_HOLIDAYS_PREFIX}:${oldPubkey}`,
      `relay-outpost-settings-ts:${oldPubkey}`,
      `relay-outpost-settings-seen:${oldPubkey}`,
      `flight_log_list_changes_${oldPubkey.slice(0, 16)}`,
      `graperank_scores_cache:${oldPubkey.slice(0, 8)}`,
      `graperank_scores_cache_v2:${oldPubkey.slice(0, 8)}`,
    ];
    for (const key of prefixedKeys) {
      try { localStorage.removeItem(key); } catch {}
    }
  }

  try { sessionStorage.removeItem("graperank_auth"); } catch {}

  try { window.dispatchEvent(new CustomEvent("outpost-relays-changed")); } catch {}
  try { window.dispatchEvent(new CustomEvent("pinned-feeds-changed")); } catch {}
}

export function handleAccountSwitch(newPubkey: string): boolean {
  try {
    const storedPubkey = localStorage.getItem(ACTIVE_PUBKEY_KEY);
    const debug = (() => {
      try { return localStorage.getItem("debug-auth") === "1"; } catch { return false; }
    })();
    if (storedPubkey && storedPubkey !== newPubkey) {
      if (debug) console.log("[auth] handleAccountSwitch:", { stored: storedPubkey, new: newPubkey, action: "clear" });
      else console.log("[NIP-78] Account switch detected, clearing stale data from previous account");
      // Write the new active pubkey BEFORE clearing — if anything in the
      // clearer throws, we don't leave ACTIVE_PUBKEY_KEY pointing at the
      // old account (which would then re-clear on the next mount).
      localStorage.setItem(ACTIVE_PUBKEY_KEY, newPubkey);
      clearUserSpecificStorage(storedPubkey);
      return true;
    }
    if (!storedPubkey) {
      const legacyPubkey = localStorage.getItem("relay-outpost-pubkey");
      if (legacyPubkey && legacyPubkey !== newPubkey) {
        if (debug) console.log("[auth] handleAccountSwitch: legacy migration", { legacy: legacyPubkey, new: newPubkey, action: "clear" });
        else console.log("[NIP-78] Migration: different account detected, clearing stale data");
        // Same ordering invariant as above: claim ACTIVE_PUBKEY_KEY first.
        localStorage.setItem(ACTIVE_PUBKEY_KEY, newPubkey);
        clearUserSpecificStorage(legacyPubkey);
      } else {
        localStorage.setItem(ACTIVE_PUBKEY_KEY, newPubkey);
      }
    }
    if (debug && storedPubkey === newPubkey) {
      console.log("[auth] handleAccountSwitch:", { stored: storedPubkey, new: newPubkey, action: "noop" });
    }
    return false;
  } catch {
    return false;
  }
}

let isApplyingRemote = false;

// A settings write anywhere in the app schedules a sync. Through
// lib/storage-write-hook, never `localStorage.setItem = fn`: Safari stores
// that assignment as an item and keeps the real method, so sync never fired.
setStorageWriteListener(localStorage, "nip78-settings", (_op, key, changed) => {
  if (isApplyingRemote) return;
  if (WATCHED_LS_KEYS.has(key) || key.startsWith("relay-outpost-dm-demoted-") || key.startsWith(WIDER_NETWORK_PREFIX) || key === BLUR_OUTSIDE_KEY || key.startsWith(FIRST_OPT_IN_PREFIX) || key.startsWith(CONSENT_PREFIX) || key.startsWith(IGNORE_PREFIX) || key.startsWith(DISMISS_PREFIX) || key.startsWith(PINNED_EVENTS_PREFIX) || key.startsWith(CUSTOM_HOLIDAYS_PREFIX) || key.startsWith(HIDDEN_HOLIDAYS_PREFIX)) {
    // The edit is newer than any synced copy from this moment — not from when
    // the debounced sync gets round to it (3 s, or never if it lands before
    // the first load). Close the app in that window and the next load applied
    // the other device's older settings over it; an empty synced community
    // list removed the whole list (settings-sync-edits.test.ts). Only on a
    // device that already knows this account's settings: a new device's
    // defaults must never outrank what's synced. And only a real change: the
    // app rewrites some settings with the value they already had (the theme).
    if (changed && currentPubkey && hasKnownSettings(currentPubkey)) setLocalTimestamp(currentPubkey, Date.now());
    try { window.dispatchEvent(new CustomEvent("nip78-trigger-sync")); } catch {}
  }
});

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let currentSigner: ISigner | null = null;
let currentPubkey: string | null = null;
let syncInFlight = false;
let initialLoadDone = false;
/** What was last sent for each account: an unchanged copy is not sent again (lib/settings-send-once.ts). */
const sentSettings = sentLedger();

function settingsTsKey(pubkey: string): string {
  return `relay-outpost-settings-ts:${pubkey}`;
}

// "This device has heard this account's settings answer at least once" —
// either their settings arrived, or relays we really reached said there are
// none. Separate from the timestamp on purpose: stamping the timestamp on an
// empty answer would make these local defaults "newer" than settings a missed
// relay still holds, and the next sync would publish over them.
function settingsSeenKey(pubkey: string): string {
  return `relay-outpost-settings-seen:${pubkey}`;
}

/**
 * Does this device already know this account's settings? Decides whether a
 * sign-in can trust what is stored here (private mode, lib/private-mode.ts)
 * or must wait for the answer.
 */
export function hasKnownSettings(pubkey: string): boolean {
  if (getLocalTimestamp(pubkey) > 0) return true;
  try { return localStorage.getItem(settingsSeenKey(pubkey)) === "1"; } catch { return false; }
}

function markSettingsKnown(pubkey: string): void {
  try { nativeSetItem(localStorage, settingsSeenKey(pubkey), "1"); } catch {}
  privateModeSettingsSettled();
}

function getLocalTimestamp(pubkey: string): number {
  try {
    const stored = localStorage.getItem(settingsTsKey(pubkey));
    return stored ? parseInt(stored, 10) : 0;
  } catch {
    return 0;
  }
}

function setLocalTimestamp(pubkey: string, ts: number): void {
  try {
    nativeSetItem(localStorage, settingsTsKey(pubkey), String(ts));
  } catch {}
}

/** Written to your relays only, read from yours then your communities (lib/app-data-relays.ts). */
function settingsRelays(mode: "read" | "write"): string[] {
  return appDataRelays(mode, {
    active: getActiveDefaultRelays(),
    communities: getOutpostRelays().map((r) => r.url),
    filter: filterBlockedRelays,
    fallback: FALLBACK_SETTINGS_RELAYS,
  });
}

function defaultForType(type: SettingsMapping["type"]): string | boolean | number | string[] {
  switch (type) {
    case "string": return "";
    case "boolean": return false;
    case "number": return 0;
    case "json": return [];
  }
}

function readSetting(mapping: SettingsMapping): string | boolean | number | string[] {
  try {
    const raw = localStorage.getItem(mapping.lsKey);
    if (raw === null) return defaultForType(mapping.type);
    switch (mapping.type) {
      case "string": return raw;
      case "boolean": return raw === "true";
      case "number": return parseInt(raw, 10);
      case "json": return JSON.parse(raw);
    }
  } catch {}
  return defaultForType(mapping.type);
}

function isDefault(value: unknown, type: SettingsMapping["type"]): boolean {
  if (value === undefined || value === null) return true;
  switch (type) {
    case "string": return value === "";
    case "boolean": return value === false;
    case "number": return value === 0;
    case "json": return Array.isArray(value) && value.length === 0;
  }
}

function writeSetting(mapping: SettingsMapping, value: unknown): void {
  if (value === undefined) return;
  if (isDefault(value, mapping.type)) {
    try { localStorage.removeItem(mapping.lsKey); } catch {}
    return;
  }
  try {
    switch (mapping.type) {
      case "string":
        localStorage.setItem(mapping.lsKey, String(value));
        break;
      case "boolean":
        localStorage.setItem(mapping.lsKey, value ? "true" : "false");
        break;
      case "number":
        localStorage.setItem(mapping.lsKey, String(value));
        break;
      case "json":
        localStorage.setItem(mapping.lsKey, JSON.stringify(value));
        break;
    }
  } catch {}
}

function hasAnyPortableKeys(pubkey?: string): boolean {
  for (const mapping of LOCAL_SETTINGS_KEYS) {
    try {
      if (localStorage.getItem(mapping.lsKey) !== null) return true;
    } catch {}
  }
  try {
    if (getOutpostRelays().length > 0) return true;
  } catch {}
  if (pubkey) {
    // A brand-new account's one stored setting is its wider-network OFF; that
    // alone is worth carrying to its other devices.
    try {
      if (localStorage.getItem(`${WIDER_NETWORK_PREFIX}${pubkey}`) !== null) return true;
    } catch {}
    // An operator's report decisions are worth carrying too.
    if (Object.keys(readIgnoreMap(pubkey)).length > 0 || Object.keys(readDismissMap(pubkey)).length > 0) return true;
    try {
      const pinnedKey = `${PINNED_EVENTS_PREFIX}:${pubkey}`;
      const pinned = localStorage.getItem(pinnedKey);
      if (pinned) {
        const parsed = JSON.parse(pinned);
        if (Array.isArray(parsed) && parsed.length > 0) return true;
      }
    } catch {}
    try {
      const customKey = `${CUSTOM_HOLIDAYS_PREFIX}:${pubkey}`;
      const custom = localStorage.getItem(customKey);
      if (custom) {
        const parsed = JSON.parse(custom);
        if (Array.isArray(parsed) && parsed.length > 0) return true;
      }
    } catch {}
    try {
      const hiddenKey = `${HIDDEN_HOLIDAYS_PREFIX}:${pubkey}`;
      const hidden = localStorage.getItem(hiddenKey);
      if (hidden) {
        const parsed = JSON.parse(hidden);
        if (Array.isArray(parsed) && parsed.length > 0) return true;
      }
    } catch {}
  }
  return false;
}

function collectLocalSettings(pubkey: string): PortableSettings {
  const settings: PortableSettings = {
    version: SETTINGS_VERSION,
    lastModified: Date.now(),
  };

  for (const mapping of LOCAL_SETTINGS_KEYS) {
    const value = readSetting(mapping);
    Object.assign(settings, { [mapping.settingsKey]: value });
  }

  try {
    settings.outpostRelays = getOutpostRelays();
  } catch {
    settings.outpostRelays = [];
  }

  try {
    const demotedKey = `relay-outpost-dm-demoted-${pubkey}`;
    const demoted = localStorage.getItem(demotedKey);
    settings.dmDemotedPubkeys = demoted ? JSON.parse(demoted) : [];
  } catch {
    settings.dmDemotedPubkeys = [];
  }

  // The wider-network switch: what this account has, on or off. An unset
  // account (one from before the switch) reads as on, which is true.
  settings.widerNetwork = isWiderNetworkOn(pubkey);
  try { settings.blurOutsideSpace = localStorage.getItem(BLUR_OUTSIDE_KEY) === "1"; } catch {}
  settings.widerFirstOptIn = hasFirstOptIn(pubkey);
  const consentAt = adultConsentAt(pubkey);
  if (consentAt) settings.widerAdultConsentAt = consentAt;
  // Report decisions: sent whole; the receiving side merges entry by entry.
  const ignored = readIgnoreMap(pubkey);
  if (Object.keys(ignored).length > 0) settings.ignoredReporters = ignored;
  const dismissals = readDismissMap(pubkey);
  if (Object.keys(dismissals).length > 0) settings.reportDismissals = dismissals;

  try {
    settings.publishRelayPreference = localStorage.getItem("nostr_publish_relay_preference") || "";
  } catch {
    settings.publishRelayPreference = "";
  }

  try {
    const pinnedKey = `${PINNED_EVENTS_PREFIX}:${pubkey}`;
    const pinned = localStorage.getItem(pinnedKey);
    settings.pinnedCalendarEvents = pinned ? JSON.parse(pinned) : [];
  } catch {
    settings.pinnedCalendarEvents = [];
  }

  try {
    const customKey = `${CUSTOM_HOLIDAYS_PREFIX}:${pubkey}`;
    const custom = localStorage.getItem(customKey);
    settings.customCalendarHolidays = custom ? JSON.parse(custom) : [];
  } catch {
    settings.customCalendarHolidays = [];
  }

  try {
    const hiddenKey = `${HIDDEN_HOLIDAYS_PREFIX}:${pubkey}`;
    const hidden = localStorage.getItem(hiddenKey);
    settings.hiddenCalendarHolidays = hidden ? JSON.parse(hidden) : [];
  } catch {
    settings.hiddenCalendarHolidays = [];
  }

  return settings;
}

function applySettingsToLocal(settings: PortableSettings, pubkey: string): void {
  isApplyingRemote = true;
  try {
    for (const mapping of LOCAL_SETTINGS_KEYS) {
      const value = settings[mapping.settingsKey];
      if (value === undefined) {
        try { localStorage.removeItem(mapping.lsKey); } catch {}
      } else {
        writeSetting(mapping, value);
      }
    }
    // Settings with live in-memory state need a nudge — writeSetting bypasses
    // their setters. Private mode is the one that matters: a remote ON must
    // mask the chat list NOW, not after the next reload.
    armPrivateModeIfSet();

    try {
      if (Array.isArray(settings.outpostRelays) && settings.outpostRelays.length > 0) {
        localStorage.setItem("nostr_outpost_relays", JSON.stringify(settings.outpostRelays));
      } else {
        localStorage.removeItem("nostr_outpost_relays");
      }
      window.dispatchEvent(new CustomEvent("outpost-relays-changed"));
    } catch {}

    try {
      const demotedKey = `relay-outpost-dm-demoted-${pubkey}`;
      if (Array.isArray(settings.dmDemotedPubkeys) && settings.dmDemotedPubkeys.length > 0) {
        localStorage.setItem(demotedKey, JSON.stringify(settings.dmDemotedPubkeys));
      } else {
        localStorage.removeItem(demotedKey);
      }
    } catch {}

    // Only a boolean is applied, and absence NEVER clears: a copy from an
    // older build doesn't know the switch, and a new account's OFF must
    // survive it (lib/network-mode.ts — absence means on for existing users).
    if (typeof settings.widerNetwork === "boolean") {
      setPublicNostr(pubkey, settings.widerNetwork);
    }
    if (typeof settings.blurOutsideSpace === "boolean") writeBlurOutside(settings.blurOutsideSpace);
    if (settings.widerFirstOptIn === true) markFirstOptIn(pubkey);
    // A confirmation given on another device counts here; absence never clears one.
    if (typeof settings.widerAdultConsentAt === "string" && !Number.isNaN(Date.parse(settings.widerAdultConsentAt)) && !adultConsentAt(pubkey)) {
      recordAdultConsent(pubkey, new Date(settings.widerAdultConsentAt));
    }
    // Report decisions merge entry by entry, newest decision winning, so an
    // undo here survives an older copy from another device.
    if (settings.ignoredReporters && typeof settings.ignoredReporters === "object") {
      const merged = mergeIgnoreMaps(readIgnoreMap(pubkey), settings.ignoredReporters);
      if (JSON.stringify(merged) !== JSON.stringify(readIgnoreMap(pubkey))) writeIgnoreMap(pubkey, merged);
    }
    if (settings.reportDismissals && typeof settings.reportDismissals === "object") {
      const merged = mergeDismissMaps(readDismissMap(pubkey), settings.reportDismissals);
      if (JSON.stringify(merged) !== JSON.stringify(readDismissMap(pubkey))) writeDismissMap(pubkey, merged);
    }

    try {
      if (settings.publishRelayPreference) {
        localStorage.setItem("nostr_publish_relay_preference", settings.publishRelayPreference);
      } else {
        localStorage.removeItem("nostr_publish_relay_preference");
      }
    } catch {}

    try {
      const pinnedKey = `${PINNED_EVENTS_PREFIX}:${pubkey}`;
      if (Array.isArray(settings.pinnedCalendarEvents) && settings.pinnedCalendarEvents.length > 0) {
        localStorage.setItem(pinnedKey, JSON.stringify(settings.pinnedCalendarEvents));
      } else {
        localStorage.removeItem(pinnedKey);
      }
    } catch {}

    try {
      const customKey = `${CUSTOM_HOLIDAYS_PREFIX}:${pubkey}`;
      if (Array.isArray(settings.customCalendarHolidays) && settings.customCalendarHolidays.length > 0) {
        localStorage.setItem(customKey, JSON.stringify(settings.customCalendarHolidays));
      } else {
        localStorage.removeItem(customKey);
      }
    } catch {}

    try {
      const hiddenKey = `${HIDDEN_HOLIDAYS_PREFIX}:${pubkey}`;
      if (Array.isArray(settings.hiddenCalendarHolidays) && settings.hiddenCalendarHolidays.length > 0) {
        localStorage.setItem(hiddenKey, JSON.stringify(settings.hiddenCalendarHolidays));
      } else {
        localStorage.removeItem(hiddenKey);
      }
    } catch {}

    if (settings.theme) {
      window.dispatchEvent(new CustomEvent("nip78-theme-applied", { detail: settings.theme }));
    }

    if (settings.contrastLevel) {
      window.dispatchEvent(new CustomEvent("nip78-contrast-applied", { detail: settings.contrastLevel }));
    }

    setLocalTimestamp(pubkey, settings.lastModified);
    window.dispatchEvent(new CustomEvent("nip78-settings-applied"));
  } finally {
    isApplyingRemote = false;
  }
}

/**
 * `reached`: at least one of the relays asked was connected when the fetch
 * ended. A null without it is not "no settings" — nobody was asked
 * (RELAY_REACHABILITY.md: nostr-tools reports EOSE for relays it never
 * reached).
 */
async function fetchSettingsFromRelay(pubkey: string, signer: ISigner): Promise<{ settings: PortableSettings | null; reached: boolean }> {
  const relays = settingsRelays("read");
  const reachedAny = () => {
    try {
      const status = pool.listConnectionStatus();
      const norm = (u: string) => u.replace(/\/+$/, "").toLowerCase();
      return relays.some((r) => [...status].some(([url, open]) => open && norm(url) === norm(r)));
    } catch { return false; }
  };
  const sawEvent = { value: false };
  const settings = await fetchSettingsEvent(pubkey, signer, relays, sawEvent);
  // Settings that exist but couldn't be read (no NIP-44 signer, a bad
  // decrypt) are not an answer either: they may well say private mode is on.
  return { settings, reached: settings !== null || (!sawEvent.value && reachedAny()) };
}

async function fetchSettingsEvent(pubkey: string, signer: ISigner, relays: string[], sawEvent: { value: boolean }): Promise<PortableSettings | null> {
  return new Promise((resolve) => {
    let bestEvent: NostrEvent | null = null;
    let resolved = false;
    const closers: Array<{ close(): void }> = [];

    const timer = setTimeout(() => {
      for (const c of closers) { try { c.close(); } catch {} }
      finalize();
    }, FETCH_TIMEOUT);

    const finalize = async () => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timer);
      if (!bestEvent) {
        resolve(null);
        return;
      }
      sawEvent.value = true;

      try {
        if (!signer.nip44) {
          resolve(null);
          return;
        }
        const decrypted = await signer.nip44.decrypt(pubkey, bestEvent.content);
        const parsed: unknown = JSON.parse(decrypted);
        if (
          parsed !== null &&
          typeof parsed === "object" &&
          "version" in parsed &&
          typeof (parsed as PortableSettings).version === "number" &&
          "lastModified" in parsed &&
          typeof (parsed as PortableSettings).lastModified === "number"
        ) {
          resolve(parsed as PortableSettings);
        } else {
          resolve(null);
        }
      } catch (err) {
        console.error("[NIP-78] Failed to decrypt settings:", err);
        resolve(null);
      }
    };

    const sub = pool.subscribeMany(
      relays,
      { kinds: [KIND_APP_DATA], authors: [pubkey], "#d": [D_TAG], limit: 1 },
      {
        onevent(event: NostrEvent) {
          if (!bestEvent || event.created_at > bestEvent.created_at) {
            bestEvent = event;
          }
        },
        // nostr-tools calls this ONCE, after every relay has finished (or
        // failed) — not once per relay. Counting calls up to relays.length
        // never got there, so every load sat out FETCH_TIMEOUT: synced
        // settings (private mode among them) landed 12 s after sign-in.
        oneose() {
          sub.close();
          finalize();
        },
      },
    );
    closers.push(sub);
  });
}

interface UnsignedAppEvent {
  kind: number;
  created_at: number;
  tags: string[][];
  content: string;
}

async function publishSettingsToRelay(settings: PortableSettings, pubkey: string, signer: ISigner): Promise<boolean> {
  try {
    if (!signer.nip44) {
      console.warn("[NIP-78] Signer does not support NIP-44 encryption");
      return false;
    }

    const payload = JSON.stringify(settings);
    const encrypted = await signer.nip44.encrypt(pubkey, payload);

    const eventTemplate: UnsignedAppEvent = {
      kind: KIND_APP_DATA,
      created_at: Math.floor(Date.now() / 1000),
      tags: [["d", D_TAG]],
      content: encrypted,
    };

    const signed = await signWithTimeout(signer, eventTemplate as Parameters<ISigner["signEvent"]>[0]);
    if (!signed) return false;

    const relays = settingsRelays("write");
    await publishEvent(signed, relays, undefined, true);
    console.log("[NIP-78] Settings published to relays");
    return true;
  } catch (err) {
    console.error("[NIP-78] Failed to publish settings:", err);
    return false;
  }
}

export async function loadSettingsFromRelay(pubkey: string, signer: ISigner): Promise<boolean> {
  try {
    currentSigner = signer;
    currentPubkey = pubkey;

    const { settings: remoteSettings, reached } = await fetchSettingsFromRelay(pubkey, signer);
    const localTs = getLocalTimestamp(pubkey);

    if (!remoteSettings) {
      console.log("[NIP-78] No remote settings found");
      initialLoadDone = true;
      // Only an answer settles a waiting private-mode shield: relays we
      // reached said there are none. Reaching nobody leaves it up.
      if (reached) markSettingsKnown(pubkey);
      // "Nobody answered" is not "there are none". A device that has never
      // heard this account's settings holds only defaults (the wider network
      // reads as on, no communities): published, they would carry a newer
      // date than the real copy and replace it on every other device.
      if (hasAnyPortableKeys(pubkey) && hasKnownSettings(pubkey)) {
        console.log("[NIP-78] Local settings exist, publishing to relay");
        scheduleInitialPublish();
      }
      return false;
    }

    if (remoteSettings.lastModified > localTs) {
      console.log("[NIP-78] Remote settings are newer, applying");
      applySettingsToLocal(remoteSettings, pubkey);
      initialLoadDone = true;
      markSettingsKnown(pubkey);
      return true;
    }

    console.log("[NIP-78] Local settings are newer, publishing to relay");
    initialLoadDone = true;
    markSettingsKnown(pubkey);
    scheduleInitialPublish();
    return false;
  } catch (err) {
    console.error("[NIP-78] Failed to load settings:", err);
    initialLoadDone = true;
    return false;
  }
}

function scheduleInitialPublish(): void {
  if (!currentSigner || !currentPubkey) return;
  const pubkey = currentPubkey;
  const signer = currentSigner;
  setTimeout(async () => {
    if (syncInFlight || currentPubkey !== pubkey) return;
    syncInFlight = true;
    try {
      const settings = collectLocalSettings(pubkey);
      setLocalTimestamp(pubkey, settings.lastModified);
      if (await publishSettingsToRelay(settings, pubkey, signer)) sentSettings.sent(pubkey, settings);
    } catch (err) {
      console.error("[NIP-78] Initial publish failed:", err);
    } finally {
      syncInFlight = false;
    }
  }, SYNC_DEBOUNCE);
}

export function scheduleSyncToRelay(): void {
  if (!currentSigner || !currentPubkey || !initialLoadDone) return;

  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    syncTimer = null;
    if (syncInFlight || !currentSigner || !currentPubkey) return;
    // Still never heard this account's settings (no relay was reached at
    // sign-in): ask again before saying anything. The answer either brings
    // the real copy, or says there is none and lets this one go out.
    if (!hasKnownSettings(currentPubkey)) {
      void loadSettingsFromRelay(currentPubkey, currentSigner);
      return;
    }
    syncInFlight = true;

    try {
      const settings = collectLocalSettings(currentPubkey);
      // Something was written, but nothing that travels changed: nothing to say.
      if (!sentSettings.differs(currentPubkey, settings)) return;
      const pubkey = currentPubkey;
      setLocalTimestamp(pubkey, settings.lastModified);
      if (await publishSettingsToRelay(settings, pubkey, currentSigner)) sentSettings.sent(pubkey, settings);
    } catch (err) {
      console.error("[NIP-78] Background sync failed:", err);
    } finally {
      syncInFlight = false;
    }
  }, SYNC_DEBOUNCE);
}

export function initSettingsSync(pubkey: string, signer: ISigner): void {
  currentSigner = signer;
  currentPubkey = pubkey;
}

export function teardownSettingsSync(): void {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  currentSigner = null;
  currentPubkey = null;
  syncInFlight = false;
  initialLoadDone = false;
}
