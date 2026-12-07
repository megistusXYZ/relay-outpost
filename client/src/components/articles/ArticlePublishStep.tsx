/**
 * The last step before an article is published: its details (picture,
 * summary, hashtags, where it goes, when) beside a preview of the result.
 *
 * Wide screens show both at once. A phone shows one at a time, behind a
 * Details / Preview choice. The details and the final button belong to the
 * editor, which hands them in; this is the frame around them and the preview.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { DeviceSwitch, Segments, type PreviewDevice } from "@/components/preview/DeviceFrame";
import { ArticlePreview, type ArticleDraftView, type ArticlePreviewView } from "./ArticlePreview";

export type PublishStepTab = "details" | "preview";

export function ArticlePublishStep({ start, heading, draft, pubkey, details, action, onBack }: {
  /** Which half a phone shows first. */
  start: PublishStepTab;
  heading: string;
  draft: ArticleDraftView;
  pubkey: string;
  details: ReactNode;
  /** The button that publishes, schedules or saves. */
  action: ReactNode;
  onBack: () => void;
}) {
  const isMobile = useIsMobile();
  const [tab, setTab] = useState<PublishStepTab>(start);
  const [device, setDevice] = useState<PreviewDevice>(isMobile ? "phone" : "desktop");
  const [view, setView] = useState<ArticlePreviewView>("article");
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const preview = (
    <section className="min-w-0" aria-label="Preview" data-testid="publish-step-preview">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
        <Segments value={view} onChange={setView} options={[["article", "Article"], ["list", "In the list"]]} testId="preview-view" />
        <DeviceSwitch device={device} onChange={setDevice} />
      </div>
      <ArticlePreview draft={draft} pubkey={pubkey} device={device} view={view} />
    </section>
  );

  return (
    <div data-testid="article-publish-step">
      <div className="flex items-center gap-2 mb-4">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Keep writing" title="Keep writing" data-testid="button-keep-writing">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <h1 className="text-lg font-semibold" data-testid="heading-publish-step">{heading}</h1>
        <div className="ml-auto">{action}</div>
      </div>

      {isMobile ? (
        <>
          <div className="mb-4">
            <Segments value={tab} onChange={setTab} options={[["details", "Details"], ["preview", "Preview"]]} testId="publish-step-tab" />
          </div>
          <div className={tab === "details" ? "" : "hidden"}>{details}</div>
          {tab === "preview" && preview}
        </>
      ) : (
        <div className="grid gap-8 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)] items-start">
          <div>{details}</div>
          {preview}
        </div>
      )}
    </div>
  );
}
