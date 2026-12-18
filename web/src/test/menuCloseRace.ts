// Test watcher for the Escape-close race pins (v1.5 Task 13 follow-up A).
// It records the trigger's state at its focus event, whether the overlay was
// still mounted when the trigger first reported collapsed, whether it was
// still mounted at that focus event, and the focus/blur sequence in between.

export interface CloseRaceData {
  expandedAtFocus: string | null;
  overlayPresentWhenCollapsed: boolean | null;
  overlayPresentAtFocus: boolean | null;
  sawBody: boolean;
  focusSequence: string[];
}

const nextFrame = (callback: () => void) => {
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(callback);
  } else {
    window.setTimeout(callback, 0);
  }
};

export function watchCloseRace(button: HTMLElement, overlay: Element) {
  const data: CloseRaceData = {
    expandedAtFocus: null,
    overlayPresentWhenCollapsed: null,
    overlayPresentAtFocus: null,
    sawBody: false,
    focusSequence: [],
  };
  let sampling = true;

  const name = (target: EventTarget | null) => {
    if (target === button) return "trigger";
    if (target instanceof Node && overlay.contains(target)) return "overlay";
    if (target === document.body) return "body";
    return target instanceof Element ? target.tagName.toLowerCase() : "none";
  };
  const recordFocus = (event: Event) => {
    data.focusSequence.push(`${event.type}:${name(event.target)}`);
  };
  document.addEventListener("focus", recordFocus, true);
  document.addEventListener("blur", recordFocus, true);

  const observer = new MutationObserver(() => {
    if (
      data.overlayPresentWhenCollapsed === null &&
      button.getAttribute("aria-expanded") === "false"
    ) {
      data.overlayPresentWhenCollapsed = overlay.isConnected;
    }
  });
  observer.observe(button, {
    attributes: true,
    attributeFilter: ["aria-expanded"],
  });

  const onFocus = () => {
    data.expandedAtFocus = button.getAttribute("aria-expanded");
    data.overlayPresentAtFocus = overlay.isConnected;
    sampling = false;
  };
  button.addEventListener("focus", onFocus, { once: true });

  const sample = () => {
    if (document.activeElement === document.body) data.sawBody = true;
    if (sampling) nextFrame(sample);
  };
  nextFrame(sample);

  return {
    data,
    stop: () => {
      sampling = false;
      observer.disconnect();
      document.removeEventListener("focus", recordFocus, true);
      document.removeEventListener("blur", recordFocus, true);
    },
  };
}
