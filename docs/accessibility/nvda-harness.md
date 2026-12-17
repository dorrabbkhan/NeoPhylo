# NVDA walk harness

`web/sr-nvda/` is a diagnostic harness that drives the real NVDA screen
reader through the sixteen walks in [`sr-script.md`](sr-script.md) with
[Guidepup](https://guidepup.dev/). It complements — and does **not** replace —
the owner's listening pass. NVDA speech is contextual and timing-dependent;
the transcript is evidence and a fast regression detector, while the owner
still listens to the passages that matter before signing off the
accessibility audit.

The harness is deliberately outside CI. CI continues to pin the walks on the
browser accessibility tree in `web/e2e/sr-walks.spec.ts`; this harness needs a
Windows desktop, a headed browser and a speaking NVDA instance.

## One-time setup in the Windows 11 VM

Run these in the VM, in the checkout of this repository:

```powershell
# Use a current Node.js release; @guidepup/guidepup requires Node 24 or newer.
node --version

# Install and configure Guidepup's NVDA support.
npx @guidepup/setup setup
npx @guidepup/setup install nvda

# Install the repository's dev dependencies, then Firefox, the default
# harness browser. Install browsers in the VM only; do not install Playwright
# browsers in the Linux development sandbox.
cd web
npm ci
npx playwright install firefox
```

The optional Chromium project can be selected explicitly as described below;
install its browser only when it is needed:

```powershell
npx playwright install chromium
```

## Why it must run in the logged-in desktop session

NVDA is a user-session screen reader: it has to attach to the visible desktop,
focus the browser window and send keystrokes to that foreground window. It
cannot speak usefully from an SSH session, a Windows service, or another
session without an interactive desktop. Do not start the harness over SSH and
expect speech output.

A Windows scheduled task can work if it is configured to **run only when the
user is logged on** and starts in that user's interactive desktop session.
Running the command directly in the logged-in VM console session is the least
surprising option.

## Running the walks

From `web/` in the VM:

```powershell
npx playwright test -c playwright.nvda.config.ts
```

By default the harness opens the deployed production site,
`https://main--neophylo.netlify.app`, in headed Firefox at 1920×1080, one walk
at a time. To target another deploy preview or build:

```powershell
$env:SR_BASE_URL = "https://deploy-preview-123--neophylo.netlify.app"
npx playwright test -c playwright.nvda.config.ts
```

Firefox is the default and recommended project because that is the browser in
which the conductor prototyped Guidepup/NVDA. Chromium is optional and is not
included in a plain run; select it explicitly when needed:

```powershell
npx playwright test -c playwright.nvda.config.ts --project chromium
```

Walk 11 uses a local wrapper page whose iframe points at the absolute
`${SR_BASE_URL}` assignment URL, because the deployed site has no same-origin
LMS wrapper page. Walk 16 requests Playwright touch emulation; Guidepup still
sends the walk's keyboard commands through NVDA rather than synthesizing touch
input, and the transcript records that limitation.

## Transcript

A run-level `globalSetup` clears only the generated transcript state once. Each
walk then writes its own fragment under
`web/sr-nvda/out/transcript-walks/`, and every step rebuilds the cumulative
files from all fragments:

- `web/sr-nvda/out/transcript.json` — machine-readable step records;
- `web/sr-nvda/out/transcript.md` — a per-walk table with
  `Step | Keys | Expected | NVDA said | OK?`;
- `web/sr-nvda/out/playwright-results.json` — Playwright's machine-readable
  run report.

This fragment store is deliberate: Playwright can replace a worker after a
failing test, but a worker restart cannot erase earlier walks or the speech
already captured for the current walk. Step 0 in every walk is the recorded
start position — what NVDA reports for the current focus and line before the
first scripted key.

The `OK?` column also carries harness markers. `re-anchored` means the step
mismatched and the harness used Playwright to move focus back to the element
the step should have reached, then synchronised NVDA to that focus before the
next step. `speech still running at cap` means the speech log was still
changing when the step's six-second cap expired. `re-anchor failed` means the
intended recovery target itself could not be focused (for example because the
menu or dialog that should contain it never opened); it is a harness-recovery
failure, not a passing result.

`web/sr-nvda/out/` is git-ignored. Attach or paste the transcript when asking
for a fix round; do not commit it. VM output logs likewise stay local evidence.

## Start position, speech settling and re-anchoring

Guidepup's `nvda.navigateToWebContent()` negotiates Firefox focus with a few
exploratory commands and does not reliably reproduce a fresh manual page load.
The harness therefore keeps its workaround isolated in `startWalk`,
`resetSequentialFocusToDocumentTop` and `syncBrowseCursorToFocus` in
`web/sr-nvda/harness.ts`:

- NVDA starts with `virtualBuffers.autoSayAllOnPageLoad` off for these tests,
  and the harness interrupts remaining speech before recording the start
  position. Automatic page-load reading otherwise moves the browse caret
  before the first scripted key.
- Walks whose first key is `Tab` focus an invisible sentinel inserted before
  the first real element, then blur/refocus it inside a Guidepup capture.
  NVDA updates its browse caret from that fresh focus event. The harness does
  not reload after Guidepup's negotiation: a reload can race creation of the
  replacement virtual buffer, whereas the negotiated buffer is already ready.
  `Ctrl+Home` is deliberately not the Tab-walk reset either: without the
  pre-focus position it lands on “Skip to content”, so the following `Tab`
  skips the skip link.
- Walks whose first key is `Down`/quick navigation use the same sentinel and
  then `Ctrl+Home`. The sentinel contains a clipped non-breaking space so it
  can exist in NVDA's virtual buffer; this gives the caret a position before
  the first real element, from which `Down` reads that element.
- The sentinel is harness instrumentation only. It is `tabindex="-1"`, uses
  the standard one-pixel clipped visually-hidden pattern and is pointer-inert,
  so it is not a sequential Tab stop and has no visual effect.

Every scripted step clears NVDA's spoken-phrase log before acting, waits for
the log to be stable for 600 ms (capped at 6 s), and records the speech. After
capture the harness sends NVDA's stop-speech command and clears harness-only
speech so the next step cannot inherit it. Steps that activate the skip link,
open a focus-managed overlay, or navigate to a focus-managed heading also
synchronise the browse caret back to the focus target, because NVDA's
automatic readout can otherwise leave the caret at the end of the passage it
was reading. The sync is a real blur/refocus of the target, not just a
review-cursor or mode command: NVDA's browse-mode focus handler is what
updates the virtual caret. Navigations that do not manage focus instead reset
to the document top; forcing their heading to take DOM focus would move the
next `Tab` past the page's header links.

Re-anchoring is recovery, not pass/fail masking: it runs only after a
mismatched step, never after a matching one, and the mismatch stays in the
transcript. If VM behaviour still differs from this model, tune only the three
functions named above rather than weakening the walk expectations.
