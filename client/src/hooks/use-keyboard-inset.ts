import { useEffect, useState } from "react";

/**
 * How many pixels of the bottom of the page the on-screen keyboard covers.
 *
 * A bar fixed to the bottom of the page sits behind the keyboard on a phone,
 * because the page itself does not get shorter when the keyboard opens. Give
 * the bar this value as its `bottom` and it rides on top of the keyboard, and
 * drops back to the bottom edge when the keyboard closes. Always 0 where
 * there is no on-screen keyboard.
 */
export function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) { setInset(0); return; }
    let raf = 0;
    const apply = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const covered = Math.round(window.innerHeight - vv.height - vv.offsetTop);
        setInset((was) => { const next = covered > 0 ? covered : 0; return was === next ? was : next; });
      });
    };
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
    };
  }, [active]);
  return inset;
}
