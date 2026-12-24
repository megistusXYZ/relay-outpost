/**
 * Desktop primary-chrome preference + the "Classic sidebar" escape hatch.
 *
 * The desktop Stories rail (a slim icon-only ring rail that brings the mobile
 * OrbitMenu language to desktop) is the DEFAULT desktop chrome. Users who prefer
 * the original labeled sidebar tree flip "Classic sidebar" on — a kill-switch in
 * the Concord/Discover mould: unset = new rail, `"1"` = classic sidebar.
 *
 * Desktop-only: the setting has no effect on mobile (OrbitMenu overlay +
 * MobileFooter are untouched); callers gate on the viewport themselves.
 */
import { useSyncExternalStore } from "react";

// Not the first key this lived under. Sign-up used to turn "ro_classic_sidebar"
// on by itself, for the whole browser, so other accounts there got the old menu
// without asking. A value under that name says nothing about what anyone chose,
// so it is no longer read.
const CLASSIC_KEY = "ro_classic_sidebar_chosen";
export const DESKTOP_CHROME_CHANGED = "desktop-chrome-changed";

/** True when the user has opted back into the original labeled sidebar. */
export function isClassicSidebar(): boolean {
  try {
    return localStorage.getItem(CLASSIC_KEY) === "1"; // default OFF (unset = new rail)
  } catch {
    return false;
  }
}

export function setClassicSidebar(on: boolean): void {
  try {
    localStorage.setItem(CLASSIC_KEY, on ? "1" : "0");
  } catch {}
  // Asking for it means wanting to see it, whatever was closed before.
  if (on) rememberSidebarClosed(false);
  try {
    window.dispatchEvent(new Event(DESKTOP_CHROME_CHANGED));
  } catch {}
}

/**
 * Does the labelled sidebar start open? It is the whole navigation for someone
 * who has it, so yes, unless they closed it themselves.
 */
export function labelledSidebarOpens(s: { classic: boolean; closedByHand: boolean }): boolean {
  return s.classic && !s.closedByHand;
}

const CLOSED_KEY = "ro_sidebar_closed";

/** The person opened or closed the labelled sidebar themselves. Per device. */
export function rememberSidebarClosed(closed: boolean): void {
  try {
    if (closed) localStorage.setItem(CLOSED_KEY, "1");
    else localStorage.removeItem(CLOSED_KEY);
  } catch {}
}

/** The rule above, read for this device. Phones use their own sheet and ignore it. */
export function sidebarStartsOpen(): boolean {
  let closedByHand = false;
  try { closedByHand = localStorage.getItem(CLOSED_KEY) === "1"; } catch {}
  return labelledSidebarOpens({ classic: isClassicSidebar(), closedByHand });
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(DESKTOP_CHROME_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(DESKTOP_CHROME_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Reactive read (re-renders on change, same tab or cross-tab). */
export function useClassicSidebar(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (isClassicSidebar() ? "1" : "0"),
    () => "0",
  ) === "1";
}
