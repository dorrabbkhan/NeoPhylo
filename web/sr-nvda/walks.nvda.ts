// Real-NVDA versions of the sixteen walks in docs/accessibility/sr-script.md.
// They run only in the owner's logged-in Windows VM (see
// docs/accessibility/nvda-harness.md); the CI accessibility-tree pins remain
// in web/e2e/sr-walks.spec.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { nvdaTest } from "@guidepup/playwright";
import { expect } from "@playwright/test";
import type { FrameLocator, Locator, Page } from "@playwright/test";

import {
  beginWalk,
  browseNextAction,
  browseUntilAction,
  captureExternalAction,
  finishWalk,
  performAction,
  pressAction,
  resetSequentialFocusToDocumentTop,
  sequenceActions,
  startIframeWalk,
  startWalk,
  step,
  tabToAction,
  typeAction,
} from "./harness";
import type { Expectation, Nvda, WalkAction, WalkContext } from "./harness";

const test = nvdaTest;

test.use({
  nvdaStartOptions: {
    capture: true,
    settings: {
      // Harness-only deterministic start: a scripted user interrupts automatic
      // say-all before it can move the browse caret through the page. Mode
      // changes are spoken rather than earcon-only so the harness can verify
      // the browse/focus state before sending browse-mode keys.
      virtualBuffers: {
        autoSayAllOnPageLoad: false,
        passThroughAudioIndication: false,
      },
    },
  },
});
test.setTimeout(600_000);

const SR_SCRIPT = readFileSync(
  fileURLToPath(
    new URL("../../docs/accessibility/sr-script.md", import.meta.url),
  ),
  "utf8",
);
const ASSIGNMENT_LINKS = [...SR_SCRIPT.matchAll(/\/#a=([^`\n]+)/g)].map(
  (m) => m[0],
);
if (ASSIGNMENT_LINKS.length !== 2) {
  throw new Error(
    `sr-script.md must contain exactly two assignment links; found ${ASSIGNMENT_LINKS.length}`,
  );
}
const [PRACTICE_LINK, TEST_LINK] = ASSIGNMENT_LINKS;
const EMBED_LINK = PRACTICE_LINK.replace("/#", "/?embed#");
const CAPTURED = fileURLToPath(
  new URL("../src/grade/__fixtures__/captured/", import.meta.url),
);
const DEFAULT_BASE_URL = "https://main--neophylo.netlify.app";

const ROLE = {
  link: /\blink\b/i,
  button: /\bbutton\b/i,
  toggleButton: /\btoggle button\b/i,
  radio: /\bradio button\b|\bradio\b/i,
  checkbox: /\bcheck box\b|\bcheckbox\b/i,
  comboBox: /\bcombo box\b|\bcombobox\b/i,
  edit: /\bedit\b/i,
  // Firefox exposes the ARIA grid to NVDA's browse buffer as a table; run 4
  // consistently says "Distance matrix, table" and never the literal word grid.
  grid: /\b(?:grid|table)\b/i,
  dialog: /\bdialog\b/i,
  menu: /\bmenu\b/i,
  frame: /\bframe\b|\biframe\b/i,
  region: /\bregion\b/i,
  heading1: /\bheading,? level 1\b/i,
  heading2: /\bheading,? level 2\b/i,
  heading3: /\bheading,? level 3\b/i,
  graphic: /\bgraphic\b|\bimage\b/i,
  table: /\btable\b/i,
} as const;

const SKIP_EXPECTED: readonly Expectation[] = ["Skip to content", ROLE.link];

async function recordWalk(
  title: string,
  nvda: Nvda,
  body: (walk: WalkContext) => Promise<void>,
  note?: string,
): Promise<void> {
  const walk = beginWalk(title, nvda, note);
  try {
    await body(walk);
  } finally {
    finishWalk(walk);
  }
}

function tabThrough(
  page: Page,
  nvda: Nvda,
  targets: readonly Locator[],
  maxTabsEach = 60,
): WalkAction {
  const action: WalkAction = async () => {
    for (const target of targets) {
      await tabToAction(page, nvda, target, maxTabsEach)();
    }
  };
  action.anchor = targets[targets.length - 1];
  return action;
}

function baseUrl(): string {
  return process.env.SR_BASE_URL ?? DEFAULT_BASE_URL;
}

function skipLink(page: Page): Locator {
  return page.getByRole("link", { name: "Skip to content" }).first();
}

async function frameActiveElementNote(frame: FrameLocator): Promise<string> {
  return frame.locator("body").evaluate((body) => {
    const el = body.ownerDocument.activeElement;
    if (!(el instanceof HTMLElement)) {
      return "frame activeElement after Tab: none";
    }
    const text = (
      el.getAttribute("aria-label") ??
      el.textContent ??
      ""
    )
      .replaceAll(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    return [
      `frame activeElement after Tab: ${el.tagName}`,
      ...(el.id === "" ? [] : [`#${el.id}`]),
      `role=${el.getAttribute("role") ?? "(none)"}`,
      `tabindex=${el.getAttribute("tabindex") ?? "(none)"}`,
      ...(text === "" ? [] : [`text="${text}"`]),
    ].join(" ");
  });
}

async function readActiveElementState(page: Page) {
  const handle = await page.evaluateHandle(() => document.activeElement);
  const description = await handle.evaluate((element) => {
    if (!(element instanceof Element)) return "none";
    const text = (
      element.getAttribute("aria-label") ??
      element.textContent ??
      ""
    )
      .replaceAll(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    return [
      element.tagName,
      ...(element.id === "" ? [] : [`#${element.id}`]),
      `role=${element.getAttribute("role") ?? "(none)"}`,
      `tabindex=${element.getAttribute("tabindex") ?? "(none)"}`,
      ...(text === "" ? [] : [`text="${text}"`]),
    ].join(" ");
  });
  return { handle, description };
}

/** Compare a real Playwright Tab with the NVDA-driven Tab that preceded it.
 * The probe runs only after the step's speech capture and restores focus, so
 * the transcript gets the browser/NVDA distinction without changing the walk. */
async function playwrightTabProbeNote(page: Page): Promise<string> {
  const before = await readActiveElementState(page);
  let after;
  try {
    await page.keyboard.press("Tab");
    after = await readActiveElementState(page);
    let same = await before.handle.evaluate(
      (beforeElement, afterElement) => beforeElement === afterElement,
      after.handle,
    );
    for (let attempt = 0; same && attempt < 6; attempt += 1) {
      await page.waitForTimeout(50);
      const next = await readActiveElementState(page);
      const nextSame = await before.handle.evaluate(
        (beforeElement, afterElement) => beforeElement === afterElement,
        next.handle,
      );
      await after.handle.dispose();
      after = next;
      same = nextSame;
    }
    await before.handle.evaluate((element) => {
      if (element instanceof HTMLElement || element instanceof SVGElement) {
        element.focus({ preventScroll: true });
      }
    });
    const restored = await before.handle.evaluate(
      (element) =>
        element instanceof Element &&
        element.ownerDocument.activeElement === element,
    );
    return `Playwright Tab probe after the NVDA Tab search: DOM focus ${same ? "did not move" : "moved"}; before=${before.description}; after=${after.description}; pre-probe focus ${restored ? "restored" : "could not be restored"}`;
  } finally {
    await after?.handle.dispose();
    await before.handle.dispose();
  }
}

test.describe("Walk 1 — Lesson", () => {
  test("records NVDA speech for the lesson walk", async ({ page, nvda }) => {
    await recordWalk("Walk 1 — Lesson", nvda, async (walk) => {
      await startWalk(page, nvda, "/?lesson=nj-basics", {
        firstKey: "tab",
        walk,
      });

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED, {
        anchor: skipLink(page),
      });

      await step(
        walk,
        2,
        "Enter",
        pressAction(nvda, "Enter"),
        [/Neighbor-Joining starts from the distance matrix/i],
        {
          anchor: page.locator("#lesson-content"),
          syncFocus: true,
          syncFocusFromOutside: true,
          syncCaretText: "Neighbor-Joining starts",
          instrumentCaretSync: true,
        },
      );

      await step(
        walk,
        3,
        "Down",
        browseNextAction(nvda),
        [/Pick a cell in the matrix/i],
        { anchor: page.locator(".prompt-hint").first() },
      );

      await step(
        walk,
        4,
        "`Shift+H` only when checking the title; then `Ctrl+Home`, `Enter`",
        sequenceActions(
          performAction(nvda, nvda.keyboardCommands.moveToPreviousHeading),
          pressAction(nvda, "Control+Home"),
          pressAction(nvda, "Enter"),
        ),
        [
          ROLE.heading1,
          "How Neighbor-Joining works",
          /Neighbor-Joining starts from the distance matrix/i,
        ],
        {
          anchor: page.locator("#lesson-content"),
          syncFocus: true,
          syncFocusFromOutside: true,
          syncCaretText: "Neighbor-Joining starts",
          instrumentCaretSync: true,
        },
      );

      const firstCell = page.getByRole("gridcell", { name: "A, A: 0.000" });
      await step(
        walk,
        5,
        "Tab into the matrix",
        tabToAction(page, nvda, firstCell, 10),
        [ROLE.grid, "Distance matrix", "A, A: 0.000"],
        { anchor: firstCell },
      );

      await step(
        walk,
        6,
        "ArrowDown twice, then ArrowRight three times",
        sequenceActions(
          pressAction(nvda, "ArrowDown", 2),
          pressAction(nvda, "ArrowRight", 3),
        ),
        [
          "B, A: 0.259",
          "C, A: 0.462",
          "C, B: 0.555",
          "C, C: 0.000",
          "C, D: 0.205",
        ],
        { anchor: page.getByRole("gridcell", { name: "C, D: 0.205" }) },
      );

      await step(
        walk,
        7,
        "Enter",
        pressAction(nvda, "Enter"),
        [/Correct/i, "Next step"],
        { anchor: page.getByRole("gridcell", { name: "C, D: 0.205" }) },
      );

      await step(
        walk,
        8,
        "Tab from the matrix, then ArrowRight",
        sequenceActions(
          pressAction(nvda, "Tab"),
          pressAction(nvda, "ArrowRight"),
        ),
        [
          "Explanation mode",
          "Concept",
          /pressed/i,
          "Math",
          /not pressed/i,
          /step 0 of 4/i,
        ],
        {
          anchor: page.getByRole("button", { name: "Concept" }).first(),
          postCaptureNotes: (spoken) =>
            Promise.resolve(
              spoken.some((phrase) => phrase.trim() === "o")
                ? 'isolated "o" diagnosis: ArrowRight is a browse-mode character-movement key here, so the single-letter speech is real NVDA speech rather than a capture cut-off'
                : undefined,
            ),
        },
      );

      const nextStep = page.getByRole("button", { name: "Next step" }).first();
      await step(
        walk,
        9,
        "Tab to “Next step”, then Enter",
        async () => {
          await tabToAction(page, nvda, nextStep, 6)();
          // The scripted Enter is only for "Next step"; tabToAction has
          // already proved that it owns sequential focus.
          await pressAction(nvda, "Enter")();
        },
        [
          "Math",
          /not pressed/i,
          "Play",
          "Next step",
          /step 1 of 4/i,
        ],
        {
          anchor: nextStep,
          syncFocus: true,
        },
      );

      await step(
        walk,
        10,
        "Down to each tree panel",
        sequenceActions(
          browseUntilAction(nvda, /True tree|Inferred tree/i, 30),
          browseUntilAction(nvda, /True tree|Inferred tree/i, 15),
        ),
        [/True tree|Inferred tree/i, ROLE.graphic],
        {
          anchor: page
            .getByRole("img", { name: /True tree|Inferred tree/ })
            .first(),
          reAnchorBefore: page.locator(".tree-panel figcaption").first(),
        },
      );
    });
  });
});

test.describe("Walk 2 — Sandbox", () => {
  test("records NVDA speech for the sandbox walk", async ({ page, nvda }) => {
    await recordWalk("Walk 2 — Sandbox", nvda, async (walk) => {
      await startWalk(page, nvda, "/", { firstKey: "tab", walk });

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED, {
        anchor: skipLink(page),
      });

      const mode = page.getByRole("radiogroup", { name: "Mode" });
      const lesson = mode.getByRole("radio", { name: "Lesson" });
      await step(
        walk,
        2,
        "Tab to Mode",
        tabToAction(page, nvda, lesson),
        ["Mode", "Lesson", /checked/i, ROLE.radio],
      );

      await step(
        walk,
        3,
        "Tab to “Sandbox”, then `Space` or `Enter`",
        sequenceActions(
          pressAction(nvda, "Tab"),
          pressAction(nvda, "Space"),
        ),
        ["Sandbox", /checked/i, ROLE.radio],
        { anchor: mode.getByRole("radio", { name: "Sandbox" }) },
      );

      const paste = page.getByRole("textbox", {
        name: "Paste sequences or a tree",
      });
      await step(
        walk,
        4,
        "Tab to paste field",
        tabToAction(page, nvda, paste, 20),
        ["Paste sequences or a tree", ROLE.edit],
      );

      await step(
        walk,
        5,
        "Tab to Import",
        pressAction(nvda, "Tab"),
        ["Import", ROLE.button],
        { anchor: page.getByRole("button", { name: "Import" }).first() },
      );

      await step(
        walk,
        6,
        "Shift+Tab five times, then arrows",
        sequenceActions(
          pressAction(nvda, "Shift+Tab", 5),
          pressAction(nvda, "ArrowDown", 2),
          pressAction(nvda, "ArrowUp", 2),
        ),
        [
          "Paste sequences or a tree",
          "Weak-support example (DNA)",
          "Cytochrome c (protein)",
          "Sequences or tree",
          "Gap treatment",
          "Pairwise deletion",
          "Complete deletion",
          "Partial deletion",
          /checked/i,
        ],
        {
          anchor: page.getByRole("radio", {
            name: "Pairwise deletion",
            exact: true,
          }),
        },
      );

      const openDataset = page.getByRole("button", { name: /Open dataset/ });
      await step(
        walk,
        7,
        "Tab to Open dataset",
        tabToAction(page, nvda, openDataset, 30),
        [/Open dataset/, ROLE.button],
      );

      const dialog = page.getByRole("dialog", { name: "Open dataset" });
      await step(
        walk,
        8,
        "Enter",
        async () => {
          await pressAction(nvda, "Enter")();
          await expect(dialog).toBeVisible();
        },
        ["Open dataset", ROLE.dialog],
        {
          anchor: dialog.getByRole("button", { name: "Close the dataset sheet" }),
          syncFocus: true,
        },
      );

      await step(
        walk,
        9,
        "Escape",
        async () => {
          await pressAction(nvda, "Escape")();
          await expect(dialog).not.toBeVisible();
        },
        [/Open dataset/, ROLE.button],
        { anchor: openDataset },
      );
    });
  });
});

test.describe("Walk 3 — Library", () => {
  test("records NVDA speech for the library walk", async ({ page, nvda }) => {
    await recordWalk("Walk 3 — Library", nvda, async (walk) => {
      await startWalk(page, nvda, "/?library", { firstKey: "browse", walk });

      await step(
        walk,
        1,
        "Down ×4",
        browseNextAction(nvda, 4),
        [
          "Back to NeoPhylo",
          "Instructor guide",
          "Exercise editor",
          ROLE.heading1,
          "Library",
        ],
        { anchor: page.getByRole("heading", { level: 1, name: "Library" }) },
      );

      const typeBoxes = [
        "Lessons",
        "Tree reading",
        "PHYLIP labs",
        "MEGA labs",
        "Datasets",
      ].map((name) => page.getByRole("checkbox", { name, exact: true }));
      const level = page.getByRole("combobox", { name: "Level" });
      const short = page.getByRole("checkbox", { name: "≤ 30 min" });
      await step(
        walk,
        2,
        "Tab through filters",
        tabThrough(page, nvda, [...typeBoxes, level, short], 25),
        [
          "Lessons",
          "Tree reading",
          "PHYLIP labs",
          "MEGA labs",
          "Datasets",
          "Level",
          "≤ 30 min",
          ROLE.checkbox,
          ROLE.comboBox,
          /checked|selected/i,
        ],
      );

      await step(
        walk,
        3,
        "H twice",
        performAction(nvda, nvda.keyboardCommands.moveToNextHeading, 2),
        [
          ROLE.heading2,
          "Lessons",
          ROLE.heading3,
          "Neighbor-Joining, by hand",
        ],
        {
          anchor: page.getByRole("heading", {
            level: 3,
            name: "Neighbor-Joining, by hand",
          }),
        },
      );

      await step(
        walk,
        4,
        "Down until the summary sentence",
        browseUntilAction(
          nvda,
          /Predict which pair Neighbor-Joining joins/i,
          12,
        ),
        [
          /Lesson\s+Intro/i,
          /About 20 min/i,
          /Predict which pair Neighbor-Joining joins/i,
        ],
        { anchor: page.locator(".lib-card").first() },
      );

      const firstCard = page.locator(".lib-card").first();
      const cardLinks = [
        "Open lesson",
        "In-app worksheet",
        "Paper worksheet",
        "Answer key",
        "Make an assignment",
      ].map((name) => firstCard.getByRole("link", { name, exact: true }));
      await step(
        walk,
        5,
        "Tab through the first card's actions",
        tabThrough(page, nvda, cardLinks, 35),
        [
          "Open lesson",
          "In-app worksheet",
          "Paper worksheet",
          "Answer key",
          "Make an assignment",
          ROLE.link,
        ],
      );

      await step(
        walk,
        6,
        "Tab",
        pressAction(nvda, "Tab"),
        [
          "Copy assignment text",
          ROLE.button,
          /collapsed|not expanded|expanded false/i,
        ],
        {
          anchor: firstCard.getByRole("button", {
            name: "Copy assignment text",
          }),
        },
      );

      const settingsSummary = page
        .locator(".lib-settings-details > summary")
        .first();
      await step(
        walk,
        7,
        "Tab to a lab settings disclosure",
        tabToAction(page, nvda, settingsSummary, 240),
        [/Settings \(\d+ options\)/, /collapsed|expanded/i],
      );
    });
  });
});

test.describe("Walk 4 — Labs", () => {
  test("records NVDA speech for the labs walk", async ({ page, nvda }) => {
    await recordWalk("Walk 4 — Labs", nvda, async (walk) => {
      await startWalk(page, nvda, "/?labs", { firstKey: "browse", walk });

      await step(
        walk,
        1,
        "Down ×4",
        browseNextAction(nvda, 4),
        [
          "Back to NeoPhylo",
          "Instructor guide",
          "Exercise editor",
          ROLE.heading1,
          "Labs",
        ],
        { anchor: page.getByRole("heading", { level: 1, name: "Labs" }) },
      );

      await step(
        walk,
        2,
        "H twice",
        performAction(nvda, nvda.keyboardCommands.moveToNextHeading, 2),
        [
          ROLE.heading2,
          "PHYLIP labs",
          ROLE.heading3,
          "dnadist → neighbor (F84)",
        ],
        {
          anchor: page.getByRole("heading", {
            level: 3,
            name: "dnadist → neighbor (F84)",
          }),
        },
      );

      await step(
        walk,
        3,
        "Down until the summary sentence",
        browseUntilAction(nvda, /Run dnadist's F84 distances/i, 12),
        [
          /PHYLIP lab/i,
          "dnadist",
          "neighbor",
          /About 25 min/i,
          /Run dnadist's F84 distances/i,
        ],
        { anchor: page.locator(".lib-card").first() },
      );

      const firstCard = page.locator(".lib-card").first();
      const openLab = firstCard.getByRole("link", { name: "Open lab" });
      const labHeading = page.getByRole("heading", {
        level: 1,
        name: "dnadist → neighbor (F84)",
      });
      await step(
        walk,
        4,
        "Tab to “Open lab”, then `Enter`",
        async () => {
          await tabToAction(page, nvda, openLab, 45)();
          await pressAction(nvda, "Enter")();
          await captureExternalAction(nvda, async () => {
            await expect(labHeading).toBeVisible({ timeout: 30_000 });
          })();
        },
        ["Open lab", ROLE.link, ROLE.heading1, "dnadist → neighbor (F84)"],
        { anchor: labHeading, syncTop: true },
      );

      await step(
        walk,
        5,
        "Tab three times",
        pressAction(nvda, "Tab", 3),
        ["Back to NeoPhylo", "Labs", "Load this lab", ROLE.link],
        { anchor: page.getByRole("link", { name: "Load this lab" }) },
      );

      await step(
        walk,
        6,
        "Tab twice",
        pressAction(nvda, "Tab", 2),
        ["Exercise file", ROLE.link, "Print handout", ROLE.button],
        { anchor: page.getByRole("button", { name: "Print handout" }) },
      );

      await step(
        walk,
        7,
        "Tab",
        pressAction(nvda, "Tab"),
        ["PHYLIP defaults and the matching NeoPhylo settings"],
        {
          anchor: page.getByRole("region", {
            name: "PHYLIP defaults and the matching NeoPhylo settings",
          }),
        },
      );

      await step(
        walk,
        8,
        "Down through the table",
        browseUntilAction(nvda, /Correction: F84/i, 20),
        [
          "Option",
          "PHYLIP default",
          "NeoPhylo",
          /dnadist D — Distance/i,
          /Correction: F84/i,
        ],
        {
          anchor: page
            .getByRole("cell", { name: /Correction: F84/ })
            .first(),
        },
      );
    });
  });
});

test.describe("Walk 5 — Instructor guide", () => {
  test("records NVDA speech for the guide walk", async ({ page, nvda }) => {
    await recordWalk("Walk 5 — Instructor guide", nvda, async (walk) => {
      await startWalk(page, nvda, "/?guide", { firstKey: "browse", walk });

      await step(
        walk,
        1,
        "Down ×4",
        browseNextAction(nvda, 4),
        [
          "Back to NeoPhylo",
          "Library",
          "Labs",
          ROLE.heading1,
          "Instructor guide",
        ],
        {
          anchor: page.getByRole("heading", {
            level: 1,
            name: "Instructor guide",
          }),
        },
      );

      await step(
        walk,
        2,
        "Shift+Tab three times",
        pressAction(nvda, "Shift+Tab", 3),
        ["Labs", "Library", "Back to NeoPhylo", ROLE.link],
        {
          anchor: page
            .getByRole("link", { name: "Back to NeoPhylo", exact: true })
            .first(),
        },
      );

      await step(
        walk,
        3,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Library", ROLE.link],
        {
          anchor: page
            .getByRole("link", { name: "Library", exact: true })
            .first(),
        },
      );

      await step(
        walk,
        4,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Labs", ROLE.link],
        {
          anchor: page
            .getByRole("link", { name: "Labs", exact: true })
            .first(),
        },
      );

      await step(
        walk,
        5,
        "Tab twice",
        pressAction(nvda, "Tab", 2),
        [
          "Print guide",
          ROLE.button,
          "Accessibility Conformance Report for NeoPhylo v1.5",
          ROLE.link,
        ],
        {
          anchor: page.getByRole("link", {
            name: "Accessibility Conformance Report for NeoPhylo v1.5",
          }),
        },
      );

      await step(
        walk,
        6,
        "Down through introduction",
        browseUntilAction(nvda, /builds a custom exercise/i, 25),
        [
          /sandbox/i,
          /Lessons/,
          /Labs/,
          /library/i,
          /reading trees/,
          /Worksheets/,
          /Answer keys/,
          /editor/i,
        ],
        { anchor: page.getByText(/builds a custom exercise/i).first() },
      );

      const plan = page.getByRole("list", { name: /50-minute class plan/ });
      const firstPlanLink = plan.getByRole("link").first();
      await step(
        walk,
        7,
        "Tab into a class plan",
        tabToAction(page, nvda, firstPlanLink, 40),
        [ROLE.link, /\S+ — \d+ min/, /\d+ min/],
      );

      await step(
        walk,
        8,
        "Down to Total",
        browseUntilAction(nvda, /Total: (50|180) min/i, 20),
        [/Total: (50|180) min/i],
        { anchor: page.getByText(/Total: (50|180) min/i).first() },
      );
    });
  });
});

test.describe("Walk 6 — Editor and assignment builder", () => {
  test("records NVDA speech for the builder walk", async ({ page, nvda }) => {
    await recordWalk("Walk 6 — Editor and assignment builder", nvda, async (walk) => {
      await startWalk(page, nvda, "/?editor&assign=nj-basics", {
        firstKey: "browse",
        walk,
      });

      await step(
        walk,
        1,
        "Down twice, then `1`",
        sequenceActions(
          browseNextAction(nvda, 2),
          performAction(nvda, nvda.keyboardCommands.moveToNextHeadingLevel1),
        ),
        [
          "Back to NeoPhylo",
          "What are you making?",
          ROLE.heading1,
          "Assignment builder",
        ],
        {
          anchor: page.getByRole("heading", {
            level: 1,
            name: "Assignment builder",
          }),
        },
      );

      await step(
        walk,
        2,
        "Shift+Tab twice",
        pressAction(nvda, "Shift+Tab", 2),
        [
          "What are you making?",
          "Assignment",
          /checked/i,
          ROLE.radio,
          "Back to NeoPhylo",
          ROLE.link,
        ],
        {
          anchor: page
            .getByRole("link", { name: "Back to NeoPhylo", exact: true })
            .first(),
        },
      );

      await step(
        walk,
        3,
        "Tab twice",
        pressAction(nvda, "Tab", 2),
        [
          "Assignment",
          /checked/i,
          ROLE.radio,
          "Assignment content",
          "How Neighbor-Joining works",
          ROLE.comboBox,
        ],
        { anchor: page.getByRole("combobox", { name: "Assignment content" }) },
      );

      await step(
        walk,
        4,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Assignment title", "How Neighbor-Joining works", ROLE.edit],
        { anchor: page.getByRole("textbox", { name: "Assignment title" }) },
      );

      await step(
        walk,
        5,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Instructions (optional)", ROLE.edit],
        { anchor: page.getByRole("textbox", { name: "Instructions (optional)" }) },
      );

      await step(
        walk,
        6,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Student id prompt", "Student number (SIS ID)", ROLE.comboBox],
        { anchor: page.getByRole("combobox", { name: "Student id prompt" }) },
      );

      await step(
        walk,
        7,
        "Tab",
        pressAction(nvda, "Tab"),
        [
          /Practice — students see each task's verdict as they go/i,
          /checked/i,
          ROLE.radio,
        ],
        {
          anchor: page.getByRole("radio", {
            name: /Practice — students see each task's verdict as they go/i,
          }),
        },
      );

      await step(
        walk,
        8,
        "Tab",
        pressAction(nvda, "Tab"),
        [
          "Each student gets their own variation",
          ROLE.checkbox,
          /not checked|unchecked/i,
        ],
        {
          anchor: page.getByRole("checkbox", {
            name: "Each student gets their own variation",
          }),
        },
      );

      await step(
        walk,
        9,
        "Tab",
        sequenceActions(
          pressAction(nvda, "Tab"),
          pressAction(nvda, "Space"),
        ),
        [
          "Predict the pair joined at step 1",
          ROLE.checkbox,
          /checked/i,
        ],
        {
          anchor: page.getByRole("checkbox", {
            name: "Predict the pair joined at step 1",
          }),
        },
      );

      const joinStep = page.getByRole("combobox", { name: "Join step" });
      await step(
        walk,
        10,
        "Tab through the numeric row",
        sequenceActions(
          tabToAction(page, nvda, joinStep, 8),
          pressAction(nvda, "Tab"),
          pressAction(nvda, "Tab"),
        ),
        [
          "Join step",
          "Quantity",
          "Target",
          "Q-value",
          "The pair joined at the step",
          ROLE.comboBox,
        ],
        { anchor: page.getByRole("combobox", { name: "Target" }) },
      );

      await step(
        walk,
        11,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Add numeric task", ROLE.button],
        { anchor: page.getByRole("button", { name: "Add numeric task" }) },
      );

      await step(
        walk,
        12,
        "Tab twice, then keep tabbing after the page order wraps",
        async () => {
          await pressAction(nvda, "Tab", 2)();
          await resetSequentialFocusToDocumentTop(page);
          await pressAction(nvda, "Tab", 3)();
        },
        [
          "Points",
          "Remove",
          "Back to NeoPhylo",
          "Assignment",
          /checked/i,
          "Copy link",
          ROLE.button,
        ],
        { anchor: page.getByRole("button", { name: "Copy link" }) },
      );

      await step(
        walk,
        13,
        "Down through sample students",
        browseUntilAction(nvda, /student-3/i, 60),
        [
          "Three sample students",
          "student-1",
          "student-2",
          "student-3",
          /Answer:/,
        ],
        { anchor: page.getByText(/student-3/).first() },
      );
    });
  });
});

test.describe("Walk 7 — Reading area", () => {
  test("records NVDA speech for the reading-area walk", async ({ page, nvda }) => {
    await recordWalk("Walk 7 — Reading area", nvda, async (walk) => {
      await startWalk(page, nvda, "/?read=trees-reading-a-tree", {
        firstKey: "browse",
        walk,
      });

      await step(
        walk,
        1,
        "Down",
        browseNextAction(nvda),
        [/Question 1 of 7/i],
        { anchor: page.getByText(/Question 1 of 7/i).first() },
      );

      await step(
        walk,
        2,
        "Down",
        browseNextAction(nvda),
        [/What does a tip represent\?/i],
        { anchor: page.getByText(/What does a tip represent\?/i).first() },
      );

      const rootName =
        "the node joining cat, chimp, dog, frog, human, salmon, shark";
      const root = page.getByRole("treeitem", { name: rootName });
      await step(
        walk,
        3,
        "Tab into first tree",
        tabToAction(page, nvda, root, 10),
        [/tree/i, rootName],
        { postCaptureNotes: () => playwrightTabProbeNote(page) },
      );

      await step(
        walk,
        4,
        "ArrowDown/ArrowRight",
        sequenceActions(
          pressAction(nvda, "ArrowRight"),
          pressAction(nvda, "ArrowLeft"),
          pressAction(nvda, "ArrowRight"),
          pressAction(nvda, "ArrowDown"),
          pressAction(nvda, "ArrowLeft"),
        ),
        [
          "tip shark",
          "the node joining cat, chimp, dog, frog, human, salmon",
          rootName,
          /tree item|treeitem/i,
        ],
        { anchor: root },
      );

      await step(
        walk,
        5,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Rotate here", ROLE.button],
        { anchor: page.getByRole("button", { name: "Rotate here" }).first() },
      );

      await step(
        walk,
        6,
        "Tab",
        pressAction(nvda, "Tab"),
        [
          "Show as text",
          ROLE.button,
          /collapsed|not expanded|expanded false/i,
        ],
        { anchor: page.getByRole("button", { name: "Show as text" }).first() },
      );

      const asText = page.getByRole("region", { name: "Tree as text" });
      await step(
        walk,
        7,
        "Enter",
        async () => {
          await pressAction(nvda, "Enter")();
          await captureExternalAction(nvda, async () => {
            await expect(asText).toBeFocused();
          })();
        },
        ["Tree as text", ROLE.region],
        { anchor: asText, syncFocus: true },
      );

      await step(
        walk,
        8,
        "Down",
        browseUntilAction(nvda, /chimp/i, 20),
        [/An unnamed node contains:/i, "shark", "salmon", "frog", "chimp"],
        { anchor: asText.getByText(/chimp/i).first() },
      );

      await step(
        walk,
        9,
        "Tab to the answer choices; Space changes the first",
        sequenceActions(
          pressAction(nvda, "Tab"),
          pressAction(nvda, "Space"),
          pressAction(nvda, "Tab"),
          pressAction(nvda, "Tab"),
        ),
        [
          "A lineage — a species or group of organisms",
          "A common ancestor of several lineages",
          "A change in a trait",
          ROLE.checkbox,
          /checked/i,
          /not checked|unchecked/i,
        ],
        {
          anchor: page.getByRole("checkbox", {
            name: "A change in a trait",
          }),
        },
      );

      await step(
        walk,
        10,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Check", ROLE.button],
        { anchor: page.getByRole("button", { name: "Check" }) },
      );
    });
  });
});

async function runAssignmentFinishWalk(
  page: Page,
  nvda: Nvda,
  walk: WalkContext,
  link: string,
  email: string,
  mode: "practice" | "test",
): Promise<void> {
  await startWalk(page, nvda, link, { firstKey: "browse", walk });
  const assignmentHeading = page
    .getByRole("heading", { level: 1, name: "Homework: NJ by hand" })
    .first();
  const emailInput = page.getByRole("textbox", { name: "Email address" });
  const startButton = page.getByRole("button", { name: "Start", exact: true });
  const finishButton = page.getByRole("button", { name: "Finish", exact: true });

  await step(
    walk,
    1,
    "Down",
    browseNextAction(nvda),
    [ROLE.heading1, "Homework: NJ by hand"],
    { anchor: assignmentHeading },
  );

  await step(
    walk,
    2,
    "Down until “This assignment is graded”",
    browseUntilAction(nvda, /This assignment is graded/i, 8),
    [
      /Work through the joins and answer the graded tasks/i,
      /This assignment is graded/i,
    ],
    { anchor: page.getByText(/This assignment is graded/i).first() },
  );

  await step(
    walk,
    3,
    "Tab",
    pressAction(nvda, "Tab"),
    ["Email address", ROLE.edit],
    { anchor: emailInput },
  );

  await step(
    walk,
    4,
    `Type ${email}`,
    typeAction(nvda, email),
    [/\S/],
    { anchor: emailInput },
  );

  await step(
    walk,
    5,
    "Tab",
    pressAction(nvda, "Tab"),
    ["Start", ROLE.button],
    { anchor: startButton },
  );

  await step(
    walk,
    6,
    "Enter",
    async () => {
      await pressAction(nvda, "Enter")();
      await captureExternalAction(nvda, async () => {
        await expect(page.getByRole("button", { name: "Finish" })).toBeVisible({
          timeout: 30_000,
        });
      })();
    },
    [ROLE.heading1, "Homework: NJ by hand"],
    { anchor: assignmentHeading, syncFocus: true },
  );

  await step(
    walk,
    7,
    "Down through the working view",
    browseUntilAction(nvda, /Pick a cell on the matrix/i, 20),
    [
      mode === "practice"
        ? /Practice · 0 of 2 graded tasks answered/i
        : /Test · 0 of 2 graded tasks answered/i,
      /Graded task/i,
      /Predict the pair joined at step 1/i,
      /Pick a cell on the matrix or two leaves on a tree/i,
    ],
    {
      anchor: page
        .getByText(/Pick a cell on the matrix or two leaves on a tree/i)
        .first(),
    },
  );

  const firstCell = page
    .getByRole("gridcell", { name: /^[A-Z], [A-Z]: \d+\.\d{3}$/ })
    .first();
  await step(
    walk,
    8,
    "Tab into matrix",
    sequenceActions(
      tabToAction(page, nvda, firstCell, 60),
      pressAction(nvda, "ArrowRight"),
      pressAction(nvda, "ArrowDown"),
    ),
    [ROLE.grid, /[A-Z], [A-Z]: \d+\.\d{3}/],
    { anchor: firstCell },
  );

  await step(
    walk,
    9,
    "Tab through the workspace, then continue after the page order wraps",
    async () => {
      await pressAction(nvda, "Tab", 5)();
      await resetSequentialFocusToDocumentTop(page);
      await pressAction(nvda, "Tab")();
    },
    [
      "Concept",
      "Math",
      "Source code (AGPL-3.0)",
      "Licenses",
      "Accessibility report",
      "Finish",
      ROLE.button,
    ],
    { anchor: finishButton },
  );

  const completeHeading = page.getByRole("heading", {
    name: "Assignment complete",
  });
  await step(
    walk,
    10,
    "Enter",
    async () => {
      await pressAction(nvda, "Enter")();
      await captureExternalAction(nvda, async () => {
        await expect(completeHeading).toBeFocused({ timeout: 30_000 });
      })();
    },
    [ROLE.heading2, "Assignment complete"],
    { anchor: completeHeading, syncFocus: true },
  );

  await step(
    walk,
    11,
    "Down",
    browseNextAction(nvda),
    [
      mode === "practice"
        ? /Score: 0 of 3/i
        : /Your answers are recorded in the completion code/i,
    ],
    {
      anchor: page
        .getByText(/Score: 0 of 3|Your answers are recorded in the completion code/i)
        .first(),
    },
  );

  await step(
    walk,
    12,
    "Down",
    browseNextAction(nvda),
    [/Copy this code and paste it where your instructor collects answers:/i],
    { anchor: page.locator(".assess-finish-instructions") },
  );

  await step(
    walk,
    13,
    "Down",
    browseNextAction(nvda),
    [/NP1-[0-9A-Z-]+/],
    { anchor: page.locator(".assess-code") },
  );

  await step(
    walk,
    14,
    "Tab",
    pressAction(nvda, "Tab"),
    ["Copy code", ROLE.button],
    { anchor: page.getByRole("button", { name: "Copy code" }) },
  );
}

test.describe("Walk 8 — Assignment start → Finish, practice mode", () => {
  test("records NVDA speech for the practice-assignment walk", async ({
    page,
    nvda,
  }) => {
    await recordWalk(
      "Walk 8 — Assignment start → Finish, practice mode",
      nvda,
      async (walk) => {
        await runAssignmentFinishWalk(
          page,
          nvda,
          walk,
          PRACTICE_LINK,
          "sr.student8@example.edu",
          "practice",
        );
      },
    );
  });
});

test.describe("Walk 9 — Assignment start → Finish, test mode", () => {
  test("records NVDA speech for the test-assignment walk", async ({
    page,
    nvda,
  }) => {
    await recordWalk(
      "Walk 9 — Assignment start → Finish, test mode",
      nvda,
      async (walk) => {
        await runAssignmentFinishWalk(
          page,
          nvda,
          walk,
          TEST_LINK,
          "sr.student9@example.edu",
          "test",
        );
      },
    );
  });
});

test.describe("Walk 10 — Embed mode with ?embed", () => {
  test("records NVDA speech for the embed-mode walk", async ({ page, nvda }) => {
    await recordWalk("Walk 10 — Embed mode with ?embed", nvda, async (walk) => {
      await startWalk(page, nvda, EMBED_LINK, { firstKey: "browse", walk });

      const assignmentHeading = page
        .getByRole("heading", { level: 1, name: "Homework: NJ by hand" })
        .first();
      const emailInput = page.getByRole("textbox", { name: "Email address" });
      const openTab = page.getByRole("link", { name: "Open in a new tab" });

      await step(
        walk,
        1,
        "Down",
        browseNextAction(nvda),
        [ROLE.heading1, "Homework: NJ by hand"],
        { anchor: assignmentHeading },
      );

      await step(
        walk,
        2,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Email address", ROLE.edit],
        { anchor: emailInput },
      );

      await step(
        walk,
        3,
        "Type sr.embed@example.edu",
        typeAction(nvda, "sr.embed@example.edu"),
        [/\S/],
        { anchor: emailInput },
      );

      await step(
        walk,
        4,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Start", ROLE.button],
        { anchor: page.getByRole("button", { name: "Start", exact: true }) },
      );

      await step(
        walk,
        5,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Open in a new tab", ROLE.link],
        { anchor: openTab },
      );

      await step(
        walk,
        6,
        "Shift+Tab, then Enter",
        async () => {
          await pressAction(nvda, "Shift+Tab")();
          await pressAction(nvda, "Enter")();
          await captureExternalAction(nvda, async () => {
            await expect(page.getByRole("button", { name: "Finish" })).toBeVisible({
              timeout: 30_000,
            });
          })();
        },
        [ROLE.heading1, "Homework: NJ by hand"],
        { anchor: assignmentHeading, syncFocus: true },
      );

      await step(
        walk,
        7,
        "Down",
        browseNextAction(nvda),
        ["Homework: NJ by hand", /Practice · 0 of 2 graded tasks answered/i],
        {
          anchor: page
            .getByText(/Practice · 0 of 2 graded tasks answered/i)
            .first(),
        },
      );

      await step(
        walk,
        8,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Open in a new tab", ROLE.link],
        { anchor: openTab },
      );

      await step(
        walk,
        9,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Finish", ROLE.button],
        { anchor: page.getByRole("button", { name: "Finish", exact: true }) },
      );
    });
  });
});

test.describe("Walk 11 — Assignment inside an iframe", () => {
  test("records NVDA speech for the iframe assignment walk", async ({
    page,
    nvda,
  }) => {
    await recordWalk("Walk 11 — Assignment inside an iframe", nvda, async (walk) => {
      const embedUrl = new URL(EMBED_LINK, baseUrl()).toString();
      await startIframeWalk(page, nvda, embedUrl, {
        firstKey: "browse",
        walk,
      });
      const frame = page.frameLocator("iframe");

      const assignmentHeading = frame
        .getByRole("heading", { level: 1, name: "Homework: NJ by hand" })
        .first();
      const emailInput = frame.getByRole("textbox", { name: "Email address" });
      const openTab = frame.getByRole("link", { name: "Open in a new tab" });

      await step(
        walk,
        1,
        "Down",
        browseNextAction(nvda),
        [ROLE.frame, "Homework: NJ by hand", "Homework: NJ by hand — NeoPhylo"],
        { anchor: page.locator("iframe") },
      );

      await step(
        walk,
        2,
        "Tab into frame",
        pressAction(nvda, "Tab"),
        ["Email address", ROLE.edit],
        {
          anchor: emailInput,
          additionalNotes: () => frameActiveElementNote(frame),
        },
      );

      await step(
        walk,
        3,
        "Type sr.iframe@example.edu, then Tab",
        sequenceActions(
          typeAction(nvda, "sr.iframe@example.edu"),
          pressAction(nvda, "Tab"),
        ),
        ["Start", ROLE.button],
        { anchor: frame.getByRole("button", { name: "Start", exact: true }) },
      );

      await step(
        walk,
        4,
        "Enter",
        async () => {
          await pressAction(nvda, "Enter")();
          await captureExternalAction(nvda, async () => {
            await expect(frame.getByRole("button", { name: "Finish" })).toBeVisible({
              timeout: 30_000,
            });
          })();
        },
        [ROLE.heading1, "Homework: NJ by hand"],
        { anchor: assignmentHeading, syncFocus: true },
      );

      await step(
        walk,
        5,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Open in a new tab", ROLE.link],
        { anchor: openTab },
      );

      await step(
        walk,
        6,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Finish", ROLE.button],
        { anchor: frame.getByRole("button", { name: "Finish", exact: true }) },
      );

      const completeHeading = frame.getByRole("heading", {
        name: "Assignment complete",
      });
      await step(
        walk,
        7,
        "Enter",
        async () => {
          await pressAction(nvda, "Enter")();
          await captureExternalAction(nvda, async () => {
            await expect(completeHeading).toBeFocused({ timeout: 30_000 });
          })();
        },
        [ROLE.heading2, "Assignment complete"],
        { anchor: completeHeading, syncFocus: true },
      );

      await step(
        walk,
        8,
        "Down",
        browseNextAction(nvda),
        [/Score: 0 of 3/i],
        { anchor: frame.getByText(/Score: 0 of 3/i).first() },
      );

      await step(
        walk,
        9,
        "Down",
        browseNextAction(nvda),
        [/Copy this code and paste it where your instructor collects answers:/i],
        { anchor: frame.locator(".assess-finish-instructions") },
      );

      await step(
        walk,
        10,
        "Down",
        browseNextAction(nvda),
        [/NP1-[0-9A-Z-]+/],
        { anchor: frame.locator(".assess-code") },
      );

      await step(
        walk,
        11,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Copy code", ROLE.button],
        { anchor: frame.getByRole("button", { name: "Copy code" }) },
      );
    });
  });
});

test.describe("Walk 12 — Grade page, CSV loading and results", () => {
  test("records NVDA speech for the grade-page walk", async ({ page, nvda }) => {
    await recordWalk("Walk 12 — Grade page, CSV loading and results", nvda, async (walk) => {
      await startWalk(page, nvda, "/?grade", { firstKey: "browse", walk });

      await step(
        walk,
        1,
        "Down",
        browseNextAction(nvda),
        [ROLE.heading1, "Grade"],
        { anchor: page.getByRole("heading", { level: 1, name: "Grade" }) },
      );

      await step(
        walk,
        2,
        "Down",
        browseNextAction(nvda),
        [
          /Student data stays in the instructor's browser/i,
          /nothing is uploaded or stored/i,
        ],
        {
          anchor: page
            .getByText(/Student data stays in the instructor's browser/i)
            .first(),
        },
      );

      await step(
        walk,
        3,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Assignment link", ROLE.edit],
        { anchor: page.getByRole("textbox", { name: "Assignment link" }) },
      );

      await step(
        walk,
        4,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Load assignment", ROLE.button],
        { anchor: page.getByRole("button", { name: "Load assignment" }) },
      );

      const fileInput = page.locator(
        'input[aria-label="Choose assignment and CSV files"]',
      );
      await step(
        walk,
        5,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Choose assignment and CSV files", /button|edit/i],
        { anchor: fileInput },
      );

      const loadStatus = page.locator("main > .grade-status");
      await step(
        walk,
        6,
        "Choose the two files below",
        captureExternalAction(nvda, async () => {
          await fileInput.setInputFiles([
            join(CAPTURED, "bio101-nj-hw1.neophylo-assignment.json"),
            join(CAPTURED, "moodle-responses.csv"),
          ]);
          await expect(loadStatus).toHaveText(
            "Loaded moodle-responses.csv. Confirm the columns before grading.",
            { timeout: 30_000 },
          );
        }),
        [
          /Loaded moodle-responses\.csv/i,
          /Confirm the columns before grading/i,
        ],
        { anchor: fileInput },
      );

      await step(
        walk,
        7,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Student ID column", "Email address — column 3", ROLE.comboBox],
        { anchor: page.getByRole("combobox", { name: "Student ID column" }) },
      );

      await step(
        walk,
        8,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Completion-code column", "Response 1 — column 9", ROLE.comboBox],
        {
          anchor: page.getByRole("combobox", {
            name: "Completion-code column",
          }),
        },
      );

      await step(
        walk,
        9,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Scoring rule", ROLE.comboBox],
        { anchor: page.getByRole("combobox", { name: "Scoring rule" }) },
      );

      await step(
        walk,
        10,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Grade responses", ROLE.button],
        { anchor: page.getByRole("button", { name: "Grade responses" }) },
      );

      const gradeStatus = page.locator("main > .grade-status");
      await step(
        walk,
        11,
        "Enter",
        async () => {
          await pressAction(nvda, "Enter")();
          await captureExternalAction(nvda, async () => {
            await expect(gradeStatus).toHaveText(/Grading complete: 3 students/, {
              timeout: 30_000,
            });
          })();
        },
        [/Grading complete: 3 students/i],
        { anchor: page.getByRole("button", { name: "Grade responses" }) },
      );

      await step(
        walk,
        12,
        "Tab to results",
        pressAction(nvda, "Tab"),
        ["Scrollable grading results", ROLE.region],
        {
          anchor: page.getByRole("region", {
            name: "Scrollable grading results",
          }),
        },
      );

      await step(
        walk,
        13,
        "Down through the first row",
        browseUntilAction(nvda, /first correct, final correct/i, 20),
        [
          "ana.lopez@uni.example",
          "3 / 3",
          /first correct, final correct/i,
          /none/i,
        ],
        {
          anchor: page.getByRole("rowheader", {
            name: "ana.lopez@uni.example",
          }),
        },
      );

      await step(
        walk,
        14,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Download results CSV", ROLE.button],
        { anchor: page.getByRole("button", { name: "Download results CSV" }) },
      );
    });
  });
});

test.describe("Walk 13 — Header at 1920×1080, full icon tray", () => {
  test("records NVDA speech for the wide-header walk", async ({ page, nvda }) => {
    await recordWalk("Walk 13 — Header at 1920×1080, full icon tray", nvda, async (walk) => {
      await startWalk(page, nvda, "/?lesson=nj-basics", {
        viewport: { width: 1920, height: 1080 },
        firstKey: "tab",
        walk,
      });
      const nav = page.getByRole("navigation", { name: "Header navigation" });

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED, {
        anchor: skipLink(page),
      });

      const tray = [
        nav.getByRole("button", { name: "Lessons", exact: true }),
        nav.getByRole("button", { name: "Library", exact: true }),
        nav.getByRole("link", { name: "Labs", exact: true }),
        nav.getByRole("link", { name: "Reading trees", exact: true }),
        nav.getByRole("button", { name: "Guides", exact: true }),
      ];
      await step(
        walk,
        2,
        "Tab through tray",
        tabThrough(page, nvda, tray, 5),
        [
          "Lessons",
          /current page/i,
          "Library",
          "Labs",
          "Reading trees",
          "Guides",
        ],
      );

      const guides = nav.getByRole("button", { name: "Guides" });
      const menu = page.getByRole("menu", { name: "Guides" });
      await step(
        walk,
        3,
        "Enter on “Guides”",
        async () => {
          await pressAction(nvda, "Enter")();
          await expect(menu).toBeVisible();
        },
        ["Coming from PHYLIP?, 1 of 2"],
        {
          anchor: menu.getByRole("menuitem", { name: "Coming from PHYLIP?" }),
          syncFocus: true,
        },
      );

      await step(
        walk,
        4,
        "Escape",
        async () => {
          await pressAction(nvda, "Escape")();
          await expect(menu).toHaveCount(0);
          await expect(guides).toBeFocused();
        },
        ["Guides", ROLE.button],
        { anchor: guides },
      );

      await step(
        walk,
        5,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Dark mode", ROLE.toggleButton, /not pressed/i],
        { anchor: page.getByRole("button", { name: "Dark mode" }).first() },
      );

      const mode = page.getByRole("radiogroup", { name: "Mode" });
      const lesson = mode.getByRole("radio", { name: "Lesson" });
      await step(
        walk,
        6,
        "Tab to Mode",
        tabToAction(page, nvda, lesson, 8),
        ["Mode", "Lesson", /checked/i, ROLE.radio],
      );
    });
  });
});

test.describe("Walk 14 — Header at 1024×768, medium header", () => {
  test("records NVDA speech for the medium-header walk", async ({ page, nvda }) => {
    await recordWalk("Walk 14 — Header at 1024×768, medium header", nvda, async (walk) => {
      await startWalk(page, nvda, "/?lesson=nj-basics", {
        viewport: { width: 1024, height: 768 },
        firstKey: "tab",
        walk,
      });
      const nav = page.getByRole("navigation", { name: "Header navigation" });

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED, {
        anchor: skipLink(page),
      });

      const tray = [
        nav.getByRole("button", { name: "Lessons", exact: true }),
        nav.getByRole("button", { name: "Library", exact: true }),
        nav.getByRole("button", { name: "More", exact: true }),
      ];
      await step(
        walk,
        2,
        "Tab through tray",
        tabThrough(page, nvda, tray, 5),
        ["Lessons", /current page/i, "Library", "More"],
      );

      const more = nav.getByRole("button", { name: "More" });
      const menu = page.getByRole("menu", { name: "More" });
      await step(
        walk,
        3,
        "Enter on “More”",
        async () => {
          await pressAction(nvda, "Enter")();
          await expect(menu).toBeVisible();
        },
        ["Coming from PHYLIP?, 1 of 5"],
        {
          anchor: menu.getByRole("menuitem", { name: "Coming from PHYLIP?" }),
          syncFocus: true,
        },
      );

      await step(
        walk,
        4,
        "Escape",
        async () => {
          await pressAction(nvda, "Escape")();
          await expect(menu).toHaveCount(0);
          await expect(more).toBeFocused();
        },
        ["More", ROLE.button],
        { anchor: more },
      );

      await step(
        walk,
        5,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Dark mode", ROLE.toggleButton, /not pressed/i],
        { anchor: page.getByRole("button", { name: "Dark mode" }).first() },
      );

      const mode = page.getByRole("radiogroup", { name: "Mode" });
      const lesson = mode.getByRole("radio", { name: "Lesson" });
      await step(
        walk,
        6,
        "Tab to Mode",
        tabToAction(page, nvda, lesson, 8),
        ["Mode", "Lesson", /checked/i, ROLE.radio],
      );
    });
  });
});

test.describe("Walk 15 — Header at 768×1024, narrow header", () => {
  test("records NVDA speech for the narrow-header walk", async ({ page, nvda }) => {
    await recordWalk("Walk 15 — Header at 768×1024, narrow header", nvda, async (walk) => {
      await startWalk(page, nvda, "/?lesson=nj-basics", {
        viewport: { width: 768, height: 1024 },
        firstKey: "tab",
        walk,
      });
      const nav = page.getByRole("navigation", { name: "Header navigation" });

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED, {
        anchor: skipLink(page),
      });

      const tray = [
        nav.getByRole("button", { name: "Lessons", exact: true }),
        nav.getByRole("button", { name: "More", exact: true }),
      ];
      await step(
        walk,
        2,
        "Tab through tray",
        tabThrough(page, nvda, tray, 5),
        ["Lessons", /current page/i, "More"],
      );

      const more = nav.getByRole("button", { name: "More" });
      const menu = page.getByRole("menu", { name: "More" });
      await step(
        walk,
        3,
        "Enter on “More”",
        async () => {
          await pressAction(nvda, "Enter")();
          await expect(menu).toBeVisible();
        },
        ["Coming from PHYLIP?, 1 of 10"],
        {
          anchor: menu.getByRole("menuitem", { name: "Coming from PHYLIP?" }),
          syncFocus: true,
        },
      );

      await step(
        walk,
        4,
        "ArrowDown nine times",
        pressAction(nvda, "ArrowDown", 9),
        [
          "Coming from MEGA?",
          "Labs",
          "Library",
          "Reading trees",
          "Take the tour",
          "Licenses",
          "Source code",
          "Accessibility report",
          "Help",
        ],
        { anchor: menu.getByRole("menuitem", { name: "Help" }) },
      );

      await step(
        walk,
        5,
        "Escape",
        async () => {
          await pressAction(nvda, "Escape")();
          await expect(menu).toHaveCount(0);
          await expect(more).toBeFocused();
        },
        ["More", ROLE.button],
        { anchor: more },
      );

      await step(
        walk,
        6,
        "Tab",
        pressAction(nvda, "Tab"),
        ["Dark mode", ROLE.toggleButton, /not pressed/i],
        { anchor: page.getByRole("button", { name: "Dark mode" }).first() },
      );

      const mode = page.getByRole("radiogroup", { name: "Mode" });
      const lesson = mode.getByRole("radio", { name: "Lesson" });
      await step(
        walk,
        7,
        "Tab to Mode",
        tabToAction(page, nvda, lesson, 8),
        ["Mode", "Lesson", /checked/i, ROLE.radio],
      );
    });
  });
});

test.describe("Walk 16 — Header at 360×740 and phone sheet", () => {
  test.use({ hasTouch: true });

  test("records NVDA speech for the phone-sheet walk", async ({ page, nvda }) => {
    await recordWalk(
      "Walk 16 — Header at 360×740 and phone sheet",
      nvda,
      async (walk) => {
        await startWalk(page, nvda, "/?lesson=nj-basics", {
          viewport: { width: 360, height: 740 },
          firstKey: "tab",
          walk,
        });

        await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED, {
          anchor: skipLink(page),
        });

        await step(
          walk,
          2,
          "Tab",
          pressAction(nvda, "Tab"),
          ["Menu", ROLE.button, /collapsed|not expanded|expanded false/i],
          {
            anchor: page
              .getByRole("button", { name: "Menu", exact: true })
              .first(),
          },
        );

        const sheet = page.getByRole("dialog", { name: "Menu" });
        await step(
          walk,
          3,
          "Enter",
          async () => {
            await pressAction(nvda, "Enter")();
            await expect(sheet).toBeVisible();
          },
          ["Menu", ROLE.dialog, "Close menu"],
          {
            anchor: sheet.getByRole("button", { name: "Close menu" }),
            syncFocus: true,
          },
        );

        const tile = (name: string) =>
          sheet
            .getByRole("button", { name, exact: true })
            .or(sheet.getByRole("link", { name, exact: true }))
            .first();
        const tiles = [
          "Lessons",
          "Guides",
          "Library",
          "Labs",
          "Reading trees",
          "Settings",
          "Take the tour",
          "Licenses",
          "Source code",
          "Accessibility report",
          "Help",
        ].map((name) => tile(name));
        await step(
          walk,
          4,
          "Tab through tiles",
          tabThrough(page, nvda, tiles, 8),
          [
            "Lessons",
            "Guides",
            "Library",
            "Labs",
            "Reading trees",
            "Settings",
            "Take the tour",
            "Licenses",
            "Source code",
            "Accessibility report",
            "Help",
          ],
        );

        const mode = sheet.getByRole("radiogroup", { name: "Mode", exact: true });
        const modeLesson = mode.getByRole("radio", { name: "Lesson" });
        await step(
          walk,
          5,
          "Tab to Mode row",
          tabToAction(page, nvda, modeLesson, 8),
          ["Mode", "Lesson", /checked/i, ROLE.radio],
        );

        const dark = sheet.getByRole("radiogroup", { name: "Dark mode" });
        const darkOff = dark.getByRole("radio", { name: "Off" });
        await step(
          walk,
          6,
          "Tab to Dark mode row",
          tabToAction(page, nvda, darkOff, 8),
          ["Dark mode", "Off", /checked/i, ROLE.radio],
        );

        const presenter = sheet.getByRole("radiogroup", {
          name: "Presenter mode",
        });
        const presenterOff = presenter.getByRole("radio", { name: "Off" });
        await step(
          walk,
          7,
          "Tab to Presenter row",
          tabToAction(page, nvda, presenterOff, 8),
          ["Presenter mode", "Off", /checked/i, ROLE.radio],
        );

        await step(
          walk,
          8,
          "Tab 12 more times",
          async () => {
            for (let i = 0; i < 12; i += 1) {
              await nvda.press("Tab", { capture: true });
              const inside = await sheet.evaluate((el) =>
                el.ownerDocument.activeElement === null
                  ? false
                  : el.contains(el.ownerDocument.activeElement),
              );
              if (!inside) {
                throw new Error(`focus left the phone sheet on Tab ${i + 1}`);
              }
            }
          },
          ["Close menu", ROLE.button],
          { anchor: sheet },
        );

        const lessonsSheet = page.getByRole("dialog", { name: "Lessons" });
        await step(
          walk,
          9,
          "Shift+Tab to “Lessons”, Enter, then `Tab`",
          async () => {
            await tabToAction(page, nvda, tile("Lessons"), 20, "Shift+Tab")();
            await pressAction(nvda, "Enter")();
            await expect(lessonsSheet).toBeVisible();
            await pressAction(nvda, "Tab")();
          },
          [
            "Lessons",
            ROLE.dialog,
            "Back",
            "Neighbor-Joining, by hand",
            "How Neighbor-Joining works",
            /current page/i,
          ],
          {
            anchor: lessonsSheet.locator(".phone-sheet-pick").first(),
            syncFocus: true,
          },
        );

        const menuSheet = page.getByRole("dialog", { name: "Menu" });
        await step(
          walk,
          10,
          "Enter on Back",
          async () => {
            const back = lessonsSheet.getByRole("button", { name: "Back" });
            await tabToAction(page, nvda, back, 12)();
            await expect(back).toBeFocused();
            await pressAction(nvda, "Enter")();
            await expect(menuSheet).toBeVisible();
          },
          ["Lessons", ROLE.button, /current page/i],
          { anchor: tile("Lessons"), syncFocus: true },
        );

        const menuButton = page.getByRole("button", {
          name: "Menu",
          exact: true,
        });
        await step(
          walk,
          11,
          "Escape",
          async () => {
            await pressAction(nvda, "Escape")();
            await expect(menuSheet).toHaveCount(0);
            await expect(menuButton).toBeFocused();
          },
          ["Menu", ROLE.button, /collapsed|not expanded|expanded false/i],
          { anchor: menuButton },
        );
      },
      "Touch emulation is requested with Playwright `hasTouch: true`. Guidepup sends the walk's keyboard commands; it does not synthesize touch input.",
    );
  });
});
