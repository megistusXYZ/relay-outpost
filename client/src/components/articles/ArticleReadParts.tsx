/**
 * The pieces a reader sees at the top of an article: its picture, its title
 * and summary, who wrote it and when, and its hashtags.
 *
 * The article page is built from these, and so is the preview a writer sees
 * before publishing. One set of pieces is what keeps the preview honest: it
 * cannot show a layout the published article will not have.
 *
 * Wide screens show the title, summary, byline and hashtags above the body.
 * A phone shows the title and author in the bar at the top instead
 * (`ArticlePhoneTitle`), so those pieces hide themselves below the `sm` width.
 */
import type { ReactNode } from "react";
import { Link } from "wouter";
import { Calendar, Clock, Hash } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

export function ArticleBanner({ src, alt }: { src: string; alt: string }) {
  if (!src) return null;
  return (
    <div className="aspect-[21/9] rounded-lg overflow-hidden mb-6 bg-muted/20 border border-border/20">
      <img src={src} alt={alt} className="w-full h-full object-cover" data-testid="img-article-banner" />
    </div>
  );
}

export function ArticleTitleBlock({ title, summary }: { title: string; summary: string }) {
  return (
    <>
      <h1 className="hidden sm:block text-2xl sm:text-3xl font-semibold mb-3 leading-tight tracking-tight text-foreground" data-testid="heading-article-title">
        {title}
      </h1>
      {summary && (
        <p className="hidden sm:block text-sm sm:text-base text-muted-foreground mb-5 leading-relaxed" data-testid="text-article-summary">
          {summary}
        </p>
      )}
    </>
  );
}

export function ArticleByline({ profileUrl, avatarUrl, displayName, timeAgo, publishDate, readTime, children }: {
  profileUrl: string;
  avatarUrl?: string;
  displayName: string;
  timeAgo: string;
  publishDate: string;
  readTime: number;
  /** The reader's actions (listen, share, bookmark…), after the read time. */
  children?: ReactNode;
}) {
  return (
    <div className="hidden sm:flex flex-col sm:flex-row sm:items-center gap-3 mb-6 pb-6 border-b border-border/20">
      <Link href={profileUrl} className="flex items-center gap-2.5 shrink-0">
        <Avatar className="w-9 h-9 ring-1 ring-border border border-background">
          <AvatarImage src={avatarUrl} alt={displayName} />
          <AvatarFallback className="bg-foreground/[0.08] text-foreground/80 text-xs">{displayName.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="flex flex-col">
          <span className="text-sm font-medium text-foreground" data-testid="text-author-name">{displayName}</span>
          <span className="text-[12px] text-muted-foreground">{timeAgo}</span>
        </div>
      </Link>
      <div className="flex items-center gap-2 sm:gap-3 sm:ml-auto flex-wrap">
        <span className="text-[12px] text-muted-foreground flex items-center gap-1">
          <Calendar className="w-3 h-3" /> {publishDate}
        </span>
        <span className="text-[12px] text-muted-foreground flex items-center gap-1">
          <Clock className="w-3 h-3" /> {readTime} min read
        </span>
        {children}
      </div>
    </div>
  );
}

export function ArticleHashtags({ hashtags }: { hashtags: string[] }) {
  if (hashtags.length === 0) return null;
  return (
    <div className="hidden sm:flex items-center gap-1.5 flex-wrap mb-6">
      {hashtags.map((tag) => (
        <Link key={tag} href={`/articles?tag=${encodeURIComponent(tag)}`} data-testid={`link-hashtag-${tag}`}>
          <Badge variant="secondary" className="text-[12px] cursor-pointer">
            <Hash className="w-2.5 h-2.5 mr-0.5" />{tag}
          </Badge>
        </Link>
      ))}
    </div>
  );
}

/** The title and author as a phone's top bar shows them. */
export function ArticlePhoneTitle({ title, displayName, timeAgo }: { title: string; displayName: string; timeAgo: string }) {
  return (
    <div className="flex-1 min-w-0">
      <h2 className="text-sm font-semibold truncate">{title}</h2>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[12px] text-muted-foreground truncate max-w-[150px]">{displayName}</span>
        <span className="text-[12px] text-muted-foreground">{timeAgo}</span>
      </div>
    </div>
  );
}

/** Reading time as a list row shows it. */
export function ArticleReadTime({ minutes }: { minutes: number }) {
  return (
    <span className="text-[12px] text-muted-foreground flex items-center gap-0.5">
      <Clock className="w-2.5 h-2.5" /> {minutes} min
    </span>
  );
}
