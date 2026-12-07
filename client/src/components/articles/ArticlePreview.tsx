/**
 * What an article will look like once it is published, before it is.
 *
 * Two views: the article as a reader opens it, and its row in the Articles
 * list. Both are built from the pieces the real pages use
 * (ArticleReadParts, ArticleBody, MediaRow), inside a DeviceFrame, so the
 * phone and desktop layouts are the real ones.
 */
import { use$ } from "applesauce-react/hooks";
import { X } from "lucide-react";
import { eventStore } from "@/lib/nostr";
import { estimateReadingTime } from "@/lib/nip23";
import { getAvatarUrl, getDisplayName, formatNpub, shortenNpub } from "@/lib/nostr-helpers";
import { ArticleBody } from "@/components/ArticleBody";
import { MediaRow } from "@/components/media/MediaCard";
import { DeviceFrame, type PreviewDevice } from "@/components/preview/DeviceFrame";
import { ArticleBanner, ArticleTitleBlock, ArticleByline, ArticleHashtags, ArticlePhoneTitle, ArticleReadTime } from "./ArticleReadParts";

export type ArticlePreviewView = "article" | "list";

export interface ArticleDraftView {
  title: string;
  summary: string;
  image: string;
  hashtags: string[];
  markdown: string;
}

export function ArticlePreview({ draft, pubkey, device, view }: {
  draft: ArticleDraftView;
  pubkey: string;
  device: PreviewDevice;
  view: ArticlePreviewView;
}) {
  const profile = use$(() => eventStore.replaceable(0, pubkey), [pubkey]);
  const fallback = shortenNpub(formatNpub(pubkey));
  const displayName = profile ? (getDisplayName(profile, fallback) ?? fallback) : fallback;
  const avatarUrl = getAvatarUrl(profile);
  const title = draft.title.trim() || "Untitled";
  const readTime = estimateReadingTime(draft.markdown);
  const publishDate = new Date().toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });

  if (view === "list") {
    return (
      <DeviceFrame device={device} testId="article-preview-frame">
        <div className="min-h-screen bg-background p-3 sm:p-4" data-testid="article-preview-list">
          <MediaRow
            item={{
              id: "preview",
              title,
              summary: draft.summary,
              image: draft.image,
              byline: { name: displayName, avatar: avatarUrl },
              timeAgo: "now",
              meta: <ArticleReadTime minutes={readTime} />,
            }}
          />
        </div>
      </DeviceFrame>
    );
  }

  const content = (
    <>
      <ArticleBanner src={draft.image} alt={title} />
      <ArticleTitleBlock title={title} summary={draft.summary} />
      <ArticleByline profileUrl="#" avatarUrl={avatarUrl} displayName={displayName} timeAgo="just now" publishDate={publishDate} readTime={readTime} />
      <ArticleHashtags hashtags={draft.hashtags} />
      <article className="article-prose mb-8" data-testid="article-preview-body">
        {draft.markdown.trim()
          ? <ArticleBody versionId="preview" content={draft.markdown} />
          : <p className="text-sm text-muted-foreground">Nothing written yet.</p>}
      </article>
    </>
  );

  return (
    <DeviceFrame device={device} testId="article-preview-frame">
      {device === "phone" ? (
        <div className="h-screen flex flex-col bg-background" data-testid="article-preview-phone">
          <div className="shrink-0 bg-background border-b border-border/40">
            <div className="flex items-center gap-2 px-4 py-3">
              <span className="inline-flex h-9 w-9 items-center justify-center text-foreground" aria-hidden="true"><X className="w-4 h-4" /></span>
              <ArticlePhoneTitle title={title} displayName={displayName} timeAgo="just now" />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            <div className="max-w-3xl mx-auto px-4 py-4">{content}</div>
          </div>
        </div>
      ) : (
        <div className="min-h-screen bg-background"><div className="max-w-3xl mx-auto px-3 sm:px-6 py-4 sm:py-6" data-testid="article-preview-desktop">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-xs text-muted-foreground font-medium">Articles</span>
          </div>
          {content}
        </div></div>
      )}
    </DeviceFrame>
  );
}
