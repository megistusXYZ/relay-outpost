import type { ReactNode } from "react";

/**
 * The one way a list says "there is more here": a full-width row, what is
 * held back in quiet words on the left, the action on the right. Used for
 * replies kept out of a thread, the rest of a search, a busy host's other
 * events, the past.
 */
export function ShowRow({ children, onShow, testId, action = "Show", className = "" }: {
  children: ReactNode;
  onShow: () => void;
  testId: string;
  action?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onShow}
      className={`flex w-full items-center justify-between gap-3 min-h-11 py-2 text-left border-b border-border/60 hover:bg-foreground/[0.03] transition-colors ${className}`}
      data-testid={testId}
    >
      <span className="min-w-0 text-[13px] leading-snug text-muted-foreground">{children}</span>
      <span className="shrink-0 text-[13px] font-medium text-brand">{action}</span>
    </button>
  );
}
