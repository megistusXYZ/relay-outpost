import { useState, useEffect, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MentionHighlightTextarea } from "@/components/MentionHighlightTextarea";
import { MentionSearch, type MentionResult } from "@/components/MentionSearch";
import { useMention } from "@/hooks/use-mention";
import { useToast } from "@/hooks/use-toast";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { uploadToNostrBuild, UploadError } from "@/lib/media-upload";
import { getPublishTarget } from "@/lib/outpost-relays";
import { publishEvent } from "@/lib/nostr";
import { followSend } from "@/lib/mark-signals";
import { clientTags } from "@/lib/nostr-helpers";
import { publishPodcastFeed } from "@/lib/music";
import { signWithTimeout } from "@/lib/signer-timeout";
import { createScheduledPost } from "@/lib/schedule";
import { UploadTrackDialog } from "@/components/UploadTrackDialog";
import { PostPreview } from "@/components/preview/PostPreview";
import { DeviceSwitch, type PreviewDevice } from "@/components/preview/DeviceFrame";
import { useBackClosable } from "@/hooks/use-back-closable";
import { studioPost } from "@/lib/studio-post";
import createBg from "../assets/images/create-bg.webp";
import {
  Pencil, Image as ImageIcon, Video as VideoIcon, Music, BookOpen, Mic,
  UploadCloud, Clock, ChevronLeft, Loader2, X,
} from "lucide-react";

// One global event opens the studio from anywhere (sidebar, mobile footer,
// Command Post header). Mounted once at the app root.
// (lib/shell-events.ts, so openers don't pull this overlay into the launch bundle)
import { OPEN_CREATE_STUDIO, openCreateStudio, openNoteComposer } from "@/lib/shell-events";
export { OPEN_CREATE_STUDIO, openCreateStudio };

type Step = "picker" | "photo" | "video" | "audio" | "podcast";

// Each type gets its own tinted icon chip (chip = soft bg, icon = matching hue)
// so the grid reads at a glance — hues reused from the app's feed-card accents.
const TYPES: { id: Step | "note" | "article"; label: string; icon: typeof Pencil; desc: string; chip: string; tint: string }[] = [
  { id: "note", label: "Post", icon: Pencil, desc: "A few quick words", chip: "bg-brand/10", tint: "text-brand" },
  { id: "photo", label: "Photo", icon: ImageIcon, desc: "Share an image", chip: "bg-sky-500/10", tint: "text-sky-600 dark:text-sky-400" },
  { id: "video", label: "Video", icon: VideoIcon, desc: "Share a video", chip: "bg-rose-500/10", tint: "text-rose-600 dark:text-rose-400" },
  { id: "audio", label: "Audio", icon: Music, desc: "Publish a track", chip: "bg-teal-500/10", tint: "text-teal-600 dark:text-teal-400" },
  { id: "article", label: "Article", icon: BookOpen, desc: "Write long-form", chip: "bg-amber-500/10", tint: "text-warning" },
  { id: "podcast", label: "Podcast", icon: Mic, desc: "Connect an RSS feed", chip: "bg-emerald-500/10", tint: "text-success dark:text-emerald-400" },
];

export function CreateStudio() {
  const [, setLocation] = useLocation();
  const { pubkey, signer } = useNostrAuth();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("picker");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  // @mentions in the caption, as in the post composer: the picker finds
  // people, and publishing turns each into a nostr:npub reference and a p tag.
  const { mentionActive, mentionQuery, detectMention, insertMention, closeMention, resolveContent, getMentionTags, clearMentionTags } = useMention();
  const captionRef = useRef<HTMLTextAreaElement>(null);
  const onCaptionChange = useCallback((e: { target: HTMLTextAreaElement }) => {
    const value = e.target.value;
    setCaption(value);
    detectMention(value, e.target.selectionStart ?? value.length);
  }, [detectMention]);
  const onMentionSelect = useCallback((result: MentionResult) => {
    setCaption(insertMention(result, caption, captionRef));
  }, [caption, insertMention]);
  const [podcastUrl, setPodcastUrl] = useState("");
  const [scheduleOn, setScheduleOn] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [audioDialogOpen, setAudioDialogOpen] = useState(false);
  // The chosen file as the browser can show it, before anything is uploaded.
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  // Looking at the post as readers will get it, before Publish.
  const [reviewing, setReviewing] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>("phone");
  useBackClosable(open && reviewing, () => setReviewing(false));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setStep("picker");
    setFile(null);
    setReviewing(false);
    setFileUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
    setCaption(""); setPodcastUrl(""); clearMentionTags();
    setScheduleOn(false); setScheduleAt(""); setBusy(false); setStatus("");
    setPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
    setCoverFile(null);
    setCoverPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
  }, []);

  useEffect(() => {
    const onOpen = () => { reset(); setOpen(true); };
    window.addEventListener(OPEN_CREATE_STUDIO, onOpen);
    return () => window.removeEventListener(OPEN_CREATE_STUDIO, onOpen);
  }, [reset]);

  const close = useCallback(() => { setOpen(false); reset(); }, [reset]);

  const pickType = useCallback((id: typeof TYPES[number]["id"]) => {
    if (id === "note") {
      close();
      // The note composer (mentions, polls, emoji), started the way its own
      // button does, on any page including Chats. After the studio has closed
      // and handed focus back, or it would take focus from the composer's box.
      setTimeout(openNoteComposer, 60);
      return;
    }
    if (id === "article") { close(); setLocation("/articles/write"); return; }
    // Audio delegates to the canonical, richer track publisher (cover art, genre,
    // description, duration, privacy metadata-strip, validation) — one audio flow.
    if (id === "audio") { close(); setTimeout(() => setAudioDialogOpen(true), 60); return; }
    setStep(id as Step);
  }, [close, setLocation]);

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setFile(f);
    setPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null; });
    setFileUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return f ? URL.createObjectURL(f) : null; });
  };
  const clearFile = () => {
    setFile(null);
    setReviewing(false);
    setPreviewUrl((p) => { if (p) URL.revokeObjectURL(p); return null; });
    setFileUrl((p) => { if (p) URL.revokeObjectURL(p); return null; });
  };

  const onCoverFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    if (f && !f.type.startsWith("image/")) {
      toast({ title: "Images only", description: "Pick an image for the cover.", variant: "destructive" });
      return;
    }
    setCoverFile(f);
    setCoverPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return f ? URL.createObjectURL(f) : null; });
  };
  const clearCover = () => {
    setCoverFile(null);
    setCoverPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
  };

  const requireAuth = () => {
    if (!pubkey || !signer) { toast({ title: "Sign in first", description: "Connect your account to publish.", variant: "destructive" }); return false; }
    return true;
  };

  const publishOrSchedule = async (template: any, preview: string) => {
    const signed = await signWithTimeout(signer!, template);
    const { relays, userSelected } = getPublishTarget();
    if (scheduleOn && scheduleAt) {
      const when = new Date(scheduleAt);
      if (isNaN(when.getTime()) || when.getTime() < Date.now() + 30_000) {
        throw new Error("Pick a time at least a minute from now.");
      }
      await createScheduledPost(signed, relays, when, pubkey!, preview);
      toast({ title: "Scheduled", description: `Publishes ${when.toLocaleString()}.` });
    } else {
      // "Published" is said only when a relay took it; the New-post button
      // follows the same send (lib/mark-signals).
      const took = await followSend(publishEvent(signed, relays, undefined, userSelected));
      if (!took) throw new Error("Your post didn't reach any relays.");
      toast({ title: "Published", description: "Your content is live." });
    }
    window.dispatchEvent(new CustomEvent("content-published"));
  };

  const handlePublish = async () => {
    if (!requireAuth()) return;
    setBusy(true);
    try {
      if (step === "podcast") {
        const url = podcastUrl.trim();
        if (!/^https?:\/\//i.test(url)) throw new Error("Enter a valid RSS feed URL.");
        const ok = await publishPodcastFeed(url, signer);
        if (!ok) throw new Error("Couldn't publish the feed to relays.");
        toast({ title: "Podcast connected", description: "Your feed is now on your profile." });
        window.dispatchEvent(new CustomEvent("content-published"));
        close();
        return;
      }
      if (!file) throw new Error("Choose a file first.");
      setStatus("Uploading…");
      const { url } = await uploadToNostrBuild(file, setStatus, signer);
      // Optional cover image for video — powers the thumbnail and richer previews.
      // (Audio is published via the dedicated UploadTrackDialog, which has its own
      // cover-art flow.) Uploaded separately so it has its own hosted URL.
      let coverUrl = "";
      if (coverFile && step === "video") {
        setStatus("Uploading cover…");
        const up = await uploadToNostrBuild(coverFile, setStatus, signer);
        coverUrl = up.url;
      }
      setStatus("Publishing…");
      const now = Math.floor(Date.now() / 1000);
      let template: any;
      // Mentions go out as nostr:npub references with p tags, exactly as a
      // post's do, so the people tagged are notified and other apps link them.
      const text = resolveContent(caption);
      const mentionTags = getMentionTags(caption);
      let preview = text;
      // A video's imeta carries an optional `image` so other apps show a poster.
      template = { ...studioPost({ type: step === "photo" ? "photo" : "video", text, url, mime: file.type, coverUrl: coverUrl || undefined, extraTags: [...clientTags(), ...mentionTags] }), created_at: now };
      preview = text || (step === "photo" ? "Photo" : "Video");
      await publishOrSchedule(template, preview);
      close();
    } catch (err: any) {
      const msg = err instanceof UploadError ? err.message : (err?.message || "Something went wrong.");
      toast({ title: "Couldn't publish", description: msg, variant: "destructive" });
      setBusy(false);
      setStatus("");
    }
  };

  const canSchedule = step === "photo" || step === "video";
  // The same post Publish makes, pointing at the file still on this device.
  const reviewDraft = reviewing && file && fileUrl && canSchedule
    ? studioPost({ type: step === "photo" ? "photo" : "video", text: resolveContent(caption), url: fileUrl, mime: file.type, coverUrl: step === "video" ? coverPreviewUrl || undefined : undefined, extraTags: getMentionTags(caption), onDevice: true })
    : null;
  const publishButton = (
    <Button className="w-full" disabled={busy || !file} onClick={handlePublish} data-testid="button-create-publish">
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
      {scheduleOn && canSchedule ? "Schedule" : "Publish"}
    </Button>
  );
  const acceptFor = step === "photo" ? "image/*" : "video/*";

  return (
    <>
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogContent className={`glass-dialog-card border-brand/15 ${reviewDraft ? "max-w-3xl" : "max-w-lg"} w-[calc(100vw-1.5rem)] max-h-[88vh] overflow-y-auto p-0 gap-0 rounded-2xl sm:rounded-2xl`} data-testid="dialog-create-studio">
        {/* Subtle space backdrop — blends into the modal in both themes. Sits at
            a NEGATIVE z so it's behind the content AND the close button (raising
            content with a positive z hid the X). A background-tinted gradient
            keeps the satellites visible up top while the buttons stay crisp.
            The radial violet glow is a single static gradient — GPU-cheap, no
            fixed-attachment textures (see the PR #98 mobile-flicker rule). */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
          <img
            src={createBg}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 hidden h-full w-full object-cover object-top dark:block dark:opacity-[0.24]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-background/25 via-background/60 to-background/92" />
          <div className="absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_75%_100%_at_50%_0%,rgba(13,15,18,0.14),transparent_70%)] dark:bg-[radial-gradient(ellipse_75%_100%_at_50%_0%,rgba(255,255,255,0.22),transparent_70%)]" />
        </div>
        <div className="px-5 pt-5 pb-3.5 border-b border-brand/10 dark:border-white/[0.06]">
          <DialogTitle className="flex items-center gap-2.5 text-base">
            {step !== "picker" && (
              <button onClick={() => { if (reviewing) { setReviewing(false); return; } setStep("picker"); clearFile(); }} className="flex h-9 w-9 -ml-2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors" data-testid="button-create-back" aria-label="Back">
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            {step === "picker" ? "Create" : reviewDraft ? (step === "video" ? "Ready to publish" : "Preview") : `New ${step}`}
          </DialogTitle>
          <DialogDescription className="text-xs mt-1">
            {step === "picker" ? "Pick a format — it files into the right place automatically." : reviewDraft ? "How it will look in the feed. Nothing is uploaded until you publish." : "Publishes to your relays and your profile."}
          </DialogDescription>
        </div>

        {/* min-w-0: the preview's frame is wider than a phone until it is scaled, and must not widen the dialog. */}
        <div className="p-5 min-w-0">
          {step === "picker" && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" data-testid="create-type-grid">
              {TYPES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => pickType(t.id)}
                  className={`group flex h-full min-h-[104px] flex-col items-start gap-2 p-3.5 rounded-[20px] border bg-card hover:bg-foreground/[0.03] hover:border-foreground/30 motion-safe:active:scale-[0.98] transition-[background-color,border-color,transform] duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                    t.id === "note"
                      ? "border-foreground/25"
                      : "border-border/60"
                  }`}
                  data-testid={`create-type-${t.id}`}
                >
                  <span aria-hidden className={`flex h-9 w-9 items-center justify-center rounded-lg ${t.chip} ring-1 ring-inset ring-white/[0.06]`}>
                    <t.icon className={`w-[18px] h-[18px] ${t.tint}`} />
                  </span>
                  <span className="text-sm font-medium text-foreground">{t.label}</span>
                  <span className="text-xs text-muted-foreground leading-tight">{t.desc}</span>
                </button>
              ))}
            </div>
          )}

          {step === "podcast" && (
            <div className="space-y-3">
              <label className="text-xs font-medium text-muted-foreground">Podcast RSS feed URL</label>
              <Input value={podcastUrl} onChange={(e) => setPodcastUrl(e.target.value)} placeholder="https://example.com/feed.xml" inputMode="url" className="bg-card/60 dark:bg-white/[0.03] border-brand/15 dark:border-brand/10" data-testid="input-podcast-url" />
              <p className="text-xs text-muted-foreground">Episodes appear under Media → Audio on your profile.</p>
              <Button className="w-full" disabled={busy || !podcastUrl.trim()} onClick={handlePublish} data-testid="button-publish-podcast">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4 mr-1.5" />} Connect podcast
              </Button>
            </div>
          )}

          {reviewDraft && pubkey && (
            <div className="space-y-3 min-w-0" data-testid="create-review">
              {/* Publish sits above the picture of the post, so it is in reach without scrolling past it. */}
              <div className="flex items-center justify-between gap-3">
                <DeviceSwitch device={previewDevice} onChange={setPreviewDevice} />
                <div className="w-32 shrink-0">{publishButton}</div>
              </div>
              {busy && status && <p className="text-xs text-muted-foreground text-right">{status}</p>}
              <PostPreview draft={reviewDraft} pubkey={pubkey} device={previewDevice} />
            </div>
          )}

          {(step === "photo" || step === "video") && (
            <div className={reviewDraft ? "hidden" : "space-y-3"}>
              <input ref={fileInputRef} type="file" accept={acceptFor} className="hidden" onChange={onFile} data-testid="input-create-file" />
              {!file ? (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex flex-col items-center justify-center gap-2 py-10 rounded-xl border-2 border-dashed border-brand/20 dark:border-brand/15 bg-card/40 dark:bg-white/[0.02] hover:border-brand/50 hover:bg-brand/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-colors"
                  data-testid="button-pick-file"
                >
                  <UploadCloud className="w-7 h-7 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Choose {step === "photo" ? "an image" : step === "video" ? "a video" : "an audio file"}</span>
                </button>
              ) : (
                <div className="flex items-center gap-3 p-3 rounded-xl border border-brand/15 dark:border-brand/10 bg-card/60 dark:bg-white/[0.03]">
                  {previewUrl ? (
                    <img src={previewUrl} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />
                  ) : (
                    <div className="w-14 h-14 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      {step === "video" ? <VideoIcon className="w-6 h-6 text-muted-foreground" /> : <Music className="w-6 h-6 text-muted-foreground" />}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{file.name}</div>
                    <div className="text-xs text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(1)} MB</div>
                  </div>
                  <button onClick={clearFile} className="text-muted-foreground hover:text-foreground" data-testid="button-clear-file" aria-label="Remove file">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {/* The same box as before; the highlighter mirrors these classes
                    on its overlay, so no `flex` (it would break the text flow). */}
                <MentionHighlightTextarea
                  ref={captionRef}
                  value={caption}
                  onChange={onCaptionChange}
                  placeholder="Add a caption… type @ to tag someone"
                  rows={3}
                  autoComplete="off"
                  className="block min-h-[80px] w-full rounded-md border px-3 py-2 text-sm leading-relaxed placeholder:text-muted-foreground bg-card/60 dark:bg-white/[0.03] border-brand/15 dark:border-brand/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background resize-none"
                  data-testid="input-create-caption"
                />
                {mentionActive && (
                  <MentionSearch query={mentionQuery} visible={mentionActive} onSelect={onMentionSelect} onClose={closeMention} position="static" />
                )}
              </div>

              {step === "video" && (
                <div className="rounded-xl border border-brand/15 dark:border-brand/10 bg-card/60 dark:bg-white/[0.03] p-3">
                  <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={onCoverFile} data-testid="input-cover-file" />
                  <div className="flex items-center gap-3">
                    {coverPreviewUrl ? (
                      <img src={coverPreviewUrl} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />
                    ) : (
                      <button
                        type="button"
                        onClick={() => coverInputRef.current?.click()}
                        className="w-14 h-14 rounded-lg border-2 border-dashed border-brand/20 dark:border-brand/15 hover:border-brand/50 hover:bg-brand/5 flex items-center justify-center shrink-0 transition-colors"
                        data-testid="button-pick-cover"
                        aria-label="Add cover image"
                      >
                        <ImageIcon className="w-5 h-5 text-muted-foreground" />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-foreground">
                        Cover image <span className="text-xs font-normal text-brand">· Recommended</span>
                      </div>
                      <div className="text-xs text-muted-foreground leading-tight">
                        Shows as the video thumbnail and improves how your post previews everywhere.
                      </div>
                    </div>
                    {coverPreviewUrl ? (
                      <button type="button" onClick={clearCover} className="text-muted-foreground hover:text-foreground shrink-0" aria-label="Remove cover image" data-testid="button-clear-cover">
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <button type="button" onClick={() => coverInputRef.current?.click()} className="text-xs font-medium text-brand shrink-0" data-testid="button-add-cover">
                        Add
                      </button>
                    )}
                  </div>
                </div>
              )}

              {canSchedule && (
                <div className="rounded-xl border border-brand/15 dark:border-brand/10 bg-card/60 dark:bg-white/[0.03] p-3 space-y-2">
                  <label className="flex items-center justify-between text-sm cursor-pointer">
                    <span className="flex items-center gap-2"><Clock className="w-4 h-4 text-muted-foreground" /> Schedule for later</span>
                    <input type="checkbox" checked={scheduleOn} onChange={(e) => setScheduleOn(e.target.checked)} className="accent-brand" data-testid="toggle-schedule" />
                  </label>
                  {scheduleOn && (
                    <Input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} className="bg-card/60 dark:bg-white/[0.03] border-brand/15 dark:border-brand/10" data-testid="input-schedule-at" />
                  )}
                </div>
              )}

              {busy && status && <p className="text-xs text-muted-foreground text-center">{status}</p>}
              {step === "video" ? (
                // A video goes through a last look before it is uploaded and sent.
                <Button className="w-full" disabled={busy || !file} onClick={() => setReviewing(true)} data-testid="button-create-continue">Continue</Button>
              ) : (
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" disabled={busy || !file} onClick={() => setReviewing(true)} data-testid="button-create-preview">Preview</Button>
                  {!reviewDraft && <div className="flex-1">{publishButton}</div>}
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
    {/* Audio publishing is delegated to the canonical, richer track dialog. */}
    <UploadTrackDialog
      open={audioDialogOpen}
      onOpenChange={setAudioDialogOpen}
      onPublished={() => window.dispatchEvent(new CustomEvent("content-published"))}
    />
    </>
  );
}
