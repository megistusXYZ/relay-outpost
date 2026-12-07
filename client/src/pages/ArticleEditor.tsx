import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import { Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import LinkExtension from "@tiptap/extension-link";
import ImageExtension from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import Underline from "@tiptap/extension-underline";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { createLowlight, common } from "lowlight";
import TurndownService from "turndown";

const lowlight = createLowlight(common);

const IframeEmbed = Node.create({
  name: "iframeEmbed",
  group: "block",
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      width: { default: "560" },
      height: { default: "315" },
      frameborder: { default: "0" },
      allowfullscreen: { default: true } };
  },
  parseHTML() {
    return [{ tag: "iframe[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["iframe", mergeAttributes(HTMLAttributes)];
  } });

const VideoEmbed = Node.create({
  name: "videoEmbed",
  group: "block",
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      controls: { default: true },
      style: { default: "max-width:100%;border-radius:8px;" } };
  },
  parseHTML() {
    return [{ tag: "video[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["video", mergeAttributes(HTMLAttributes)];
  } });

const AudioEmbed = Node.create({
  name: "audioEmbed",
  group: "block",
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      controls: { default: true },
      style: { default: "width:100%;" } };
  },
  parseHTML() {
    return [{ tag: "audio[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["audio", mergeAttributes(HTMLAttributes)];
  } });

function escapeHtml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function getRelayModeStyle(preset: string): { text: string; dot: string } {
  switch (preset) {
    case "private": return { text: "text-warning", dot: "bg-amber-400" };
    case "public": return { text: "text-success dark:text-green-400", dot: "bg-green-400" };
    case "all": return { text: "text-brand", dot: "bg-brand" };
    default: return { text: "text-muted-foreground", dot: "bg-muted-foreground/40" };
  }
}

import type { Event } from "nostr-tools";
import { publishEvent, pool, eventStore, throttledPoolSubscribe, FAST_RELAYS } from "@/lib/nostr";
import { buildArticleEvent, estimateReadingTime, KIND_LONG_FORM, HORIZON_SECTION_NAMESPACE, DEFAULT_HORIZON_SECTIONS, decodeNaddr, articleToDraft } from "@/lib/nip23";
import { RelayPublishPicker, usePublishRelayPreference } from "@/components/RelayPublishPicker";
import { getOutpostRelays } from "@/lib/outpost-relays";
import { createScheduledPost } from "@/lib/schedule";
import { uploadToNostrBuild, uploadMediaForOutpost, UploadError, validateFile } from "@/lib/media-upload";
import { fetchNip11 } from "@/lib/nip11";
import { classifyUrl, extractYouTubeId, getRumbleEmbedUrl } from "@/lib/media-utils";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { useToast } from "@/hooks/use-toast";
import { signWithTimeout, handleSignerError, isSignerError } from "@/lib/signer-timeout";
import { useLocation } from "wouter";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { parseFrontmatter, markdownToHtml, type FrontmatterMeta } from "@/lib/markdown-import";
import { RelayOutpostInlineLoader } from "@/components/RelayOutpostLoader";
import { formatDistanceToNow } from "date-fns";
import {
  Bold,
  Italic,
  UnderlineIcon,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  ImageIcon,
  LinkIcon,
  Minus,
  Undo,
  Redo,
  Send,
  X,
  BookOpen,
  Upload,
  Eye,
  MoreHorizontal,
  FileText,
  Trash2,
  Clock,
  ShieldCheck,
  FilePlus,
  Video,
  Music,
  FileDown,
  Bookmark,
  FolderOpen,
  ChevronDown,
  Plus,
  MessageSquareOff,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger } from "@/components/ui/tooltip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ComposeEmojiPicker } from "@/components/ComposeEmojiPicker";
import { ArticlePublishStep, type PublishStepTab } from "@/components/articles/ArticlePublishStep";
import type { ArticleDraftView } from "@/components/articles/ArticlePreview";
import { Segments } from "@/components/preview/DeviceFrame";
import { useBackClosable } from "@/hooks/use-back-closable";
import { useIsMobile } from "@/hooks/use-mobile";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import type { CustomEmoji } from "@/hooks/use-custom-emojis";

const turndownService = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-" });

function buildSafeHtml(el: HTMLElement, content: string): string {
  const tag = el.tagName.toLowerCase();
  const style = el.getAttribute("style");
  const styleAttr = style ? ` style="${style.replace(/"/g, "&quot;")}"` : "";
  return `<${tag}${styleAttr}>${content}</${tag}>`;
}

turndownService.addRule("styledBlock", {
  filter: (node) => {
    const tag = node.nodeName;
    return (
      (tag === "P" || tag === "DIV" || /^H[1-6]$/.test(tag) || tag === "BLOCKQUOTE") &&
      !!(node as HTMLElement).getAttribute("style")
    );
  },
  replacement: (content, node) =>
    `\n\n${buildSafeHtml(node as HTMLElement, content.trim())}\n\n` });

turndownService.addRule("centerTag", {
  // <center> is long obsolete, so turndown's tag-name types leave it out.
  filter: (node) => node.nodeName === "CENTER",
  replacement: (content) => `\n\n<center>${content.trim()}</center>\n\n` });

turndownService.addRule("styledInline", {
  filter: (node) =>
    node.nodeName === "SPAN" && !!(node as HTMLElement).getAttribute("style"),
  replacement: (content, node) =>
    buildSafeHtml(node as HTMLElement, content) });

turndownService.addRule("iframeEmbed", {
  filter: "iframe",
  replacement: (_content, node) => {
    const src = (node as HTMLElement).getAttribute("src") || "";
    return `\n\n${src}\n\n`;
  } });

turndownService.addRule("videoEmbed", {
  filter: "video",
  replacement: (_content, node) => {
    const src = (node as HTMLElement).getAttribute("src") || "";
    return `\n\n${src}\n\n`;
  } });

turndownService.addRule("audioEmbed", {
  filter: "audio",
  replacement: (_content, node) => {
    const src = (node as HTMLElement).getAttribute("src") || "";
    return `\n\n${src}\n\n`;
  } });

turndownService.addRule("richMediaBlock", {
  filter: (node) => {
    const el = node as HTMLElement;
    if (el.nodeName !== "DIV") return false;
    const dtype = el.getAttribute("data-type");
    return dtype === "video-embed" || dtype === "audio-embed" || dtype === "file-attachment" || dtype === "bookmark-card";
  },
  replacement: (content, node) => {
    const el = node as HTMLElement;
    const dtype = el.getAttribute("data-type");
    if (dtype === "file-attachment" || dtype === "bookmark-card") {
      const anchor = el.querySelector("a");
      if (anchor) {
        const href = anchor.getAttribute("href") || "";
        const text = anchor.textContent || href;
        return `\n\n[${text}](${href})\n\n`;
      }
    }
    return `\n\n${content.trim()}\n\n`;
  } });

const DRAFTS_KEY = "relay_outpost_article_drafts";
const AUTOSAVE_INTERVAL = 3000;

interface ArticleDraft {
  id: string;
  title: string;
  summary: string;
  bannerUrl: string;
  hashtags: string[];
  htmlContent: string;
  section?: string;
  savedAt: number;
}

function generateDraftId(): string {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function loadDrafts(): ArticleDraft[] {
  try {
    const stored = localStorage.getItem(DRAFTS_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

function saveDrafts(drafts: ArticleDraft[]) {
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts.slice(0, 20)));
}

function ToolbarButton({
  icon: Icon,
  label,
  active,
  onClick,
  disabled,
  testId,
  shortcut }: {
  icon: typeof Bold;
  label: string;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
  testId: string;
  shortcut?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          onClick={onClick}
          disabled={disabled}
          className={`h-8 w-8 shrink-0 toggle-elevate ${active ? "toggle-elevated" : ""}`}
          data-testid={testId}
        >
          <Icon className="w-4 h-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <p>{label}{shortcut ? ` (${shortcut})` : ""}</p>
      </TooltipContent>
    </Tooltip>
  );
}



function ImageInsertPopover({
  isUploading,
  onUpload }: {
  isUploading: boolean;
  onUpload: (file: File) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          data-testid="button-insert-image"
        >
          <ImageIcon className="w-4 h-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3 space-y-2" align="start">
        <p className="text-xs font-medium text-foreground mb-2">Insert Image</p>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUpload(f);
            e.target.value = "";
          }}
          data-testid="input-image-file"
        />
        <Button
          variant="outline"
          size="sm"
          className="w-full gap-2 h-10"
          onClick={() => fileRef.current?.click()}
          disabled={isUploading}
          data-testid="button-upload-image"
        >
          {isUploading ? <RelayOutpostInlineLoader className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
          {isUploading ? "Uploading..." : "Upload from device"}
        </Button>
        <Popover>
          <PopoverTrigger asChild>
            <button className="text-xs text-success hover:underline flex items-center gap-1 pt-1 transition-colors cursor-pointer" data-testid="button-inline-image-privacy">
              <ShieldCheck className="w-2.5 h-2.5" />
              Location removed from photos
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-60 p-3 text-xs space-y-2" align="start" side="top">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <ShieldCheck className="w-3.5 h-3.5 text-green-500" />
              Photos leave without their location
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Pictures are stripped of GPS, device and camera details before they leave your device.
            </p>
          </PopoverContent>
        </Popover>
      </PopoverContent>
    </Popover>
  );
}

function SectionPicker({
  value,
  onChange,
  relayUrl }: {
  value: string;
  onChange: (v: string) => void;
  relayUrl: string;
}) {
  const [existingSections, setExistingSections] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [customInput, setCustomInput] = useState("");

  useEffect(() => {
    let unmounted = false;
    const sectionSet = new Set<string>();

    const sub = pool.subscribeMany(
      [relayUrl],
      { kinds: [KIND_LONG_FORM], limit: 200 },
      {
        onevent(e: Event) {
          if (unmounted) return;
          const sTag = e.tags.find(
            (t: string[]) => t[0] === "l" && t[2] === HORIZON_SECTION_NAMESPACE
          );
          if (sTag?.[1]) sectionSet.add(sTag[1]);
        },
        oneose() {
          if (unmounted) return;
          setExistingSections(Array.from(sectionSet).sort());
          sub.close();
        } },
    );

    const timeout = setTimeout(() => {
      if (!unmounted) {
        setExistingSections(Array.from(sectionSet).sort());
        sub.close();
      }
    }, 8000);

    return () => {
      unmounted = true;
      sub.close();
      clearTimeout(timeout);
    };
  }, [relayUrl]);

  const allSections = useMemo(() => {
    const combined = new Set(existingSections);
    for (const d of DEFAULT_HORIZON_SECTIONS) combined.add(d);
    return Array.from(combined).sort();
  }, [existingSections]);

  const filteredSections = useMemo(() => {
    if (!customInput.trim()) return allSections;
    const q = customInput.toLowerCase();
    return allSections.filter((s) => s.toLowerCase().includes(q));
  }, [allSections, customInput]);

  return (
    <div className="rounded-xl bg-card/40 dark:bg-card/20 backdrop-blur-sm border border-border/30 dark:border-primary/10 px-3 py-2 shadow-sm shadow-primary/5 dark:shadow-primary/10 transition-all duration-300 hover:shadow-md hover:shadow-primary/8 dark:hover:shadow-primary/15 hover:border-border/50 dark:hover:border-primary/20">
      <div className="flex items-center gap-2">
        <FolderOpen className="w-4 h-4 text-muted-foreground shrink-0" />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              className="flex items-center gap-1.5 text-sm text-left flex-1 min-w-0 cursor-pointer transition-colors"
              data-testid="button-section-picker"
            >
              <span className={`truncate ${value ? "text-foreground" : "text-muted-foreground"}`}>
                {value || "Select section (optional)"}
              </span>
              <ChevronDown className="w-3 h-3 text-muted-foreground/40 shrink-0" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-60 p-2 space-y-1" align="start">
            <Input
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Search or type new section..."
              className="h-7 text-base sm:text-xs mb-1"
              onKeyDown={(e) => {
                if (e.key === "Enter" && customInput.trim()) {
                  onChange(customInput.trim());
                  setCustomInput("");
                  setOpen(false);
                }
              }}
              autoFocus
              data-testid="input-section-search"
            />
            <div className="max-h-40 overflow-y-auto space-y-0.5">
              {filteredSections.map((s) => (
                <button
                  key={s}
                  className={`w-full text-left text-xs px-2 py-1.5 rounded-md transition-colors cursor-pointer ${
                    value === s
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-muted/20"
                  }`}
                  onClick={() => {
                    onChange(value === s ? "" : s);
                    setCustomInput("");
                    setOpen(false);
                  }}
                >
                  <span className="flex items-center gap-1.5">
                    <FolderOpen className="w-3 h-3 shrink-0" />
                    {s}
                    {existingSections.includes(s) && (
                      <span className="text-xs text-muted-foreground ml-auto">existing</span>
                    )}
                  </span>
                </button>
              ))}
              {customInput.trim() && !filteredSections.some((s) => s.toLowerCase() === customInput.trim().toLowerCase()) && (
                <button
                  className="w-full text-left text-[13px] px-2 py-1.5 rounded-md text-brand hover:bg-foreground/[0.05] transition-colors cursor-pointer"
                  onClick={() => {
                    onChange(customInput.trim());
                    setCustomInput("");
                    setOpen(false);
                  }}
                >
                  <span className="flex items-center gap-1.5">
                    <Plus className="w-3 h-3 shrink-0" />
                    Create "{customInput.trim()}"
                  </span>
                </button>
              )}
            </div>
          </PopoverContent>
        </Popover>
        {value && (
          <button
            onClick={() => onChange("")}
            className="text-muted-foreground transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}

function BannerUploadZone({
  bannerUrl,
  onUpload,
  onRemove,
  isUploading }: {
  bannerUrl: string;
  onUpload: (file: File) => void;
  onRemove: () => void;
  isUploading: boolean;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) onUpload(file);
  }, [onUpload]);

  if (bannerUrl) {
    return (
      <div className="relative aspect-[21/9] rounded-xl overflow-hidden bg-muted/30 group ring-1 ring-border/30 dark:ring-primary/10 shadow-lg shadow-primary/5 dark:shadow-primary/10 transition-all duration-300 hover:shadow-xl hover:shadow-primary/10 dark:hover:shadow-primary/20 hover:ring-primary/20 dark:hover:ring-primary/25" data-testid="banner-preview">
        <img src={bannerUrl} alt="Banner" className="w-full h-full object-cover" loading="lazy" decoding="async" data-testid="img-banner-preview" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent sm:from-transparent sm:via-transparent sm:group-hover:from-black/40 sm:group-hover:via-black/10 transition-all duration-300 flex items-center justify-center">
          <Button
            variant="ghost"
            size="icon"
            className="reveal-on-hover duration-200 bg-black/50 hover:bg-black/70 text-white backdrop-blur-sm rounded-full shadow-lg"
            onClick={onRemove}
            data-testid="button-remove-banner"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUpload(f);
          e.target.value = "";
        }}
        data-testid="input-banner-file"
      />
      <button
        type="button"
        className={`w-full h-24 sm:h-28 rounded-xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center gap-1.5 cursor-pointer group/upload ${
          isDragging
            ? "border-primary bg-primary/10 shadow-lg shadow-primary/20 dark:shadow-primary/30 scale-[1.01]"
            : "border-border/40 hover:border-primary/40 hover:bg-primary/[0.03] dark:hover:bg-primary/[0.06] hover:shadow-md hover:shadow-primary/10 dark:hover:shadow-primary/15"
        }`}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        disabled={isUploading}
        data-testid="banner-upload-zone"
      >
        {isUploading ? (
          <>
            <RelayOutpostInlineLoader className="w-7 h-7 text-muted-foreground" />
            <span className="text-xs text-muted-foreground font-medium">Uploading…</span>
          </>
        ) : (
          <>
            <div className="w-10 h-10 rounded-full bg-primary/8 dark:bg-primary/12 flex items-center justify-center group-hover/upload:bg-primary/15 dark:group-hover/upload:bg-primary/20 transition-colors duration-300">
              <Upload className="w-5 h-5 text-muted-foreground group-hover/upload:text-foreground transition-colors duration-300" />
            </div>
            <span className="text-xs text-muted-foreground font-medium">Add a picture</span>
            <span className="text-xs text-muted-foreground hidden sm:block">or drag and drop</span>
          </>
        )}
      </button>
      <Popover>
        <PopoverTrigger asChild>
          <button className="text-xs text-muted-foreground hover:text-foreground hover:underline flex items-center gap-1 w-full transition-colors cursor-pointer py-0.5" data-testid="button-banner-privacy">
            <ShieldCheck className="w-2.5 h-2.5" />
            Location removed from photos
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-3 text-xs space-y-2" align="center">
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-green-500" />
            Photos leave without their location
          </div>
          <p className="text-muted-foreground leading-relaxed">
            Your images are scrubbed before they leave your device. GPS coordinates, device info, timestamps, and camera data are stripped automatically — keeping your location and identity private on the network.
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export default function ArticleEditor() {
  const { pubkey, signer, attemptReconnect } = useNostrAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const outpostRelay = useMemo(() => urlParams.get("relay") || null, [urlParams]);
  /** Editing a published article: its link. The edit saves to the same address. */
  const editNaddr = useMemo(() => urlParams.get("edit") || null, [urlParams]);
  const [editing, setEditing] = useState<{ naddr: string; dTag: string; publishedAt: number; title: string } | null>(null);
  const [editLoading, setEditLoading] = useState(!!editNaddr);
  useDocumentTitle(editNaddr ? "Edit article" : "Write Article");

  const [relayBlossomServers, setRelayBlossomServers] = useState<string[]>([]);

  useEffect(() => {
    if (!outpostRelay) return;
    let cancelled = false;
    fetchNip11(outpostRelay).then((doc) => {
      if (cancelled) return;
      if (doc?.blossom_servers && doc.blossom_servers.length > 0) {
        setRelayBlossomServers(doc.blossom_servers);
      }
    });
    return () => { cancelled = true; };
  }, [outpostRelay]);

  const uploadForArticle = useCallback(async (
    file: File,
    onStatus?: (status: string) => void,
    imageOptions?: { maxDimension?: number },
  ) => {
    if (outpostRelay) {
      return uploadMediaForOutpost(file, relayBlossomServers, onStatus, signer, imageOptions);
    }
    return uploadToNostrBuild(file, onStatus, signer, imageOptions);
  }, [outpostRelay, relayBlossomServers, signer]);

  const [title, setTitle] = useState(() => urlParams.get("title") || "");
  const [summary, setSummary] = useState(() => urlParams.get("summary") || "");
  const [bannerUrl, setBannerUrl] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [section, setSection] = useState(() => urlParams.get("section") || "");
  const [commentsDisabled] = useState(() => urlParams.get("comments") === "off");
  const [isPublishing, setIsPublishing] = useState(false);
  const [isFileUploading, setIsFileUploading] = useState(false);
  const [showRelayPicker, setShowRelayPicker] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState("");
  const { pref: relayPref, relays: selectedRelays, label: relayLabel, updatePref: setRelayPref } = usePublishRelayPreference();
  const [isBannerUploading, setIsBannerUploading] = useState(false);
  const [isImageUploading, setIsImageUploading] = useState(false);
  /** The last step before publishing, and which half of it a phone opens on. */
  const [step, setStep] = useState<PublishStepTab | null>(null);
  useBackClosable(step !== null, () => setStep(null));
  const isMobile = useIsMobile();
  const keyboardInset = useKeyboardInset(isMobile);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const [drafts, setDrafts] = useState<ArticleDraft[]>(loadDrafts);
  const [currentDraftId, setCurrentDraftId] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [draftBanner, setDraftBanner] = useState<ArticleDraft | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastAutoSaveRef = useRef<string>("");
  const uploadImageRef = useRef<(file: File) => void>(() => {});
  const pasteHtmlRef = useRef<(html: string) => void>(() => {});
  const pasteMediaUrlRef = useRef<(url: string, mediaType: string) => void>(() => {});
  const importMdRef = useRef<(file: File) => void>(() => {});
  const mdInputRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<{ html: string; meta: FrontmatterMeta } | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false }),
      CodeBlockLowlight.configure({
        lowlight,
        HTMLAttributes: {
          class: "hljs rounded-md text-sm",
          spellcheck: "false" } }),
      LinkExtension.configure({
        openOnClick: false,
        HTMLAttributes: { class: "text-primary underline" } }),
      ImageExtension.configure({
        inline: true,
        allowBase64: false,
        HTMLAttributes: { class: "rounded-md max-w-full" } }),
      Placeholder.configure({
        placeholder: "Start writing your article..." }),
      Underline,
      IframeEmbed,
      VideoEmbed,
      AudioEmbed,
    ],
    editorProps: {
      attributes: {
        class: "prose dark:prose-invert max-w-none min-h-[300px] sm:min-h-[400px] focus:outline-none px-0 py-3 prose-headings:font-bold prose-headings:tracking-tight prose-p:leading-relaxed prose-a:text-primary prose-img:rounded-md prose-pre:bg-muted prose-pre:border prose-pre:border-border prose-code:text-primary/80 prose-blockquote:border-l-primary/50",
        "data-testid": "editor-content" },
      handleDrop(view, event) {
        const file = event.dataTransfer?.files?.[0];
        if (file && file.type.startsWith("image/")) {
          event.preventDefault();
          uploadImageRef.current(file);
          return true;
        }
        if (file && (/\.(md|markdown|mdown|mkd)$/i.test(file.name) || file.type === "text/markdown")) {
          event.preventDefault();
          importMdRef.current(file);
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        const items = event.clipboardData?.items;
        if (items) {
          for (const item of items) {
            if (item.type.startsWith("image/")) {
              event.preventDefault();
              const file = item.getAsFile();
              if (file) uploadImageRef.current(file);
              return true;
            }
          }
        }

        if (event.clipboardData?.getData("text/html")) return false;

        const text = event.clipboardData?.getData("text/plain")?.trim() || "";

        if (text && /^https?:\/\//i.test(text)) {
          const mediaType = classifyUrl(text);
          if (mediaType === "youtube" || mediaType === "video" || mediaType === "rumble" || mediaType === "audio") {
            event.preventDefault();
            pasteMediaUrlRef.current(text, mediaType);
            return true;
          }
        }

        if (text && /<[a-z][a-z0-9]*[\s>]/i.test(text) && /<\/[a-z][a-z0-9]*>/i.test(text)) {
          event.preventDefault();
          pasteHtmlRef.current(text);
          return true;
        }

        return false;
      } },
    onUpdate: () => {
      setHasUnsavedChanges(true);
    } });

  const addHashtag = useCallback(() => {
    const tag = tagInput.trim().toLowerCase().replace(/^#/, "");
    if (tag && !hashtags.includes(tag)) {
      setHashtags((prev) => [...prev, tag]);
      setHasUnsavedChanges(true);
    }
    setTagInput("");
  }, [tagInput, hashtags]);

  const removeHashtag = useCallback((tag: string) => {
    setHashtags((prev) => prev.filter((t) => t !== tag));
    setHasUnsavedChanges(true);
  }, []);

  const isValidUrl = useCallback((url: string): boolean => {
    try {
      const parsed = new URL(url);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  }, []);

  const insertLink = useCallback(() => {
    if (!editor) return;
    const url = prompt("Enter URL:");
    if (url) {
      if (!isValidUrl(url)) {
        toast({ title: "Invalid URL", description: "Please enter a valid http or https URL.", variant: "destructive" });
        return;
      }
      editor.chain().focus().setLink({ href: url }).run();
    }
  }, [editor, isValidUrl, toast]);

  const insertVideoEmbed = useCallback(() => {
    if (!editor) return;
    const url = prompt("Enter video URL (YouTube, Rumble, or direct video link):");
    if (url) {
      if (!isValidUrl(url)) {
        toast({ title: "Invalid URL", description: "Please enter a valid video URL.", variant: "destructive" });
        return;
      }
      const ytId = extractYouTubeId(url);
      if (ytId) {
        editor.chain().focus().insertContent(
          `<div data-type="video-embed"><iframe src="https://www.youtube.com/embed/${ytId}" width="560" height="315" frameborder="0" allowfullscreen></iframe></div><p></p>`
        ).run();
      } else if (/rumble\.com\//i.test(url)) {
        const rumbleEmbedUrl = getRumbleEmbedUrl(url);
        if (rumbleEmbedUrl) {
          editor.chain().focus().insertContent(
            `<div data-type="video-embed"><iframe src="${rumbleEmbedUrl}" width="560" height="315" frameborder="0" allowfullscreen></iframe></div><p></p>`
          ).run();
        } else {
          editor.chain().focus().insertContent(
            `<div data-type="video-embed"><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">▶ ${escapeHtml(url)}</a></div><p></p>`
          ).run();
        }
      } else {
        const mediaType = classifyUrl(url);
        if (mediaType === "video") {
          editor.chain().focus().insertContent(
            `<div data-type="video-embed"><video controls src="${url}" style="max-width:100%;border-radius:8px;"></video></div><p></p>`
          ).run();
        } else {
          editor.chain().focus().insertContent(
            `<div data-type="video-embed"><a href="${url}" target="_blank" rel="noopener noreferrer">▶ ${url}</a></div><p></p>`
          ).run();
        }
      }
      setHasUnsavedChanges(true);
    }
  }, [editor, isValidUrl, toast]);

  const insertAudioEmbed = useCallback(() => {
    if (!editor) return;
    const url = prompt("Enter audio URL (mp3, wav, ogg, etc.):");
    if (url) {
      if (!isValidUrl(url)) {
        toast({ title: "Invalid URL", description: "Please enter a valid audio URL.", variant: "destructive" });
        return;
      }
      editor.chain().focus().insertContent(
        `<div data-type="audio-embed"><audio controls src="${url}" style="width:100%;"></audio></div><p></p>`
      ).run();
      setHasUnsavedChanges(true);
    }
  }, [editor, isValidUrl, toast]);

  const handleFileUpload = useCallback(async (file: File) => {
    if (!editor) return;
    const MAX_FILE_SIZE = 100 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      toast({ title: "File too large", description: "Maximum file size is 100 MB.", variant: "destructive" });
      return;
    }
    setIsFileUploading(true);
    try {
      const result = await uploadForArticle(file);
      const fileName = file.name || "file";
      const fileSize = file.size < 1024 * 1024
        ? `${(file.size / 1024).toFixed(1)} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
      const ext = fileName.split(".").pop()?.toUpperCase() || "FILE";
      editor.chain().focus().insertContent(
        `<div data-type="file-attachment" style="display:flex;align-items:center;gap:8px;padding:10px 14px;border:1px solid rgba(255,255,255,0.1);border-radius:8px;background:rgba(255,255,255,0.03);margin:8px 0;">` +
        `<span style="font-size:20px;">📎</span>` +
        `<span><a href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer" style="font-weight:500;">${escapeHtml(fileName)}</a>` +
        `<br/><span style="font-size:12px;opacity:0.5;">${escapeHtml(ext)} · ${fileSize}</span></span></div><p></p>`
      ).run();
      setHasUnsavedChanges(true);
      toast({ title: "File uploaded", description: `${fileName} attached to your article.` });
    } catch (err) {
      toast({ title: "Upload failed", description: err instanceof UploadError ? err.message : "Could not upload file.", variant: "destructive" });
    } finally {
      setIsFileUploading(false);
    }
  }, [editor, uploadForArticle, toast]);

  const insertBookmarkLink = useCallback(async () => {
    if (!editor) return;
    const url = prompt("Enter URL to bookmark:");
    if (url) {
      if (!isValidUrl(url)) {
        toast({ title: "Invalid URL", description: "Please enter a valid URL.", variant: "destructive" });
        return;
      }
      const displayUrl = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
      let domain = "";
      try { domain = new URL(url).hostname; } catch { domain = displayUrl; }
      let linkTitle = displayUrl;
      let linkDescription = "";
      let faviconUrl = "";
      try {
        const resp = await fetch(url, { mode: "cors", signal: AbortSignal.timeout(5000) });
        if (resp.ok) {
          const html = await resp.text();
          const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
          if (titleMatch) linkTitle = titleMatch[1].trim();
          const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
                           html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
          if (descMatch) linkDescription = descMatch[1].trim().slice(0, 150);
          faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
        }
      } catch {}
      const faviconHtml = faviconUrl
        ? `<img src="${escapeHtml(faviconUrl)}" width="16" height="16" style="vertical-align:middle;margin-right:4px;border-radius:2px;" />`
        : `<span style="font-size:18px;">🔗</span>`;
      const descHtml = linkDescription
        ? `<br/><span style="font-size:11px;opacity:0.5;">${escapeHtml(linkDescription)}</span>`
        : "";
      editor.chain().focus().insertContent(
        `<div data-type="bookmark-card" style="display:flex;align-items:center;gap:8px;padding:10px 14px;border:1px solid rgba(255,255,255,0.1);border-radius:8px;background:rgba(255,255,255,0.03);margin:8px 0;">` +
        `${faviconHtml}` +
        `<span><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="font-weight:500;">${escapeHtml(linkTitle)}</a>` +
        `<br/><span style="font-size:12px;opacity:0.5;">${escapeHtml(domain)}</span>${descHtml}</span></div><p></p>`
      ).run();
      setHasUnsavedChanges(true);
    }
  }, [editor, isValidUrl, toast]);

  const fileUploadRef = useRef<HTMLInputElement>(null);
  const videoUploadRef = useRef<HTMLInputElement>(null);
  const audioUploadRef = useRef<HTMLInputElement>(null);

  const handleVideoUpload = useCallback(async (file: File) => {
    if (!editor) return;
    const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
    if (file.size > MAX_VIDEO_SIZE) {
      toast({ title: "Video too large", description: "Maximum video size is 100 MB.", variant: "destructive" });
      return;
    }
    setIsFileUploading(true);
    try {
      const result = await uploadForArticle(file);
      editor.chain().focus().insertContent(
        `<div data-type="video-embed"><video controls src="${result.url}" style="max-width:100%;border-radius:8px;"></video></div><p></p>`
      ).run();
      setHasUnsavedChanges(true);
      toast({ title: "Video uploaded", description: `${file.name} embedded in your article.` });
    } catch (err) {
      toast({ title: "Upload failed", description: err instanceof UploadError ? err.message : "Could not upload video.", variant: "destructive" });
    } finally {
      setIsFileUploading(false);
    }
  }, [editor, uploadForArticle, toast]);

  const handleAudioUpload = useCallback(async (file: File) => {
    if (!editor) return;
    const MAX_AUDIO_SIZE = 50 * 1024 * 1024;
    if (file.size > MAX_AUDIO_SIZE) {
      toast({ title: "Audio too large", description: "Maximum audio size is 50 MB.", variant: "destructive" });
      return;
    }
    setIsFileUploading(true);
    try {
      const result = await uploadForArticle(file);
      editor.chain().focus().insertContent(
        `<div data-type="audio-embed"><audio controls src="${result.url}" style="width:100%;"></audio></div><p></p>`
      ).run();
      setHasUnsavedChanges(true);
      toast({ title: "Audio uploaded", description: `${file.name} embedded in your article.` });
    } catch (err) {
      toast({ title: "Upload failed", description: err instanceof UploadError ? err.message : "Could not upload audio.", variant: "destructive" });
    } finally {
      setIsFileUploading(false);
    }
  }, [editor, uploadForArticle, toast]);

  const handleEmojiInsert = useCallback((text: string, emoji?: CustomEmoji) => {
    if (!editor) return;
    if (emoji) {
      editor.chain().focus().setImage({
        src: emoji.url,
        alt: `:${emoji.shortcode}:`,
        title: `:${emoji.shortcode}:` }).run();
    } else {
      editor.chain().focus().insertContent(text).run();
    }
    setHasUnsavedChanges(true);
  }, [editor]);

  const handleGifInsert = useCallback((url: string) => {
    if (!editor) return;
    editor.chain().focus().setImage({ src: url }).run();
    setHasUnsavedChanges(true);
  }, [editor]);

  const handleInlineImageUpload = useCallback(async (file: File) => {
    if (!editor) return;
    try {
      validateFile(file, true);
    } catch (err) {
      toast({ title: "Invalid file", description: err instanceof UploadError ? err.message : "Unsupported file.", variant: "destructive" });
      return;
    }
    setIsImageUploading(true);
    try {
      const result = await uploadForArticle(file);
      editor.chain().focus().setImage({ src: result.url }).run();
      toast({ title: "Image uploaded", description: "Image inserted into your article." });
    } catch (err) {
      toast({ title: "Upload failed", description: err instanceof UploadError ? err.message : "Could not upload image.", variant: "destructive" });
    } finally {
      setIsImageUploading(false);
    }
  }, [editor, uploadForArticle, toast]);

  useEffect(() => {
    uploadImageRef.current = handleInlineImageUpload;
  }, [handleInlineImageUpload]);

  useEffect(() => {
    pasteHtmlRef.current = (html: string) => {
      if (editor) {
        editor.commands.insertContent(html);
      }
    };
  }, [editor]);

  useEffect(() => {
    pasteMediaUrlRef.current = (url: string, mediaType: string) => {
      if (!editor) return;
      if (mediaType === "youtube") {
        const ytId = extractYouTubeId(url);
        if (ytId) {
          editor.chain().focus().insertContent(
            `<div data-type="video-embed"><iframe src="https://www.youtube.com/embed/${ytId}" width="560" height="315" frameborder="0" allowfullscreen></iframe></div><p></p>`
          ).run();
          setHasUnsavedChanges(true);
          return;
        }
      }
      if (mediaType === "rumble") {
        const rumbleEmbedUrl = getRumbleEmbedUrl(url);
        if (rumbleEmbedUrl) {
          editor.chain().focus().insertContent(
            `<div data-type="video-embed"><iframe src="${rumbleEmbedUrl}" width="560" height="315" frameborder="0" allowfullscreen></iframe></div><p></p>`
          ).run();
        } else {
          editor.chain().focus().insertContent(
            `<div data-type="video-embed"><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">▶ ${escapeHtml(url)}</a></div><p></p>`
          ).run();
        }
        setHasUnsavedChanges(true);
        return;
      }
      if (mediaType === "video") {
        editor.chain().focus().insertContent(
          `<div data-type="video-embed"><video controls src="${url}" style="max-width:100%;border-radius:8px;"></video></div><p></p>`
        ).run();
        setHasUnsavedChanges(true);
        return;
      }
      if (mediaType === "audio") {
        editor.chain().focus().insertContent(
          `<div data-type="audio-embed"><audio controls src="${url}" style="width:100%;"></audio></div><p></p>`
        ).run();
        setHasUnsavedChanges(true);
        return;
      }
    };
  }, [editor]);

  // Apply a parsed .md import: fill empty metadata fields from frontmatter
  // (never clobber what the user already typed) and load the body into the editor.
  const applyImport = useCallback((html: string, meta: FrontmatterMeta) => {
    if (!editor) return;
    if (meta.title && !title.trim()) setTitle(meta.title);
    if (meta.summary && !summary.trim()) setSummary(meta.summary);
    if (meta.image && !bannerUrl.trim()) setBannerUrl(meta.image);
    if (meta.tags?.length) {
      setHashtags((prev) => {
        const seen = new Set(prev.map((t) => t.toLowerCase()));
        const add = meta.tags!
          .map((t) => t.replace(/^#/, "").trim())
          .filter((t) => t && !seen.has(t.toLowerCase()));
        return [...prev, ...add];
      });
    }
    editor.commands.setContent(html);
    editor.commands.focus();
    setHasUnsavedChanges(true);
    toast({ title: "Markdown imported", description: "Review and edit before publishing." });
  }, [editor, title, summary, bannerUrl, toast]);

  const handleMdFile = useCallback((file: File) => {
    if (!editor) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === "string" ? reader.result : "";
      const { meta, body } = parseFrontmatter(raw);
      let html: string;
      try {
        html = markdownToHtml(body);
      } catch {
        toast({ title: "Couldn't read that file", description: "It doesn't look like valid Markdown.", variant: "destructive" });
        return;
      }
      if (editor.isEmpty) applyImport(html, meta);
      else setPendingImport({ html, meta });
    };
    reader.onerror = () => toast({ title: "Couldn't read that file", variant: "destructive" });
    reader.readAsText(file);
  }, [editor, applyImport, toast]);

  useEffect(() => { importMdRef.current = handleMdFile; }, [handleMdFile]);

  const onMdInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleMdFile(file);
  }, [handleMdFile]);

  const handleBannerUpload = useCallback(async (file: File) => {
    try {
      validateFile(file, true);
    } catch (err) {
      toast({ title: "Invalid file", description: err instanceof UploadError ? err.message : "Unsupported file.", variant: "destructive" });
      return;
    }
    setIsBannerUploading(true);
    try {
      const result = await uploadForArticle(file, undefined, { maxDimension: 1920 });
      setBannerUrl(result.url);
      setHasUnsavedChanges(true);
      toast({ title: "Banner uploaded", description: "Banner image set." });
    } catch (err) {
      toast({ title: "Upload failed", description: err instanceof UploadError ? err.message : "Could not upload banner.", variant: "destructive" });
    } finally {
      setIsBannerUploading(false);
    }
  }, [uploadForArticle, toast]);

  const getCurrentState = useCallback((): Omit<ArticleDraft, "id" | "savedAt"> => ({
    title,
    summary,
    bannerUrl,
    hashtags,
    htmlContent: editor?.getHTML() || "",
    section: section || undefined }), [title, summary, bannerUrl, hashtags, editor, section]);

  const saveDraft = useCallback((silent = false) => {
    const state = getCurrentState();
    if (!state.title.trim() && (!state.htmlContent || state.htmlContent === "<p></p>")) {
      if (!silent) toast({ title: "Nothing to save", description: "Add a title or content first." });
      return;
    }

    const stateKey = JSON.stringify(state);
    if (stateKey === lastAutoSaveRef.current && silent) return;
    lastAutoSaveRef.current = stateKey;

    const existing = loadDrafts();
    const draft: ArticleDraft = {
      id: currentDraftId || generateDraftId(),
      ...state,
      savedAt: Date.now() };

    const filtered = existing.filter((d) => d.id !== draft.id);
    const updated = [draft, ...filtered].slice(0, 20);
    saveDrafts(updated);
    setDrafts(updated);
    setCurrentDraftId(draft.id);
    setHasUnsavedChanges(false);

    if (!silent) {
      toast({ title: "Draft saved", description: "Your article draft has been saved." });
    }
  }, [getCurrentState, currentDraftId, toast]);

  const loadDraft = useCallback((draft: ArticleDraft) => {
    setTitle(draft.title);
    setSummary(draft.summary);
    setBannerUrl(draft.bannerUrl);
    setHashtags(draft.hashtags);
    setSection(draft.section || "");
    setCurrentDraftId(draft.id);
    if (editor) {
      editor.commands.setContent(draft.htmlContent);
    }
    setHasUnsavedChanges(false);
    setDraftBanner(null);
    toast({ title: "Draft loaded", description: `"${draft.title || "Untitled"}" restored.` });
  }, [editor, toast]);

  const deleteDraft = useCallback((id: string) => {
    const updated = loadDrafts().filter((d) => d.id !== id);
    saveDrafts(updated);
    setDrafts(updated);
    if (currentDraftId === id) setCurrentDraftId(null);
    toast({ title: "Draft deleted" });
  }, [currentDraftId, toast]);

  const startNewArticle = useCallback(() => {
    setTitle("");
    setSummary("");
    setBannerUrl("");
    setHashtags([]);
    setTagInput("");
    setSection("");
    setCurrentDraftId(null);
    setHasUnsavedChanges(false);
    setStep(null);
    setDraftBanner(null);
    lastAutoSaveRef.current = "";
    if (editor) {
      editor.commands.clearContent();
    }
  }, [editor]);

  useEffect(() => {
    if (!editNaddr || !editor) return;
    const decoded = decodeNaddr(editNaddr);
    if (!decoded) {
      setEditLoading(false);
      toast({ title: "That link doesn't open an article", variant: "destructive" });
      setLocation("/articles");
      return;
    }
    let cancelled = false;
    let newest: Event | null = null;
    const apply = (evt: Event) => {
      if (cancelled) return;
      if (pubkey && evt.pubkey !== pubkey) {
        toast({ title: "Only the author can edit this article" });
        setLocation(`/articles/${editNaddr}`);
        return;
      }
      const fields = articleToDraft(evt);
      setTitle(fields.title);
      setSummary(fields.summary);
      setBannerUrl(fields.image);
      setHashtags(fields.hashtags);
      setSection(fields.section);
      let html = "";
      try { html = markdownToHtml(fields.markdown); } catch { html = `<p>${fields.markdown}</p>`; }
      editor.commands.setContent(html);
      setEditing({ naddr: editNaddr, dTag: fields.dTag, publishedAt: fields.publishedAt, title: fields.title });
      setCurrentDraftId(null);
      setHasUnsavedChanges(false);
      setDraftBanner(null);
      setEditLoading(false);
    };
    const existing = eventStore.getReplaceable(KIND_LONG_FORM, decoded.pubkey, decoded.identifier) as Event | undefined;
    if (existing) {
      apply(existing);
      return () => { cancelled = true; };
    }
    const relays = Array.from(new Set([...(decoded.relays || []), ...FAST_RELAYS]));
    const sub = throttledPoolSubscribe(relays, { kinds: [KIND_LONG_FORM], authors: [decoded.pubkey], "#d": [decoded.identifier], limit: 1 }, {
      onevent(evt: Event) {
        eventStore.add(evt);
        if (!newest || evt.created_at > newest.created_at) newest = evt;
      },
      oneose() {
        try { sub.close(); } catch {}
        if (newest) apply(newest);
        else if (!cancelled) {
          setEditLoading(false);
          toast({ title: "Couldn't load that article", description: "Check your connection and try again.", variant: "destructive" });
        }
      },
    });
    return () => { cancelled = true; try { sub.close(); } catch {} };
  }, [editNaddr, editor, pubkey]);

  useEffect(() => {
    if (editNaddr) return;
    const existing = loadDrafts();
    if (existing.length > 0 && !title && (!editor || editor.getHTML() === "<p></p>")) {
      const latest = existing[0];
      const age = Date.now() - latest.savedAt;
      if (age < 7 * 24 * 60 * 60 * 1000) {
        setDraftBanner(latest);
      }
    }
  }, [editor]);

  useEffect(() => {
    autoSaveTimerRef.current = setInterval(() => {
      if (hasUnsavedChanges) saveDraft(true);
    }, AUTOSAVE_INTERVAL);
    return () => {
      if (autoSaveTimerRef.current) clearInterval(autoSaveTimerRef.current);
    };
  }, [hasUnsavedChanges, saveDraft]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasUnsavedChanges]);

  // The title box is as tall as its text, so a long title wraps instead of scrolling sideways.
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    // The phone rule that keeps typed text at 16px (so iOS does not zoom) is
    // marked important; a title is larger than that, so this has to be too.
    el.style.setProperty("font-size", isMobile ? "26px" : "30px", "important");
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [title, step, isMobile]);

  const htmlContent = editor?.getHTML() || "";
  const markdown = useMemo(() => {
    if (!htmlContent || htmlContent === "<p></p>") return "";
    try { return turndownService.turndown(htmlContent); } catch { return ""; }
  }, [htmlContent]);
  const wordCount = markdown.split(/\s+/).filter(Boolean).length;
  const readTime = estimateReadingTime(markdown);

  const handlePublish = async () => {
    if (!editor || !signer || !pubkey) return;
    if (!title.trim()) {
      toast({ title: "Missing title", description: "Please add a title for your article.", variant: "destructive" });
      return;
    }

    const html = editor.getHTML();
    if (!html || html === "<p></p>") {
      toast({ title: "Empty content", description: "Please write some content first.", variant: "destructive" });
      return;
    }

    setIsPublishing(true);
    try {
      const md = turndownService.turndown(html);
      const eventTemplate = buildArticleEvent({
        title: title.trim(),
        summary: summary.trim(),
        content: md,
        image: bannerUrl.trim(),
        hashtags,
        section: section.trim() || undefined,
        commentsDisabled: commentsDisabled || undefined,
        dTag: editing?.dTag,
        publishedAt: editing?.publishedAt });

      const publishRelays = outpostRelay ? [outpostRelay] : selectedRelays;
      if (publishRelays.length === 0) {
        toast({
          title: "No relays selected",
          description: relayPref.preset === "private"
            ? "You don't have any private relays configured. Add a private relay in the Relays page first."
            : "No relays available for publishing. Check your relay settings.",
          variant: "destructive" });
        setIsPublishing(false);
        return;
      }

      const signedEvent = await signWithTimeout(signer, eventTemplate);
      const isUserSelected = !!outpostRelay || relayPref.preset !== "all";
      const isPrivateOnly = !outpostRelay && relayPref.preset === "private";
      const success = await publishEvent(signedEvent, publishRelays, undefined, isUserSelected, isPrivateOnly);

      if (success) {
        eventStore.add(signedEvent);
        if (currentDraftId) {
          const updated = loadDrafts().filter((d) => d.id !== currentDraftId);
          saveDrafts(updated);
          setDrafts(updated);
        }
        setHasUnsavedChanges(false);
        if (editing) {
          toast({ title: "Changes saved", description: "Readers see the new version at the same link." });
          setLocation(`/articles/${editing.naddr}`);
        } else if (outpostRelay) {
          setLocation(`/outposts/${encodeURIComponent(outpostRelay)}`);
        } else {
          setLocation("/articles");
        }
      } else {
        toast({ title: "Failed", description: "Could not publish to any relay.", variant: "destructive" });
      }
    } catch (err) {
      if (isSignerError(err)) { await handleSignerError(err, toast, attemptReconnect); }
      else {
        console.error(err);
        const msg = err instanceof Error && err.message.includes("No relays")
          ? "No relays available. If using Private Only mode, make sure you have a private relay configured."
          : "Failed to publish article.";
        toast({ title: "Error", description: msg, variant: "destructive" });
      }
    } finally {
      setIsPublishing(false);
    }
  };

  const handleScheduleArticle = async () => {
    if (!scheduleDateTime) {
      toast({ title: "Select a date & time", description: "Pick when you'd like this article published.", variant: "destructive" });
      return;
    }
    const scheduledDate = new Date(scheduleDateTime);
    if (scheduledDate.getTime() <= Date.now()) {
      toast({ title: "Invalid time", description: "Scheduled time must be in the future.", variant: "destructive" });
      return;
    }
    if (!editor || !signer || !pubkey) return;
    if (!title.trim()) {
      toast({ title: "Missing title", description: "Please add a title for your article.", variant: "destructive" });
      return;
    }
    const html = editor.getHTML();
    if (!html || html === "<p></p>") {
      toast({ title: "Empty content", description: "Please write some content first.", variant: "destructive" });
      return;
    }

    const scheduledCreatedAt = Math.floor(scheduledDate.getTime() / 1000);
    setIsPublishing(true);
    try {
      const md = turndownService.turndown(html);
      const eventTemplate = buildArticleEvent({
        title: title.trim(),
        summary: summary.trim(),
        content: md,
        image: bannerUrl.trim(),
        hashtags,
        section: section.trim() || undefined,
        commentsDisabled: commentsDisabled || undefined });
      eventTemplate.created_at = scheduledCreatedAt;

      const signedEvent = await signWithTimeout(signer, eventTemplate);
      const publishRelays = outpostRelay ? [outpostRelay] : selectedRelays;
      await createScheduledPost(signedEvent, publishRelays, scheduledDate, pubkey, title.trim());

      if (currentDraftId) {
        const updated = loadDrafts().filter((d) => d.id !== currentDraftId);
        saveDrafts(updated);
        setDrafts(updated);
      }
      setHasUnsavedChanges(false);
      setShowSchedule(false);
      setScheduleDateTime("");
      const timeLabel = scheduledDate.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      toast({ title: "Scheduled", description: `Your article will be published ${timeLabel}.` });

      if (outpostRelay) {
        setLocation(`/outposts/${encodeURIComponent(outpostRelay)}`);
      } else {
        setLocation("/articles");
      }
    } catch (err: any) {
      if (isSignerError(err)) { await handleSignerError(err, toast, attemptReconnect); }
      else {
        console.error(err);
        toast({ title: "Schedule failed", description: err.message || "Something went wrong.", variant: "destructive" });
      }
    } finally {
      setIsPublishing(false);
    }
  };

  if (!pubkey) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center">
        <BookOpen className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
        <p className="text-muted-foreground mb-4" data-testid="text-sign-in-required">Sign in to write articles</p>
        <Button variant="outline" onClick={() => setLocation("/login")} data-testid="button-go-to-login">
          Sign In
        </Button>
      </div>
    );
  }

  const draftView: ArticleDraftView = { title, summary, image: bannerUrl, hashtags, markdown };
  const openStep = (which: PublishStepTab) => {
    if (!editNaddr) saveDraft(true);
    setStep(which);
  };
  const saveStatus = editNaddr ? "" : hasUnsavedChanges ? "Saving…" : currentDraftId ? "Saved on this device" : "";

  const B = (icon: typeof Bold, label: string, testId: string, onClick: () => void, active?: boolean, shortcut?: string, disabled?: boolean) => (
    <ToolbarButton key={testId} icon={icon} label={label} shortcut={shortcut} active={active} disabled={disabled} onClick={onClick} testId={testId} />
  );
  const rule = (k: string) => <div key={k} className="w-px h-5 bg-border/40 mx-1 shrink-0" />;
  const tool = {
    bold: B(Bold, "Bold", "button-bold", () => editor?.chain().focus().toggleBold().run(), editor?.isActive("bold"), "Ctrl+B"),
    italic: B(Italic, "Italic", "button-italic", () => editor?.chain().focus().toggleItalic().run(), editor?.isActive("italic"), "Ctrl+I"),
    underline: B(UnderlineIcon, "Underline", "button-underline", () => editor?.chain().focus().toggleUnderline().run(), editor?.isActive("underline"), "Ctrl+U"),
    strike: B(Strikethrough, "Strikethrough", "button-strikethrough", () => editor?.chain().focus().toggleStrike().run(), editor?.isActive("strike")),
    h1: B(Heading1, "Heading 1", "button-h1", () => editor?.chain().focus().toggleHeading({ level: 1 }).run(), editor?.isActive("heading", { level: 1 })),
    h2: B(Heading2, "Heading 2", "button-h2", () => editor?.chain().focus().toggleHeading({ level: 2 }).run(), editor?.isActive("heading", { level: 2 })),
    h3: B(Heading3, "Heading 3", "button-h3", () => editor?.chain().focus().toggleHeading({ level: 3 }).run(), editor?.isActive("heading", { level: 3 })),
    bullets: B(List, "Bullet list", "button-bullet-list", () => editor?.chain().focus().toggleBulletList().run(), editor?.isActive("bulletList")),
    numbers: B(ListOrdered, "Numbered list", "button-ordered-list", () => editor?.chain().focus().toggleOrderedList().run(), editor?.isActive("orderedList")),
    quote: B(Quote, "Quote", "button-blockquote", () => editor?.chain().focus().toggleBlockquote().run(), editor?.isActive("blockquote")),
    code: B(Code, "Code block", "button-code-block", () => editor?.chain().focus().toggleCodeBlock().run(), editor?.isActive("codeBlock")),
    link: B(LinkIcon, "Link", "button-insert-link", insertLink),
    image: <ImageInsertPopover key="image" isUploading={isImageUploading} onUpload={handleInlineImageUpload} />,
    video: (
      <Popover key="video">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Video" data-testid="button-insert-video" disabled={isFileUploading}>
            {isFileUploading ? <RelayOutpostInlineLoader className="w-4 h-4" /> : <Video className="w-4 h-4" />}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-48 p-1 glass-dialog-card" side="bottom" align="start">
          <button className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted/30 transition-colors" onClick={insertVideoEmbed}>From a link</button>
          <button className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted/30 transition-colors" onClick={() => videoUploadRef.current?.click()}>Upload a video</button>
        </PopoverContent>
      </Popover>
    ),
    audio: (
      <Popover key="audio">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Audio" data-testid="button-insert-audio" disabled={isFileUploading}>
            {isFileUploading ? <RelayOutpostInlineLoader className="w-4 h-4" /> : <Music className="w-4 h-4" />}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-48 p-1 glass-dialog-card" side="bottom" align="start">
          <button className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted/30 transition-colors" onClick={insertAudioEmbed}>From a link</button>
          <button className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted/30 transition-colors" onClick={() => audioUploadRef.current?.click()}>Upload audio</button>
        </PopoverContent>
      </Popover>
    ),
    file: B(FileDown, "Attach a file", "button-insert-file", () => fileUploadRef.current?.click(), false, undefined, isFileUploading),
    bookmark: B(Bookmark, "Link card", "button-insert-bookmark", insertBookmarkLink),
    hr: B(Minus, "Divider", "button-hr", () => editor?.chain().focus().setHorizontalRule().run()),
    emoji: <ComposeEmojiPicker key="emoji" onInsert={handleEmojiInsert} onGifSelect={handleGifInsert} />,
    undo: B(Undo, "Undo", "button-undo", () => editor?.chain().focus().undo().run(), false, "Ctrl+Z", !editor?.can().undo()),
    redo: B(Redo, "Redo", "button-redo", () => editor?.chain().focus().redo().run(), false, "Ctrl+Shift+Z", !editor?.can().redo()),
  };
  /** The tools a phone keeps in reach; the rest sit behind its More button. */
  const everydayTools = [tool.bold, tool.italic, tool.h2, tool.bullets, tool.quote, tool.link, tool.image];
  const otherTools = [tool.underline, tool.strike, tool.h1, tool.h3, tool.numbers, tool.code, tool.video, tool.audio, tool.file, tool.bookmark, tool.hr, tool.emoji];
  /** A tap on a tool must not take the cursor out of the article. */
  const keepCursor = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest("button")) e.preventDefault(); };

  const details = (
    <div className="space-y-5" data-testid="article-details">
      <div>
        <p className="text-[13px] font-medium text-foreground mb-2">Picture</p>
        <BannerUploadZone
          bannerUrl={bannerUrl}
          onUpload={handleBannerUpload}
          onRemove={() => { setBannerUrl(""); setHasUnsavedChanges(true); }}
          isUploading={isBannerUploading}
        />
      </div>

      <div>
        <label htmlFor="article-summary" className="block text-[13px] font-medium text-foreground mb-2">Summary</label>
        <Textarea
          id="article-summary"
          value={summary}
          onChange={(e) => { setSummary(e.target.value); setHasUnsavedChanges(true); }}
          placeholder="One or two lines shown under the title and in lists"
          className="resize-none"
          style={{ fontSize: 16 }}
          rows={3}
          autoComplete="off"
          data-testid="input-article-summary"
        />
      </div>

      <div>
        <label htmlFor="article-hashtags" className="block text-[13px] font-medium text-foreground mb-2">Hashtags</label>
        {hashtags.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap mb-2" data-testid="container-hashtag-bubbles">
            {hashtags.map((tag) => (
              <Badge key={tag} variant="secondary" className="gap-1 px-2.5 py-1 text-xs">
                #{tag}
                <button onClick={() => removeHashtag(tag)} aria-label={`Remove ${tag}`} className="-mr-1.5 rounded-full p-1.5 hover:bg-foreground/10 transition-colors cursor-pointer" data-testid={`button-remove-tag-${tag}`}>
                  <X className="w-2.5 h-2.5" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <Input
          id="article-hashtags"
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              addHashtag();
            }
          }}
          onBlur={addHashtag}
          placeholder={hashtags.length > 0 ? "Add another" : "Add a hashtag, then press Enter"}
          style={{ fontSize: 16 }}
          enterKeyHint="done"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          data-testid="input-hashtag"
        />
      </div>

      {outpostRelay && (
        <SectionPicker
          value={section}
          onChange={(v) => { setSection(v); setHasUnsavedChanges(true); }}
          relayUrl={outpostRelay}
        />
      )}

      <div>
        <p className="text-[13px] font-medium text-foreground mb-2">Where it goes</p>
        {outpostRelay ? (
          <p className="text-[13px] text-muted-foreground break-all" data-testid="text-article-destination">{outpostRelay.replace(/^wss?:\/\//, "")}</p>
        ) : getOutpostRelays().length === 0 ? (
          <button
            onClick={() => setLocation("/outposts")}
            className="text-[13px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            data-testid="button-article-relay-manage-link"
          >
            Your usual relays. <span className="text-brand">Manage</span>
          </button>
        ) : (
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setShowRelayPicker(true)} data-testid="button-article-relay-selector">
            <span className={`w-2 h-2 rounded-full ${getRelayModeStyle(relayPref.preset).dot} shrink-0`} />
            <span className="max-w-[220px] truncate">{relayLabel}</span>
          </Button>
        )}
      </div>

      {!editNaddr && (
        <div>
          <p className="text-[13px] font-medium text-foreground mb-2">When</p>
          <Segments
            value={showSchedule ? "later" : "now"}
            onChange={(v) => { setShowSchedule(v === "later"); if (v === "now") setScheduleDateTime(""); }}
            options={[["now", "Now"], ["later", "Later"]]}
            testId="article-when"
          />
          {showSchedule && (
            <input
              type="datetime-local"
              value={scheduleDateTime}
              onChange={(e) => setScheduleDateTime(e.target.value)}
              min={new Date(Date.now() + 5 * 60000).toISOString().slice(0, 16)}
              className="mt-2 block w-full rounded-md border border-input bg-transparent px-3 py-2 text-foreground"
              style={{ fontSize: 16 }}
              aria-label="Publish at"
              data-testid="input-schedule-datetime-article"
            />
          )}
        </div>
      )}

      {commentsDisabled && (
        <div className="flex items-center gap-1.5 text-xs text-warning">
          <MessageSquareOff className="w-3 h-3" />
          <span>Comments disabled on this entry</span>
        </div>
      )}
    </div>
  );

  const finalAction = showSchedule ? (
    <Button onClick={handleScheduleArticle} disabled={isPublishing || !title.trim() || !scheduleDateTime} data-testid="button-schedule-article">
      {isPublishing ? <RelayOutpostInlineLoader className="w-4 h-4 mr-1.5" /> : <Clock className="w-3.5 h-3.5 mr-1.5" />}
      Schedule
    </Button>
  ) : (
    <Button onClick={handlePublish} disabled={isPublishing || !title.trim() || editLoading} data-testid="button-publish-article">
      {isPublishing ? <RelayOutpostInlineLoader className="w-4 h-4 mr-1.5" /> : <Send className="w-3.5 h-3.5 mr-1.5" />}
      {isPublishing ? (editing ? "Saving…" : "Publishing…") : editing ? "Save changes" : "Publish now"}
    </Button>
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-4" data-testid="page-article-editor">
      <input ref={mdInputRef} type="file" accept=".md,.markdown,.mdown,.mkd,text/markdown,text/plain" className="hidden" onChange={onMdInputChange} data-testid="input-import-md" />
      <input ref={videoUploadRef} type="file" accept="video/mp4,video/webm,video/quicktime,video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleVideoUpload(f); e.target.value = ""; }} />
      <input ref={audioUploadRef} type="file" accept="audio/mpeg,audio/wav,audio/ogg,audio/flac,audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleAudioUpload(f); e.target.value = ""; }} />
      <input ref={fileUploadRef} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileUpload(f); e.target.value = ""; }} data-testid="input-file-upload" />

      <RelayPublishPicker open={showRelayPicker} onOpenChange={setShowRelayPicker} onPreferenceChange={setRelayPref} />

      <AlertDialog open={!!pendingImport} onOpenChange={(o) => { if (!o) setPendingImport(null); }}>
        <AlertDialogContent className="glass-dialog-card max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold">Replace current content?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              Importing this Markdown file will replace what's in the editor. Empty title, summary, banner, and tags will be filled in from the file.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 text-xs">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-8 text-xs"
              onClick={() => { if (pendingImport) applyImport(pendingImport.html, pendingImport.meta); setPendingImport(null); }}
              data-testid="button-confirm-import-md"
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {step && (
        <ArticlePublishStep
          start={step}
          heading={editNaddr ? "Review your changes" : "Ready to publish"}
          draft={draftView}
          pubkey={pubkey}
          details={details}
          action={finalAction}
          onBack={() => setStep(null)}
        />
      )}

      <div className={step ? "hidden" : "max-w-3xl mx-auto pb-24 md:pb-8"} data-testid="article-writing-page">
        {draftBanner && (
          <div className="mb-3 rounded-lg border border-border/60 bg-foreground/[0.04] px-3 py-2 flex items-center gap-2 flex-wrap" data-testid="draft-restore-banner">
            <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="text-xs text-foreground flex-1">
              Draft from {formatDistanceToNow(draftBanner.savedAt, { addSuffix: true })}
              {draftBanner.title && <> — "{draftBanner.title}"</>}
            </span>
            <Button size="sm" variant="ghost" className="h-7 text-[13px] text-brand" onClick={() => loadDraft(draftBanner)} data-testid="button-restore-draft">
              Restore
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => setDraftBanner(null)} data-testid="button-dismiss-draft">
              Dismiss
            </Button>
          </div>
        )}

        {editNaddr && (
          <div className="mb-4 rounded-[14px] border border-border/60 bg-foreground/[0.04] px-3 py-2 text-[13px] text-foreground" data-testid="editing-article-banner">
            {editLoading ? "Loading your article…" : <>Editing <strong>{editing?.title || "this article"}</strong>. Changes save to the same link, and readers see the new version.</>}
          </div>
        )}

        <div className="flex items-center gap-2 mb-6">
          <h1 className="text-[15px] font-semibold shrink-0" data-testid="heading-write-article">{editNaddr ? "Edit article" : "Write article"}</h1>
          <div className="ml-auto flex items-center gap-1 shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More" title="More" data-testid="button-editor-more">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 max-h-[60vh] overflow-y-auto">
                {!editNaddr && (
                  <DropdownMenuItem
                    onClick={startNewArticle}
                    disabled={!title && (!editor || editor.getHTML() === "<p></p>")}
                    data-testid="button-new-article"
                  >
                    <FilePlus className="w-3.5 h-3.5 mr-2" /> New article
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => mdInputRef.current?.click()} data-testid="button-import-md">
                  <Upload className="w-3.5 h-3.5 mr-2" /> Import a Markdown file
                </DropdownMenuItem>
                {!editNaddr && drafts.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <p className="text-[13px] text-muted-foreground px-2 py-1 font-medium">Drafts on this device</p>
                    {drafts.map((draft) => (
                      <DropdownMenuItem key={draft.id} className="flex items-start gap-2 py-2 cursor-pointer" onClick={() => loadDraft(draft)} data-testid={`draft-item-${draft.id}`}>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium truncate">{draft.title || "Untitled"}</p>
                          <p className="text-[12px] text-muted-foreground mt-0.5">{formatDistanceToNow(draft.savedAt, { addSuffix: true })}</p>
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); deleteDraft(draft.id); }}
                          aria-label="Delete draft"
                          className="touch-target p-1 rounded text-muted-foreground hover:text-foreground transition-colors shrink-0 cursor-pointer"
                          data-testid={`button-delete-draft-${draft.id}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => openStep("preview")} data-testid="button-preview-article">
              <Eye className="w-4 h-4" /> Preview
            </Button>
            <Button size="sm" onClick={() => openStep("details")} disabled={!title.trim() || editLoading} data-testid="button-continue-publish">
              Continue
            </Button>
          </div>
        </div>

        <textarea
          ref={titleRef}
          value={title}
          onChange={(e) => { setTitle(e.target.value.replace(/\n/g, " ")); setHasUnsavedChanges(true); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); editor?.commands.focus("start"); } }}
          placeholder="Title"
          rows={1}
          enterKeyHint="next"
          aria-label="Title"
          className="block w-full resize-none overflow-hidden bg-transparent font-semibold tracking-tight text-foreground placeholder:text-muted-foreground/60 outline-none border-0 p-0 mb-3"
          style={{ lineHeight: 1.2 }}
          data-testid="input-article-title"
        />

        {!isMobile && (
          <div className="sticky top-0 z-10 -mx-2 mb-2 flex items-center gap-0.5 overflow-x-auto bg-background/95 px-2 py-1.5 border-b border-border/40" onMouseDown={keepCursor} data-testid="container-toolbar">
            {tool.bold}{tool.italic}{tool.underline}{tool.strike}
            {rule("r1")}
            {tool.h1}{tool.h2}{tool.h3}
            {rule("r2")}
            {tool.bullets}{tool.numbers}{tool.quote}{tool.code}
            {rule("r3")}
            {tool.link}{tool.image}{tool.video}{tool.audio}{tool.file}{tool.bookmark}{tool.hr}
            {rule("r4")}
            {tool.emoji}
            <div className="flex-1" />
            {tool.undo}{tool.redo}
          </div>
        )}

        <div className="relative min-h-[50vh]">
          <EditorContent editor={editor} />
        </div>

        <p className="mt-4 text-[12px] text-muted-foreground tabular-nums" data-testid="editor-stats">
          {wordCount} words · {readTime} min read
          <span aria-live="polite" data-testid="editor-save-status">{saveStatus ? ` · ${saveStatus}` : ""}</span>
        </p>
      </div>

      {isMobile && !step && (
        <div
          className="fixed inset-x-0 z-40 flex items-center gap-0.5 overflow-x-auto border-t border-border/60 bg-background px-2 py-1.5"
          style={{ bottom: keyboardInset, paddingBottom: keyboardInset ? undefined : "calc(0.375rem + env(safe-area-inset-bottom, 0px))" }}
          onMouseDown={keepCursor}
          data-testid="container-toolbar"
        >
          {everydayTools}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="More formatting" data-testid="button-more-formatting">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent side="top" align="end" className="w-auto max-w-[calc(100vw-1rem)] p-1.5 glass-dialog-card" onMouseDown={keepCursor}>
              <div className="flex flex-wrap items-center gap-0.5" data-testid="container-more-formatting">{otherTools}</div>
            </PopoverContent>
          </Popover>
          <div className="flex-1" />
          {tool.undo}{tool.redo}
        </div>
      )}
    </div>
  );
}
