/**
 * What a post will look like in the feed once it is out, before it is.
 *
 * The post is drawn by the same components the feed uses (NostrPost,
 * PollPost) inside a DeviceFrame, so words, pictures, video, sound and polls
 * appear the way readers will get them on a phone or a desktop.
 */
import { useMemo } from "react";
import type { Event } from "nostr-tools";
import { NostrPost } from "@/components/NostrPost";
import { PollPost } from "@/components/PollPost";
import { DeviceFrame, type PreviewDevice } from "./DeviceFrame";

/** A post that has not been signed: what it is, what it carries, what it says. */
export interface PostDraftView {
  kind: number;
  tags: string[][];
  content: string;
}

// A stand-in for the id a post only gets when it is signed. Nothing is ever
// published or stored under it.
const UNSIGNED_ID = "0".repeat(64);

export function PostPreview({ draft, pubkey, device }: {
  draft: PostDraftView;
  pubkey: string;
  device: PreviewDevice;
}) {
  // One object per draft: the feed's components key their work on it.
  const event = useMemo((): Event => ({
    id: UNSIGNED_ID,
    sig: "",
    pubkey,
    created_at: Math.floor(Date.now() / 1000),
    kind: draft.kind,
    tags: draft.tags,
    content: draft.content,
  }), [draft, pubkey]);
  return (
    <DeviceFrame device={device} testId="post-preview-frame">
      <div className="min-h-screen bg-background">
        <div className={device === "phone" ? "" : "max-w-2xl mx-auto px-4 py-6"} data-testid="post-preview">
          {draft.kind === 1068 ? <PollPost event={event} /> : <NostrPost event={event} focused />}
        </div>
      </div>
    </DeviceFrame>
  );
}
