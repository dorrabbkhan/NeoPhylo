// Accessibility-tree walks for docs/accessibility/sr-script.md (v1.5
// Task 13 follow-up). Each describe mirrors one screen-reader walk.
// Focus-mode keys are real key presses; browse-mode-only reading steps
// are pinned against roles, names and order in the browser accessibility
// tree. Nothing here drives or reproduces NVDA speech.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { waitForApp } from "./helpers";
import {
  expectAriaOrder,
  expectAriaRadioState,
  expectFinishReadingOrder,
  expectFocused,
  expectFocusInside,
  expectNativeRadioState,
  resetFocusToDocumentTop,
  tabIntoMatrix,
  tabTo,
} from "./sr-walks.helpers";

test.setTimeout(120_000);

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

function skipLink(page: Page) {
  return page.getByRole("link", { name: "Skip to content" });
}

async function openLesson(page: Page, url = "/?lesson=nj-basics") {
  await page.goto(url);
  await waitForApp(page);
}

test.describe("Walk 1 — Lesson", () => {
  test("keyboard and reading order mirror the lesson walk", async ({
    page,
  }) => {
    await openLesson(page);

    // Walk 1 step 1
    await page.keyboard.press("Tab");
    const skip = skipLink(page);
    await expectFocused(skip, "Skip to content");
    await expect(skip).toHaveRole("link");

    // Walk 1 step 2
    await page.keyboard.press("Enter");
    const lesson = page.locator("#lesson-content");
    await expect(lesson).toBeFocused();
    await expect(lesson).toContainText(
      /Neighbor-Joining starts from the distance matrix/,
    );

    // Walk 1 step 3
    await expectAriaOrder(
      lesson,
      [
        /Neighbor-Joining starts from the distance matrix/,
        /Pick a cell in the matrix/,
        '- grid "Distance matrix"',
      ],
      "Walk 1 step 3 lesson reading order",
    );

    // Walk 1 step 4
    const title = page.getByRole("heading", {
      level: 1,
      name: "How Neighbor-Joining works",
    });
    await expect(title).toBeVisible();
    await expect
      .poll(async () =>
        title.evaluate(
          (el) =>
            el.closest("header") !== null &&
            el.closest("#lesson-content") === null,
        ),
      )
      .toBe(true);
    await resetFocusToDocumentTop(page);
    // Browser focus has no browse caret: this first Tab is the tree-test
    // equivalent of NVDA's Ctrl+Home landing directly on the skip link.
    await page.keyboard.press("Tab");
    await expectFocused(skip, "Skip to content");
    await page.keyboard.press("Enter");
    await expect(lesson).toBeFocused();

    // Walk 1 step 5
    await expect(
      page.getByRole("grid", { name: "Distance matrix" }),
    ).toBeVisible();
    const firstCell = page.getByRole("gridcell", { name: "A, A: 0.000" });
    await tabTo(page, firstCell, 10);
    await expectFocused(firstCell, "A, A: 0.000");
    await expect(firstCell).toHaveRole("gridcell");

    // Walk 1 step 6
    const moves: readonly (readonly [string, string])[] = [
      ["ArrowDown", "B, A: 0.259"],
      ["ArrowDown", "C, A: 0.462"],
      ["ArrowRight", "C, B: 0.555"],
      ["ArrowRight", "C, C: 0.000"],
      ["ArrowRight", "C, D: 0.205"],
    ];
    for (const [key, name] of moves) {
      await page.keyboard.press(key);
      await expectFocused(page.getByRole("gridcell", { name }), name);
    }

    // Walk 1 step 7
    await page.keyboard.press("Enter");
    const promptCard = page.locator(".prompt-card");
    await expect(promptCard).toHaveAttribute("aria-live", "polite");
    await expect(promptCard).toContainText(/Correct/);
    const next = page.getByRole("button", { name: "Next step" });
    await expect(next).toBeEnabled();

    // Walk 1 step 8
    const stepStatus = page.locator(".stepper-status");
    await expect(stepStatus).toHaveText(/step 0 of 4/);
    await page.keyboard.press("Tab");
    const concept = page.getByRole("button", { name: "Concept" });
    await expectFocused(concept, "Concept");
    const explainMode = page.getByRole("group", {
      name: "Explanation mode",
    });
    await expect(concept).toHaveAttribute("aria-pressed", "true");
    await expect(
      explainMode.getByRole("button", { name: "Math" }),
    ).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("ArrowRight");
    await expect(stepStatus).toHaveText(/step 1 of 4/);
    // A browser key press reaches the app's global stepper handler; NVDA's
    // browse-mode ArrowRight instead reads one character. Return to the
    // NVDA-observed pre-arrow state so the rest of this pin mirrors the script.
    await page.keyboard.press("ArrowLeft");
    await expect(stepStatus).toHaveText(/step 0 of 4/);

    // Walk 1 step 9
    await page.keyboard.press("Tab");
    const math = explainMode.getByRole("button", { name: "Math" });
    await expectFocused(math, "Math");
    await expect(math).toHaveAttribute("aria-pressed", "false");
    const stepper = page.getByRole("group", { name: "Trace stepper" });
    const previous = stepper.getByRole("button", { name: "Previous step" });
    await expect(previous).toBeDisabled();
    const play = stepper.getByRole("button", { name: "Play" });
    await page.keyboard.press("Tab");
    await expectFocused(play, "Play");
    await page.keyboard.press("Tab");
    await expectFocused(next, "Next step");
    await expect(next).toBeEnabled();
    await page.keyboard.press("Enter");
    await expect(stepStatus).toHaveText(/step 1 of 4/);

    // Walk 1 step 10
    await expect(
      page.getByRole("img", { name: "True tree", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Inferred tree", exact: true }),
    ).toBeVisible();
  });
});

test.describe("Walk 2 — Sandbox", () => {
  test("sandbox controls and dataset sheet mirror the walk", async ({
    page,
  }) => {
    await openLesson(page, "/");

    // Walk 2 step 1
    await page.keyboard.press("Tab");
    await expectFocused(skipLink(page), "Skip to content");

    // Walk 2 step 2
    const lessonRadio = page.getByRole("radio", { name: "Lesson" });
    await tabTo(page, lessonRadio);
    const mode = page.getByRole("radiogroup", { name: "Mode" });
    await expectAriaRadioState(mode, [
      ["Lesson", true],
      ["Sandbox", false],
    ]);
    await expectFocused(lessonRadio, "Lesson");

    // Walk 2 step 3
    await page.keyboard.press("Tab");
    const sandboxRadio = page.getByRole("radio", { name: "Sandbox" });
    await expectFocused(sandboxRadio, "Sandbox");
    await page.keyboard.press("Space");
    await expect(sandboxRadio).toHaveAttribute("aria-checked", "true");
    await expect(lessonRadio).toHaveAttribute("aria-checked", "false");
    const explanation = page.locator(".explain-body");
    await expect(explanation).toHaveAttribute("aria-live", "polite");
    await expect(explanation).toHaveText(
      /C and D are joined next: they have the lowest Q/,
    );

    // Walk 2 step 4
    const paste = page.getByRole("textbox", {
      name: "Paste sequences or a tree",
    });
    await tabTo(page, paste, 20);
    await expectFocused(paste, "Paste sequences or a tree");
    await expect(paste).toHaveValue("");

    // Walk 2 step 5
    await page.keyboard.press("Tab");
    const importButton = page.getByRole("button", {
      name: "Import",
      exact: true,
    });
    await expectFocused(importButton, "Import");
    await expect(importButton).toBeEnabled();

    // Walk 2 step 6
    const gapGroup = page.getByRole("group", { name: "Gap treatment" });
    await expect(gapGroup).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expectFocused(paste, "Paste sequences or a tree");
    await page.keyboard.press("Shift+Tab");
    await expectFocused(
      page.getByRole("button", { name: "Weak-support example (DNA)" }),
      "Weak-support example (DNA)",
    );
    await page.keyboard.press("Shift+Tab");
    await expectFocused(
      page.getByRole("button", { name: "Cytochrome c (protein)" }),
      "Cytochrome c (protein)",
    );
    await page.keyboard.press("Shift+Tab");
    await expectFocused(
      page.getByRole("tab", { name: "Sequences or tree" }),
      "Sequences or tree",
    );
    const pairwise = gapGroup.getByRole("radio", {
      name: "Pairwise deletion",
    });
    await page.keyboard.press("Shift+Tab");
    await expectFocused(pairwise, "Pairwise deletion");
    await expectNativeRadioState(gapGroup, [
      ["Pairwise deletion", true],
      ["Complete deletion", false],
      ["Partial deletion", false],
    ]);
    await page.keyboard.press("ArrowDown");
    await expect(
      gapGroup.getByRole("radio", { name: "Complete deletion" }),
    ).toBeChecked();
    await page.keyboard.press("ArrowDown");
    await expect(
      gapGroup.getByRole("radio", { name: "Partial deletion" }),
    ).toBeChecked();
    await page.keyboard.press("ArrowUp");
    await expect(
      gapGroup.getByRole("radio", { name: "Complete deletion" }),
    ).toBeChecked();
    await page.keyboard.press("ArrowUp");
    await expect(pairwise).toBeChecked();

    // Walk 2 step 7
    const openDataset = page.getByRole("button", { name: /Open dataset/ });
    await tabTo(page, openDataset, 30);
    await expectFocused(openDataset, /Open dataset/);
    await expect(openDataset).toBeEnabled();

    // Walk 2 step 8
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Open dataset" });
    await expect(dialog).toBeVisible();
    await expectFocusInside(dialog);

    // Walk 2 step 9
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expectFocused(openDataset, /Open dataset/);
  });
});

test.describe("Walk 3 — Library", () => {
  test("library reading order, filters and card actions mirror the walk", async ({
    page,
  }) => {
    await page.goto("/?library");
    const main = page.locator("main");
    await expect(
      page.getByRole("heading", { level: 1, name: "Library" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 3 step 1
    await expectAriaOrder(
      main,
      [
        '- link "Back to NeoPhylo"',
        '- link "Instructor guide"',
        '- link "Exercise editor"',
        '- heading "Library" [level=1]',
      ],
      "Walk 3 step 1 header order",
    );

    // Walk 3 step 2
    for (const name of [
      "Lessons",
      "Tree reading",
      "PHYLIP labs",
      "MEGA labs",
      "Datasets",
    ]) {
      const box = page.getByRole("checkbox", { name, exact: true });
      await tabTo(page, box, 25);
      await expectFocused(box, name);
      await expect(box).toBeChecked();
    }
    const level = page.getByRole("combobox", { name: "Level" });
    await tabTo(page, level, 8);
    await expectFocused(level, "Level");
    await expect(level).toHaveValue("all");
    const short = page.getByRole("checkbox", { name: "≤ 30 min" });
    await tabTo(page, short, 5);
    await expectFocused(short, "≤ 30 min");
    await expect(short).not.toBeChecked();

    // Walk 3 step 3
    const firstCard = page.locator(".lib-card").first();
    const cardTitle = firstCard.getByRole("heading", {
      level: 3,
      name: "Neighbor-Joining, by hand",
    });
    await expect(cardTitle).toBeVisible();
    await expect(cardTitle.locator("a")).toHaveCount(0);
    await expectAriaOrder(
      main,
      [
        '- heading "Lessons" [level=2]',
        '- heading "Neighbor-Joining, by hand" [level=3]',
      ],
      "Walk 3 step 3 section heading before card heading",
    );

    // Walk 3 step 4
    await expectAriaOrder(
      firstCard,
      [
        "- paragraph: Lesson Intro",
        "- paragraph: About 20 min",
        "- listitem: Predict which pair Neighbor-Joining joins from a small distance matrix",
      ],
      "Walk 3 step 4 first card metadata",
    );

    // Walk 3 step 5
    await expect(
      firstCard.getByRole("link", { name: "Answer key" }),
    ).toBeVisible({ timeout: 15_000 });
    for (const name of [
      "Open lesson",
      "In-app worksheet",
      "Paper worksheet",
      "Answer key",
      "Make an assignment",
    ]) {
      const action = firstCard.getByRole("link", { name, exact: true });
      await tabTo(page, action, 35);
      await expectFocused(action, name);
    }

    // Walk 3 step 6
    await page.keyboard.press("Tab");
    const copyText = firstCard.getByRole("button", {
      name: "Copy assignment text",
    });
    await expectFocused(copyText, "Copy assignment text");
    await expect(copyText).toHaveAttribute("aria-expanded", "false");

    // Walk 3 step 7
    const settingsSummary = page
      .locator(".lib-settings-details > summary")
      .first();
    await tabTo(page, settingsSummary, 240);
    await expectFocused(settingsSummary, /Settings \(\d+ options\)/);
    const settingsDetails = page.locator(".lib-settings-details").first();
    await expect(settingsDetails).toHaveJSProperty("open", false);
  });
});

test.describe("Walk 4 — Labs", () => {
  test("lab card and lab page mirror the walk", async ({ page }) => {
    await page.goto("/?labs");
    const main = page.locator("main");
    await expect(
      page.getByRole("heading", { level: 1, name: "Labs" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 4 step 1
    await expectAriaOrder(
      main,
      [
        '- link "Back to NeoPhylo"',
        '- link "Instructor guide"',
        '- link "Exercise editor"',
        '- heading "Labs" [level=1]',
      ],
      "Walk 4 step 1 header order",
    );

    // Walk 4 step 2
    const firstCard = page.locator(".lib-card").first();
    const title = firstCard.getByRole("heading", {
      level: 3,
      name: "dnadist → neighbor (F84)",
    });
    await expect(title).toBeVisible();
    await expect(title.locator("a")).toHaveCount(0);
    await expectAriaOrder(
      main,
      [
        '- heading "PHYLIP labs" [level=2]',
        '- heading "dnadist → neighbor (F84)" [level=3]',
      ],
      "Walk 4 step 2 section heading before card heading",
    );

    // Walk 4 step 3
    await expectAriaOrder(
      firstCard,
      [
        "- paragraph: PHYLIP lab",
        "- code: dnadist",
        "- code: neighbor",
        "- paragraph: About 25 min",
        "- listitem: Run dnadist's F84 distances",
      ],
      "Walk 4 step 3 first lab metadata",
    );

    // Walk 4 step 4
    const openLab = firstCard.getByRole("link", { name: "Open lab" });
    await tabTo(page, openLab, 45);
    await expectFocused(openLab, "Open lab");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "dnadist → neighbor (F84)",
      }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 4 step 5
    const loadLab = page.getByRole("link", { name: "Load this lab" });
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Back to NeoPhylo" }),
      "Back to NeoPhylo",
    );
    await page.keyboard.press("Tab");
    await expectFocused(
      page.locator(".lab-page-head").getByRole("link", { name: "Labs" }),
      "Labs",
    );
    await page.keyboard.press("Tab");
    await expectFocused(loadLab, "Load this lab");

    // Walk 4 step 6
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Exercise file" }),
      "Exercise file",
    );
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("button", { name: "Print handout" }),
      "Print handout",
    );

    // Walk 4 step 7
    const settings = page.getByRole("region", {
      name: "PHYLIP defaults and the matching NeoPhylo settings",
    });
    await page.keyboard.press("Tab");
    await expectFocused(settings);
    await expect(settings.locator("table").first()).toBeVisible();

    // Walk 4 step 8
    await expectAriaOrder(
      settings,
      [
        /columnheader "Option"/,
        /columnheader "PHYLIP default"/,
        /columnheader "NeoPhylo"/,
        /dnadist D — Distance/,
        /Correction: F84/,
      ],
      "Walk 4 step 8 settings table",
    );
  });
});

test.describe("Walk 5 — Instructor guide", () => {
  test("guide actions and class plans mirror the walk", async ({ page }) => {
    await page.goto("/?guide");
    const main = page.locator("main");
    await expect(
      page.getByRole("heading", { level: 1, name: "Instructor guide" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 5 step 1
    await expectAriaOrder(
      main,
      [
        '- link "Back to NeoPhylo"',
        '- link "Library"',
        '- link "Labs"',
        '- heading "Instructor guide" [level=1]',
      ],
      "Walk 5 step 1 header order",
    );

    // Walk 5 step 2. Browser focus has no browse caret; focusing the first
    // control after the h1 puts sequential focus where NVDA's h1 browse-caret
    // position implies before the backward traversal.
    const library = page
      .locator(".guide-nav-links")
      .getByRole("link", { name: "Library" });
    const labs = page
      .locator(".guide-nav-links")
      .getByRole("link", { name: "Labs" });
    const print = page.getByRole("button", { name: "Print guide" });
    await print.focus();
    await page.keyboard.press("Shift+Tab");
    await expectFocused(labs, "Labs");
    await page.keyboard.press("Shift+Tab");
    await expectFocused(library, "Library");
    await page.keyboard.press("Shift+Tab");
    await expectFocused(
      page.getByRole("link", { name: "Back to NeoPhylo" }),
      "Back to NeoPhylo",
    );

    // Walk 5 step 3
    await page.keyboard.press("Tab");
    await expectFocused(library, "Library");

    // Walk 5 step 4
    await page.keyboard.press("Tab");
    await expectFocused(labs, "Labs");

    // Walk 5 step 5
    await page.keyboard.press("Tab");
    await expectFocused(print, "Print guide");
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", {
        name: "Accessibility Conformance Report for NeoPhylo v1.5",
      }),
      "Accessibility Conformance Report for NeoPhylo v1.5",
    );

    // Walk 5 step 6
    const organisation = page.getByRole("region", {
      name: "How NeoPhylo is organised",
    });
    await expectAriaOrder(
      organisation,
      [
        /sandbox/,
        /Lessons/,
        /Labs/,
        /library/i,
        /reading trees/,
        /Worksheets/,
        /Answer keys/,
        /editor/i,
      ],
      "Walk 5 step 6 organisation section",
    );

    // Walk 5 step 7
    const plan = page.getByRole("list", { name: /50-minute class plan/ });
    await expect(plan).toBeVisible();
    const firstPlanLink = plan.getByRole("link").first();
    await tabTo(page, firstPlanLink, 40);
    await expectFocused(firstPlanLink, /\S+ — \d+ min/);
    await expect
      .poll(async () => plan.evaluate((el) => el.tagName))
      .toBe("OL");
    const planItems = plan.getByRole("listitem");
    const planItemCount = await planItems.count();
    expect(planItemCount).toBeGreaterThan(0);
    for (let i = 0; i < planItemCount; i += 1) {
      await expect(planItems.nth(i).getByRole("link")).toHaveAccessibleName(
        /\S+ — \d+ min/,
      );
    }

    // Walk 5 step 8
    await expect(
      page.getByText(/Total: 50 min/).first(),
    ).toBeVisible();
    await expect(page.getByText(/Total: 180 min/).first()).toBeVisible();
  });
});

test.describe("Walk 6 — Editor and assignment builder", () => {
  test("builder controls and sample preview mirror the walk", async ({
    page,
  }) => {
    await page.goto("/?editor&assign=nj-basics");
    await expect(
      page.getByRole("heading", { level: 1, name: "Assignment builder" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 6 step 1
    await expectAriaOrder(
      page.locator("main"),
      [
        '- link "Back to NeoPhylo"',
        '- group "What are you making?"',
        '- heading "Assignment builder" [level=1]',
      ],
      "Walk 6 step 1 builder heading order",
    );

    // Walk 6 step 2. Browser focus has no browse caret; the first focusable
    // control after the h1 is the Assignment content combo box, so focusing
    // it puts sequential focus where NVDA's h1 browse-caret position implies.
    const making = page.getByRole("group", {
      name: "What are you making?",
    });
    await expect(making).toBeVisible();
    const assignment = making.getByRole("radio", {
      name: "Assignment",
      exact: true,
    });
    const content = page.getByRole("combobox", {
      name: "Assignment content",
    });
    await content.focus();
    await page.keyboard.press("Shift+Tab");
    await expectFocused(assignment, "Assignment");
    await expectNativeRadioState(making, [
      ["Distance exercise", false],
      ["Tree reading set", false],
      ["Assignment", true],
    ]);
    await page.keyboard.press("Shift+Tab");
    await expectFocused(
      page.getByRole("link", { name: "Back to NeoPhylo" }),
      "Back to NeoPhylo",
    );

    // Walk 6 step 3
    await page.keyboard.press("Tab");
    await expectFocused(assignment, "Assignment");
    await page.keyboard.press("Tab");
    await expectFocused(content, "Assignment content");
    await expect(content).toHaveValue("builtin:nj-basics");

    // Walk 6 step 4
    await page.keyboard.press("Tab");
    const title = page.getByRole("textbox", { name: "Assignment title" });
    await expectFocused(title, "Assignment title");
    await expect(title).toHaveValue("How Neighbor-Joining works");

    // Walk 6 step 5
    await page.keyboard.press("Tab");
    const instructions = page.getByRole("textbox", {
      name: "Instructions (optional)",
    });
    await expectFocused(instructions, "Instructions (optional)");
    await expect(instructions).toHaveValue("");

    // Walk 6 step 6
    await page.keyboard.press("Tab");
    const idPrompt = page.getByRole("combobox", { name: "Student id prompt" });
    await expectFocused(idPrompt, "Student id prompt");
    await expect(idPrompt).toHaveValue("Student number (SIS ID)");

    // Walk 6 step 7
    await page.keyboard.press("Tab");
    const practice = page.getByRole("radio", { name: /Practice/ });
    await expectFocused(practice, /Practice/);
    await expect(practice).toBeChecked();

    // Walk 6 step 8
    await page.keyboard.press("Tab");
    const variation = page.getByRole("checkbox", {
      name: "Each student gets their own variation",
    });
    await expectFocused(variation, "Each student gets their own variation");
    await expect(variation).not.toBeChecked();

    // Walk 6 step 9
    await page.keyboard.press("Tab");
    const predict1 = page.getByRole("checkbox", {
      name: "Predict the pair joined at step 1",
    });
    await expectFocused(predict1, "Predict the pair joined at step 1");
    await page.keyboard.press("Space");
    await expect(predict1).toBeChecked();

    // Walk 6 step 10
    const joinStep = page.getByRole("combobox", { name: "Join step" });
    await tabTo(page, joinStep, 8);
    await expectFocused(joinStep, "Join step");
    await expect(joinStep).toHaveValue("1");
    await page.keyboard.press("Tab");
    const quantity = page.getByRole("combobox", { name: "Quantity" });
    await expectFocused(quantity, "Quantity");
    await expect(quantity).toHaveValue("q_value");
    await page.keyboard.press("Tab");
    const target = page.getByRole("combobox", { name: "Target" });
    await expectFocused(target, "Target");
    await expect(target).toHaveValue("chosen");

    // Walk 6 step 11
    await page.keyboard.press("Tab");
    const addNumeric = page.getByRole("button", { name: "Add numeric task" });
    await expectFocused(addNumeric, "Add numeric task");

    // Walk 6 step 12
    const points = page
      .locator(".builder-tasks")
      .getByRole("spinbutton", { name: "Points" });
    await page.keyboard.press("Tab");
    await expectFocused(points, "Points");
    await page.keyboard.press("Tab");
    await expectFocused(
      page.locator(".builder-tasks").getByRole("button", { name: "Remove" }),
      "Remove",
    );
    // Browser chrome sits between the page end and the wrapped order;
    // re-anchor at the document start, then pin the wrapped page stops.
    await resetFocusToDocumentTop(page);
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Back to NeoPhylo" }),
      "Back to NeoPhylo",
    );
    await page.keyboard.press("Tab");
    await expectFocused(assignment, "Assignment");
    const copyLink = page.getByRole("button", { name: "Copy link" });
    await page.keyboard.press("Tab");
    await expectFocused(copyLink, "Copy link");
    await expect(copyLink).toBeEnabled();

    // Walk 6 step 13
    const samples = page.getByRole("region", {
      name: "Three sample students",
    });
    await expect(samples).toBeVisible();
    await expect(samples.getByRole("heading", { level: 3 })).toHaveCount(3);
    await expect(
      samples.getByText(/Predict the pair joined at step 1/).first(),
    ).toBeVisible();
    await expect(samples.getByText(/Answer:/).first()).toBeVisible();
  });
});

test.describe("Walk 7 — Reading area", () => {
  test("tree keyboard interaction and text alternative mirror the walk", async ({
    page,
  }) => {
    await page.goto("/?read=trees-reading-a-tree");
    await expect(
      page.getByRole("heading", { level: 1, name: "Reading a tree" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 7 step 1
    await expectAriaOrder(
      page.locator("main"),
      [/Question 1 of 7/],
      "Walk 7 step 1 question progress",
    );

    // Walk 7 step 2
    await expectAriaOrder(
      page.locator("main"),
      [
        /What does a tip represent\?/,
        /group "Each labelled end of this tree is a tip/,
        /checkbox "A lineage — a species or group of organisms"/,
      ],
      "Walk 7 step 2 question before answer controls",
    );

    // Walk 7 step 3
    const tree = page.getByRole("tree", { name: "Tree" });
    await expect(tree).toBeVisible();
    await expect(
      tree.getByRole("treeitem", { name: /^tip / }).first(),
    ).toBeVisible();
    await expect(
      tree.getByRole("treeitem", { name: /^the node joining / }).first(),
    ).toBeVisible();
    const rootName =
      "the node joining cat, chimp, dog, frog, human, salmon, shark";
    const root = page.getByRole("treeitem", { name: rootName });
    await tabTo(page, root, 10);
    await expectFocused(root, rootName);

    // Walk 7 step 4
    const shark = page.getByRole("treeitem", { name: "tip shark" });
    const terrestrial = page.getByRole("treeitem", {
      name: "the node joining cat, chimp, dog, frog, human, salmon",
      exact: true,
    });
    await page.keyboard.press("ArrowRight");
    await expectFocused(shark, "tip shark");
    await page.keyboard.press("ArrowLeft");
    await expectFocused(root, rootName);
    await page.keyboard.press("ArrowRight");
    await expectFocused(shark, "tip shark");
    await page.keyboard.press("ArrowDown");
    await expectFocused(
      terrestrial,
      "the node joining cat, chimp, dog, frog, human, salmon",
    );
    await page.keyboard.press("ArrowLeft");
    await expectFocused(root, rootName);

    // Walk 7 step 5
    await page.keyboard.press("Tab");
    const rotate = page.getByRole("button", { name: "Rotate here" });
    await expectFocused(rotate, "Rotate here");
    await expect(rotate).toBeEnabled();

    // Walk 7 step 6
    await page.keyboard.press("Tab");
    const showText = page.getByRole("button", { name: "Show as text" });
    await expectFocused(showText, "Show as text");
    await expect(showText).toHaveAttribute("aria-expanded", "false");

    // Walk 7 step 7
    await page.keyboard.press("Enter");
    const asText = page.getByRole("region", { name: "Tree as text" });
    await expect(asText).toBeFocused();
    await expect(
      page.getByRole("button", { name: "Hide text" }),
    ).toHaveAttribute("aria-expanded", "true");

    // Walk 7 step 8
    await expectAriaOrder(
      asText,
      [/An unnamed node contains:/, /shark/, /salmon/, /frog/],
      "Walk 7 step 8 tree text alternative",
    );
    const describedTips = asText.locator(".rt-desc-tip");
    await expect(describedTips).toHaveCount(7);
    await expect(describedTips).toHaveText([
      "shark",
      "salmon",
      "frog",
      "cat",
      "dog",
      "human",
      "chimp",
    ]);

    // Walk 7 step 9
    await page.keyboard.press("Tab");
    const firstChoice = page.getByRole("checkbox", {
      name: "A lineage — a species or group of organisms",
    });
    await expectFocused(
      firstChoice,
      "A lineage — a species or group of organisms",
    );
    await expect(firstChoice).not.toBeChecked();
    await page.keyboard.press("Space");
    await expect(firstChoice).toBeChecked();
    await page.keyboard.press("Tab");
    const secondChoice = page.getByRole("checkbox", {
      name: "A common ancestor of several lineages",
    });
    await expectFocused(
      secondChoice,
      "A common ancestor of several lineages",
    );
    await expect(secondChoice).not.toBeChecked();
    await page.keyboard.press("Tab");
    const thirdChoice = page.getByRole("checkbox", {
      name: "A change in a trait",
    });
    await expectFocused(thirdChoice, "A change in a trait");
    await expect(thirdChoice).not.toBeChecked();

    // Walk 7 step 10
    await page.keyboard.press("Tab");
    const check = page.getByRole("button", { name: "Check" });
    await expectFocused(check, "Check");
    await expect(check).toBeEnabled();
  });
});

test.describe("Walk 8 — Assignment start → Finish, practice mode", () => {
  test("practice assignment start, work and finish mirror the walk", async ({
    page,
  }) => {
    await page.goto(PRACTICE_LINK);
    await expect(
      page.getByRole("heading", { level: 1, name: "Homework: NJ by hand" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 8 step 1
    await expectAriaOrder(
      page.locator("main"),
      [/heading "Homework: NJ by hand" \[level=1\]/],
      "Walk 8 step 1 assignment heading",
    );

    // Walk 8 step 2
    await expectAriaOrder(
      page.locator("main"),
      [
        /Work through the joins and answer the graded tasks/,
        /This assignment is graded/,
      ],
      "Walk 8 step 2 instructions",
    );

    // Walk 8 step 3
    await page.keyboard.press("Tab");
    const email = page.getByRole("textbox", { name: "Email address" });
    await expectFocused(email, "Email address");
    await expect(email).toHaveValue("");

    // Walk 8 step 4
    await page.keyboard.type("sr.student8@example.edu");
    await expect(email).toHaveValue("sr.student8@example.edu");

    // Walk 8 step 5
    await page.keyboard.press("Tab");
    const start = page.getByRole("button", { name: "Start" });
    await expectFocused(start, "Start");

    // Walk 8 step 6
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Finish" })).toBeVisible({
      timeout: 30_000,
    });
    const workHeading = page.getByRole("heading", {
      level: 1,
      name: "Homework: NJ by hand",
    });
    await expectFocused(workHeading, "Homework: NJ by hand");
    await expect(page.locator(".assess-progress")).toHaveText(
      /Practice · 0 of 2 graded tasks answered/,
    );

    // Walk 8 step 7
    await expectAriaOrder(
      page.locator(".prompts"),
      [
        /Graded task/,
        /Predict the pair joined at step 1/,
        /Pick a cell on the matrix or two leaves on a tree/,
      ],
      "Walk 8 step 7 graded-task reading order",
    );

    // Walk 8 step 8
    await tabIntoMatrix(page, page);
    const focusedCell = page.locator('[role="gridcell"]:focus');
    await expect(focusedCell).toHaveAccessibleName(
      /^[A-Z], [A-Z]: \d+\.\d{3}$/,
    );
    const firstCellName = await focusedCell.getAttribute("aria-label");
    await page.keyboard.press("ArrowRight");
    await expect(focusedCell).toHaveAccessibleName(
      /^[A-Z], [A-Z]: \d+\.\d{3}$/,
    );
    const rightCellName = await focusedCell.getAttribute("aria-label");
    expect(rightCellName).not.toBe(firstCellName);
    await page.keyboard.press("ArrowDown");
    await expect(focusedCell).toHaveAccessibleName(
      /^[A-Z], [A-Z]: \d+\.\d{3}$/,
    );
    expect(await focusedCell.getAttribute("aria-label")).not.toBe(
      rightCellName,
    );

    // Walk 8 step 9
    await page.keyboard.press("Tab");
    await expectFocused(page.getByRole("button", { name: "Concept" }), "Concept");
    await page.keyboard.press("Tab");
    await expectFocused(page.getByRole("button", { name: "Math" }), "Math");
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Source code (AGPL-3.0)" }),
      "Source code (AGPL-3.0)",
    );
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Licenses" }),
      "Licenses",
    );
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Accessibility report" }),
      "Accessibility report",
    );
    // The page end crosses browser chrome before wrapping; re-anchor at
    // the document start, where Finish is the first page stop.
    await resetFocusToDocumentTop(page);
    const finish = page.getByRole("button", { name: "Finish" });
    await page.keyboard.press("Tab");
    await expectFocused(finish, "Finish");

    // Walk 8 step 10
    await page.keyboard.press("Enter");
    const completeHeading = page.getByRole("heading", {
      name: "Assignment complete",
    });
    await expectFocused(completeHeading, "Assignment complete");
    const complete = page.getByRole("region", {
      name: "Assignment complete",
    });
    await expect(complete).toContainText(/Score: 0 of 3/);

    // Walk 8 steps 11–13
    await expectFinishReadingOrder(
      page,
      "practice",
      "Walk 8 steps 11-13 finish reading order",
    );

    // Walk 8 step 14
    const copy = page.getByRole("button", { name: "Copy code" });
    await page.keyboard.press("Tab");
    await expectFocused(copy, "Copy code");
  });
});

test.describe("Walk 9 — Assignment start → Finish, test mode", () => {
  test("test assignment start, work and finish mirror the walk", async ({
    page,
  }) => {
    await page.goto(TEST_LINK);
    await expect(
      page.getByRole("heading", { level: 1, name: "Homework: NJ by hand" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 9 step 1
    await expectAriaOrder(
      page.locator("main"),
      [/heading "Homework: NJ by hand" \[level=1\]/],
      "Walk 9 step 1 assignment heading",
    );

    // Walk 9 step 2
    await expectAriaOrder(
      page.locator("main"),
      [
        /Work through the joins and answer the graded tasks/,
        /This assignment is graded/,
      ],
      "Walk 9 step 2 instructions",
    );

    // Walk 9 step 3
    await page.keyboard.press("Tab");
    const email = page.getByRole("textbox", { name: "Email address" });
    await expectFocused(email, "Email address");
    await expect(email).toHaveValue("");

    // Walk 9 step 4
    await page.keyboard.type("sr.student9@example.edu");
    await expect(email).toHaveValue("sr.student9@example.edu");

    // Walk 9 step 5
    await page.keyboard.press("Tab");
    const start = page.getByRole("button", { name: "Start" });
    await expectFocused(start, "Start");

    // Walk 9 step 6
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Finish" })).toBeVisible({
      timeout: 30_000,
    });
    const workHeading = page.getByRole("heading", {
      level: 1,
      name: "Homework: NJ by hand",
    });
    await expectFocused(workHeading, "Homework: NJ by hand");
    await expect(page.locator(".assess-progress")).toHaveText(
      /Test · 0 of 2 graded tasks answered/,
    );

    // Walk 9 step 7
    await expectAriaOrder(
      page.locator(".prompts"),
      [
        /Graded task/,
        /Predict the pair joined at step 1/,
        /Pick a cell on the matrix or two leaves on a tree/,
      ],
      "Walk 9 step 7 graded-task reading order",
    );

    // Walk 9 step 8
    await tabIntoMatrix(page, page);
    const focusedCell = page.locator('[role="gridcell"]:focus');
    await expect(focusedCell).toHaveAccessibleName(
      /^[A-Z], [A-Z]: \d+\.\d{3}$/,
    );
    const firstCellName = await focusedCell.getAttribute("aria-label");
    await page.keyboard.press("ArrowRight");
    await expect(focusedCell).toHaveAccessibleName(
      /^[A-Z], [A-Z]: \d+\.\d{3}$/,
    );
    const rightCellName = await focusedCell.getAttribute("aria-label");
    expect(rightCellName).not.toBe(firstCellName);
    await page.keyboard.press("ArrowDown");
    await expect(focusedCell).toHaveAccessibleName(
      /^[A-Z], [A-Z]: \d+\.\d{3}$/,
    );
    expect(await focusedCell.getAttribute("aria-label")).not.toBe(
      rightCellName,
    );

    // Walk 9 step 9
    await page.keyboard.press("Tab");
    await expectFocused(page.getByRole("button", { name: "Concept" }), "Concept");
    await page.keyboard.press("Tab");
    await expectFocused(page.getByRole("button", { name: "Math" }), "Math");
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Source code (AGPL-3.0)" }),
      "Source code (AGPL-3.0)",
    );
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Licenses" }),
      "Licenses",
    );
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("link", { name: "Accessibility report" }),
      "Accessibility report",
    );
    // The page end crosses browser chrome before wrapping; re-anchor at
    // the document start, where Finish is the first page stop.
    await resetFocusToDocumentTop(page);
    const finish = page.getByRole("button", { name: "Finish" });
    await page.keyboard.press("Tab");
    await expectFocused(finish, "Finish");

    // Walk 9 step 10
    await page.keyboard.press("Enter");
    const completeHeading = page.getByRole("heading", {
      name: "Assignment complete",
    });
    await expectFocused(completeHeading, "Assignment complete");
    const complete = page.getByRole("region", {
      name: "Assignment complete",
    });
    await expect(complete).toBeVisible();
    await expect(complete).not.toContainText(/Score:/);

    // Walk 9 steps 11–13
    await expectFinishReadingOrder(
      page,
      "test",
      "Walk 9 steps 11-13 finish reading order",
    );

    // Walk 9 step 14
    const copy = page.getByRole("button", { name: "Copy code" });
    await page.keyboard.press("Tab");
    await expectFocused(copy, "Copy code");
  });
});

test.describe("Walk 10 — Embed mode with ?embed", () => {
  test("embedded assignment chrome and finish controls mirror the walk", async ({
    page,
  }) => {
    await page.goto(EMBED_LINK);
    await expect(
      page.getByRole("heading", { level: 1, name: "Homework: NJ by hand" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 10 step 1
    await expectAriaOrder(
      page.locator("main"),
      [/heading "Homework: NJ by hand" \[level=1\]/],
      "Walk 10 step 1 embed heading",
    );

    // Walk 10 step 2
    await page.keyboard.press("Tab");
    const email = page.getByRole("textbox", { name: "Email address" });
    await expectFocused(email, "Email address");
    await expect(email).toHaveValue("");

    // Walk 10 step 3
    await page.keyboard.type("sr.embed@example.edu");
    await expect(email).toHaveValue("sr.embed@example.edu");

    // Walk 10 step 4
    await page.keyboard.press("Tab");
    const start = page.getByRole("button", { name: "Start" });
    await expectFocused(start, "Start");

    // Walk 10 step 5
    await page.keyboard.press("Tab");
    const startOpenTab = page.getByRole("link", { name: "Open in a new tab" });
    await expectFocused(startOpenTab, "Open in a new tab");

    // Walk 10 step 6
    await page.keyboard.press("Shift+Tab");
    await expectFocused(start, "Start");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Finish" })).toBeVisible({
      timeout: 30_000,
    });
    const workHeading = page.getByRole("heading", {
      level: 1,
      name: "Homework: NJ by hand",
    });
    await expectFocused(workHeading, "Homework: NJ by hand");
    await expect(page.locator("header.app-header")).toHaveCount(0);
    await expect(page.locator(".assess-progress")).toHaveText(
      /Practice · 0 of 2 graded tasks answered/,
    );

    // Walk 10 step 7
    await expectAriaOrder(
      page.locator(".assess-bar"),
      [
        /heading "Homework: NJ by hand" \[level=1\]/,
        /Practice · 0 of 2 graded tasks answered/,
      ],
      "Walk 10 step 7 embed bar",
    );

    // Walk 10 step 8
    await page.keyboard.press("Tab");
    const openTab = page.getByRole("link", { name: "Open in a new tab" });
    await expectFocused(openTab, "Open in a new tab");

    // Walk 10 step 9
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("button", { name: "Finish" }),
      "Finish",
    );
  });
});

test.describe("Walk 11 — Assignment inside an iframe", () => {
  test("framed embedded assignment mirrors the walk", async ({ page }) => {
    // The outer page is same-origin only so Chromium's local-network
    // protection does not block the test iframe; the framed URL itself is
    // the script's explicit ?embed link, as the walk directs.
    await page.goto("/licenses.html");
    await page.setContent(
      `<main><h1>local LMS</h1><iframe title="Homework: NJ by hand" src="http://localhost:4173${EMBED_LINK}" style="width: 900px; height: 700px; border: 0"></iframe></main>`,
    );
    const frame = page.frameLocator("iframe");
    await expect(
      frame.getByRole("heading", {
        level: 1,
        name: "Homework: NJ by hand",
      }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 11 step 1 — Playwright's YAML serializer leaves iframe names
    // off the node, so pin the boundary's computed accessible name and
    // its position in the outer tree separately.
    const frameElement = page.locator("iframe");
    await expect(frameElement).toHaveAccessibleName("Homework: NJ by hand");
    await expectAriaOrder(
      page.locator("main"),
      [/heading "local LMS" \[level=1\]/, "- iframe"],
      "Walk 11 step 1 frame boundary",
    );
    await expect
      .poll(async () =>
        frame
          .locator("body")
          .evaluate((body) => body.ownerDocument.title),
      )
      .toBe("Homework: NJ by hand — NeoPhylo");

    // Walk 11 step 2
    await page.keyboard.press("Tab");
    const email = frame.getByRole("textbox", { name: "Email address" });
    await expectFocused(email, "Email address");

    // Walk 11 step 3
    await page.keyboard.type("sr.iframe@example.edu");
    await expect(email).toHaveValue("sr.iframe@example.edu");
    await page.keyboard.press("Tab");
    const start = frame.getByRole("button", { name: "Start" });
    await expectFocused(start, "Start");

    // Walk 11 step 4
    await page.keyboard.press("Enter");
    await expect(frame.getByRole("button", { name: "Finish" })).toBeVisible({
      timeout: 30_000,
    });
    await expectFocused(
      frame.getByRole("heading", {
        level: 1,
        name: "Homework: NJ by hand",
      }),
      "Homework: NJ by hand",
    );
    await expect(frame.locator("header.app-header")).toHaveCount(0);

    // Walk 11 step 5
    await page.keyboard.press("Tab");
    const openTab = frame.getByRole("link", { name: "Open in a new tab" });
    await expectFocused(openTab, "Open in a new tab");

    // Walk 11 step 6
    await page.keyboard.press("Tab");
    const finish = frame.getByRole("button", { name: "Finish" });
    await expectFocused(finish, "Finish");

    // Walk 11 step 7
    await page.keyboard.press("Enter");
    await expectFocused(
      frame.getByRole("heading", { name: "Assignment complete" }),
      "Assignment complete",
    );

    // Walk 11 steps 8–10
    await expectFinishReadingOrder(
      frame,
      "practice",
      "Walk 11 steps 8-10 finish reading order",
    );

    // Walk 11 step 11
    await page.keyboard.press("Tab");
    await expectFocused(
      frame.getByRole("button", { name: "Copy code" }),
      "Copy code",
    );
  });
});

test.describe("Walk 12 — Grade page, CSV loading and results", () => {
  test("grade loading, live status, results and export mirror the walk", async ({
    page,
  }) => {
    await page.goto("/?grade");
    await expect(
      page.getByRole("heading", { level: 1, name: "Grade" }),
    ).toBeVisible({ timeout: 30_000 });

    // Walk 12 step 1
    await expectAriaOrder(
      page.locator("main"),
      [/heading "Grade" \[level=1\]/],
      "Walk 12 step 1 grade heading",
    );

    // Walk 12 step 2
    await expect(page.locator("main")).toContainText(
      /Student data stays in the instructor's browser; nothing is uploaded or stored/,
    );

    // Walk 12 step 3
    await page.keyboard.press("Tab");
    const assignmentLink = page.getByRole("textbox", {
      name: "Assignment link",
    });
    await expectFocused(assignmentLink, "Assignment link");

    // Walk 12 step 4
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("button", { name: "Load assignment" }),
      "Load assignment",
    );

    // Walk 12 step 5
    await page.keyboard.press("Tab");
    const fileInput = page.locator(
      'input[aria-label="Choose assignment and CSV files"]',
    );
    await expectFocused(fileInput, "Choose assignment and CSV files");

    // Walk 12 step 6
    await fileInput.setInputFiles([
      `${CAPTURED}/bio101-nj-hw1.neophylo-assignment.json`,
      `${CAPTURED}/moodle-responses.csv`,
    ]);
    const loadStatus = page.locator("main > .grade-status");
    await expect(loadStatus).toHaveText(
      "Loaded moodle-responses.csv. Confirm the columns before grading.",
    );
    const idColumn = page.getByRole("combobox", {
      name: "Student ID column",
    });
    await expect(idColumn).toBeVisible();

    // Walk 12 step 7
    await page.keyboard.press("Tab");
    await expectFocused(idColumn, "Student ID column");
    await expect(idColumn).toHaveValue("2");
    await expect(idColumn.locator("option:checked")).toHaveText(
      "Email address — column 3",
    );

    // Walk 12 step 8
    await page.keyboard.press("Tab");
    const codeColumn = page.getByRole("combobox", {
      name: "Completion-code column",
    });
    await expectFocused(codeColumn, "Completion-code column");
    await expect(codeColumn).toHaveValue("8");
    await expect(codeColumn.locator("option:checked")).toHaveText(
      "Response 1 — column 9",
    );

    // Walk 12 step 9
    await page.keyboard.press("Tab");
    const scoring = page.getByRole("combobox", { name: "Scoring rule" });
    await expectFocused(scoring, "Scoring rule");
    await expect(scoring).toHaveValue("weighted");

    // Walk 12 step 10
    await page.keyboard.press("Tab");
    const grade = page.getByRole("button", { name: "Grade responses" });
    await expectFocused(grade, "Grade responses");
    await expect(grade).toBeEnabled();

    // Walk 12 step 11
    await page.keyboard.press("Enter");
    const gradeStatus = page.locator("main > .grade-status");
    await expect(gradeStatus).toHaveRole("status");
    await expect(gradeStatus).toHaveText(/Grading complete: 3 students/, {
      timeout: 30_000,
    });

    // Walk 12 step 12
    await page.keyboard.press("Tab");
    const resultsRegion = page.getByRole("region", {
      name: "Scrollable grading results",
    });
    await expectFocused(resultsRegion, "Scrollable grading results");
    const results = page.getByRole("table", { name: "Grading results" });
    await expect(results).toBeVisible();
    for (const name of [
      "Student ID",
      "Score",
      "Flags",
      "Task 1",
      "Task 2",
      "Other codes",
    ]) {
      await expect(
        results.getByRole("columnheader", { name, exact: true }),
      ).toBeVisible();
    }

    // Walk 12 step 13
    const firstRow = results.getByRole("row", {
      name: /ana\.lopez@uni\.example/,
    });
    await expect(
      firstRow.getByRole("rowheader", { name: "ana.lopez@uni.example" }),
    ).toBeVisible();
    await expect(firstRow.getByRole("cell")).toHaveText([
      "3 / 3",
      "none",
      "first correct, final correct",
      "first correct, final correct",
      "none",
    ]);

    // Walk 12 step 14
    await page.keyboard.press("Tab");
    await expectFocused(
      page.getByRole("button", { name: "Download results CSV" }),
      "Download results CSV",
    );
  });
});

test.describe("Walk 13 — Header at 1920×1080, full icon tray", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test("wide header tray, Guides menu and mode control mirror the walk", async ({
    page,
  }) => {
    await openLesson(page);
    const nav = page.getByRole("navigation", { name: "Header navigation" });

    // Walk 13 step 1
    await page.keyboard.press("Tab");
    await expectFocused(skipLink(page), "Skip to content");

    // Walk 13 step 2
    const lessons = nav.getByRole("button", { name: "Lessons" });
    await tabTo(page, lessons, 5);
    await expectFocused(lessons, "Lessons");
    await expect(lessons).toHaveAttribute("aria-current", "page");
    for (const [role, name] of [
      ["button", "Library"],
      ["link", "Labs"],
      ["link", "Reading trees"],
      ["button", "Guides"],
    ] as const) {
      const item = nav.getByRole(role, { name, exact: true });
      await tabTo(page, item, 5);
      await expectFocused(item, name);
    }
    await expect(
      nav.getByRole("button", { name: "Dark mode" }),
    ).toBeVisible();
    await expect(
      nav.getByRole("button", { name: "Presenter mode" }),
    ).toBeVisible();

    // Walk 13 step 3
    const guides = nav.getByRole("button", { name: "Guides" });
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "Guides" });
    await expect(menu).toBeVisible();
    await expectFocusInside(menu);
    await expect(menu.locator('[role="menuitem"]')).toHaveText([
      "Coming from PHYLIP?",
      "Coming from MEGA?",
    ]);

    // Walk 13 step 4
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expectFocused(guides, "Guides");

    // Walk 13 step 5
    await page.keyboard.press("Tab");
    const dark = nav.getByRole("button", { name: "Dark mode" });
    await expectFocused(dark, "Dark mode");
    await expect(dark).toHaveAttribute("aria-pressed", "false");

    // Walk 13 step 6
    const mode = page.getByRole("radiogroup", { name: "Mode" });
    const lesson = mode.getByRole("radio", { name: "Lesson" });
    await tabTo(page, lesson, 8);
    await expectFocused(lesson, "Lesson");
    await expectAriaRadioState(mode, [
      ["Lesson", true],
      ["Sandbox", false],
    ]);
  });
});

test.describe("Walk 14 — Header at 1024×768, medium header", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("medium header tray, More menu and mode control mirror the walk", async ({
    page,
  }) => {
    await openLesson(page);
    const nav = page.getByRole("navigation", { name: "Header navigation" });

    // Walk 14 step 1
    await page.keyboard.press("Tab");
    await expectFocused(skipLink(page), "Skip to content");

    // Walk 14 step 2
    const lessons = nav.getByRole("button", { name: "Lessons" });
    await tabTo(page, lessons, 5);
    await expectFocused(lessons, "Lessons");
    await expect(lessons).toHaveAttribute("aria-current", "page");
    for (const name of ["Library", "More"] as const) {
      const item = nav.getByRole("button", { name, exact: true });
      await tabTo(page, item, 5);
      await expectFocused(item, name);
    }
    for (const name of ["Dark mode", "Presenter mode", "Settings"] as const) {
      await expect(
        nav.getByRole("button", { name, exact: true }),
      ).toBeVisible();
    }

    // Walk 14 step 3
    const more = nav.getByRole("button", { name: "More" });
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "More" });
    await expect(menu).toBeVisible();
    await expectFocusInside(menu);
    await expect(menu.locator('[role="menuitem"]')).toHaveText([
      "Coming from PHYLIP?",
      "Coming from MEGA?",
      "Labs",
      "Reading trees",
      "Accessibility report",
    ]);

    // Walk 14 step 4
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expectFocused(more, "More");

    // Walk 14 step 5
    await page.keyboard.press("Tab");
    const dark = nav.getByRole("button", { name: "Dark mode" });
    await expectFocused(dark, "Dark mode");
    await expect(dark).toHaveAttribute("aria-pressed", "false");

    // Walk 14 step 6
    const mode = page.getByRole("radiogroup", { name: "Mode" });
    const lesson = mode.getByRole("radio", { name: "Lesson" });
    await tabTo(page, lesson, 8);
    await expectFocused(lesson, "Lesson");
    await expectAriaRadioState(mode, [
      ["Lesson", true],
      ["Sandbox", false],
    ]);
  });
});

test.describe("Walk 15 — Header at 768×1024, narrow header", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("narrow header tray, More menu and mode control mirror the walk", async ({
    page,
  }) => {
    await openLesson(page);
    const nav = page.getByRole("navigation", { name: "Header navigation" });

    // Walk 15 step 1
    await page.keyboard.press("Tab");
    await expectFocused(skipLink(page), "Skip to content");

    // Walk 15 step 2
    const lessons = nav.getByRole("button", { name: "Lessons" });
    await tabTo(page, lessons, 5);
    await expectFocused(lessons, "Lessons");
    await expect(lessons).toHaveAttribute("aria-current", "page");
    const more = nav.getByRole("button", { name: "More" });
    await tabTo(page, more, 5);
    await expectFocused(more, "More");
    for (const name of ["Dark mode", "Presenter mode", "Settings"] as const) {
      await expect(
        nav.getByRole("button", { name, exact: true }),
      ).toBeVisible();
    }

    // Walk 15 step 3
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "More" });
    await expect(menu).toBeVisible();
    await expectFocusInside(menu);
    await expect(menu.locator('[role="menuitem"]')).toHaveCount(10);
    await expectFocused(
      menu.getByRole("menuitem", { name: "Coming from PHYLIP?" }),
      "Coming from PHYLIP?",
    );

    // Walk 15 step 4
    for (const name of [
      "Coming from MEGA?",
      "Labs",
      "Library",
      "Reading trees",
      "Take the tour",
      "Licenses",
      "Source code",
      "Accessibility report",
      "Help",
    ]) {
      await page.keyboard.press("ArrowDown");
      await expectFocused(menu.getByRole("menuitem", { name }), name);
    }

    // Walk 15 step 5
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expectFocused(more, "More");

    // Walk 15 step 6
    await page.keyboard.press("Tab");
    const dark = nav.getByRole("button", { name: "Dark mode" });
    await expectFocused(dark, "Dark mode");
    await expect(dark).toHaveAttribute("aria-pressed", "false");

    // Walk 15 step 7
    const mode = page.getByRole("radiogroup", { name: "Mode" });
    const lesson = mode.getByRole("radio", { name: "Lesson" });
    await tabTo(page, lesson, 8);
    await expectFocused(lesson, "Lesson");
    await expectAriaRadioState(mode, [
      ["Lesson", true],
      ["Sandbox", false],
    ]);
  });
});

test.describe("Walk 16 — Header at 360×740 and phone sheet", () => {
  test.use({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
  });

  test("phone menu sheet focus, subview and containment mirror the walk", async ({
    page,
  }) => {
    await openLesson(page);

    // Walk 16 step 1
    await page.keyboard.press("Tab");
    await expectFocused(skipLink(page), "Skip to content");

    // Walk 16 step 2
    await page.keyboard.press("Tab");
    const menuButton = page.getByRole("button", {
      name: "Menu",
      exact: true,
    });
    await expectFocused(menuButton, "Menu");
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");

    // Walk 16 step 3
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Menu" });
    await expect(sheet).toBeVisible();
    await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    await expectFocused(
      sheet.getByRole("button", { name: "Close menu" }),
      "Close menu",
    );

    // Walk 16 step 4
    const tile = (name: string) =>
      sheet
        .getByRole("button", { name, exact: true })
        .or(sheet.getByRole("link", { name, exact: true }))
        .first();
    for (const name of [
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
    ]) {
      const item = tile(name);
      await tabTo(page, item, 8);
      await expectFocused(item, name);
    }
    await expect(tile("Lessons")).toHaveAttribute("aria-current", "page");

    // Walk 16 step 5
    const mode = sheet.getByRole("radiogroup", { name: "Mode", exact: true });
    const modeLesson = mode.getByRole("radio", { name: "Lesson" });
    await tabTo(page, modeLesson, 8);
    await expectFocused(modeLesson, "Lesson");
    await expectAriaRadioState(mode, [
      ["Lesson", true],
      ["Sandbox", false],
    ]);

    // Walk 16 step 6
    const dark = sheet.getByRole("radiogroup", { name: "Dark mode" });
    const darkOff = dark.getByRole("radio", { name: "Off" });
    await tabTo(page, darkOff, 8);
    await expectFocused(darkOff, "Off");
    await expectAriaRadioState(dark, [
      ["Off", true],
      ["On", false],
    ]);

    // Walk 16 step 7
    const presenter = sheet.getByRole("radiogroup", {
      name: "Presenter mode",
    });
    const presenterOff = presenter.getByRole("radio", { name: "Off" });
    await tabTo(page, presenterOff, 8);
    await expectFocused(presenterOff, "Off");
    await expectAriaRadioState(presenter, [
      ["Off", true],
      ["On", false],
    ]);

    // Walk 16 step 8
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press("Tab");
      await expectFocusInside(sheet);
    }

    // Walk 16 step 9
    await tabTo(page, tile("Lessons"), 20, "Shift+Tab");
    await page.keyboard.press("Enter");
    const lessonsSheet = page.getByRole("dialog", { name: "Lessons" });
    await expect(lessonsSheet).toBeVisible();
    await expectFocused(
      lessonsSheet.getByRole("button", { name: "Back" }),
      "Back",
    );
    const firstPick = lessonsSheet.getByRole("button", {
      name: /^Neighbor-Joining, by hand/,
    });
    await tabTo(page, firstPick, 8);
    await expectFocused(firstPick, /^Neighbor-Joining, by hand/);
    await expect(
      lessonsSheet.getByRole("button", {
        name: /^How Neighbor-Joining works/,
      }),
    ).toHaveAttribute("aria-current", "page");

    // Walk 16 step 10
    await tabTo(
      page,
      lessonsSheet.getByRole("button", { name: "Back" }),
      12,
    );
    await page.keyboard.press("Enter");
    const menuSheet = page.getByRole("dialog", { name: "Menu" });
    await expect(menuSheet).toBeVisible();
    await expectFocused(tile("Lessons"), "Lessons");
    await expect(tile("Lessons")).toHaveAttribute("aria-current", "page");

    // Walk 16 step 11
    await page.keyboard.press("Escape");
    await expect(menuSheet).toHaveCount(0);
    await expectFocused(menuButton, "Menu");
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  });
});
