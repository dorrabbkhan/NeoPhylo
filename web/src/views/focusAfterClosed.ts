export function focusAfterClosed(
  el: HTMLElement | SVGElement,
  isReady: () => boolean,
) {
  const activeAtClose = document.activeElement;
  const defer = (callback: () => void) => {
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(callback);
    } else {
      window.setTimeout(callback, 0);
    }
  };
  defer(() => {
    if (!el.isConnected || !isReady()) return;
    const active = document.activeElement;
    if (
      active === document.body ||
      active === el ||
      active === activeAtClose
    ) {
      el.focus();
    }
  });
}
