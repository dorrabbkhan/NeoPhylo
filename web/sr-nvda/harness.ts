// Guidepup/NVDA harness for docs/accessibility/sr-script.md. This is a
// Windows-VM diagnostic harness, not part of CI: every key that belongs to
// the written walk is sent through NVDA and the speech log is recorded.

import { WindowsKeyCodes, WindowsModifiers } from "@guidepup/guidepup";
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { writeWalkTranscript } from "./transcript";
import type { StepRecord } from "./transcript";

import type { Nvda, WalkAction } from "./actions";

export type { Nvda, WalkAction } from "./actions";
export {
  browseNextAction,
  browseUntilAction,
  captureExternalAction,
  performAction,
  pressAction,
  sequenceActions,
  tabToAction,
  typeAction,
} from "./actions";

export type Expectation = string | RegExp;

export interface WalkContext {
  title: string;
  nvda: Nvda;
  note?: string;
  steps: StepRecord[];
}

export interface StepOptions {
  /** Where the step should leave focus/caret when it behaved as scripted. */
  anchor?: Locator;
  /** Sync NVDA's browse caret back to system focus after the captured speech.
   * Use when the step's target really owns focus (skip-link targets, managed
   * dialogs/menus and focus-managed view headings). */
  syncFocus?: boolean;
  /** Reset focus and the browse caret to the document top after captured
   * speech. Use for navigations that do not manage focus; focusing their
   * heading instead would wrongly move sequential focus past the header links. */
  syncTop?: boolean;
}

export interface StartWalkOptions {
  viewport?: { width: number; height: number };
  /** Tab walks and browse-mode walks need different document-top resets. */
  firstKey: "tab" | "browse";
  /** Required so every walk records its step-0 focus/caret position. */
  walk: WalkContext;
}

function expectedLabel(expected: Expectation): string {
  return typeof expected === "string" ? expected : expected.toString();
}

function collapseWhitespace(text: string): string {
  return text.replaceAll(/\s+/g, " ").trim();
}

function matchesExpectation(
  expectation: Expectation,
  spoken: readonly string[],
): boolean {
  // Guidepup records one entry per key action. The compact form makes typed
  // character echoes comparable as a word without changing the transcript.
  const text = collapseWhitespace(spoken.join("\n"));
  const compact = collapseWhitespace(spoken.join(""));
  if (expectation instanceof RegExp) {
    expectation.lastIndex = 0;
    const inText = expectation.test(text);
    expectation.lastIndex = 0;
    return inText || expectation.test(compact);
  }
  const needle = collapseWhitespace(expectation).toLocaleLowerCase();
  return (
    text.toLocaleLowerCase().includes(needle) ||
    compact.toLocaleLowerCase().includes(needle)
  );
}

/** Start a walk transcript. Finish it in `finally` with `finishWalk` so a
 * failing walk still leaves the speech captured before the failure. */
export function beginWalk(
  title: string,
  nvda: Nvda,
  note?: string,
): WalkContext {
  const walk: WalkContext = { title, nvda, steps: [], ...(note ? { note } : {}) };
  writeWalkTranscript(walk);
  return walk;
}

/** Write the final fragment for this walk. Merging rereads every fragment, so
 * a worker restart after a failure cannot erase earlier walks. */
export function finishWalk(walk: WalkContext): void {
  writeWalkTranscript(walk);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface SpeechWait {
  spoken: string[];
  capped: boolean;
}

async function waitForStableSpeech(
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

function addMarker(stepRecord: StepRecord, marker: string): void {
  stepRecord.markers = [...(stepRecord.markers ?? [])];
  if (!stepRecord.markers.includes(marker)) stepRecord.markers.push(marker);
}

/** Interrupt NVDA without sending a key that means something to the app, then
 * clear harness-only speech so the next step cannot inherit it. */
async function interruptSpeech(nvda: Nvda): Promise<void> {
  await nvda.perform(nvda.keyboardCommands.stopSpeech, { capture: false });
  await nvda.clearSpokenPhraseLog();
}

/** Move NVDA's browse caret to `target` by producing a fresh focus event for
 * it. NVDA's browse-mode focus handler updates the virtual caret from focus
 * events; merely sending object-review or mode-toggle commands does not. When
 * the target is already focused (the normal case after a skip link or view
 * change), it is blurred and refocused across one event-loop turn because the
 * first focus event happened before the automatic readout moved the caret.
 * Harness-only focus speech is captured so Guidepup waits for it, then cleared. */
export async function syncBrowseCursorToFocus(
  nvda: Nvda,
  target: Locator,
): Promise<void> {
  await nvda.capture(async () => focusAnchor(target, true), { capture: true });
  await interruptSpeech(nvda);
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

async function reAnchorToTarget(nvda: Nvda, target: Locator): Promise<void> {
  await syncBrowseCursorToFocus(nvda, target);
}

/** Record one scripted step. Every expected phrase is checked softly so one
 * run reports all speech mismatches rather than stopping at the first. */
export async function step(
  walk: WalkContext,
  stepNo: number,
  keysLabel: string,
  action: WalkAction,
  expected: readonly Expectation[],
  options: StepOptions = {},
): Promise<void> {
  await walk.nvda.clearSpokenPhraseLog();
  let error: string | undefined;
  try {
    await action();
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  const wait = await waitForStableSpeech(walk.nvda);
  const spoken = wait.spoken.filter((phrase) => phrase.trim().length > 0);
  let ok = error === undefined;
  if (error !== undefined) {
    expect.soft(
      false,
      `${walk.title} step ${stepNo} (${keysLabel}): action failed: ${error}`,
    ).toBe(true);
  }
  for (const expectation of expected) {
    const matched = matchesExpectation(expectation, spoken);
    ok = ok && matched;
    expect.soft(
      matched,
      `${walk.title} step ${stepNo} (${keysLabel}): expected ${expectedLabel(expectation)}\nNVDA said:\n${spoken.join("\n") || "(no speech captured)"}`,
    ).toBe(true);
  }
  const stepRecord: StepRecord = {
    walk: walk.title,
    step: stepNo,
    keys: keysLabel,
    expected: expected.map(expectedLabel),
    spoken,
    ok,
    ...(error === undefined ? {} : { error }),
  };
  if (wait.capped) addMarker(stepRecord, "speech still running at cap");
  walk.steps.push(stepRecord);
  writeWalkTranscript(walk);

  const anchor = options.anchor ?? action.anchor;
  if (!ok && anchor !== undefined) {
    try {
      if (options.syncTop === true) {
        // A navigation that does not manage focus should recover to the same
        // document-top position a fresh user of that page has, not to its
        // non-focusable heading (which would skip the header links on Tab).
        await syncDocumentTop(anchor.page(), walk.nvda);
      } else {
        await reAnchorToTarget(walk.nvda, anchor);
      }
      addMarker(stepRecord, "re-anchored");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      stepRecord.error = [stepRecord.error, `re-anchor failed: ${message}`]
        .filter(Boolean)
        .join("; ");
      addMarker(stepRecord, "re-anchor failed");
    }
    writeWalkTranscript(walk);
  } else if (options.syncFocus === true && anchor !== undefined) {
    await syncBrowseCursorToFocus(walk.nvda, anchor);
  } else if (options.syncTop === true && anchor !== undefined) {
    await syncDocumentTop(anchor.page(), walk.nvda);
  } else {
    await interruptSpeech(walk.nvda);
  }
}

const MOVE_TO_TOP = {
  keyCode: [WindowsKeyCodes.Home],
  modifiers: [WindowsModifiers.Control],
};

/** Reset the browser's sequential-focus anchor before the first focusable
 * element. The clipped sentinel is harness instrumentation: it is
 * not in the Tab order, but focusing it makes a following Tab begin after it —
 * at "Skip to content" — even after Guidepup's Firefox workaround has probed
 * the first Tab stop. It also gives NVDA a focus position before the skip link. */
export async function resetSequentialFocusToDocumentTop(
  page: Page,
): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
    let sentinel = document.querySelector<HTMLElement>(
      "[data-nvda-sequential-start]",
    );
    if (sentinel === null) {
      // A block element is important in NVDA's virtual buffer: its NBSP gets
      // its own line, so Ctrl+Home followed by Down cannot swallow the first
      // real element into the sentinel's line.
      sentinel = document.createElement("div");
      sentinel.dataset.nvdaSequentialStart = "";
      // A non-breaking space keeps the sentinel present in NVDA's virtual
      // buffer (a zero-width character can collapse away); the standard 1px
      // clipped pattern keeps it invisible on screen while remaining exposed
      // to Firefox's accessibility tree. That virtual position before the first
      // real element is what makes the browse-mode Ctrl+Home reset usable.
      sentinel.textContent = "\u00a0";
      sentinel.style.cssText =
        "position:absolute;top:0;left:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none";
      document.body.prepend(sentinel);
    }
    sentinel.tabIndex = -1;
    sentinel.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
}

/** Move NVDA's browse caret to the document top for walks whose first scripted
 * key is Down/quick navigation. Ctrl+Home is deliberately not the reset for
 * Tab walks: on this app it lands on the skip link, from which Tab moves past it. */
async function moveBrowseCaretToDocumentTop(nvda: Nvda): Promise<void> {
  await nvda.perform(MOVE_TO_TOP, { capture: true });
}

/** Reproduce the position after navigation to a page/view that does not move
 * DOM focus itself: sequential focus before the first real control and the
 * browse caret on the sentinel line before the document content. */
async function syncDocumentTop(page: Page, nvda: Nvda): Promise<void> {
  await resetSequentialFocusToDocumentTop(page);
  await moveBrowseCaretToDocumentTop(nvda);
  await interruptSpeech(nvda);
}

async function recordStartPosition(walk: WalkContext): Promise<void> {
  const nvda = walk.nvda;
  await nvda.clearSpokenPhraseLog();
  await nvda.perform(nvda.keyboardCommands.reportCurrentFocus, {
    capture: true,
  });
  await nvda.perform(nvda.keyboardCommands.readLine, { capture: true });
  const wait = await waitForStableSpeech(nvda, 2_000);
  const stepRecord: StepRecord = {
    walk: walk.title,
    step: 0,
    keys: "start position",
    expected: [],
    spoken: wait.spoken.filter((phrase) => phrase.trim().length > 0),
    ok: true,
  };
  if (wait.capped) addMarker(stepRecord, "speech still running at cap");
  walk.steps.push(stepRecord);
  writeWalkTranscript(walk);
  await interruptSpeech(nvda);
}

async function waitForAppReady(page: Page): Promise<void> {
  await page
    .locator("main")
    .first()
    .waitFor({ state: "visible", timeout: 30_000 });
  await expect(
    page.locator(".app-loading, .editor-loading, .read-loading, .lab-loading"),
  ).toHaveCount(0, { timeout: 30_000 });
}

async function finishStartPosition(
  page: Page,
  nvda: Nvda,
  options: StartWalkOptions,
): Promise<void> {
  // The first focus happens outside speech capture: harness instrumentation
  // must not enter the transcript. Both branches below perform a captured NVDA
  // command afterwards, whose stop-speech prefix gives Firefox/NVDA time to
  // process this focus event before the position is used.
  await resetSequentialFocusToDocumentTop(page);
  if (options.firstKey === "browse") {
    await moveBrowseCaretToDocumentTop(nvda);
  } else {
    // Ctrl+Home is deliberately absent here: without the sentinel it lands on
    // "Skip to content", from which the scripted Tab skips that link. The
    // sentinel is the focus position before the link; synchronising browse mode
    // to it puts NVDA's caret before the first element instead.
    await syncBrowseCursorToFocus(
      nvda,
      page.locator("[data-nvda-sequential-start]"),
    );
  }
  await waitForStableSpeech(nvda, 2_000);
  await interruptSpeech(nvda);
  await recordStartPosition(options.walk);
}

/** Open a normal NeoPhylo route and reproduce a fresh page load. Guidepup's
 * window/browser negotiation probes the first Tab stop; the sentinel reset in
 * finishStartPosition puts system focus before it again. Browse-first walks
 * instead need Ctrl+Home at the document top so Down starts reading the first
 * visible content. CONDUCTOR TUNING POINT: keep VM start-position adjustments
 * in this function, finishStartPosition and resetSequentialFocusToDocumentTop. */
export async function startWalk(
  page: Page,
  nvda: Nvda,
  path: string,
  options: StartWalkOptions,
): Promise<void> {
  if (options.viewport !== undefined) await page.setViewportSize(options.viewport);
  await page.goto(path);
  await waitForAppReady(page);
  await nvda.navigateToWebContent({ capture: false });
  // Do not reload here: reloading can race creation of NVDA's replacement
  // virtual buffer. The negotiated buffer is already ready at this point, and
  // the sentinel focus reset below is what undoes Guidepup's exploratory Tab.
  await finishStartPosition(page, nvda, options);
}

/** Open the Walk 11 local LMS wrapper. The deployed site has no same-origin
 * embedding page, so the wrapper is local DOM whose iframe points at the
 * absolute deployed `?embed` assignment URL, exactly as the script permits. */
export async function startIframeWalk(
  page: Page,
  nvda: Nvda,
  absoluteEmbedUrl: string,
  options: StartWalkOptions,
): Promise<void> {
  if (options.viewport !== undefined) await page.setViewportSize(options.viewport);
  const src = absoluteEmbedUrl
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;");
  await page.setContent(
    `<main><iframe title="Homework: NJ by hand" src="${src}" style="width: 900px; height: 700px; border: 0"></iframe></main>`,
  );
  await page
    .frameLocator("iframe")
    .locator("main")
    .first()
    .waitFor({ state: "visible", timeout: 30_000 });
  await expect(
    page
      .frameLocator("iframe")
      .locator(".app-loading, .editor-loading, .read-loading, .lab-loading"),
  ).toHaveCount(0, { timeout: 30_000 });
  await nvda.navigateToWebContent({ capture: false });
  await finishStartPosition(page, nvda, options);
}
