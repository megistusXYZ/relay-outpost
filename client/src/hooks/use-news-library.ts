/**
 * Your sources, live: re-reads the stored library whenever any page changes it
 * (lib/news-library-edit.ts) or another tab does.
 */
import { useMemo, useSyncExternalStore } from "react";
import { NEWS_SOURCE_ORDER_KEY, loadLibraryFeeds } from "@/lib/news-library";
import { NEWS_LIBRARY_CHANGED } from "@/lib/news-library-edit";
import { CUSTOM_FEEDS_KEY, HIDDEN_DEFAULTS_KEY, type SavedFeed } from "@/lib/rss-feeds";

function subscribe(onChange: () => void): () => void {
  window.addEventListener(NEWS_LIBRARY_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(NEWS_LIBRARY_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function snapshot(): string {
  try { return `${localStorage.getItem(CUSTOM_FEEDS_KEY) ?? ""}|${localStorage.getItem(HIDDEN_DEFAULTS_KEY) ?? ""}|${localStorage.getItem(NEWS_SOURCE_ORDER_KEY) ?? ""}`; } catch { return ""; }
}

export function useLibraryFeeds(): SavedFeed[] {
  const key = useSyncExternalStore(subscribe, snapshot, () => "");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => loadLibraryFeeds(), [key]);
}
