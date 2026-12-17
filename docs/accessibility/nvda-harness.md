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

Each walk rewrites:

- `web/sr-nvda/out/transcript.json` — machine-readable step records;
- `web/sr-nvda/out/transcript.md` — a per-walk table with
  `Step | Keys | Expected | NVDA said | OK?`;
- `web/sr-nvda/out/playwright-results.json` — Playwright's machine-readable
  run report.

`web/sr-nvda/out/` is git-ignored. Attach or paste the transcript when asking
for a fix round; do not commit it.

## Start-position tuning point

Guidepup's `nvda.navigateToWebContent()` does not always leave Firefox at the
same sequential-focus position as a fresh manual page load. The workaround is
intentionally isolated in `startWalk`/`moveToDocumentTop` in
`web/sr-nvda/harness.ts`: tune that one function in the VM if the first `Tab`
does not reach “Skip to content”.
