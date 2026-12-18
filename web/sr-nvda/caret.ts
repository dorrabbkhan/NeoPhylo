// Browse-caret synchronisation helpers for the NVDA walk harness.

import type { Locator } from "@playwright/test";

import { ensureBrowseMode } from "./actions";
import type { Nvda } from "./actions";

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface SpeechWait {
  spoken: string[];
  capped: boolean;
}

/** The harness makes mode changes spoken (rather than earcons) only so its
 * NVDA+Space state probe can observe them. Those probe/state utterances are
 * harness noise, not content speech the walk expectations should consume. */
export function isHarnessModeSpeech(phrase: string): boolean {
  return /^(?:browse|focus) mode\.?$/i.test(phrase.trim());
}

/** Poll until NVDA's spoken log has been unchanged for 600 ms, capped so a
 * say-all or continuously updating live region cannot suspend the walk. */
export async function waitForStableSpeech(
  nvda: Nvda,
  capMs = 6_000,
): Promise<SpeechWait> {
  const started = Date.now();
  const deadline = started + capMs;
  let last = await nvda.spokenPhraseLog();
  let lastSerial = JSON.stringify(last);
  // Stability starts after the first sample returns: spokenPhraseLog itself is
  // a queued NVDA action, so its latency must not count as silence.
  let stableSince = Date.now();
  while (Date.now() < deadline) {
    await delay(100);
    const current = await nvda.spokenPhraseLog();
    const serial = JSON.stringify(current);
    const now = Date.now();
    if (serial === lastSerial) {
      if (now - stableSince >= 600) return { spoken: current, capped: false };
    } else {
      last = current;
      lastSerial = serial;
      stableSince = now;
    }
  }
  return { spoken: last, capped: true };
}

/** Give an empty browse-mode capture one bounded late-appearance check, then
 * wait for whatever appeared to settle. This is a recheck of the same speech
 * log, not a repeated scripted key. */
export async function waitForLateSpeech(
  nvda: Nvda,
  appearCapMs = 1_500,
): Promise<SpeechWait> {
  const deadline = Date.now() + appearCapMs;
  while (Date.now() < deadline) {
    const current = await nvda.spokenPhraseLog();
    if (
      current.some(
        (phrase) => phrase.trim().length > 0 && !isHarnessModeSpeech(phrase),
      )
    ) {
      return waitForStableSpeech(nvda, 2_000);
    }
    await delay(120);
  }
  return { spoken: await nvda.spokenPhraseLog(), capped: false };
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Interrupt NVDA with a speech command that cannot become a shell shortcut,
 * then clear harness-only speech so the next step cannot inherit it. Round 1
 * used NVDA's lone-Control stopSpeech here; when that Control was still
 * logically down as the next walk negotiation injected Escape, Windows saw the
 * Ctrl+Esc Start-menu shortcut. NVDA+T is a browser-inert reporting chord: even
 * a stuck Control only produces Ctrl+Insert+T, never Ctrl+Esc. Full capture is
 * deliberate — it lets the short title report finish, so no part of that
 * harness-only utterance can bleed into the next step and the next repeated
 * title report cannot arrive inside NVDA's multi-press window. */
export async function interruptSpeech(nvda: Nvda): Promise<void> {
  await nvda.perform(nvda.keyboardCommands.reportTitle, {
    capture: true,
  });
  await nvda.clearSpokenPhraseLog();
}

/** Move DOM focus to the clipped document-top sentinel, which is outside the
 * lesson column. This is not a speech wait: NVDA ignores a focus event on an
 * ancestor while its browse caret is already inside that ancestor (it treats
 * the event as focus propagation caused by browse-mode navigation). Moving
 * focus genuinely outside the container first makes the later focus event on
 * the container a new position rather than a no-op. */
async function focusOutsideOfTarget(target: Locator): Promise<void> {
  const moved = await target.evaluate((el) => {
    if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) {
      return false;
    }
    const doc = el.ownerDocument;
    let outside = doc.querySelector<HTMLElement>(
      "[data-nvda-sequential-start]",
    );
    if (outside === null || outside === el || el.contains(outside)) {
      outside = doc.createElement("div");
      outside.dataset.nvdaSequentialStart = "";
      outside.textContent = "\u00a0";
      outside.style.cssText =
        "position:absolute;top:0;left:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none";
      doc.body.prepend(outside);
    }
    outside.tabIndex = -1;
    outside.focus({ preventScroll: true });
    return doc.activeElement === outside;
  });
  if (!moved) {
    throw new Error("Playwright could not move focus outside the caret-sync target");
  }
  // Let Firefox/NVDA process the outside-focus event before the target is
  // focused again. Focus speech itself is captured by Guidepup.
  await delay(150);
}

/** Report the review cursor's current line without leaving the speech in the
 * next step's capture. In browse mode NVDA's review cursor follows the browse
 * caret, so this is the least invasive caret-position evidence available to
 * the harness. */
async function reportCurrentReviewLine(nvda: Nvda): Promise<string> {
  await nvda.clearSpokenPhraseLog();
  await nvda.perform(nvda.keyboardCommands.reportCurrentLineInReview, {
    capture: true,
  });
  const heard = (await nvda.spokenPhraseLog())
    .map((phrase) => phrase.trim())
    .filter((phrase) => phrase.length > 0 && !isHarnessModeSpeech(phrase))
    .join(" | ");
  await nvda.clearSpokenPhraseLog();
  return heard === "" ? "(no review-line speech)" : heard;
}

/** Place the browse caret on unique text with NVDA's own browse-mode find.
 * Focus events alone cannot express a position inside a large focused column:
 * NVDA reads the column as one object and can leave the caret after it. The
 * find keys are harness-only positioning noise, captured and cleared before
 * the scripted step continues. */
async function placeBrowseCaretAtText(
  nvda: Nvda,
  text: string,
): Promise<string> {
  await ensureBrowseMode(nvda);
  await nvda.press("Control+Home", { capture: true });
  await interruptSpeech(nvda);
  await nvda.perform(nvda.keyboardCommands.find, { capture: true });
  await nvda.press("Control+A", { capture: true });
  await nvda.type(text, { capture: true });
  await nvda.press("Enter", { capture: true });
  const heard = (await nvda.spokenPhraseLog()).join("\n");
  const failure = /(?:not found|no occurrence|unable to find)/i.test(heard);
  if (failure) {
    await nvda.press("Escape", { capture: true }).catch(() => undefined);
  }
  await interruptSpeech(nvda);
  return failure
    ? `NVDA browse-mode find did not place the caret on "${text}"`
    : `browse caret placed with NVDA find: "${text}"`;
}

interface SyncBrowseCursorOptions {
  viaOutside?: boolean;
  /** After the focus sync, place the browse caret on this unique text with
   * NVDA's browse-mode find. Use only where the script's next Down must start
   * after a specific first line inside a large focused container. */
  caretText?: string;
  /** Record review-line text before and after the synchronisation. */
  instrument?: boolean;
}

export interface BrowseCaretSyncReport {
  beforeReviewLine?: string;
  afterReviewLine?: string;
  placementNote?: string;
}

/** Move NVDA's browse caret to `target` by producing a fresh focus event for
 * it. NVDA's browse-mode focus handler updates the virtual caret from focus
 * events; merely sending object-review or mode-toggle commands does not. When
 * the target is already focused (the normal case after a skip link or view
 * change), it is blurred and refocused across one event-loop turn because the
 * first focus event happened before the automatic readout moved the caret.
 * Harness-only focus speech is captured so Guidepup waits for it, then cleared.
 * Large containers can additionally use `viaOutside`: NVDA ignores focus on an
 * ancestor that already contains the browse caret, so the focus first moves to
 * the document-top sentinel and only then back to the target. */
export async function syncBrowseCursorToFocus(
  nvda: Nvda,
  target: Locator,
  options: SyncBrowseCursorOptions = {},
): Promise<BrowseCaretSyncReport> {
  const report: BrowseCaretSyncReport = {};
  if (options.instrument === true) {
    report.beforeReviewLine = await reportCurrentReviewLine(nvda);
  }
  if (options.viaOutside === true) {
    await nvda.capture(async () => focusOutsideOfTarget(target), {
      capture: true,
    });
    await interruptSpeech(nvda);
  }
  await nvda.capture(async () => focusAnchor(target, true), { capture: true });
  await interruptSpeech(nvda);
  if (options.caretText !== undefined) {
    report.placementNote = await placeBrowseCaretAtText(
      nvda,
      options.caretText,
    );
  }
  if (options.instrument === true) {
    report.afterReviewLine = await reportCurrentReviewLine(nvda);
  }
  return report;
}

/** Focus an anchor even when it is a non-interactive heading, region or text
 * container. The temporary tabindex="-1" is not sequential, so it does not add
 * a Tab stop; leaving it in place keeps Firefox from dropping the focus before
 * NVDA has been synchronised. Used both for mismatch re-anchoring and for the
 * post-navigation/skip-link caret synchronisation. */
async function focusAnchor(
  target: Locator,
  forceRefocus = false,
): Promise<void> {
  await target.scrollIntoViewIfNeeded({ timeout: 5_000 });
  const first = await target.evaluate((el) => {
    if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) {
      return { focusable: false, alreadyFocused: false, focused: false };
    }
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    const alreadyFocused = el.ownerDocument.activeElement === el;
    if (!alreadyFocused) {
      (el as HTMLElement).focus({ preventScroll: true });
    }
    return {
      focusable: true,
      alreadyFocused,
      focused: el.ownerDocument.activeElement === el,
    };
  });
  if (!first.focusable || !first.focused) {
    throw new Error("Playwright could not focus the re-anchor target");
  }
  if (!forceRefocus || !first.alreadyFocused) return;

  await target.evaluate((el) => {
    (el as HTMLElement).blur();
  });
  // Let the browser and NVDA see the focus leave. This is an event-processing
  // delay, not a speech wait; focus speech itself is captured by Guidepup.
  await delay(100);
  const refocused = await target.evaluate((el) => {
    (el as HTMLElement).focus({ preventScroll: true });
    return el.ownerDocument.activeElement === el;
  });
  if (!refocused) throw new Error("Playwright could not refocus the re-anchor target");
}

export async function describeAnchor(target: Locator): Promise<string> {
  try {
    return await target.evaluate((el) => {
      const text = (el.textContent ?? "")
        .replaceAll(/\s+/g, " ")
        .trim()
        .slice(0, 80);
      const parts = [
        el.tagName,
        ...(el.id === "" ? [] : [`#${el.id}`]),
        `role=${el.getAttribute("role") ?? "(none)"}`,
        `tabindex=${el.getAttribute("tabindex") ?? "(none)"}`,
      ];
      if (text !== "") parts.push(`text="${text}"`);
      return parts.join(" ");
    });
  } catch (cause) {
    return `anchor unavailable: ${errorMessage(cause)}`;
  }
}

/** Re-anchor both DOM focus and NVDA's browse caret after a mismatch. The
 * outside transition is deliberate: without it NVDA can ignore focus on a
 * heading/region/container when the browse caret is already inside it. */
export async function reAnchorToTarget(nvda: Nvda, target: Locator): Promise<void> {
  await syncBrowseCursorToFocus(nvda, target, { viaOutside: true });
}
