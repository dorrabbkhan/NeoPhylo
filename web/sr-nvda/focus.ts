// OS-foreground guard for the NVDA walk harness. NVDA sends real keyboard
// input, so every scripted step must first prove that input is still targeted
// at the Playwright browser window rather than the Windows shell or another
// application.

import type { Page } from "@playwright/test";

import type { Nvda } from "./actions";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface DomFocusProbe {
  hasFocus: boolean;
  visibilityState: string;
  activeSummary: string;
  error?: string;
}

export interface ForegroundProbe {
  dom: DomFocusProbe;
  pageTitle: string;
  windowTitle: string;
  windowTitleError?: string;
  lastSpeech: string;
  shellSpeech: boolean;
  browserWindow: boolean;
  ok: boolean;
  reasons: string[];
}

export interface ForegroundResult {
  ok: boolean;
  recovered: boolean;
  notes: string[];
  probe: ForegroundProbe;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

async function readDomFocusProbe(page: Page): Promise<DomFocusProbe> {
  try {
    return await page.evaluate(() => {
      const el = document.activeElement;
      if (el === null) {
        return {
          hasFocus: document.hasFocus(),
          visibilityState: document.visibilityState,
          activeSummary: "no active element",
        };
      }
      const ariaLabel = el.getAttribute("aria-label") ?? "";
      const text = (ariaLabel || el.textContent || "")
        .replaceAll(/\s+/g, " ")
        .trim()
        .slice(0, 100);
      const parts = [
        el.tagName,
        ...(el.id === "" ? [] : [`#${el.id}`]),
        `role=${el.getAttribute("role") ?? "(none)"}`,
        `tabindex=${el.getAttribute("tabindex") ?? "(none)"}`,
      ];
      if (text !== "") parts.push(`label/text="${text}"`);
      return {
        hasFocus: document.hasFocus(),
        visibilityState: document.visibilityState,
        activeSummary: parts.join(" "),
      };
    });
  } catch (cause) {
    return {
      hasFocus: false,
      visibilityState: "unavailable",
      activeSummary: "unavailable",
      error: errorMessage(cause),
    };
  }
}

const SHELL_UI_SPEECH =
  /search box, edit|search for apps, settings, and documents|search, window|pinned, list|recommended, list|recently added|user account for |start menu|taskbar|windows powershell|command prompt|file explorer|system tray|notification area|\bprogram manager\b|^search$|^start$|^desktop$/i;

function isShellUiSpeech(text: string): boolean {
  return SHELL_UI_SPEECH.test(text);
}

function cleanWindowString(text: string): string {
  return text
    .toLowerCase()
    .replace(/[|¦:;'"`\-‐–—·_()[\]{}\\^~]/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

function isBrowserWindowTitle(windowTitle: string, pageTitle: string): boolean {
  const cleanedWindowTitle = cleanWindowString(windowTitle);
  const cleanedPageTitle = cleanWindowString(pageTitle);
  if (
    cleanedPageTitle !== "" &&
    cleanedWindowTitle.includes(cleanedPageTitle)
  ) {
    return true;
  }
  return [
    "nightly",
    "firefox",
    "google chrome for testing",
    "google chrome",
    "chrome",
    "chromium",
  ].some((name) => cleanedWindowTitle.includes(name));
}

async function safeSpokenPhraseLog(nvda: Nvda): Promise<string[]> {
  try {
    return await nvda.spokenPhraseLog();
  } catch {
    return [];
  }
}

async function reportWindowTitle(
  nvda: Nvda,
): Promise<{ phrase: string; error?: string }> {
  const beforeCount = (await safeSpokenPhraseLog(nvda)).length;
  try {
    // Full capture keeps repeated foreground probes outside NVDA's 500 ms
    // multi-press window and records the complete title, not just its first
    // speech packet.
    await nvda.perform(nvda.keyboardCommands.reportTitle, {
      capture: true,
    });
    const log = await safeSpokenPhraseLog(nvda);
    const phrase = log
      .slice(beforeCount)
      .filter((entry) => entry.trim().length > 0)
      .join("\n");
    await nvda.clearSpokenPhraseLog();
    return { phrase };
  } catch (cause) {
    try {
      await nvda.clearSpokenPhraseLog();
    } catch {
      // The probe is already failing; preserve the original error.
    }
    return { phrase: "", error: errorMessage(cause) };
  }
}

export async function probeForeground(
  page: Page,
  nvda: Nvda,
): Promise<ForegroundProbe> {
  const priorLog = await safeSpokenPhraseLog(nvda);
  const lastSpeech =
    [...priorLog].reverse().find((entry) => entry.trim().length > 0) ?? "";
  const dom = await readDomFocusProbe(page);
  const titleProbe = await reportWindowTitle(nvda);
  let pageTitle: string;
  try {
    pageTitle = await page.title();
  } catch {
    pageTitle = "";
  }
  const shellSpeech =
    isShellUiSpeech(lastSpeech) || isShellUiSpeech(titleProbe.phrase);
  const browserWindow =
    !shellSpeech && isBrowserWindowTitle(titleProbe.phrase, pageTitle);
  const reasons: string[] = [];
  if (!dom.hasFocus) reasons.push("document.hasFocus=false");
  if (dom.visibilityState !== "visible") {
    reasons.push(`visibilityState=${dom.visibilityState}`);
  }
  if (dom.error !== undefined) reasons.push(`DOM probe failed: ${dom.error}`);
  if (isShellUiSpeech(lastSpeech)) {
    reasons.push(`last NVDA speech looks like OS shell UI: "${lastSpeech}"`);
  }
  if (isShellUiSpeech(titleProbe.phrase)) {
    reasons.push(`NVDA title report looks like OS shell UI: "${titleProbe.phrase}"`);
  }
  if (titleProbe.error !== undefined) {
    reasons.push(`NVDA title report failed: ${titleProbe.error}`);
  } else if (!browserWindow) {
    reasons.push(
      `NVDA title report is not the browser: "${titleProbe.phrase || "(empty)"}"`,
    );
  }
  const ok =
    dom.hasFocus &&
    dom.visibilityState === "visible" &&
    browserWindow &&
    !shellSpeech &&
    titleProbe.error === undefined;
  return {
    dom,
    pageTitle,
    windowTitle: titleProbe.phrase,
    ...(titleProbe.error === undefined
      ? {}
      : { windowTitleError: titleProbe.error }),
    lastSpeech,
    shellSpeech,
    browserWindow,
    ok,
    reasons,
  };
}

export function formatForegroundProbe(probe: ForegroundProbe): string {
  const reasonText =
    probe.reasons.length === 0 ? "no mismatch" : probe.reasons.join("; ");
  const lastSpeech = probe.lastSpeech
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  return `document.hasFocus=${String(probe.dom.hasFocus)}; active=${probe.dom.activeSummary}; NVDA title="${probe.windowTitle || "(empty)"}"; page title="${probe.pageTitle}"; last speech="${lastSpeech || "(empty)"}"; ${reasonText}`;
}

export async function recoverBrowserForeground(
  page: Page,
  nvda: Nvda,
  useGuidepupNavigation: boolean,
  initialProbe?: ForegroundProbe,
): Promise<ForegroundResult> {
  const notes: string[] = [];
  let probe = initialProbe ?? (await probeForeground(page, nvda));
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    notes.push(
      `focus recovery attempt ${attempt}: ${formatForegroundProbe(probe)}`,
    );
    try {
      // capture:false is deliberate: no capture-time stopSpeech Control can be
      // interleaved with this Escape while the shell UI is being dismissed.
      await nvda.press("Escape", { capture: false });
    } catch (cause) {
      notes.push(`Escape during focus recovery failed: ${errorMessage(cause)}`);
    }
    await delay(150);
    try {
      await page.bringToFront();
    } catch (cause) {
      notes.push(`page.bringToFront failed: ${errorMessage(cause)}`);
    }
    await delay(150);
    probe = await probeForeground(page, nvda);
    if (probe.ok) {
      notes.push(
        `focus recovered after page.bringToFront: ${formatForegroundProbe(probe)}`,
      );
      return { ok: true, recovered: true, notes, probe };
    }
    if (useGuidepupNavigation) {
      try {
        await nvda.navigateToWebContent({ capture: false });
      } catch (cause) {
        notes.push(
          `Guidepup window focus during recovery failed: ${errorMessage(cause)}`,
        );
      }
      probe = await probeForeground(page, nvda);
      if (probe.ok) {
        notes.push(
          `focus recovered after Guidepup window focus: ${formatForegroundProbe(probe)}`,
        );
        return { ok: true, recovered: true, notes, probe };
      }
    }
  }
  return { ok: false, recovered: false, notes, probe };
}

export async function ensureBrowserForeground(
  page: Page,
  nvda: Nvda,
  useGuidepupNavigation = true,
): Promise<ForegroundResult> {
  const initial = await probeForeground(page, nvda);
  if (initial.ok) {
    return { ok: true, recovered: false, notes: [], probe: initial };
  }
  return recoverBrowserForeground(
    page,
    nvda,
    useGuidepupNavigation,
    initial,
  );
}

export function collectForegroundOutcome(
  outcome: ForegroundResult,
  notes: string[],
  markers: string[],
): void {
  notes.push(...outcome.notes);
  if (outcome.recovered && !markers.includes("focus left browser — recovered")) {
    markers.push("focus left browser — recovered");
  }
}
