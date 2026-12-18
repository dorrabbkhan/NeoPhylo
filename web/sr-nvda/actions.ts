// NVDA/Guidepup action helpers for the walk harness.

import type { WindowsKeyCodeCommand } from "@guidepup/guidepup";
import type { NVDAPlaywright } from "@guidepup/playwright";
import type { Locator, Page } from "@playwright/test";

import { matchesNvdaExpectation } from "./speechNormalize";

export type Nvda = NVDAPlaywright;

/** A scripted action. `anchor` is metadata, not part of the action: when the
 * step's speech does not match, the harness focuses that element through
 * Playwright and synchronises NVDA back to it before continuing. */
export interface WalkAction {
  (): Promise<void>;
  anchor?: Locator;
  /** Browse-mode speech can lag a keypress; silence in these actions gets one
   * late-log recheck before the transcript declares "(no speech captured)". */
  expectSpeech?: boolean;
  /** Diagnostic facts discovered while the action ran (for example a
   * browse-until search stopped at the document end). The harness copies them
   * into the step's transcript notes; they are not expectations. */
  diagnosticNotes?: string[];
}

/** True when this exact element owns DOM focus, including inside a frame. */
async function isFocused(target: Locator): Promise<boolean> {
  return target
    .evaluate((el) => el.ownerDocument.activeElement === el)
    .catch(() => false);
}

/** Put NVDA into browse mode using NVDA+Space as the state probe. This is
 * necessary because Guidepup's Firefox negotiation toggles the mode twice
 * after an exploratory Tab: when that Tab lands in an edit control, the second
 * toggle can leave manual focus mode on, and manual focus mode survives later
 * focus changes. Each toggle announces the mode it entered (the harness
 * disables NVDA's earcon-only indication); toggling back into browse mode also
 * re-enables NVDA's automatic focus-mode switching. */
export async function ensureBrowseMode(nvda: Nvda): Promise<void> {
  const heard: string[] = [];
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const before = (await nvda.spokenPhraseLog()).length;
    await nvda.perform(nvda.keyboardCommands.toggleBetweenBrowseAndFocusMode, {
      capture: "initial",
    });
    const speech = (await nvda.spokenPhraseLog())
      .slice(before)
      .join("\n")
      .trim();
    if (speech !== "") heard.push(speech);
    // Do not clear the log here: composite steps may already have captured
    // scripted speech. The transcript writer filters the exact harness-only
    // "Browse mode"/"Focus mode" probe utterances instead.
    if (/\bbrowse mode\b/i.test(speech)) return;
  }
  throw new Error(
    `NVDA+Space state check did not reach browse mode after four toggles; heard: ${heard.join(" | ") || "(no mode speech)"}`,
  );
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
  const action: WalkAction = async () => {
    await ensureBrowseMode(nvda);
    for (let i = 0; i < count; i += 1) {
      await nvda.perform(command, { capture: true });
    }
  };
  action.expectSpeech = true;
  return action;
}

/** Move the NVDA browse cursor down `count` lines/items. */
export function browseNextAction(nvda: Nvda, count = 1): WalkAction {
  const action: WalkAction = async () => {
    await ensureBrowseMode(nvda);
    for (let i = 0; i < count; i += 1) {
      await nvda.next({ capture: true });
    }
  };
  action.expectSpeech = true;
  return action;
}

/** Combine small actions into the single action one scripted step records. */
export function sequenceActions(...actions: readonly WalkAction[]): WalkAction {
  const sequence: WalkAction = async () => {
    sequence.diagnosticNotes = [];
    for (const action of actions) {
      try {
        await action();
      } finally {
        if (action.diagnosticNotes !== undefined) {
          sequence.diagnosticNotes?.push(...action.diagnosticNotes);
          action.diagnosticNotes = [];
        }
      }
    }
  };
  sequence.expectSpeech = actions.some((action) => action.expectSpeech === true);
  return sequence;
}

interface FocusSnapshot {
  documentHasFocus: boolean;
  visibilityState: string;
  identity: number;
  tag: string;
  id: string | null;
  role: string | null;
  implicitRole: string;
  tabindex: string | null;
  label: string;
}

async function readFocusSnapshot(page: Page): Promise<FocusSnapshot> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (el === null) {
      return {
        documentHasFocus: document.hasFocus(),
        visibilityState: document.visibilityState,
        identity: 0,
        tag: "no active element",
        id: null,
        role: null,
        implicitRole: "(none)",
        tabindex: null,
        label: "",
      };
    }
    const registryWindow = window as unknown as {
      nvdaFocusRegistry?: { next: number; ids: WeakMap<Element, number> };
    };
    const registry = (registryWindow.nvdaFocusRegistry ??= {
      next: 1,
      ids: new WeakMap<Element, number>(),
    });
    let identity = registry.ids.get(el);
    if (identity === undefined) {
      identity = registry.next;
      registry.next += 1;
      registry.ids.set(el, identity);
    }
    const tag = el.tagName.toLowerCase();
    const implicitRole = (() => {
      if (tag === "a" || tag === "area") {
        return el.hasAttribute("href") ? "link" : "generic";
      }
      if (tag === "button") return "button";
      if (tag === "select") return "combobox";
      if (tag === "textarea") return "textbox";
      if (tag === "li") return "listitem";
      if (tag === "ul" || tag === "ol") return "list";
      if (tag === "nav") return "navigation";
      if (tag === "main") return "main";
      if (tag === "aside") return "complementary";
      if (tag === "header") return "banner";
      if (tag === "footer") return "contentinfo";
      if (tag === "table") return "table";
      if (tag === "tr") return "row";
      if (tag === "th") return "columnheader";
      if (tag === "td") return "cell";
      if (/^h[1-6]$/.test(tag)) return "heading";
      if (tag === "input" && el instanceof HTMLInputElement) {
        const type = el.type.toLowerCase();
        if (type === "button" || type === "submit" || type === "reset") {
          return "button";
        }
        if (type === "checkbox") return "checkbox";
        if (type === "radio") return "radio";
        if (type === "range") return "slider";
        if (type === "search") return "searchbox";
        return "textbox";
      }
      return "generic";
    })();
    const ariaLabel = el.getAttribute("aria-label") ?? "";
    const labelledBy = el.getAttribute("aria-labelledby") ?? "";
    const text = (ariaLabel || el.textContent || "")
      .replaceAll(/\s+/g, " ")
      .trim()
      .slice(0, 160);
    return {
      documentHasFocus: document.hasFocus(),
      visibilityState: document.visibilityState,
      identity,
      tag: el.tagName,
      id: el.id || null,
      role: el.getAttribute("role"),
      implicitRole,
      tabindex: el.getAttribute("tabindex"),
      label: labelledBy === "" ? text : `${text} [aria-labelledby=${labelledBy}]`,
    };
  });
}

function formatFocusSnapshot(snapshot: FocusSnapshot): string {
  const parts = [
    snapshot.tag,
    ...(snapshot.id === null ? [] : [`#${snapshot.id}`]),
    `role=${snapshot.role ?? "(none)"}`,
    `implicit-role=${snapshot.implicitRole}`,
    `tabindex=${snapshot.tabindex ?? "(none)"}`,
    `document.hasFocus=${String(snapshot.documentHasFocus)}`,
    `visibility=${snapshot.visibilityState}`,
  ];
  if (snapshot.label !== "") parts.push(`label/text="${snapshot.label}"`);
  return parts.join(" ");
}

function formatFocusSequence(snapshots: readonly string[]): string {
  return snapshots.map((entry, index) => `${index}: ${entry}`).join("\n");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** NVDA capture can finish before Firefox has applied the focus move. Poll the
 * target briefly instead of treating the first stale read as a stuck Tab. */
async function waitForTargetFocus(
  target: Locator,
  timeoutMs = 300,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  do {
    if (await isFocused(target)) return true;
    await delay(50);
  } while (Date.now() < deadline);
  return isFocused(target);
}

/** Re-read a same-element snapshot for a short settle window. The detector
 * compares element identity, not a mutable text/state fingerprint. */
async function readSettledFocusSnapshot(
  page: Page,
  previousIdentity: number,
  timeoutMs = 250,
): Promise<FocusSnapshot> {
  let snapshot = await readFocusSnapshot(page);
  if (snapshot.identity !== previousIdentity) return snapshot;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await delay(50);
    snapshot = await readFocusSnapshot(page);
    if (snapshot.identity !== previousIdentity) return snapshot;
  }
  return snapshot;
}

/** Tab with NVDA until `target` owns focus. The browser focus is used only
 * as navigation feedback; every Tab keypress itself goes through NVDA. Focus
 * that leaves the document (OS shell or browser chrome) cannot be walked back
 * by sending more Tabs, so the search stops there and reports the whole DOM
 * focus sequence. When document.hasFocus is false, document.activeElement is
 * only the last DOM-focused node, not proof of live OS focus. */
export function tabToAction(
  page: Page,
  nvda: Nvda,
  target: Locator,
  maxTabs = 60,
  key: "Tab" | "Shift+Tab" = "Tab",
): WalkAction {
  const action: WalkAction = async () => {
    await target.waitFor({ state: "visible", timeout: 15_000 });
    const snapshots: string[] = [];
    const seen = new Set<number>();
    const recordSnapshot = async (
      prefix: string,
      existing?: FocusSnapshot,
    ): Promise<FocusSnapshot> => {
      const snapshot = existing ?? (await readFocusSnapshot(page));
      snapshots.push(`${prefix}: ${formatFocusSnapshot(snapshot)}`);
      return snapshot;
    };

    const initial = await recordSnapshot(`before ${key}`);
    seen.add(initial.identity);
    let previousIdentity = initial.identity;
    let retriedIdentity: number | null = null;
    for (let i = 0; i < maxTabs; i += 1) {
      if (await isFocused(target)) return;
      await nvda.press(key, { capture: true });
      if (await waitForTargetFocus(target)) return;
      const settled = await readSettledFocusSnapshot(page, previousIdentity);
      const snapshot = await recordSnapshot(`after ${key} ${i + 1}`, settled);
      if (!snapshot.documentHasFocus) {
        throw new Error(
          `NVDA ${key} stopped after ${i + 1} presses because focus left the document (OS shell or browser chrome). Final DOM focus snapshot: ${formatFocusSnapshot(snapshot)}. Focus sequence:\n${formatFocusSequence(snapshots)}`,
        );
      }
      if (seen.has(snapshot.identity)) {
        const unchangedSincePrevious = snapshot.identity === previousIdentity;
        if (!unchangedSincePrevious || retriedIdentity === snapshot.identity) {
          throw new Error(
            `NVDA ${key} stopped after ${i + 1} presses because sequential focus wrapped or stopped moving. Final DOM focus snapshot: ${formatFocusSnapshot(snapshot)}. Focus sequence:\n${formatFocusSequence(snapshots)}`,
          );
        }
        // A programmatic tabindex="-1" focus target can need one extra real
        // Tab before Firefox starts sequential navigation after it. Treat the
        // first same-element read as that timing case and retry once; a second
        // identical read remains a genuine stop.
        retriedIdentity = snapshot.identity;
      } else {
        seen.add(snapshot.identity);
        retriedIdentity = null;
      }
      previousIdentity = snapshot.identity;
    }
    const finalSnapshot = await readFocusSnapshot(page);
    throw new Error(
      `NVDA ${key} did not reach the expected element within ${maxTabs} presses. Final DOM focus snapshot: ${formatFocusSnapshot(finalSnapshot)}. Focus sequence:\n${formatFocusSequence(snapshots)}`,
    );
  };
  action.anchor = target;
  return action;
}

/** Move down in browse mode until the speech log mentions `needle`. This is
 * for script steps written as "Down through/to" rather than a fixed count.
 * The search stops at the document end instead of repeating the final line
 * for the rest of the walk. */
export function browseUntilAction(
  nvda: Nvda,
  needle: RegExp,
  maxMoves = 20,
): WalkAction {
  const action: WalkAction = async () => {
    action.diagnosticNotes = [];
    await ensureBrowseMode(nvda);
    const startLength = (await nvda.spokenPhraseLog()).length;
    let lastPhraseKey = "";
    let repeatedPhraseCount = 0;
    for (let i = 0; i < maxMoves; i += 1) {
      const spoken = await nvda.spokenPhraseLog();
      if (matchesNvdaExpectation(needle, spoken.slice(startLength))) return;
      const beforeMoveLength = spoken.length;
      await nvda.next({ capture: true });
      const afterMove = await nvda.spokenPhraseLog();
      const moveSpeech = afterMove
        .slice(beforeMoveLength)
        .map((phrase) => phrase.trim())
        .filter((phrase) => phrase.length > 0);
      if (
        moveSpeech.some((phrase) =>
          /\b(?:end|bottom) of (?:the )?document\b/i.test(phrase),
        )
      ) {
        action.diagnosticNotes.push(
          `end of document — browse-until stopped before finding ${needle}`,
        );
        return;
      }
      const phrase = moveSpeech[moveSpeech.length - 1];
      if (phrase === undefined) continue;
      const phraseKey = phrase.replaceAll(/\s+/g, " ").toLowerCase();
      repeatedPhraseCount =
        phraseKey === lastPhraseKey ? repeatedPhraseCount + 1 : 1;
      lastPhraseKey = phraseKey;
      if (repeatedPhraseCount >= 3) {
        action.diagnosticNotes.push(
          `end of document — browse-until stopped after the same phrase repeated 3 times without finding ${needle}: "${phrase}"`,
        );
        return;
      }
    }
  };
  action.expectSpeech = true;
  return action;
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
