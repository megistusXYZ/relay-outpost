/**
 * "Your devices" in Discover's sheet: keep this setup the same wherever you
 * sign in. Off until you turn it on; saved encrypted to yourself on your own
 * relays (lib/discover-sync.ts). Every line here says what really happened:
 * "saved" only after a relay took it, "not saved" with the reason otherwise.
 */
import { useEffect, useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { FOCUS_RING } from "@/lib/a11y";
import {
  cancelDiscoverSyncChoice,
  deleteSavedDiscoverSetup,
  retryDiscoverSync,
  turnOffDiscoverSync,
  turnOnDiscoverSync,
  useDiscoverSync,
  type DiscoverSyncState,
} from "@/lib/discover-sync";

const ACTION = `text-brand hover:text-brand-strong font-medium inline-flex items-center min-h-[44px] text-sm ${FOCUS_RING}`;

const sources = (n: number) => `${n} ${n === 1 ? "source" : "sources"}`;

function said(s: DiscoverSyncState): string {
  if (s.deleted === "asked") return "We asked your relays to delete the saved copy. This device keeps its setup.";
  if (s.deleted === "failed") return "We couldn't reach your relays to delete the saved copy. It is off on this device.";
  if (s.phase === "working") return "Checking your relays…";
  if (s.phase === "saved") return "Saved to your relays.";
  if (s.phase === "not-saved") {
    if (s.reason === "unreadable") return "Not saved. Your relays hold a copy we couldn't read, so we left it alone.";
    if (s.reason === "refused") return "Not saved yet. Your relays didn't take it.";
    if (s.reason === "nothing-to-save") return "Not saved. There are no sources here to save.";
    return "Not saved yet. We couldn't reach your relays.";
  }
  return "";
}

export function EditionSync() {
  const sync = useDiscoverSync();
  const [confirming, setConfirming] = useState(false);
  // The question is asked from the page's offer too, and this sits at the foot
  // of a long sheet: bring it to the person rather than leave it out of sight.
  const choiceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sync.phase !== "choose") return;
    const t = window.setTimeout(() => choiceRef.current?.scrollIntoView({ block: "center" }), 350);
    return () => window.clearTimeout(t);
  }, [sync.phase]);
  const canRetry = sync.phase === "not-saved" && (sync.reason === "unreached" || sync.reason === "refused");

  return (
    <div className="mt-4" data-testid="edition-sync">
      <p className="text-[13px] font-semibold text-foreground">Your devices</p>
      {!sync.available ? (
        <p className="text-[13px] text-muted-foreground" data-testid="edition-sync-unavailable">
          The way you signed in can't encrypt to yourself, so your setup can't be saved privately. It stays on this device.
        </p>
      ) : (
        <>
          <label className="flex items-center gap-3 min-h-[52px] py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] text-foreground">Keep Discover the same on my devices</span>
              <span className="block text-[13px] text-muted-foreground">
                {sync.on ? "On. Your sources, their order and these switches are saved on your own relays, encrypted so only you can read them." : "Off. Your setup stays on this device."}
              </span>
            </span>
            <Switch
              checked={sync.on}
              disabled={sync.phase === "working" || sync.phase === "choose"}
              onCheckedChange={(on) => { setConfirming(false); if (on) void turnOnDiscoverSync(); else turnOffDiscoverSync(); }}
              aria-label="Keep Discover the same on my devices"
              data-testid="edition-sync-switch"
            />
          </label>

          {sync.phase === "choose" && sync.choose && (
            <div ref={choiceRef} className="pb-1" data-testid="edition-sync-choose">
              <p className="text-[13px] text-foreground">
                Another device already saved a setup with {sources(sync.choose.saved)}. This device has {sync.choose.here}. Which do you want?
              </p>
              <div className="flex flex-wrap items-center gap-x-5">
                <button type="button" className={ACTION} onClick={() => void turnOnDiscoverSync("combine")} data-testid="edition-sync-combine">Combine them</button>
                <button type="button" className={ACTION} onClick={() => void turnOnDiscoverSync("saved")} data-testid="edition-sync-use-saved">Use the saved one</button>
                <button type="button" className={ACTION} onClick={() => void turnOnDiscoverSync("mine")} data-testid="edition-sync-keep-mine">Keep this device's</button>
                <button type="button" className={ACTION} onClick={cancelDiscoverSyncChoice} data-testid="edition-sync-not-now">Not now</button>
              </div>
            </div>
          )}

          <p role="status" aria-live="polite" className="min-h-[20px] text-[13px] text-muted-foreground" data-testid="edition-sync-said">{said(sync)}</p>
          {canRetry && <button type="button" className={ACTION} onClick={retryDiscoverSync} data-testid="edition-sync-retry">Try again</button>}

          {sync.on && !confirming && (
            <button type="button" className={ACTION} onClick={() => setConfirming(true)} data-testid="edition-sync-delete">Delete the saved copy</button>
          )}
          {sync.on && confirming && (
            <div data-testid="edition-sync-delete-confirm">
              <p className="text-[13px] text-foreground">
                This asks your relays to delete the saved copy and turns this off here. A relay may keep a copy; it stays encrypted. Your other devices keep their setup but stop matching.
              </p>
              <div className="flex flex-wrap items-center gap-x-5">
                <button type="button" className={ACTION} onClick={() => { setConfirming(false); void deleteSavedDiscoverSetup(); }} data-testid="edition-sync-delete-yes">Delete it</button>
                <button type="button" className={ACTION} onClick={() => setConfirming(false)} data-testid="edition-sync-delete-no">Cancel</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
