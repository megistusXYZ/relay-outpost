/**
 * Shows its children the way a phone or a desktop browser would lay them out.
 *
 * The children are drawn inside a frame that is really as wide as the device
 * it stands for, so every width rule in the app's styles answers for that
 * width and not for the window the writer happens to be using. A phone can
 * show the desktop layout and a desktop can show the phone layout; whichever
 * does not fit is scaled down to fit, never cropped.
 *
 * The frame shares this page's styles and its light or dark setting, and the
 * children keep the app's context (sign-in, data, routing). Nothing inside it
 * can be activated: it is a picture of the result, so a tap on a link or a
 * button in it does nothing.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type PreviewDevice = "phone" | "desktop";

/** The width and height, in CSS pixels, each device is drawn at. */
export const DEVICE_SIZE: Record<PreviewDevice, { width: number; height: number }> = {
  phone: { width: 390, height: 760 },
  desktop: { width: 1180, height: 760 },
};

const BLANK = "<!doctype html><html><head><meta charset=\"utf-8\"></head><body></body></html>";

/** Copies this page's style sheets and its theme classes into the frame. */
function mirrorPage(into: Document) {
  for (const old of Array.from(into.head.querySelectorAll("[data-mirrored]"))) old.remove();
  for (const node of Array.from(document.head.querySelectorAll('link[rel="stylesheet"], style'))) {
    const copy = node.cloneNode(true) as HTMLElement;
    copy.setAttribute("data-mirrored", "");
    into.head.appendChild(copy);
  }
  const root = document.documentElement;
  into.documentElement.className = root.className;
  into.documentElement.style.cssText = root.style.cssText;
  for (const attr of Array.from(root.attributes)) {
    if (attr.name.startsWith("data-")) into.documentElement.setAttribute(attr.name, attr.value);
  }
  into.body.className = document.body.className;
  into.body.style.margin = "0";
}

export function DeviceFrame({ device, children, testId = "device-frame" }: {
  device: PreviewDevice;
  children: ReactNode;
  testId?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [scale, setScale] = useState(1);
  const size = DEVICE_SIZE[device];

  const adopt = () => {
    const doc = frameRef.current?.contentDocument;
    if (!doc || !doc.body) return;
    mirrorPage(doc);
    setMount(doc.body);
  };

  // Keep the frame in step with the page: a theme switch changes classes on
  // the root, and a style sheet can arrive after the frame was filled.
  useEffect(() => {
    if (!mount) return;
    const doc = mount.ownerDocument;
    const sync = () => mirrorPage(doc);
    const head = new MutationObserver(sync);
    head.observe(document.head, { childList: true });
    const root = new MutationObserver(sync);
    root.observe(document.documentElement, { attributes: true });
    // A picture of the result: nothing in it navigates, submits or opens.
    const inert = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    doc.addEventListener("click", inert, true);
    doc.addEventListener("submit", inert, true);
    return () => {
      head.disconnect();
      root.disconnect();
      doc.removeEventListener("click", inert, true);
      doc.removeEventListener("submit", inert, true);
    };
  }, [mount]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const fit = () => setScale(Math.min(1, host.clientWidth / size.width));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    return () => ro.disconnect();
  }, [size.width]);

  return (
    <div ref={hostRef} className="w-full" data-testid={testId} data-device={device}>
      <div
        className="mx-auto overflow-hidden rounded-[14px] border border-border/60 bg-background"
        style={{ width: Math.round(size.width * scale), height: Math.round(size.height * scale) }}
      >
        <iframe
          ref={frameRef}
          title={device === "phone" ? "How it looks on a phone" : "How it looks on a desktop"}
          srcDoc={BLANK}
          onLoad={adopt}
          style={{ width: size.width, height: size.height, border: 0, display: "block", transform: `scale(${scale})`, transformOrigin: "0 0" }}
          data-testid={`${testId}-window`}
        />
      </div>
      {mount && createPortal(children, mount)}
    </div>
  );
}

/** Phone / Desktop choice shown above a DeviceFrame. */
export function DeviceSwitch({ device, onChange }: { device: PreviewDevice; onChange: (d: PreviewDevice) => void }) {
  return <Segments value={device} onChange={onChange} options={[["phone", "Phone"], ["desktop", "Desktop"]]} testId="preview-device" />;
}

/** A small two-or-three way choice: the chosen one is ink on paper. */
export function Segments<T extends string>({ value, onChange, options, testId }: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
  testId: string;
}) {
  return (
    <div className="inline-flex items-center rounded-full border border-border/60 p-0.5" role="tablist" data-testid={testId}>
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={`touch-target rounded-full px-3 py-1 text-[13px] font-medium transition-colors cursor-pointer ${value === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
          data-testid={`${testId}-${id}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
