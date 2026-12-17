// NVDA/Guidepup action helpers for the walk harness.

import type { WindowsKeyCodeCommand } from "@guidepup/guidepup";
import type { NVDAPlaywright } from "@guidepup/playwright";
import type { Locator, Page } from "@playwright/test";

export type Nvda = NVDAPlaywright;

/** A scripted action. `anchor` is metadata, not part of the action: when the
 * step's speech does not match, the harness focuses that element through
 * Playwright and synchronises NVDA back to it before continuing. */
export interface WalkAction {
  (): Promise<void>;
  anchor?: Locator;
}

/** True when this exact element owns DOM focus, including inside a frame. */
async function isFocused(target: Locator): Promise<boolean> {
  return target
    .evaluate((el) => el.ownerDocument.activeElement === el)
    .catch(() => false);
}

/** Press one focus-mode key through NVDA, `count` times. */
export function pressAction(
  nvda: Nvda,
  key: string,
  count = 1,
): WalkAction {
  return async () => {
    for (let i = 0; i < count; i += 1) {
      await nvda.press(key, { capture: true });
    }
  };
}

/** Type text through Guidepup's NVDA keyboard path. */
export function typeAction(nvda: Nvda, text: string): WalkAction {
  return async () => {
    await nvda.type(text, { capture: true });
  };
}

/** Perform one NVDA command (usually a browse-mode quick-nav command). */
export function performAction(
  nvda: Nvda,
  command: WindowsKeyCodeCommand,
  count = 1,
): WalkAction {
  return async () => {
    for (let i = 0; i < count; i += 1) {
      await nvda.perform(command, { capture: true });
    }
  };
}

/** Move the NVDA browse cursor down `count` lines/items. */
export function browseNextAction(nvda: Nvda, count = 1): WalkAction {
  return async () => {
    for (let i = 0; i < count; i += 1) {
      await nvda.next({ capture: true });
    }
  };
}

/** Combine small actions into the single action one scripted step records. */
export function sequenceActions(...actions: readonly WalkAction[]): WalkAction {
  return async () => {
    for (const action of actions) await action();
  };
}

/** Tab with NVDA until `target` owns focus. The browser focus is used only
 * as navigation feedback; every Tab keypress itself goes through NVDA. */
export function tabToAction(
  page: Page,
  nvda: Nvda,
  target: Locator,
  maxTabs = 60,
): WalkAction {
  const action: WalkAction = async () => {
    await target.waitFor({ state: "visible", timeout: 15_000 });
    for (let i = 0; i < maxTabs; i += 1) {
      if (await isFocused(target)) return;
      await nvda.press("Tab", { capture: true });
      if (await isFocused(target)) return;
    }
    const active = await page.evaluate(() => {
      const el = document.activeElement;
      return el === null
        ? "nothing"
        : `${el.tagName} ${el.getAttribute("role") ?? ""} ${(el.textContent ?? "").trim()}`;
    });
    throw new Error(
      `NVDA Tab did not reach the expected element within ${maxTabs} presses; focus is on ${active}`,
    );
  };
  action.anchor = target;
  return action;
}

/** Move down in browse mode until the speech log mentions `needle`. This is
 * for script steps written as "Down through/to" rather than a fixed count. */
export function browseUntilAction(
  nvda: Nvda,
  needle: RegExp,
  maxMoves = 20,
): WalkAction {
  return async () => {
    const startLength = (await nvda.spokenPhraseLog()).length;
    for (let i = 0; i < maxMoves; i += 1) {
      const spoken = await nvda.spokenPhraseLog();
      if (needle.test(spoken.slice(startLength).join("\n"))) return;
      await nvda.next({ capture: true });
    }
  };
}

/** Capture NVDA speech caused by a non-keyboard Playwright action (the file
 * picker is the only scripted case). The action is still external; Guidepup
 * owns the speech capture. */
export function captureExternalAction(
  nvda: Nvda,
  action: WalkAction,
): WalkAction {
  return async () => {
    await nvda.capture(action, { capture: true });
  };
}
