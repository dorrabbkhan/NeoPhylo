// Accessibility, keyboard and offline end-to-end tests (plan Task 25,
// spec §6.5 "Accessibility" and §2.1 "works offline after first load").
//
// - Every built-in lesson is axe-scanned at step 0 and at the final
//   step; no serious or critical violations are allowed.
// - nj-basics is completed using only the keyboard (Tab, arrows, Enter,
//   Space): the Distance/Q switch, the matrix grid's roving-tabindex
//   cells and the stepper buttons are all reachable and operable.
// - The production build (vite preview on :4174 — the second webServer
//   in playwright.config.ts) registers the PWA service worker; after
//   one load the lesson still works with the network cut.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { test, expect } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

import { assignmentLink } from "./assess";
import {
  minQCell,
  readStep,
  stepToEnd,
  waitForApp,
  waitForServiceWorkerReady,
} from "./helpers";

const LESSONS = ["nj-basics", "upgma-fails", "saturation"] as const;
const PREVIEW_URL = "http://localhost:4174";

/* ---- axe scans ---- */

async function expectNoSeriousViolations(
  page: Page,
  where: string,
): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const bad = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    bad.map(
      (v) =>
        `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    ),
    `${where} must have no serious/critical axe violations`,
  ).toEqual([]);
}

/** The saturation lesson starts with the build blocked; the "Use longer
 * sequences" fix is applied until a tree (and its stepper) exists. */
async function unblockSaturation(page: Page): Promise<void> {
  const stepper = page.getByRole("group", { name: "Trace stepper" });
  const longer = page.getByRole("button", { name: /Use longer sequences/ });
  for (let i = 0; i < 4; i++) {
    if ((await stepper.count()) > 0) return;
    if (!(await longer.isVisible())) return;
    await longer.click();
  }
  await expect(stepper).toBeVisible();
}

for (const id of LESSONS) {
  test(`axe: ${id} has no serious violations at step 0 or the final step`, async ({
    page,
  }) => {
    await page.goto(`/?lesson=${id}`);
    await waitForApp(page);
    await expectNoSeriousViolations(page, `${id} at step 0`);
    if (id === "saturation") await unblockSaturation(page);
    await stepToEnd(page);
    await expectNoSeriousViolations(page, `${id} at the final step`);
  });
}

// v1.4c Task 11: the worksheet routes join the axe matrix — the paper
// sheet and the in-app companion, the gated key both before and after
// the instructor confirm, and the gate dialog itself (a labelled,
// focus-trapped modal).
test("axe: the worksheet and key pages have no serious violations", async ({
  page,
}) => {
  await page.goto("/?worksheet=nj-by-hand&kind=paper");
  await expect(
    page.getByRole("heading", { name: "1. The distance matrix" }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "nj-by-hand paper sheet");

  await page.goto("/?worksheet=nj-by-hand&kind=app");
  await expect(page.locator(".ws-items")).toBeVisible();
  await expectNoSeriousViolations(page, "nj-by-hand companion sheet");

  await page.goto("/?key=nj-by-hand&kind=paper");
  const gate = page.getByRole("dialog", {
    name: "Answer keys are for instructors",
  });
  await expect(gate).toBeVisible();
  await expectNoSeriousViolations(page, "instructor gate");
  await gate
    .getByRole("button", { name: "I'm an instructor" })
    .click();
  await expect(
    page.getByRole("heading", { name: "1. The distance matrix" }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "nj-by-hand paper key");
});

/* ---- keyboard-only lesson completion ---- */

interface Focused {
  tag: string;
  role: string | null;
  label: string | null;
  text: string;
}

/** tagName, ARIA role, aria-label and text of the focused element. */
async function focused(page: Page): Promise<Focused> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (el === null) return { tag: "", role: null, label: null, text: "" };
    return {
      tag: el.tagName,
      role: el.getAttribute("role"),
      label: el.getAttribute("aria-label"),
      text: (el.textContent ?? "").trim(),
    };
  });
}

/** Tab until the focused element matches `pred`, forward then backward
 * (Shift+Tab): the target may sit earlier in the ring than the current
 * focus. */
async function tabUntil(
  page: Page,
  pred: (f: Focused) => boolean,
  maxTabs = 40,
): Promise<void> {
  for (let i = 0; i <= maxTabs; i++) {
    if (pred(await focused(page))) return;
    await page.keyboard.press("Tab");
  }
  for (let i = 0; i <= maxTabs; i++) {
    if (pred(await focused(page))) return;
    await page.keyboard.press("Shift+Tab");
  }
  const f = await focused(page);
  throw new Error(
    `no matching focusable within ${maxTabs} tabs each way; stuck at ` +
      `${f.tag} role=${f.role} label=${f.label} text="${f.text}"`,
  );
}

/** data-i/data-j of the focused matrix cell. */
async function focusedCell(page: Page): Promise<{ i: number; j: number }> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return { i: Number(el?.dataset.i), j: Number(el?.dataset.j) };
  });
}

/** Arrow-key the matrix grid's roving focus to cell (ti, tj). */
async function arrowToCell(page: Page, ti: number, tj: number): Promise<void> {
  for (let g = 0; g < 200; g++) {
    const { i, j } = await focusedCell(page);
    if (i === ti && j === tj) return;
    if (i < ti) await page.keyboard.press("ArrowDown");
    else if (i > ti) await page.keyboard.press("ArrowUp");
    else if (j < tj) await page.keyboard.press("ArrowRight");
    else await page.keyboard.press("ArrowLeft");
  }
  throw new Error(`could not reach cell (${ti}, ${tj})`);
}

/** Answer a gating predict_pair prompt with the keyboard only: compute
 * the minimum-Q cell from the distance matrix (the Distance/Q switch is
 * disabled while a prompt gates — checkpoint 12), Tab into the grid,
 * arrow to it and press Enter. */
async function answerPromptWithKeyboard(page: Page): Promise<void> {
  const cells = page.locator('[role="gridcell"]');
  const idx = await minQCell(page);
  if (idx < 0) throw new Error("no off-diagonal matrix cell found");
  const ti = Number(await cells.nth(idx).getAttribute("data-i"));
  const tj = Number(await cells.nth(idx).getAttribute("data-j"));
  await tabUntil(page, (f) => f.role === "gridcell");
  await arrowToCell(page, ti, tj);
  await page.keyboard.press("Enter");
}

/** Tab to the "Next step" button and activate it with Enter. */
async function keyboardNext(page: Page): Promise<void> {
  await tabUntil(page, (f) => f.label === "Next step", 40);
  await page.keyboard.press("Enter");
}

test("nj-basics can be completed with the keyboard only", async ({ page }) => {
  await page.goto("/?lesson=nj-basics");
  await waitForApp(page);

  for (;;) {
    const { k, max } = await readStep(page);
    if (k === max) break;
    const next = page.getByRole("button", { name: "Next step" });
    if (await next.isDisabled()) {
      // A predict_pair prompt gates this position — answer it correctly.
      await answerPromptWithKeyboard(page);
      expect(
        await page.locator(".prompt-verdict.correct").count(),
      ).toBeGreaterThan(0);
    } else {
      await keyboardNext(page);
    }
  }
  expect(await readStep(page)).toEqual({ k: 4, max: 4 });
  await expect(page.locator(".stepper-rf")).toHaveText("matches the true tree in every clade");
});

/* ---- offline (PWA service worker + precache) ---- */

test("a loaded lesson still works offline", async ({
  page,
  context,
  browserName,
}) => {
  // Playwright's setOffline emulation rejects SW-served navigations in
  // Firefox (NS_ERROR_OFFLINE) and WebKit (internal error) — a driver
  // limitation, not app behavior. The precache contract is the same on
  // every engine, so Chromium validates it.
  test.skip(browserName !== "chromium");
  await page.goto(`${PREVIEW_URL}/?lesson=nj-basics`);
  await waitForApp(page);

  // The service worker's install only finishes once the precache (app
  // shell, wasm, exercises/*.json) is populated; wait until an
  // ACTIVATED worker exists before cutting the network. The page
  // itself is not controlled on this first load (sw.js has no
  // clients.claim()), but the next navigation — the offline reload
  // below — is intercepted by the active registration, so one online
  // load is enough. This must not be waitForFunction(async () => …):
  // a Promise is truthy, so an async predicate resolves on the first
  // poll and the offline cut races activation (the CI
  // ERR_INTERNET_DISCONNECTED flake).
  await waitForServiceWorkerReady(page);

  await context.setOffline(true);
  // Playwright's offline emulation can still lose the race against
  // Chromium wiring the SW's fetch interception for navigations — and
  // when it does, the reload hangs the full navigation timeout (~28 s)
  // before ERR_INTERNET_DISCONNECTED, so one attempt eats the whole retry
  // budget. A short per-reload timeout makes a raced attempt fail fast so
  // toPass can retry until the SW serves the navigation. The assertion is
  // unchanged: the app must still load and step fully offline.
  await expect(async () => {
    await page.reload({ timeout: 8_000 });
    await waitForApp(page);
  }).toPass({ timeout: 45_000, intervals: [500, 1_000, 2_000] });
  await expect(page.locator("h1")).toHaveText("How Neighbor-Joining works");
  await stepToEnd(page);
  await expect(page.locator(".stepper-rf")).toHaveText("matches the true tree in every clade");
});

/* ---- Task 12: MegaHelp + a MEGA lab page axe scans (v1.4b) ---- */

test("axe: the MEGA guide and a MEGA lab page have no serious violations", async ({
  page,
  context,
}) => {
  // The fixture MEGA lab joins the registry only under the e2e flag.
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem("neophylo-e2e", "1");
    } catch {
      // storage can be blocked; the app tolerates it
    }
  });
  await page.goto("/?lesson=nj-basics");
  await waitForApp(page);
  await page.getByRole("button", { name: "Guides" }).click();
  await page
    .getByRole("menuitem", { name: "Coming from MEGA?" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Coming from MEGA?" }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "Coming from MEGA?");

  await page.goto("/?lab=mega-test-lab");
  await expect(
    page.getByRole("heading", { name: "Test MEGA lab: distances → NJ" }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "the MEGA lab page");

  // Task 13: the shipped MEGA handouts themselves — real lab pages, no
  // fixture route needed.
  await page.goto("/?lab=mega-jc69-vs-k2p");
  await expect(
    page.getByRole("heading", { name: "MEGA: JC69 vs K2P on primate mtDNA" }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "the shipped MEGA lab page");

  await page.goto("/?lab=mega-nj-vs-upgma");
  await expect(
    page.getByRole("heading", { name: "MEGA: NJ vs UPGMA on vertebrate globins" }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "the shipped NJ-vs-UPGMA lab page");

  await page.goto("/?lab=mega-bootstrap-100");
  await expect(
    page.getByRole("heading", {
      name: "MEGA: 100 bootstrap replicates on 16S rRNA",
    }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "the shipped bootstrap lab page");

  await page.goto("/?lab=mega-interpreting-support");
  await expect(
    page.getByRole("heading", {
      name: "MEGA: Interpreting bootstrap support on 16S rRNA",
    }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "the shipped interpreting-support lab page");
});

/* ---- Task 11: dataset sheet + gap control axe scans (v1.4b) ---- */

// v1.4c Task 12 (spec §7.1): the library joins the axe matrix — the
// unfiltered page and the ?labs filtered view, in both themes (the
// device-local pref the app's own toggle writes).
for (const theme of ["light", "dark"] as const) {
  test(`axe: the library and ?labs have no serious violations (${theme})`, async ({
    page,
    context,
  }) => {
    await context.addInitScript((t) => {
      try {
        window.localStorage.setItem("neophylo.theme", t);
      } catch {
        // storage can be blocked; the app tolerates it
      }
    }, theme);
    await page.goto("/?library");
    await expect(page.locator(".lib-card").first()).toBeVisible();
    await expectNoSeriousViolations(page, `the library (${theme})`);
    // The lab settings fold (owner request 2026-11-17): the summary is
    // keyboard-operable — Enter reveals the table — and the opened
    // state is scanned too.
    await page
      .locator(".lib-settings-details > summary")
      .first()
      .press("Enter");
    await expect(
      page.locator(".lib-settings-details table.lab-settings").first(),
    ).toBeVisible();
    await expectNoSeriousViolations(
      page,
      `the library with a settings table open (${theme})`,
    );
    await page.goto("/?labs");
    await expect(
      page.getByRole("heading", { name: "Labs", exact: true }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, `?labs (${theme})`);
  });
}

// v1.4c Task 13 (spec §7.5): the instructor guide joins the axe
// matrix in both themes, and its print emulation keeps the
// handouts' contract — light paper, the nav and controls hidden,
// the print masthead shown and links still readable on paper.
for (const theme of ["light", "dark"] as const) {
  test(`axe: the instructor guide has no serious violations (${theme})`, async ({
    page,
    context,
  }) => {
    await context.addInitScript((t) => {
      try {
        window.localStorage.setItem("neophylo.theme", t);
      } catch {
        // storage can be blocked; the app tolerates it
      }
    }, theme);
    await page.goto("/?guide");
    await expect(
      page.getByRole("heading", { name: "Instructor guide", level: 1 }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, `the instructor guide (${theme})`);
  });
}

test("the guide's print emulation hides the controls and keeps its links readable", async ({
  page,
}) => {
  await page.goto("/?guide");
  await expect(
    page.getByRole("heading", { name: "Instructor guide", level: 1 }),
  ).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".lab-nav")).toBeHidden();
  await expect(page.locator(".lab-controls")).toBeHidden();
  await expect(page.locator(".lab-print-head")).toBeVisible();
  // Links still readable on paper: a plan link and an inline prose
  // link keep a dark computed color under the light-token remap
  // (WCAG luminance < 0.5 — the same threshold style labs.spec.ts
  // uses for the handout text).
  const luminance = (cssColor: string): number => {
    const m = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m === null) throw new Error(`not an rgb() color: ${cssColor}`);
    const channel = (v: number) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return (
      0.2126 * channel(Number(m[1])) +
      0.7152 * channel(Number(m[2])) +
      0.0722 * channel(Number(m[3]))
    );
  };
  for (const sel of [".guide-md ol a", ".guide-md ul a", ".guide-md p a"]) {
    const link = page.locator(sel).first();
    await expect(link).toBeVisible();
    const color = await link.evaluate(
      (el) => getComputedStyle(el).color,
    );
    expect(
      luminance(color),
      `${sel} stays readable in print (color ${color})`,
    ).toBeLessThan(0.5);
  }
});

test("axe: the dataset sheet and the gap control have no serious violations", async ({
  page,
}) => {
  await page.goto("/");
  await waitForApp(page);
  await page.getByRole("radio", { name: "Sandbox" }).click();
  // The gap control is on screen with Partial selected.
  await page.getByRole("radio", { name: "Partial deletion" }).click();
  await page.getByRole("button", { name: /Open dataset/ }).click();
  await expect(
    page.getByRole("dialog", { name: "Open dataset" }).locator(".dataset-row"),
  ).toHaveCount(5);
  await expectNoSeriousViolations(page, "dataset sheet + gap control");
});

/* ---- v1.4c Task 8: the Distance-matrix UI and session ---- */

const MATRIX_DIR = fileURLToPath(
  new URL("../../fixtures/inputs/matrix/", import.meta.url),
);

test("axe: the matrix tab and a matrix session have no serious violations", async ({
  page,
}) => {
  await page.goto("/");
  await waitForApp(page);
  await page.getByRole("radio", { name: "Sandbox" }).click();
  const gear = page.getByRole("button", { name: "Settings" });
  let scope = page.locator(".col-controls");
  if (await gear.isVisible()) {
    await gear.click();
    scope = page.getByRole("dialog", { name: "Settings" });
  }
  await scope.getByRole("tab", { name: "Distance matrix" }).click();
  const mi = scope.locator(".matrix-import");
  await expect(
    mi.getByRole("button", { name: "Type a matrix…" }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "the Distance matrix tab");

  // The typing grid lives in its Sheet (fix round 2) — open it and
  // scan the open sheet too.
  await mi.getByRole("button", { name: "Type a matrix…" }).click();
  await expect(
    page.getByRole("dialog", { name: "Distance matrix" }),
  ).toBeVisible();
  await expect(
    mi.getByLabel("Distance between B and A"),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "the open matrix grid sheet");
  await page.keyboard.press("Escape");

  await scope
    .locator('.import-file input[type="file"]')
    .setInputFiles(`${MATRIX_DIR}wiki5_lower.phy`);
  await expect(page.locator('svg[aria-label="Inferred tree"]')).toBeVisible();
  await expectNoSeriousViolations(page, "a matrix session at step 0");
  await stepToEnd(page);
  await expectNoSeriousViolations(page, "a matrix session at the final step");
});

// v1.4d Task 7 (spec §6.5): the reading tree on its dev-server harness
// joins the axe matrix — the interactive tree role/treeitem structure,
// the clipped live region and text description, and the opened
// "Show as text" form are all scanned.
test("axe: the reading tree has no serious violations", async ({
  page,
}) => {
  await page.goto(
    "/e2e/reading-harness.html?set=showcase&shape=rectangular&tips=right&selectable=node&rotatable=1&label=Tree%201",
  );
  await expect(page.locator(".rt-figure svg")).toBeVisible();
  await expectNoSeriousViolations(page, "the reading tree");

  await page.getByRole("button", { name: "Show as text" }).click();
  await expectNoSeriousViolations(
    page,
    "the reading tree with the text description open",
  );
});

// v1.4d Task 8: the reading area itself — a question screen with the
// interactive tree, and the practice feedback state with the verdict,
// explanation and note_after visible.
test("axe: the reading area has no serious violations", async ({
  page,
}) => {
  await page.goto("/?read=trees-demo");
  await expect(page.getByText(/Question 1 of/)).toBeVisible();
  await expectNoSeriousViolations(page, "a question screen");

  // The MRCA item (index 3) carries note_after: select node P and
  // Check so the verdict, explanation and note are all in the scan.
  for (let i = 0; i < 3; i += 1) {
    await page.getByRole("button", { name: "Next" }).click();
  }
  await page
    .locator(
      '.rt-hit[data-clade=\'["chimp","gibbon","gorilla","human"]\']',
    )
    .click();
  await page.getByRole("button", { name: "Check" }).click();
  await expect(
    page.getByRole("status", { name: "Verdict" }),
  ).toBeVisible();
  await expectNoSeriousViolations(page, "the practice feedback state");
});

/* ---- v1.5 Task 13: the remaining routes in both themes ---- */

type A11yTheme = "light" | "dark";

async function prepareTheme(
  page: Page,
  context: BrowserContext,
  theme: A11yTheme,
): Promise<void> {
  await context.addInitScript((t) => {
    try {
      window.localStorage.setItem("neophylo.theme", t);
    } catch {
      // storage can be blocked; the app tolerates it
    }
  }, theme);
  await page.emulateMedia({ colorScheme: theme });
}

const A11Y_NJ_BASICS = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../exercises/nj-basics.json", import.meta.url)),
    "utf8",
  ),
) as unknown;

function a11yAssignment(mode: "practice" | "test"): unknown {
  return {
    schema_version: 1,
    kind: "assignment",
    id: `a11y-flow-${mode}`,
    title: `A11y ${mode} assignment`,
    instructions: "Work through the lesson and finish the assignment.",
    content: { exercise: A11Y_NJ_BASICS },
    id_prompt: { label: "university email", rule: "trim_lower" },
    mode,
    variation: true,
    tasks: [
      { task: { kind: "predict_pair", step: 1 }, points: 1 },
      {
        task: {
          kind: "numeric",
          step: 2,
          quantity: "q_value",
          role: "chosen",
        },
        points: 2,
      },
    ],
  };
}

async function startA11yAssignment(
  page: Page,
  mode: "practice" | "test",
  embed = false,
): Promise<void> {
  const link = assignmentLink(a11yAssignment(mode));
  await page.goto(embed ? link.replace("/#a=", "/?embed#a=") : link);
  await page.getByLabel(/university email/i).fill("a11y-student@example.edu");
  await page.getByRole("button", { name: "Start" }).click();
  await waitForApp(page);
}

for (const theme of ["light", "dark"] as const) {
  test(`axe: sandbox, Lessons/More menus and the phone sheet have no serious violations (${theme})`, async ({
    page,
    context,
  }) => {
    await prepareTheme(page, context, theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await waitForApp(page);
    await page.getByRole("radio", { name: "Sandbox" }).click();
    await expect(
      page.getByRole("radio", { name: "Sandbox" }),
    ).toBeChecked();
    await expectNoSeriousViolations(page, `sandbox (${theme})`);

    await page.getByRole("button", { name: "Lessons" }).click();
    await expect(
      page.getByRole("menu", { name: "Lessons" }),
    ).toBeVisible();
    await expectNoSeriousViolations(
      page,
      `Lessons menu open (${theme})`,
    );
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 1100, height: 800 });
    await page.getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("menu", { name: "More" })).toBeVisible();
    await expectNoSeriousViolations(page, `More menu open (${theme})`);
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 1000, height: 800 });
    await page.getByRole("button", { name: "More" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Accessibility report" }),
    ).toBeVisible();
    await expectNoSeriousViolations(
      page,
      `narrow More menu open (${theme})`,
    );
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 360, height: 740 });
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Accessibility report" }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, `phone sheet open (${theme})`);
  });

  test(`axe: the editor's assignment builder has no serious violations (${theme})`, async ({
    page,
    context,
  }) => {
    await prepareTheme(page, context, theme);
    await page.goto("/?editor&assign=nj-basics");
    await expect(
      page.getByRole("radio", { name: "Assignment" }),
    ).toBeChecked();
    await expect(
      page.getByRole("checkbox", {
        name: "Predict the pair joined at step 1",
      }),
    ).toBeVisible({ timeout: 15_000 });
    await expectNoSeriousViolations(
      page,
      `editor assignment builder (${theme})`,
    );
  });

  test(`axe: assignment start, graded task and Finish screens have no serious violations (${theme})`, async ({
    page,
    context,
  }) => {
    await prepareTheme(page, context, theme);

    await page.goto(assignmentLink(a11yAssignment("practice")));
    const emailInput = page.getByLabel(/university email/i);
    await expect(emailInput).toBeVisible({
      timeout: 30_000,
    });
    await expect(emailInput).toHaveAttribute("autocomplete", "email");
    await expectNoSeriousViolations(
      page,
      `assignment start practice (${theme})`,
    );
    await startA11yAssignment(page, "practice");
    await expect(page.locator(".assess-gate")).toBeVisible();
    await expectNoSeriousViolations(
      page,
      `practice graded task (${theme})`,
    );
    await page.getByRole("button", { name: "Finish" }).click();
    await expect(page.locator(".assess-code")).toContainText("NP1-");
    await expectNoSeriousViolations(
      page,
      `practice Finish screen with a code (${theme})`,
    );

    await page.goto("about:blank");
    await page.goto(assignmentLink(a11yAssignment("test")));
    await expect(page.getByLabel(/university email/i)).toBeVisible({
      timeout: 30_000,
    });
    await expectNoSeriousViolations(
      page,
      `assignment start test (${theme})`,
    );
    await startA11yAssignment(page, "test");
    await expect(page.locator(".assess-gate")).toBeVisible();
    await expectNoSeriousViolations(page, `test graded task (${theme})`);
    await page.getByRole("button", { name: "Finish" }).click();
    await expect(page.locator(".assess-code")).toContainText("NP1-");
    await expectNoSeriousViolations(
      page,
      `test Finish screen with a code (${theme})`,
    );
  });

  test(`axe: embed mode has no serious violations (${theme})`, async ({
    page,
    context,
  }) => {
    await prepareTheme(page, context, theme);
    const link = assignmentLink(a11yAssignment("practice")).replace(
      "/#a=",
      "/?embed#a=",
    );
    await page.goto(link);
    await expect(page.getByLabel(/university email/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByRole("link", { name: "Open in a new tab" }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, `embed start (${theme})`);

    await page.getByLabel(/university email/i).fill("a11y-student@example.edu");
    await page.getByRole("button", { name: "Start" }).click();
    await waitForApp(page);
    await expect(page.locator(".assess-gate")).toBeVisible();
    await expectNoSeriousViolations(page, `embed working view (${theme})`);
  });

  test(`axe: the Grade page empty and with results has no serious violations (${theme})`, async ({
    page,
    context,
  }) => {
    await prepareTheme(page, context, theme);
    const captured = (name: string) =>
      fileURLToPath(
        new URL(`../src/grade/__fixtures__/captured/${name}`, import.meta.url),
      );
    await page.goto("/?grade");
    await expect(page.getByRole("heading", { name: "Grade" })).toBeVisible();
    await expectNoSeriousViolations(page, `Grade page empty (${theme})`);

    await page.getByLabel("Choose assignment and CSV files").setInputFiles([
      captured("bio101-nj-hw1.neophylo-assignment.json"),
      captured("moodle-responses.csv"),
    ]);
    await expect(page.getByText(/Assignment: Homework: NJ by hand/)).toBeVisible();
    await expect(page.getByText(/Response file: moodle-responses\.csv/)).toBeVisible();
    await expectNoSeriousViolations(
      page,
      `Grade page with a CSV loaded (${theme})`,
    );
    await page.getByRole("button", { name: "Grade responses" }).click();
    await expect(
      page.getByRole("table", { name: "Grading results" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Grading complete: 3 students/)).toBeVisible();
    await expectNoSeriousViolations(
      page,
      `Grade page with results shown (${theme})`,
    );
  });
}

/* ---- v1.5 Task 13: the published ACR links ---- */

/* ---- v1.5 Task 13 fix round 2: the ACR's responsive home ---- */

const ACR_HREF =
  "https://github.com/dorrabbkhan/NeoPhylo/blob/main/docs/accessibility/ACR-v1.5.md";
const WEAK_SUPPORT_FASTA = fileURLToPath(
  new URL("../public/samples/weak-support.fasta", import.meta.url),
);

/** Run `fn` in the wide controls column or the below-wide Settings
 * drawer, closing the drawer afterwards so the measured scene is clean. */
async function inA11ySettings<T>(
  page: Page,
  fn: (scope: import("@playwright/test").Locator) => Promise<T>,
): Promise<T> {
  const gear = page.getByRole("button", { name: "Settings" });
  if (!(await gear.isVisible())) {
    return await fn(page.locator(".col-controls"));
  }
  await gear.click();
  const dlg = page.getByRole("dialog", { name: "Settings" });
  await expect(dlg).toBeVisible();
  try {
    return await fn(dlg);
  } finally {
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
  }
}

/** The weak-support visual scene's state: paste the sample in Sandbox,
 * step to the end and finish the seeded bootstrap run. */
async function weakSupportFinal(page: Page): Promise<void> {
  await page.goto("/");
  await waitForApp(page);
  await page.getByRole("radio", { name: "Sandbox" }).click();
  const fasta = readFileSync(WEAK_SUPPORT_FASTA, "utf8");
  await inA11ySettings(page, async (scope) => {
    await scope.locator(".import-panel textarea").fill(fasta);
    await scope.getByRole("button", { name: "Import", exact: true }).click();
  });
  await stepToEnd(page);
  await inA11ySettings(page, async (scope) => {
    const run = scope.getByRole("button", { name: /Run bootstrap/ });
    await expect(run).toBeEnabled();
    await run.click();
    const done = scope.getByText(/Run complete: /);
    const start = scope.getByRole("button", { name: "Start" });
    const doneWait = done
      .waitFor({ timeout: 90_000 })
      .then(() => "done" as const);
    const startWait = start
      .waitFor({ timeout: 90_000 })
      .then(() => "confirm" as const);
    doneWait.catch(() => {});
    startWait.catch(() => {});
    if ((await Promise.race([doneWait, startWait])) === "confirm") {
      await start.click();
      await expect(done).toBeVisible({ timeout: 90_000 });
    }
  });
  await expect(
    page.locator('.tree-canvas [data-weak="true"]').first(),
  ).toBeVisible();
}

test("the weak-support final step keeps a one-row footer clear of the matrix at 1024×768", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1024, height: 768 });
  await weakSupportFinal(page);

  const at1024 = await page.evaluate(() => {
    const footer = document.querySelector(".app-footer");
    const stepper = document.querySelector(".stepper");
    const control = document.querySelector(".stepper button");
    const cells = Array.from(
      document.querySelectorAll<SVGElement>('[role="gridcell"][data-i]'),
    );
    const lastI = Math.max(...cells.map((el) => Number(el.dataset.i)));
    const lastRowBottom = Math.max(
      ...cells
        .filter((el) => Number(el.dataset.i) === lastI)
        .map((el) => el.getBoundingClientRect().bottom),
    );
    return {
      footerHeight: footer?.getBoundingClientRect().height ?? 0,
      footerTop: footer?.getBoundingClientRect().top ?? 0,
      stepperHeight: stepper?.getBoundingClientRect().height ?? 0,
      controlHeight: control?.getBoundingClientRect().height ?? 0,
      lastRowBottom,
    };
  });
  expect(
    at1024.stepperHeight,
    `the stepper stays on one control row at 1024 (${at1024.stepperHeight}px vs control ${at1024.controlHeight}px)`,
  ).toBeLessThanOrEqual(at1024.controlHeight * 1.25);
  expect(
    at1024.lastRowBottom,
    `the matrix's last row bottom (${at1024.lastRowBottom}) stays above the footer top (${at1024.footerTop})`,
  ).toBeLessThanOrEqual(at1024.footerTop + 0.5);

  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(page.locator(".app-footer")).toBeVisible();
  const footer1920 = await page.locator(".app-footer").boundingBox();
  expect(footer1920, "the 1920 footer has a box").not.toBeNull();
  expect(
    at1024.footerHeight,
    `the 1024 footer height (${at1024.footerHeight}) equals the one-row 1920 height (${footer1920!.height})`,
  ).toBeLessThanOrEqual(footer1920!.height + 1);
});

test("the accessibility report is reachable at 1920, 1280, 1024, 768 and 360 px", async ({
  page,
}) => {
  for (const width of [1920, 1280, 1024, 768, 360] as const) {
    await page.setViewportSize({ width, height: width === 360 ? 740 : 800 });
    await page.goto("/?lesson=nj-basics");
    await waitForApp(page);
    if (width >= 1280) {
      const link = page
        .locator(".app-footer")
        .getByRole("link", { name: "Accessibility report" });
      await expect(link, `footer ACR link at ${width}px`).toBeVisible();
      await expect(link).toHaveAttribute("href", ACR_HREF);
    } else if (width >= 768) {
      await expect(
        page
          .locator(".app-footer")
          .getByRole("link", { name: "Accessibility report" }),
        `no footer ACR link below 1280 (${width}px)`,
      ).toHaveCount(0);
      await page.getByRole("button", { name: "More" }).click();
      const item = page.getByRole("menuitem", { name: "Accessibility report" });
      await expect(item, `More-menu ACR item at ${width}px`).toBeVisible();
      await expect(item).toHaveAttribute("href", ACR_HREF);
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "Menu" });
      const item = sheet.getByRole("link", { name: "Accessibility report" });
      await expect(item, "phone-sheet ACR tile at 360px").toBeVisible();
      await expect(item).toHaveAttribute("href", ACR_HREF);
      await page.keyboard.press("Escape");
    }
  }
});

test("the footer links to the accessibility report and every footer link is touch-sized", async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: "http://localhost:4173",
    viewport: { width: 1280, height: 800 },
    hasTouch: true,
    serviceWorkers: "block",
  });
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem("neophylo.tourSeen", "1");
    } catch {
      // storage can be blocked; the app tolerates it
    }
  });
  const page = await context.newPage();
  await page.goto("/?lesson=nj-basics");
  await waitForApp(page);
  expect(
    await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
    "the emulation presents a coarse pointer",
  ).toBe(true);

  const acr = page.getByRole("link", { name: "Accessibility report" });
  await expect(acr).toBeVisible();
  await expect(acr).toHaveAttribute(
    "href",
    "https://github.com/dorrabbkhan/NeoPhylo/blob/main/docs/accessibility/ACR-v1.5.md",
  );

  const links = page.locator(".app-footer .repo-link");
  const count = await links.count();
  expect(count, "the footer has Source, Licenses and Accessibility links").toBeGreaterThanOrEqual(3);
  for (let i = 0; i < count; i += 1) {
    const link = links.nth(i);
    if (!(await link.isVisible())) continue;
    const box = await link.boundingBox();
    expect(box, `footer link ${i} has a box`).not.toBeNull();
    expect(
      box!.width,
      `footer link ${i} is at least 40 px wide (${box!.width}×${box!.height})`,
    ).toBeGreaterThanOrEqual(39.95);
    expect(
      box!.height,
      `footer link ${i} is at least 40 px tall (${box!.width}×${box!.height})`,
    ).toBeGreaterThanOrEqual(39.95);
  }
  await context.close();
});

test("the instructor guide links to the draft accessibility report", async ({
  page,
}) => {
  await page.goto("/?guide");
  await expect(
    page.getByRole("heading", { name: "Instructor guide", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText(/draft accessibility conformance report/i),
  ).toBeVisible();
  const link = page.getByRole("link", {
    name: /Accessibility Conformance Report/i,
  });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute(
    "href",
    "https://github.com/dorrabbkhan/NeoPhylo/blob/main/docs/accessibility/ACR-v1.5.md",
  );
});


test("the guide accessibility-report link is touch-sized under a coarse pointer", async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: "http://localhost:4173",
    viewport: { width: 768, height: 1024 },
    hasTouch: true,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  await page.goto("/?guide");
  await expect(
    page.getByRole("heading", { name: "Instructor guide", level: 1 }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
    "the emulation presents a coarse pointer",
  ).toBe(true);
  const link = page.locator(".guide-accessibility a");
  await expect(link).toBeVisible();
  const box = await link.boundingBox();
  expect(box, "the guide ACR link has a box").not.toBeNull();
  expect(
    box!.width,
    `guide ACR link width ${box!.width}×${box!.height}`,
  ).toBeGreaterThanOrEqual(39.95);
  expect(
    box!.height,
    `guide ACR link height ${box!.width}×${box!.height}`,
  ).toBeGreaterThanOrEqual(39.95);
  await context.close();
});

/* ---- v1.5 Task 13: automated keyboard-only pass ----
 * Tab reaches every visible tab stop in the scanned state; a repeated
 * stop before the full ring is a trap. Focus visibility is pinned by
 * comparing the focused control (or the visible label of a visually
 * hidden file input) with its own pre-focus computed style. */

const KB_FOCUS_PROPS = [
  "outlineColor",
  "outlineStyle",
  "outlineWidth",
  "outlineOffset",
  "backgroundColor",
  "borderColor",
  "boxShadow",
  "color",
  "textDecorationLine",
] as const;

async function prepareKeyboardScan(
  page: Page,
): Promise<{ count: number; labels: string[] }> {
  return page.evaluate((props) => {
    type Store = Record<string, { own: string; partner: string }>;
    const w = window as unknown as { __kbBase?: Store };
    const sig = (el: Element | null): string => {
      if (el === null) return "";
      const s = getComputedStyle(el);
      return props.map((p) => String(s[p as keyof CSSStyleDeclaration] ?? "")).join("¦");
    };
    const selector = [
      "a[href]",
      "button",
      "input:not([type='hidden'])",
      "select",
      "textarea",
      "summary",
      "[tabindex]",
    ].join(",");
    const naturally = (el: Element): boolean =>
      (el instanceof HTMLAnchorElement && el.hasAttribute("href")) ||
      el instanceof HTMLButtonElement ||
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLTextAreaElement ||
      el.tagName === "SUMMARY";
    const candidates = Array.from(document.querySelectorAll(selector)).filter((el) => {
      const tabindex = el.getAttribute("tabindex");
      const focusable = naturally(el)
        ? tabindex === null || Number(tabindex) >= 0
        : tabindex !== null && Number(tabindex) >= 0;
      if (!focusable) return false;
      if (el.matches(':disabled,[aria-disabled="true"]')) return false;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return (
        s.display !== "none" &&
        s.visibility !== "hidden" &&
        s.visibility !== "collapse" &&
        r.width > 0 &&
        r.height > 0
      );
    });
    const radioGroups = new Map<string, HTMLInputElement[]>();
    for (const el of candidates) {
      if (el instanceof HTMLInputElement && el.type === "radio") {
        const key = `${el.form?.id ?? "nofm"}:${el.name}`;
        radioGroups.set(key, [...(radioGroups.get(key) ?? []), el]);
      }
    }
    const shadowedRadios = new Set<Element>();
    for (const group of radioGroups.values()) {
      const entry = group.find((el) => el.checked) ?? group[0];
      for (const el of group) if (el !== entry) shadowedRadios.add(el);
    }
    const els = candidates.filter((el) => !shadowedRadios.has(el));
    w.__kbBase = {};
    els.forEach((el, i) => {
      el.setAttribute("data-kb-i", String(i));
      let partner: Element | null = null;
      if (el instanceof HTMLInputElement && el.type === "file") {
        partner = el.nextElementSibling ?? el.closest("label");
        partner?.setAttribute("data-kb-partner", String(i));
      }
      w.__kbBase![String(i)] = { own: sig(el), partner: sig(partner) };
    });
    return {
      count: els.length,
      labels: els.map((el) =>
        (
          el.getAttribute("aria-label") ??
          el.textContent?.trim() ??
          el.tagName
        ).slice(0, 80),
      ),
    };
  }, KB_FOCUS_PROPS);
}

interface KbFocus {
  index: string | null;
  label: string;
  visible: boolean;
  changed: boolean;
}

async function focusedKeyboardState(page: Page): Promise<KbFocus> {
  return page.evaluate((props) => {
    const el = document.activeElement as HTMLElement | SVGElement | null;
    if (el === null || el === document.body || el === document.documentElement) {
      return { index: null, label: "body", visible: true, changed: true };
    }
    const sig = (x: Element | null): string => {
      if (x === null) return "";
      const s = getComputedStyle(x);
      return props.map((p) => String(s[p as keyof CSSStyleDeclaration] ?? "")).join("¦");
    };
    const index = el.getAttribute("data-kb-i");
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const visible =
      s.display !== "none" &&
      s.visibility !== "hidden" &&
      r.width > 0 &&
      r.height > 0 &&
      r.bottom >= 0 &&
      r.right >= 0 &&
      r.top <= window.innerHeight &&
      r.left <= window.innerWidth;
    if (index === null) {
      return { index: null, label: el.textContent?.trim() ?? el.tagName, visible, changed: true };
    }
    const w = window as unknown as {
      __kbBase?: Record<string, { own: string; partner: string }>;
    };
    const base = w.__kbBase?.[index];
    const partner = document.querySelector(`[data-kb-partner="${index}"]`);
    const changed =
      base === undefined || sig(el) !== base.own || sig(partner) !== base.partner;
    const label =
      el.getAttribute("aria-label") ??
      el.getAttribute("aria-labelledby") ??
      el.textContent?.trim() ??
      el.tagName;
    return { index, label: label.slice(0, 80), visible, changed };
  }, KB_FOCUS_PROPS);
}

async function expectKeyboardPass(page: Page, where: string): Promise<void> {
  const scan = await prepareKeyboardScan(page);
  expect(scan.count, `${where} has keyboard controls`).toBeGreaterThan(0);
  // Headless Firefox does not return focus from the browser chrome into
  // the page at the end of the document, so starting from whatever control
  // the test last clicked makes the pre-click part of the ring unreachable
  // for a driver reason. Anchor the scan at the first tab stop — the place
  // sequential keyboard focus enters the page — then walk forward with Tab.
  await page.evaluate(() => {
    document
      .querySelector<HTMLElement | SVGElement>('[data-kb-i="0"]')
      ?.focus();
  });
  const initial = await focusedKeyboardState(page);
  expect(initial.index, `${where} can focus its first tab stop`).toBe("0");
  const seen = new Set<string>(["0"]);
  const failures: string[] = [];
  for (let step = 0; step < scan.count * 2 + 20; step += 1) {
    await page.keyboard.press("Tab");
    // Browsers may scroll a newly focused control asynchronously when it
    // sits inside a nested scroll region; let that scroll settle before
    // measuring whether the focus is visible.
    await page.waitForTimeout(25);
    const f = await focusedKeyboardState(page);
    if (f.index === null) continue;
    if (seen.has(f.index)) break;
    seen.add(f.index);
    if (!f.visible) failures.push(`invisible focus at "${f.label}"`);
    if (!f.changed) failures.push(`no visible focus change at "${f.label}"`);
  }
  const missing = scan.labels.filter((_, i) => !seen.has(String(i)));
  expect(
    { reached: seen.size, total: scan.count, missing, failures },
    `${where}: Tab reaches every control without a trap and focus is visible`,
  ).toEqual({ reached: scan.count, total: scan.count, missing: [], failures: [] });
}

test("keyboard-only pass: sandbox controls", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await waitForApp(page);
  await page.getByRole("radio", { name: "Sandbox" }).click();
  await expectKeyboardPass(page, "sandbox");
});

test("keyboard-only pass: editor assignment builder", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/?editor&assign=nj-basics");
  await expect(
    page.getByRole("checkbox", { name: "Predict the pair joined at step 1" }),
  ).toBeVisible({ timeout: 15_000 });
  await expectKeyboardPass(page, "editor assignment builder");
});

test("keyboard-only pass: assignment start, working view and Finish", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(assignmentLink(a11yAssignment("practice")));
  await expect(page.getByLabel(/university email/i)).toBeVisible({
    timeout: 30_000,
  });
  await expectKeyboardPass(page, "assignment start");
  await startA11yAssignment(page, "practice");
  await expect(page.locator(".assess-gate")).toBeVisible();
  await expectKeyboardPass(page, "assignment working view");
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.locator(".assess-code")).toContainText("NP1-");
  await expectKeyboardPass(page, "assignment Finish");
});

test("keyboard-only pass: Grade page empty and results", async ({ page }) => {
  test.setTimeout(90_000);
  const captured = (name: string) =>
    fileURLToPath(
      new URL(`../src/grade/__fixtures__/captured/${name}`, import.meta.url),
    );
  await page.goto("/?grade");
  await expect(page.getByRole("heading", { name: "Grade" })).toBeVisible();
  await expectKeyboardPass(page, "Grade page empty");
  await page.getByLabel("Choose assignment and CSV files").setInputFiles([
    captured("bio101-nj-hw1.neophylo-assignment.json"),
    captured("moodle-responses.csv"),
  ]);
  await page.getByRole("button", { name: "Grade responses" }).click();
  await expect(
    page.getByRole("table", { name: "Grading results" }),
  ).toBeVisible({ timeout: 15_000 });
  await expectKeyboardPass(page, "Grade page results");
});
