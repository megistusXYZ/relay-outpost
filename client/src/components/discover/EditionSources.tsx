/**
 * "Your sources" in Discover's sheet: the news sources and shows the edition
 * is built from, changed right here instead of on another page. Add, remove
 * (with undo), bring a list in from another reader or podcast app, and take
 * yours with you. The same library News uses, kept on this device.
 */
import { useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { FOCUS_RING } from "@/lib/a11y";
import { laneFeeds, type NewsLane } from "@/lib/news-library";
import { addSources, removeSource, undoRemoveSource } from "@/lib/news-library-edit";
import { parseOpml, toOpml } from "@/lib/source-list-file";
import { useLibraryFeeds } from "@/hooks/use-news-library";

const ACTION = `text-brand hover:text-brand-strong font-medium ${FOCUS_RING}`;

/** How many of each the edition reads (the request budget, lib/discover-data.ts). */
export const EDITION_NEWS_SOURCES = 8;
export const EDITION_SHOWS = 3;

/** The largest file we will read as a list. A list of hundreds of sources is a few hundred KB. */
const MAX_LIST_BYTES = 2 * 1024 * 1024;

const LANES: { lane: NewsLane; label: string }[] = [{ lane: "news", label: "News" }, { lane: "listen", label: "Listen" }];

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

export function EditionSources({ onAdd }: { onAdd: () => void }) {
  const library = useLibraryFeeds();
  const [lane, setLane] = useState<NewsLane>("news");
  const [said, setSaid] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const list = laneFeeds(library, lane);
  const laneLabel = lane === "news" ? "News" : "Listen";
  const read = lane === "news" ? EDITION_NEWS_SOURCES : EDITION_SHOWS;

  const remove = (url: string, name: string) => {
    const before = removeSource(url);
    toast({
      title: `Removed ${name}`,
      action: <ToastAction altText="Undo" className="h-11 px-4" onClick={() => undoRemoveSource(before, url)}>Undo</ToastAction>,
    });
  };

  const bringIn = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_LIST_BYTES) { setSaid("That file is too large to be a list of sources."); return; }
    let text = "";
    try { text = await file.text(); } catch { setSaid("We couldn't open that file."); return; }
    const parsed = parseOpml(text);
    if (!parsed.ok) { setSaid("We couldn't read that file. It needs to be an OPML list, the kind other readers and podcast apps export."); return; }
    if (parsed.sources.length === 0) { setSaid("That list has no sources we can use."); return; }
    const { added, already } = addSources(parsed.sources, lane);
    const had = already > 0 ? ` You already had ${already}.` : "";
    setSaid(added > 0 ? `Added ${added} to ${laneLabel}.${had}` : `Nothing new: you already had all ${already}.`);
  };

  const takeOut = () => {
    const url = URL.createObjectURL(new Blob([toOpml(library)], { type: "text/x-opml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "my-sources.opml";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSaid(`Saved your ${library.length} sources as my-sources.opml.`);
  };

  return (
    <div className="mt-5" data-testid="edition-sources-editor">
      <p className="text-[13px] font-semibold text-foreground">Your sources</p>
      <p className="text-[13px] text-muted-foreground">Only these feed your edition and News. Nothing is added for you.</p>

      <div className="mt-1 flex items-center gap-1" role="group" aria-label="Which sources">
        {LANES.map((l) => (
          <button
            key={l.lane}
            type="button"
            aria-pressed={lane === l.lane}
            onClick={() => { setLane(l.lane); setSaid(null); }}
            className={`inline-flex items-center min-h-[44px] px-3 rounded-full text-sm ${lane === l.lane ? "font-semibold text-foreground bg-muted" : "text-muted-foreground hover:text-foreground"} ${FOCUS_RING}`}
            data-testid={`edition-sources-lane-${l.lane}`}
          >
            {l.label}
          </button>
        ))}
        <button type="button" onClick={onAdd} className={`${ACTION} ml-auto inline-flex items-center min-h-[44px] text-sm`} data-testid="edition-sources-add">
          Add a source
        </button>
      </div>

      {list.length === 0 ? (
        <p className="py-3 text-[13px] text-muted-foreground" data-testid="edition-sources-empty">
          {lane === "news" ? "No news sources yet. Add one, or bring a list in below." : "No shows yet. Add one, or bring a list in below."}
        </p>
      ) : (
        <ul className="divide-y divide-border" data-testid="edition-sources-list">
          {list.map((f) => (
            <li key={f.url} className="flex items-center gap-3 min-h-[52px]" data-testid="edition-sources-item">
              <span className="min-w-0 flex-1 py-1.5">
                <span className="block text-[15px] text-foreground truncate">{f.name}</span>
                <span className="block text-[13px] text-muted-foreground truncate">{hostOf(f.url)}</span>
              </span>
              <button
                type="button"
                onClick={() => remove(f.url, f.name)}
                aria-label={`Remove ${f.name}`}
                className={`${ACTION} inline-flex items-center min-h-[44px] px-1 text-sm shrink-0`}
                data-testid="edition-sources-remove"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > read && (
        <p className="pt-2 text-[13px] text-muted-foreground" data-testid="edition-sources-limit">
          {lane === "news"
            ? `Your edition reads the first ${read}. News reads all ${list.length}.`
            : `Your edition takes its episode from the first ${read}. Listen has all ${list.length}.`}
        </p>
      )}

      <p className="mt-4 text-[13px] font-semibold text-foreground">Bring your list</p>
      <p className="text-[13px] text-muted-foreground">Coming from another reader or podcast app? Bring every source in one file, or take yours with you.</p>
      <div className="flex flex-wrap items-center gap-x-5">
        <button type="button" onClick={() => fileRef.current?.click()} className={`${ACTION} inline-flex items-center min-h-[44px] text-sm`} data-testid="edition-sources-import">
          Import a list into {laneLabel}
        </button>
        <button type="button" onClick={takeOut} className={`${ACTION} inline-flex items-center min-h-[44px] text-sm`} data-testid="edition-sources-export">
          Export my list
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".opml,.xml,text/xml,application/xml,text/x-opml"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void bringIn(f); }}
        data-testid="edition-sources-file"
      />
      <p role="status" aria-live="polite" className="min-h-[20px] text-[13px] text-muted-foreground" data-testid="edition-sources-said">{said}</p>
    </div>
  );
}
