// Start-of-walk navigation and document-top positioning for the NVDA harness.

import { WindowsKeyCodes, WindowsModifiers } from "@guidepup/guidepup";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  collectForegroundOutcome,
  ensureBrowserForeground,
  formatForegroundProbe,
  recoverBrowserForeground,
} from "./focus";
import {
  interruptSpeech,
  syncBrowseCursorToFocus,
  waitForStableSpeech,
} from "./caret";
import { writeWalkTranscript } from "./transcript";
import type { StepRecord } from "./transcript";

import { ensureBrowseMode } from "./actions";
import type { Nvda } from "./actions";
import type { StartWalkOptions, WalkContext } from "./harness";

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function addMarker(stepRecord: StepRecord, marker: string): void {
  stepRecord.markers = [...(stepRecord.markers ?? [])];
  if (!stepRecord.markers.includes(marker)) stepRecord.markers.push(marker);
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
  // Ctrl+Home is a browse-caret command only when NVDA really is in browse
  // mode. Guidepup's exploratory first Tab can leave manual focus mode behind
  // on pages whose first tab stop is an edit control, so check the mode first.
  await ensureBrowseMode(nvda);
  await nvda.perform(MOVE_TO_TOP, { capture: true });
}

/** Reproduce the position after navigation to a page/view that does not move
 * DOM focus itself: sequential focus before the first real control and the
 * browse caret on the sentinel line before the document content. */
export async function syncDocumentTop(page: Page, nvda: Nvda): Promise<void> {
  await resetSequentialFocusToDocumentTop(page);
  await moveBrowseCaretToDocumentTop(nvda);
  await interruptSpeech(nvda);
}

async function recordStartPosition(
  walk: WalkContext,
  notes: readonly string[] = [],
  markers: readonly string[] = [],
): Promise<void> {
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
    ...(markers.length === 0 ? {} : { markers: [...markers] }),
    ...(notes.length === 0 ? {} : { notes: [...notes] }),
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
  startNotes: readonly string[] = [],
  startMarkers: readonly string[] = [],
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
  await recordStartPosition(options.walk, startNotes, startMarkers);
}

interface StartNavigationState {
  notes: string[];
  markers: string[];
}

function recordStartFailure(
  walk: WalkContext,
  error: string,
  notes: readonly string[],
  markers: readonly string[],
  focusNotRecovered: boolean,
): void {
  walk.steps.push({
    walk: walk.title,
    step: 0,
    keys: "start position",
    expected: [],
    spoken: [],
    ok: false,
    error,
    markers: [
      ...new Set([
        ...(focusNotRecovered ? ["focus left browser — not recovered"] : []),
        ...markers,
      ]),
    ],
    ...(notes.length === 0 ? {} : { notes: [...notes] }),
  });
  writeWalkTranscript(walk);
}

/** Establish OS focus on the browser before Guidepup's negotiation, and retry
 * that negotiation once after shell recovery when it fails. The retry is still
 * scoped to this test's fresh page; throwing here fails only this walk while
 * Playwright continues with later walks. */
async function navigateWithFocusRecovery(
  page: Page,
  nvda: Nvda,
  walk: WalkContext,
): Promise<StartNavigationState> {
  const notes: string[] = [];
  const markers: string[] = [];
  const fail = (message: string, focusNotRecovered: boolean): never => {
    recordStartFailure(walk, message, notes, markers, focusNotRecovered);
    throw new Error(`${walk.title} start: ${message}`);
  };

  try {
    await page.bringToFront();
  } catch (cause) {
    notes.push(`initial page.bringToFront failed: ${errorMessage(cause)}`);
  }

  let foreground = await ensureBrowserForeground(page, nvda, true);
  collectForegroundOutcome(foreground, notes, markers);
  if (!foreground.ok) {
    fail(
      `focus left browser — not recovered before navigateToWebContent: ${formatForegroundProbe(foreground.probe)}`,
      true,
    );
  }

  try {
    await nvda.navigateToWebContent({ capture: false });
  } catch (firstCause) {
    const first = errorMessage(firstCause);
    notes.push(`first navigateToWebContent failed: ${first}`);
    foreground = await recoverBrowserForeground(page, nvda, false);
    collectForegroundOutcome(foreground, notes, markers);
    if (!foreground.ok) {
      fail(
        `navigateToWebContent failed and focus did not recover: ${first}; ${formatForegroundProbe(foreground.probe)}`,
        true,
      );
    }
    try {
      await nvda.navigateToWebContent({ capture: false });
    } catch (secondCause) {
      fail(
        `navigateToWebContent failed twice after focus recovery: ${first}; retry: ${errorMessage(secondCause)}`,
        false,
      );
    }
  }

  foreground = await ensureBrowserForeground(page, nvda, true);
  collectForegroundOutcome(foreground, notes, markers);
  if (!foreground.ok) {
    fail(
      `focus left browser — not recovered after navigateToWebContent: ${formatForegroundProbe(foreground.probe)}`,
      true,
    );
  }
  return { notes, markers };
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
  options.walk.page = page;
  if (options.viewport !== undefined) await page.setViewportSize(options.viewport);
  await page.goto(path);
  await waitForAppReady(page);
  options.walk.homeUrl = page.url();
  const startState = await navigateWithFocusRecovery(page, nvda, options.walk);
  // Do not reload here: reloading can race creation of NVDA's replacement
  // virtual buffer. The negotiated buffer is already ready at this point, and
  // the sentinel focus reset below is what undoes Guidepup's exploratory Tab.
  await finishStartPosition(
    page,
    nvda,
    options,
    startState.notes,
    startState.markers,
  );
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
  options.walk.page = page;
  if (options.viewport !== undefined) await page.setViewportSize(options.viewport);
  const src = absoluteEmbedUrl
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;");
  await page.setContent(
    `<html><head><title>Homework: NJ by hand</title></head><body><main><iframe title="Homework: NJ by hand" src="${src}" style="width: 900px; height: 700px; border: 0"></iframe></main></body></html>`,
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
  const startState = await navigateWithFocusRecovery(page, nvda, options.walk);
  await finishStartPosition(
    page,
    nvda,
    options,
    startState.notes,
    startState.markers,
  );
}
