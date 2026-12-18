// "More" header menu (v1.3 plan Task 10, spec §6.3): below 1024 px it
// holds the items that leave the header/footer — the two "Coming from
// …?" guides, Labs, Library, Reading trees, the tour, Licenses, Source
// code, Accessibility report and Help — behind a menu-button. Keyboard
// like the Lessons menu: Enter/Space/ArrowDown opens, arrows rove the
// items, Esc closes and returns focus to the button.

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { watchCloseRace } from "../test/menuCloseRace";

import { GuidesMenu, MoreMenu } from "./MoreMenu";

afterEach(cleanup);

function setup() {
  const onOpenPhylipHelp = vi.fn();
  const onOpenMegaHelp = vi.fn();
  const onTakeTour = vi.fn();
  const utils = render(
    <MoreMenu
      onOpenPhylipHelp={onOpenPhylipHelp}
      onOpenMegaHelp={onOpenMegaHelp}
      onTakeTour={onTakeTour}
    />,
  );
  const button = utils.getByRole("button", { name: "More" });
  return { ...utils, button, onOpenPhylipHelp, onOpenMegaHelp, onTakeTour };
}

describe("MoreMenu", () => {
  it("lists the secondary items that leave the header below 1024", () => {
    const { button, getByRole } = setup();
    fireEvent.click(button);
    const menu = getByRole("menu", { name: "More" });
    const labels = Array.from(menu.querySelectorAll('[role="menuitem"]')).map(
      (el) => el.textContent,
    );
    expect(labels).toEqual([
      "Coming from PHYLIP?",
      "Coming from MEGA?",
      "Labs",
      "Take the tour",
      "Licenses",
      "Source code",
      "Accessibility report",
      "Help",
    ]);
  });

  it("Enter opens on the first item, arrows rove, Esc restores focus", async () => {
    const { button, getByRole } = setup();
    fireEvent.keyDown(button, { key: "Enter" });
    const menu = getByRole("menu", { name: "More" });
    const items = Array.from(
      menu.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "ArrowUp" }); // wraps to the last
    expect(document.activeElement).toBe(items[items.length - 1]);

    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps the menu mounted while aria-expanded=false settles before Escape returns focus", async () => {
    const { button, getByRole, queryByRole } = setup();
    fireEvent.keyDown(button, { key: "Enter" });
    const menu = getByRole("menu", { name: "More" });
    const watch = watchCloseRace(button, menu);
    try {
      fireEvent.keyDown(menu, { key: "Escape" });
      await waitFor(() => expect(document.activeElement).toBe(button));
      expect(watch.data.expandedAtFocus).toBe("false");
      expect(watch.data.overlayPresentWhenCollapsed).toBe(true);
      expect(watch.data.overlayPresentAtFocus).toBe(true);
      expect(queryByRole("menu", { name: "More" })).toBeNull();
      expect(
        watch.data.sawBody,
        `focus sequence: ${watch.data.focusSequence.join(" → ")}`,
      ).toBe(false);
    } finally {
      watch.stop();
    }
  });

  it("Space also opens the menu", () => {
    const { button, getByRole } = setup();
    fireEvent.keyDown(button, { key: " " });
    expect(getByRole("menu", { name: "More" })).toBeTruthy();
  });

  it("Coming from PHYLIP? opens the help dialog and closes the menu", () => {
    const { button, getByRole, queryByRole, onOpenPhylipHelp } = setup();
    fireEvent.click(button);
    fireEvent.click(getByRole("menuitem", { name: "Coming from PHYLIP?" }));
    expect(onOpenPhylipHelp).toHaveBeenCalledTimes(1);
    expect(queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("Coming from MEGA? opens the MEGA guide and closes the menu", () => {
    const { button, getByRole, queryByRole, onOpenMegaHelp } = setup();
    fireEvent.click(button);
    fireEvent.click(getByRole("menuitem", { name: "Coming from MEGA?" }));
    expect(onOpenMegaHelp).toHaveBeenCalledTimes(1);
    expect(queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe("GuidesMenu — Escape focus race (SC 4.1.2)", () => {
  it("keeps the menu mounted while aria-expanded=false settles before Escape returns focus", async () => {
    const utils = render(
      <GuidesMenu onOpenPhylipHelp={vi.fn()} onOpenMegaHelp={vi.fn()} />,
    );
    const button = utils.getByRole("button", { name: "Guides" });
    fireEvent.keyDown(button, { key: "Enter" });
    const menu = utils.getByRole("menu", { name: "Guides" });
    const watch = watchCloseRace(button, menu);
    try {
      fireEvent.keyDown(menu, { key: "Escape" });
      await waitFor(() => expect(document.activeElement).toBe(button));
      expect(watch.data.expandedAtFocus).toBe("false");
      expect(watch.data.overlayPresentWhenCollapsed).toBe(true);
      expect(watch.data.overlayPresentAtFocus).toBe(true);
      expect(utils.queryByRole("menu", { name: "Guides" })).toBeNull();
      expect(
        watch.data.sawBody,
        `focus sequence: ${watch.data.focusSequence.join(" → ")}`,
      ).toBe(false);
    } finally {
      watch.stop();
    }
  });
});

// v1.4d Task 9 (spec §7.1): the "Reading trees" item — the header
// link's below-1024 path — joins the More menu's action rows after
// "Library"; both run the caller's action so the unsaved-work
// question can run.
describe("MoreMenu — Reading trees item (v1.4d Task 9)", () => {
  function setupReading() {
    const onOpenReading = vi.fn();
    const onOpenLibrary = vi.fn();
    const utils = render(
      <MoreMenu
        onOpenPhylipHelp={vi.fn()}
        onOpenMegaHelp={vi.fn()}
        onTakeTour={vi.fn()}
        onOpenLibrary={onOpenLibrary}
        onOpenReading={onOpenReading}
      />,
    );
    const button = utils.getByRole("button", { name: "More" });
    return { ...utils, button, onOpenReading, onOpenLibrary };
  }

  it("lists Reading trees after Library as an action item", () => {
    const { button, getByRole } = setupReading();
    fireEvent.click(button);
    const menu = getByRole("menu", { name: "More" });
    const labels = Array.from(
      menu.querySelectorAll('[role="menuitem"]'),
    ).map((el) => el.textContent);
    expect(labels).toEqual([
      "Coming from PHYLIP?",
      "Coming from MEGA?",
      "Labs",
      "Library",
      "Reading trees",
      "Take the tour",
      "Licenses",
      "Source code",
      "Accessibility report",
      "Help",
    ]);
  });

  it("clicking it calls onOpenReading and returns focus to the button", () => {
    const { button, getByRole, queryByRole, onOpenReading, onOpenLibrary } =
      setupReading();
    fireEvent.click(button);
    fireEvent.click(getByRole("menuitem", { name: "Reading trees" }));
    expect(onOpenReading).toHaveBeenCalledTimes(1);
    expect(onOpenLibrary).not.toHaveBeenCalled();
    expect(queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("is absent without onOpenReading", () => {
    const { button, queryByRole } = setup();
    fireEvent.click(button);
    expect(
      queryByRole("menuitem", { name: "Reading trees" }),
    ).toBeNull();
  });
});

// v1.5 Task 2 (spec §16.2 overflow — conductor's call): the "medium"
// variant serves 1024–1279, where Library keeps its direct tray pick
// and the tour/footer items keep their old homes — the menu carries
// only the destinations that left the tray.
describe("MoreMenu — medium variant (v1.5 Task 2)", () => {
  function setupMedium() {
    const onOpenReading = vi.fn();
    const utils = render(
      <MoreMenu
        variant="medium"
        onOpenPhylipHelp={vi.fn()}
        onOpenMegaHelp={vi.fn()}
        onTakeTour={vi.fn()}
        onOpenLibrary={vi.fn()}
        onOpenReading={onOpenReading}
      />,
    );
    return { ...utils, onOpenReading };
  }

  it("lists the guides, Labs, Reading trees and the accessibility report — never Library, the tour or the other footer items", () => {
    const { getByRole } = setupMedium();
    fireEvent.click(getByRole("button", { name: "More" }));
    const labels = Array.from(
      getByRole("menu", { name: "More" }).querySelectorAll(
        '[role="menuitem"]',
      ),
    ).map((el) => el.textContent);
    expect(labels).toEqual([
      "Coming from PHYLIP?",
      "Coming from MEGA?",
      "Labs",
      "Reading trees",
      "Accessibility report",
    ]);
  });

  it("runs onOpenReading like the narrow variant — same activation count as the drawer path", () => {
    const { getByRole, onOpenReading } = setupMedium();
    fireEvent.click(getByRole("button", { name: "More" }));
    fireEvent.click(getByRole("menuitem", { name: "Reading trees" }));
    expect(onOpenReading).toHaveBeenCalledTimes(1);
  });
});
