// "Lessons" header menu (checkpoint 13): a menu-button that lists every
// built-in lesson in teaching order (src/lessons/catalog.ts) with its
// title and one-line summary. Picking one calls `onPick`, which loads
// the lesson and points the URL at ?lesson=<id>. The current lesson —
// when the session was loaded as a built-in — is marked.
//
// Keyboard (ARIA menu-button pattern): Enter, Space or ArrowDown opens
// the menu and focuses the current lesson's item (the first when none
// is marked); ArrowUp opens on the last item. Arrow keys cycle through
// the items, Home/End jump to the ends, Escape closes and returns focus
// to the button, and Tab closes without moving focus back.
//
// Task 12 round 3 (§6.7, owner decision B, 2026-10-24): when `onTakeTour`
// is set — the header passes it only at ≥ 1280 — a "Take the tour" action
// row follows the lesson list as the menu's last item, separated from the
// lessons by the same 1 px rule plus a token space. It is a plain menuitem
// (an action, never a "current" pick) and joins the roving keyboard order
// like any other item; below 1280 the Settings drawer and the More menu
// own the reopen path instead.
//
// v1.4c Task 12 (spec §7.1): a "Library" action row joins the action
// rows — it renders at every width (the dropdown is closed in every
// existing frame, so the closed header is unchanged) and sits before
// the tour item in the roving order.
//
// Task 12 round 4: the list is taller than a 720 px window, so it caps
// itself inside the viewport (measured top edge + a token margin) and
// scrolls; roving focus scrolls the active item into view.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { LESSONS } from "../lessons/catalog";

import { focusAfterClosed } from "./focusAfterClosed";
import { NavItem } from "./nav/NavItem";

export interface LessonsMenuProps {
  /** The built-in lesson currently loaded, or null for a custom
   * exercise (a `#x=` link or a prop-driven test exercise). */
  currentId: string | null;
  /** Load the lesson with this id. */
  onPick: (id: string) => void;
  /** Reopens the first-visit tour (§6.7). Set only at ≥ 1280 — below
   * that the Settings drawer (1024–1279) and the More menu (< 1024)
   * carry the item, so each width keeps exactly one reopen path. */
  onTakeTour?: () => void;
  /** Opens the library (v1.4c Task 12, spec §7.1). An action, not a
   * link: the caller owns the unsaved-work question before the page
   * change. */
  onOpenLibrary?: () => void;
  /** Opens the library's Tree reading filter (v1.4d Task 9, spec
   * §7.1) — an action like onOpenLibrary for the same unsaved-work
   * question; it renders at every width. */
  onOpenReading?: () => void;
}

export function LessonsMenu({ currentId, onPick, onOpenLibrary, onOpenReading, onTakeTour }: LessonsMenuProps) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // The roving index covers the Library, Reading trees and tour
  // action rows when they render (in that order).
  const itemCount =
    LESSONS.length +
    (onOpenLibrary !== undefined ? 1 : 0) +
    (onOpenReading !== undefined ? 1 : 0) +
    (onTakeTour !== undefined ? 1 : 0);
  const libraryIndex = LESSONS.length;
  const readingIndex = libraryIndex + (onOpenLibrary !== undefined ? 1 : 0);
  const tourIndex = readingIndex + (onOpenReading !== undefined ? 1 : 0);

  const openAt = (index: number) => {
    setClosing(false);
    setActive(index);
    setOpen(true);
  };

  const openMenu = () =>
    openAt(
      Math.max(
        0,
        LESSONS.findIndex((l) => l.id === currentId),
      ),
    );

  const restoreFocus = useRef(false);

  const closeMenu = (backToButton: boolean, deferFocus = false) => {
    if (deferFocus) {
      setClosing(true);
      return;
    }
    restoreFocus.current = backToButton;
    setClosing(false);
    setOpen(false);
  };

  useLayoutEffect(() => {
    const button = buttonRef.current;
    if (closing) {
      if (button === null) return;
      return focusAfterClosed(
        button,
        () => button.getAttribute("aria-expanded") === "false",
        () => {
          setOpen(false);
          setClosing(false);
        },
      );
    }
    if (open || !restoreFocus.current || button === null) return;
    restoreFocus.current = false;
    button.focus();
  }, [open, closing]);

  // Measure the open list's top edge into --lessons-menu-top so CSS
  // can cap its height inside the viewport (the header height isn't
  // fixed — it wraps below 1280). A layout effect: the cap is in place
  // before paint, so the roving-item scroll below never acts on an
  // uncapped list.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!open || list === null) return;
    const measure = () => {
      list.style.setProperty(
        "--lessons-menu-top",
        `${list.getBoundingClientRect().top}px`,
      );
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  // Move DOM focus to the active item once the menu is open, and keep
  // it inside the capped list's scrollport so End reaches the last
  // item. jsdom doesn't implement scrollIntoView — feature-check like
  // Tour.tsx does.
  useEffect(() => {
    if (!open) return;
    const el = itemRefs.current[active];
    el?.focus();
    if (typeof el?.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [open, active]);

  // Clicking outside the menu closes it (focus stays where it went).
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        restoreFocus.current = false;
        setClosing(false);
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onButtonKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    switch (e.key) {
      case "Enter":
      case " ":
      case "ArrowDown":
        e.preventDefault();
        if (open) {
          closeMenu(true);
        } else {
          openMenu();
        }
        break;
      case "ArrowUp":
        e.preventDefault();
        openAt(itemCount - 1);
        break;
      default:
        break;
    }
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((a) => (a + 1) % itemCount);
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((a) => (a - 1 + itemCount) % itemCount);
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        setActive(itemCount - 1);
        break;
      case "Escape":
        e.preventDefault();
        closeMenu(true, true);
        break;
      case "Tab":
        closeMenu(false);
        break;
      default:
        break;
    }
  };

  return (
    <div className="lessons-menu" ref={rootRef}>
      {/* v1.5 Task 2: a tray item — the label is always the accessible
          name; a loaded built-in lesson marks it current (pinned label
          + tint, §16.2). */}
      <NavItem
        icon="lessons"
        label="Lessons"
        current={currentId !== null}
        elementRef={buttonRef}
        hasPopup="menu"
        expanded={open && !closing}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={onButtonKeyDown}
      />
      {open && (
        <div
          className="lessons-menu-list"
          role="menu"
          aria-label="Lessons"
          onKeyDown={onMenuKeyDown}
          ref={listRef}
        >
          {LESSONS.map((l, i) => (
            <button
              key={l.id}
              type="button"
              role="menuitemradio"
              aria-checked={l.id === currentId}
              tabIndex={-1}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              onClick={() => {
                closeMenu(true);
                onPick(l.id);
              }}
            >
              <span className="lessons-menu-title">{l.title}</span>
              <span className="lessons-menu-summary">{l.summary}</span>
            </button>
          ))}
          {onOpenLibrary !== undefined && (
            <button
              type="button"
              role="menuitem"
              className="lessons-menu-tour lessons-menu-library"
              tabIndex={-1}
              ref={(el) => {
                itemRefs.current[libraryIndex] = el;
              }}
              onClick={() => {
                closeMenu(true);
                onOpenLibrary();
              }}
            >
              Library
            </button>
          )}
          {onOpenReading !== undefined && (
            <button
              type="button"
              role="menuitem"
              className="lessons-menu-tour lessons-menu-reading"
              tabIndex={-1}
              ref={(el) => {
                itemRefs.current[readingIndex] = el;
              }}
              onClick={() => {
                closeMenu(true);
                onOpenReading();
              }}
            >
              Reading trees
            </button>
          )}
          {onTakeTour !== undefined && (
            <button
              type="button"
              role="menuitem"
              className="lessons-menu-tour"
              tabIndex={-1}
              ref={(el) => {
                itemRefs.current[tourIndex] = el;
              }}
              onClick={() => {
                closeMenu(true);
                onTakeTour();
              }}
            >
              Take the tour
            </button>
          )}
        </div>
      )}
    </div>
  );
}
