// Guidepup/NVDA harness for docs/accessibility/sr-script.md. This is a
// Windows-VM diagnostic harness, not part of CI: every key that belongs to
// the written walk is sent through NVDA and the speech log is recorded.

import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import {
  collectForegroundOutcome,
  ensureBrowserForeground,
  formatForegroundProbe,
  probeForeground,
} from "./focus";
import {
  describeAnchor,
  interruptSpeech,
  isHarnessModeSpeech,
  reAnchorToTarget,
  syncBrowseCursorToFocus,
  waitForLateSpeech,
  waitForStableSpeech,
} from "./caret";
import { recoverIfLeftApp } from "./navigation";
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

import { syncDocumentTop } from "./start";
export {
  resetSequentialFocusToDocumentTop,
  startIframeWalk,
  startWalk,
} from "./start";

export type Expectation = string | RegExp;

export interface WalkContext {
  title: string;
  nvda: Nvda;
  note?: string;
  steps: StepRecord[];
  /** Runtime-only page used by the foreground guard; transcript.ts deliberately
   * serialises only title/note/steps. */
  page?: Page;
  /** Runtime-only normal-walk URL used by the external-navigation guard. */
  homeUrl?: string;
}

export interface StepOptions {
  /** Where the step should leave focus/caret when it behaved as scripted. */
  anchor?: Locator;
  /** Sync NVDA's browse caret back to system focus after the captured speech.
   * Use when the step's target really owns focus (skip-link targets, managed
   * dialogs/menus and focus-managed view headings). */
  syncFocus?: boolean;
  /** Move focus outside the target once before syncing back to it. NVDA ignores
   * a focus event on a container when its browse caret is already inside that
   * container, so large focused columns need this extra transition. */
  syncFocusFromOutside?: boolean;
  /** Reset focus and the browse caret to the document top after captured
   * speech. Use for navigations that do not manage focus; focusing their
   * heading instead would wrongly move sequential focus past the header links. */
  syncTop?: boolean;
  /** Optional diagnostic probe whose result is written as a transcript note.
   * It runs after the scripted action and must not change browser or NVDA state. */
  additionalNotes?: () => Promise<string | readonly string[] | undefined>;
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

function addMarker(stepRecord: StepRecord, marker: string): void {
  stepRecord.markers = [...(stepRecord.markers ?? [])];
  if (!stepRecord.markers.includes(marker)) stepRecord.markers.push(marker);
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function addNote(stepRecord: StepRecord, note: string): void {
  stepRecord.notes = [...(stepRecord.notes ?? [])];
  if (!stepRecord.notes.includes(note)) stepRecord.notes.push(note);
}

/** Record one scripted step. Every expected phrase is checked softly so one
 * run reports all speech mismatches rather than stopping at the first. Before
 * the scripted action the harness proves that the browser window still owns OS
 * focus; a shell-modal failure is recorded and ends only this walk, leaving
 * later fresh-page walks free to recover independently. */
export async function step(
  walk: WalkContext,
  stepNo: number,
  keysLabel: string,
  action: WalkAction,
  expected: readonly Expectation[],
  options: StepOptions = {},
): Promise<void> {
  const anchor = options.anchor ?? action.anchor;
  const guardPage = walk.page ?? anchor?.page();
  if (guardPage === undefined) {
    throw new Error(
      `${walk.title} step ${stepNo} (${keysLabel}): foreground guard has no page`,
    );
  }
  const foreground = await ensureBrowserForeground(guardPage, walk.nvda);
  const foregroundMarkers: string[] = [];
  const foregroundNotes: string[] = [];
  collectForegroundOutcome(foreground, foregroundNotes, foregroundMarkers);
  if (!foreground.ok) {
    const failure = `focus left browser — not recovered: ${formatForegroundProbe(foreground.probe)}`;
    const stepRecord: StepRecord = {
      walk: walk.title,
      step: stepNo,
      keys: keysLabel,
      expected: expected.map(expectedLabel),
      spoken: [],
      ok: false,
      error: failure,
      markers: ["focus left browser — not recovered"],
      ...(foregroundNotes.length === 0 ? {} : { notes: foregroundNotes }),
    };
    walk.steps.push(stepRecord);
    writeWalkTranscript(walk);
    throw new Error(`${walk.title} step ${stepNo} (${keysLabel}): ${failure}`);
  }

  await walk.nvda.clearSpokenPhraseLog();
  let error: string | undefined;
  try {
    await action();
  } catch (cause) {
    error = errorMessage(cause);
  }

  let leftApp = await recoverIfLeftApp(guardPage, walk.homeUrl);
  const diagnosticNotes: string[] = [];
  if (options.additionalNotes !== undefined) {
    try {
      const collected = await options.additionalNotes();
      if (typeof collected === "string") diagnosticNotes.push(collected);
      else if (collected !== undefined) diagnosticNotes.push(...collected);
    } catch (cause) {
      diagnosticNotes.push(`diagnostic note probe failed: ${errorMessage(cause)}`);
    }
  }

  let wait = await waitForStableSpeech(walk.nvda);
  let speechArrivedOnRecheck = false;
  if (
    action.expectSpeech === true &&
    wait.spoken.every(
      (phrase) => phrase.trim().length === 0 || isHarnessModeSpeech(phrase),
    )
  ) {
    const rechecked = await waitForLateSpeech(walk.nvda);
    speechArrivedOnRecheck = rechecked.spoken.some(
      (phrase) => phrase.trim().length > 0 && !isHarnessModeSpeech(phrase),
    );
    wait = rechecked;
  }
  // A same-tab external navigation can commit while speech capture is still
  // settling; check again after the capture window, not only immediately after
  // the key action.
  if (leftApp === undefined) {
    leftApp = await recoverIfLeftApp(guardPage, walk.homeUrl);
  }
  const spoken = wait.spoken.filter(
    (phrase) => phrase.trim().length > 0 && !isHarnessModeSpeech(phrase),
  );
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
    ...(foregroundMarkers.length === 0 ? {} : { markers: foregroundMarkers }),
    ...(foregroundNotes.length === 0 ? {} : { notes: foregroundNotes }),
  };
  if (wait.capped) addMarker(stepRecord, "speech still running at cap");
  if (speechArrivedOnRecheck) {
    addMarker(stepRecord, "speech arrived on re-capture");
  } else if (action.expectSpeech === true && spoken.length === 0) {
    addMarker(stepRecord, "no speech after re-capture");
  }
  if (leftApp !== undefined) {
    addMarker(stepRecord, `left the app — ${leftApp.leftUrl}`);
    addNote(
      stepRecord,
      leftApp.returned
        ? "returned to the walk URL before continuing"
        : `return to the walk URL failed${leftApp.error === undefined ? "" : `: ${leftApp.error}`}`,
    );
  }
  for (const note of diagnosticNotes) addNote(stepRecord, note);
  walk.steps.push(stepRecord);
  writeWalkTranscript(walk);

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
      const message = errorMessage(cause);
      let focusState: string;
      try {
        focusState = formatForegroundProbe(
          await probeForeground(anchor.page(), walk.nvda),
        );
      } catch (probeCause) {
        focusState = `focus probe failed: ${errorMessage(probeCause)}`;
      }
      stepRecord.error = [
        stepRecord.error,
        `re-anchor failed: ${message}; focus state at re-anchor failure: ${focusState}`,
      ]
        .filter(Boolean)
        .join("; ");
      addMarker(stepRecord, "re-anchor failed");
    }
    writeWalkTranscript(walk);
  } else if (options.syncFocus === true && anchor !== undefined) {
    const anchorDescription = await describeAnchor(anchor);
    try {
      await syncBrowseCursorToFocus(walk.nvda, anchor, {
        viaOutside: options.syncFocusFromOutside === true,
      });
      addNote(
        stepRecord,
        `caret sync ran after capture${options.syncFocusFromOutside === true ? " (outside target first)" : ""}: ${anchorDescription}`,
      );
    } catch (cause) {
      const message = errorMessage(cause);
      stepRecord.error = [stepRecord.error, `caret sync failed: ${message}`]
        .filter(Boolean)
        .join("; ");
      addMarker(stepRecord, "caret sync failed");
      writeWalkTranscript(walk);
      throw new Error(
        `${walk.title} step ${stepNo} (${keysLabel}): caret sync failed: ${message}`,
        { cause },
      );
    }
    writeWalkTranscript(walk);
  } else if (options.syncTop === true && anchor !== undefined) {
    await syncDocumentTop(anchor.page(), walk.nvda);
  } else {
    await interruptSpeech(walk.nvda);
  }
}
