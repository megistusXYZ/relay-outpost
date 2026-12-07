/**
 * One music track as a row in a library's track list: cover (which doubles as
 * play / pause, with a now-playing equalizer), title, artist, length.
 *
 * The audio library and the "Ready to publish" preview both draw this, so a
 * track looks the same before it is out as after.
 */
import { Music, Pause, Play, ListPlus, ArrowUpRight } from "lucide-react";
import type { MusicTrack } from "@/lib/music";
import { getOptimizedImageUrl } from "@/lib/nostr-helpers";
import { RelayOutpostInlineLoader } from "@/components/RelayOutpostLoader";

export function TrackRow({ track, current, playing, onPlay, onQueue, onShare, sharing }: {
  track: MusicTrack;
  /** This is the track the player holds. */
  current: boolean;
  /** The player is sounding right now. */
  playing: boolean;
  onPlay: () => void;
  /** Leave out to draw no "Add to queue" button. */
  onQueue?: () => void;
  /** Leave out to draw no "Share as post" button. */
  onShare?: () => void;
  sharing?: boolean;
}) {
  const dur = track.duration > 0 ? `${Math.floor(track.duration / 60)}:${String(Math.floor(track.duration % 60)).padStart(2, "0")}` : "";
  const sounding = current && playing;
  return (
    <div
      onClick={onPlay}
      className={`group/mrow flex items-center gap-2.5 px-2.5 py-1.5 cursor-pointer transition-colors ${current ? "bg-foreground/[0.06]" : "hover:bg-muted/40"}`}
      data-testid={`audio-track-${track.id}`}
    >
      <div className="relative w-8 h-8 rounded overflow-hidden shrink-0 bg-muted/30 ring-1 ring-border/20 dark:ring-primary/10">
        {track.coverUrl ? (
          <img src={getOptimizedImageUrl(track.coverUrl, 64) || track.coverUrl} alt="" className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-foreground/[0.05]"><Music className="w-3.5 h-3.5 text-muted-foreground" /></div>
        )}
        <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover/mrow:opacity-100 transition-opacity">
          {sounding ? <Pause className="w-3.5 h-3.5 text-white" /> : <Play className="w-3.5 h-3.5 text-white ml-0.5" />}
        </div>
        {sounding && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/35 group-hover/mrow:opacity-0 transition-opacity">
            <div className="flex items-end gap-[2px] h-3">
              <span className="w-[2px] bg-brand rounded-full animate-[equalizer_0.8s_ease-in-out_infinite]" style={{ height: "60%" }} />
              <span className="w-[2px] bg-brand rounded-full animate-[equalizer_0.8s_ease-in-out_infinite_0.2s]" style={{ height: "100%" }} />
              <span className="w-[2px] bg-brand rounded-full animate-[equalizer_0.8s_ease-in-out_infinite_0.4s]" style={{ height: "40%" }} />
            </div>
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-[13px] font-medium truncate ${current ? "text-foreground font-semibold" : ""}`}>{track.title}</p>
        <p className="text-xs text-muted-foreground truncate">{track.artist}</p>
      </div>
      {dur && <span className="text-xs tabular-nums font-mono text-muted-foreground shrink-0">{dur}</span>}
      {onQueue && (
        <button
          onClick={(e) => { e.stopPropagation(); onQueue(); }}
          className="shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06] opacity-0 group-hover/mrow:opacity-100 transition-all"
          aria-label="Add to queue" title="Add to queue" data-testid={`button-queue-${track.id}`}
        >
          <ListPlus className="w-3.5 h-3.5" />
        </button>
      )}
      {onShare && (
        <button
          onClick={(e) => { e.stopPropagation(); onShare(); }}
          disabled={sharing}
          className="shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-brand opacity-0 group-hover/mrow:opacity-100 transition-all"
          aria-label="Share as post" title="Share as post" data-testid={`button-share-track-row-${track.id}`}
        >
          {sharing ? <RelayOutpostInlineLoader className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
        </button>
      )}
    </div>
  );
}
