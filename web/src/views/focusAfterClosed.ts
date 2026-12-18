// Real-NVDA probe (2026-12-18, NVDA 2026.3.2 + Firefox): one frame after
// aria-expanded="false" still reached NVDA as expanded. Two frames — with
// the menu kept mounted and focused in between — was the clean variant.
const NVDA_FIREFOX_COLLAPSE_FRAMES = 2;

export function focusAfterClosed(
  el: HTMLElement | SVGElement,
  isReady: () => boolean,
  afterFocus?: () => void,
) {
  const activeAtClose = document.activeElement;
  let cancelled = false;
  const defer = (callback: () => void) => {
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(callback);
    } else {
      window.setTimeout(callback, 0);
    }
  };
  const finish = () => {
    if (cancelled) return;
    if (el.isConnected && isReady()) {
      const active = document.activeElement;
      if (
        active === document.body ||
        active === el ||
        active === activeAtClose
      ) {
        el.focus();
      }
    }
    // The close must finish even when the user moved focus elsewhere: the
    // focus rule above refuses the steal, but the menu still unmounts.
    afterFocus?.();
  };
  let frames = NVDA_FIREFOX_COLLAPSE_FRAMES;
  const tick = () => {
    if (cancelled) return;
    frames -= 1;
    if (frames === 0) finish();
    else defer(tick);
  };
  defer(tick);
  return () => {
    cancelled = true;
  };
}
