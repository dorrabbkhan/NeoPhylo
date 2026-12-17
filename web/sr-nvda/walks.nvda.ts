// Real-NVDA versions of the sixteen walks in docs/accessibility/sr-script.md.
// They run only in the owner's logged-in Windows VM (see
// docs/accessibility/nvda-harness.md); the CI accessibility-tree pins remain
// in web/e2e/sr-walks.spec.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { nvdaTest } from "@guidepup/playwright";
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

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
import type { Expectation, Nvda, WalkContext } from "./harness";

const test = nvdaTest;

test.use({ nvdaStartOptions: { capture: true } });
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
  grid: /\bgrid\b/i,
  dialog: /\bdialog\b/i,
  menu: /\bmenu\b/i,
  frame: /\bframe\b|\biframe\b/i,
  heading1: /\bheading level 1\b/i,
  heading2: /\bheading level 2\b/i,
  heading3: /\bheading level 3\b/i,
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
) {
  return async () => {
    for (const target of targets) {
      await tabToAction(page, nvda, target, maxTabsEach)();
    }
  };
}

function baseUrl(): string {
  return process.env.SR_BASE_URL ?? DEFAULT_BASE_URL;
}

test.describe("Walk 1 — Lesson", () => {
  test("records NVDA speech for the lesson walk", async ({ page, nvda }) => {
    await recordWalk("Walk 1 — Lesson", nvda, async (walk) => {
      await startWalk(page, nvda, "/?lesson=nj-basics");

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED);

      await step(walk, 2, "Enter", pressAction(nvda, "Enter"), [
        /Neighbor-Joining starts from the distance matrix/i,
      ]);

      await step(walk, 3, "Down", browseNextAction(nvda), [
        /Pick a cell in the matrix/i,
      ]);

      await step(
        walk,
        4,
        "`Shift+H` only when checking the title; then `Ctrl+Home`, `Tab`, `Enter`",
        sequenceActions(
          performAction(nvda, nvda.keyboardCommands.moveToPreviousHeading),
          pressAction(nvda, "Control+Home"),
          pressAction(nvda, "Tab"),
          pressAction(nvda, "Enter"),
        ),
        [
          ROLE.heading1,
          "How Neighbor-Joining works",
          /Neighbor-Joining starts from the distance matrix/i,
        ],
      );

      const firstCell = page.getByRole("gridcell", { name: "A, A: 0.000" });
      await step(
        walk,
        5,
        "Tab into the matrix",
        tabToAction(page, nvda, firstCell, 10),
        [ROLE.grid, "Distance matrix", "A, A: 0.000"],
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
      );

      await step(walk, 7, "Enter", pressAction(nvda, "Enter"), [
        /Correct/i,
        "Next step",
      ]);

      await step(
        walk,
        8,
        "Tab from the matrix",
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
          /step 1 of 4/i,
        ],
      );

      await step(
        walk,
        9,
        "Tab four times",
        sequenceActions(
          pressAction(nvda, "Tab", 4),
          pressAction(nvda, "Enter"),
        ),
        [
          "Math",
          /not pressed/i,
          "Previous step",
          "Play",
          "Next step",
          /step 2 of 4/i,
          /Four clusters remain/i,
        ],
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
      );
    });
  });
});

test.describe("Walk 2 — Sandbox", () => {
  test("records NVDA speech for the sandbox walk", async ({ page, nvda }) => {
    await recordWalk("Walk 2 — Sandbox", nvda, async (walk) => {
      await startWalk(page, nvda, "/");

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED);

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

      await step(walk, 5, "Tab to Import", pressAction(nvda, "Tab"), [
        "Import",
        ROLE.button,
      ]);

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
      );
    });
  });
});

test.describe("Walk 3 — Library", () => {
  test("records NVDA speech for the library walk", async ({ page, nvda }) => {
    await recordWalk("Walk 3 — Library", nvda, async (walk) => {
      await startWalk(page, nvda, "/?library");

      await step(walk, 1, "Down ×3", browseNextAction(nvda, 3), [
        "Back to NeoPhylo",
        "Instructor guide",
        "Exercise editor",
        ROLE.heading1,
        "Library",
      ]);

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
        "H",
        performAction(nvda, nvda.keyboardCommands.moveToNextHeading),
        [ROLE.heading3, "Neighbor-Joining, by hand"],
      );

      await step(walk, 4, "Down", browseNextAction(nvda), [
        /Lesson\s+Intro/i,
        /About 20 min/i,
        /Predict which pair Neighbor-Joining joins/i,
      ]);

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

      await step(walk, 6, "Tab", pressAction(nvda, "Tab"), [
        "Copy assignment text",
        ROLE.button,
        /collapsed|not expanded|expanded false/i,
      ]);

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
      await startWalk(page, nvda, "/?labs");

      await step(walk, 1, "Down ×3", browseNextAction(nvda, 3), [
        "Back to NeoPhylo",
        "Instructor guide",
        "Exercise editor",
        ROLE.heading1,
        "Labs",
      ]);

      await step(
        walk,
        2,
        "H",
        performAction(nvda, nvda.keyboardCommands.moveToNextHeading),
        [ROLE.heading3, "dnadist → neighbor (F84)"],
      );

      await step(walk, 3, "Down", browseNextAction(nvda), [
        /PHYLIP lab/i,
        "dnadist",
        "neighbor",
        /About 25 min/i,
        /Run dnadist's F84 distances/i,
      ]);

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
      );

      await step(walk, 5, "Tab three times", pressAction(nvda, "Tab", 3), [
        "Back to NeoPhylo",
        "Labs",
        "Load this lab",
        ROLE.link,
      ]);

      await step(walk, 6, "Tab twice", pressAction(nvda, "Tab", 2), [
        "Exercise file",
        ROLE.link,
        "Print handout",
        ROLE.button,
      ]);

      await step(walk, 7, "Tab", pressAction(nvda, "Tab"), [
        "PHYLIP defaults and the matching NeoPhylo settings",
      ]);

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
      );
    });
  });
});

test.describe("Walk 5 — Instructor guide", () => {
  test("records NVDA speech for the guide walk", async ({ page, nvda }) => {
    await recordWalk("Walk 5 — Instructor guide", nvda, async (walk) => {
      await startWalk(page, nvda, "/?guide");

      await step(walk, 1, "Down ×3", browseNextAction(nvda, 3), [
        "Back to NeoPhylo",
        "Library",
        "Labs",
        ROLE.heading1,
        "Instructor guide",
      ]);

      await step(walk, 2, "Tab twice", pressAction(nvda, "Tab", 2), [
        "Back to NeoPhylo",
        "Library",
        ROLE.link,
      ]);

      await step(walk, 3, "Tab", pressAction(nvda, "Tab"), [
        "Labs",
        ROLE.link,
      ]);

      await step(walk, 4, "Tab", pressAction(nvda, "Tab"), [
        "Print guide",
        ROLE.button,
      ]);

      await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
        "Accessibility Conformance Report for NeoPhylo v1.5",
        ROLE.link,
      ]);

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
      );
    });
  });
});

test.describe("Walk 6 — Editor and assignment builder", () => {
  test("records NVDA speech for the builder walk", async ({ page, nvda }) => {
    await recordWalk("Walk 6 — Editor and assignment builder", nvda, async (walk) => {
      await startWalk(page, nvda, "/?editor&assign=nj-basics");

      await step(walk, 1, "Down", browseNextAction(nvda), [
        ROLE.heading1,
        "Assignment builder",
      ]);

      await step(walk, 2, "Tab twice", pressAction(nvda, "Tab", 2), [
        "Back to NeoPhylo",
        "What are you making?",
        "Assignment",
        /checked/i,
        ROLE.radio,
      ]);

      await step(walk, 3, "Tab", pressAction(nvda, "Tab"), [
        "Assignment content",
        "How Neighbor-Joining works",
        ROLE.comboBox,
      ]);

      await step(walk, 4, "Tab", pressAction(nvda, "Tab"), [
        "Assignment title",
        "How Neighbor-Joining works",
        ROLE.edit,
      ]);

      await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
        "Instructions (optional)",
        ROLE.edit,
      ]);

      await step(walk, 6, "Tab", pressAction(nvda, "Tab"), [
        "Student id prompt",
        "Student number (SIS ID)",
        ROLE.comboBox,
      ]);

      await step(walk, 7, "Tab", pressAction(nvda, "Tab"), [
        /Practice — students see each task's verdict as they go/i,
        /checked/i,
        ROLE.radio,
      ]);

      await step(walk, 8, "Tab", pressAction(nvda, "Tab"), [
        "Each student gets their own variation",
        ROLE.checkbox,
        /not checked|unchecked/i,
      ]);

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
      );

      await step(walk, 11, "Tab", pressAction(nvda, "Tab"), [
        "Add numeric task",
        ROLE.button,
      ]);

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
      );
    });
  });
});

test.describe("Walk 7 — Reading area", () => {
  test("records NVDA speech for the reading-area walk", async ({ page, nvda }) => {
    await recordWalk("Walk 7 — Reading area", nvda, async (walk) => {
      await startWalk(page, nvda, "/?read=trees-reading-a-tree");

      await step(walk, 1, "Down", browseNextAction(nvda), [
        /Question 1 of 7/i,
      ]);

      await step(walk, 2, "Down", browseNextAction(nvda), [
        /What does a tip represent\?/i,
      ]);

      const rootName =
        "the node joining cat, chimp, dog, frog, human, salmon, shark";
      const root = page.getByRole("treeitem", { name: rootName });
      await step(
        walk,
        3,
        "Tab into first tree",
        tabToAction(page, nvda, root, 10),
        [/tree/i, rootName],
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
      );

      await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
        "Rotate here",
        ROLE.button,
      ]);

      await step(walk, 6, "Tab", pressAction(nvda, "Tab"), [
        "Show as text",
        ROLE.button,
        /collapsed|not expanded|expanded false/i,
      ]);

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
        ["Hide text", /expanded/i, "Tree as text"],
      );

      await step(
        walk,
        8,
        "Down",
        browseUntilAction(nvda, /chimp/i, 20),
        [/An unnamed node contains:/i, "shark", "salmon", "frog", "chimp"],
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
      );

      await step(walk, 10, "Tab", pressAction(nvda, "Tab"), [
        "Check",
        ROLE.button,
      ]);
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
  await startWalk(page, nvda, link);

  await step(walk, 1, "Down", browseNextAction(nvda), [
    ROLE.heading1,
    "Homework: NJ by hand",
  ]);

  await step(walk, 2, "Down", browseNextAction(nvda), [
    /Work through the joins and answer the graded tasks/i,
    /This assignment is graded/i,
  ]);

  await step(walk, 3, "Tab", pressAction(nvda, "Tab"), [
    "Email address",
    ROLE.edit,
  ]);

  await step(walk, 4, `Type ${email}`, typeAction(nvda, email), [
    /\S/,
  ]);

  await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
    "Start",
    ROLE.button,
  ]);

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
  );

  await step(walk, 11, "Down", browseNextAction(nvda), [
    mode === "practice"
      ? /Score: 0 of 3/i
      : /Your answers are recorded in the completion code/i,
  ]);

  await step(walk, 12, "Down", browseNextAction(nvda), [
    /Copy this code and paste it where your instructor collects answers:/i,
  ]);

  await step(walk, 13, "Down", browseNextAction(nvda), [/NP1-[0-9A-Z-]+/]);

  await step(walk, 14, "Tab", pressAction(nvda, "Tab"), [
    "Copy code",
    ROLE.button,
  ]);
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
      await startWalk(page, nvda, EMBED_LINK);

      await step(walk, 1, "Down", browseNextAction(nvda), [
        ROLE.heading1,
        "Homework: NJ by hand",
      ]);

      await step(walk, 2, "Tab", pressAction(nvda, "Tab"), [
        "Email address",
        ROLE.edit,
      ]);

      await step(
        walk,
        3,
        "Type sr.embed@example.edu",
        typeAction(nvda, "sr.embed@example.edu"),
        [/\S/],
      );

      await step(walk, 4, "Tab", pressAction(nvda, "Tab"), [
        "Start",
        ROLE.button,
      ]);

      await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
        "Open in a new tab",
        ROLE.link,
      ]);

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
      );

      await step(walk, 7, "Down", browseNextAction(nvda), [
        "Homework: NJ by hand",
        /Practice · 0 of 2 graded tasks answered/i,
      ]);

      await step(walk, 8, "Tab", pressAction(nvda, "Tab"), [
        "Open in a new tab",
        ROLE.link,
      ]);

      await step(walk, 9, "Tab", pressAction(nvda, "Tab"), [
        "Finish",
        ROLE.button,
      ]);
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
      await startIframeWalk(page, nvda, embedUrl);
      const frame = page.frameLocator("iframe");

      await step(walk, 1, "Down", browseNextAction(nvda), [
        ROLE.frame,
        "Homework: NJ by hand",
        "Homework: NJ by hand — NeoPhylo",
      ]);

      await step(walk, 2, "Tab into frame", pressAction(nvda, "Tab"), [
        "Email address",
        ROLE.edit,
      ]);

      await step(
        walk,
        3,
        "Type sr.iframe@example.edu, then Tab",
        sequenceActions(
          typeAction(nvda, "sr.iframe@example.edu"),
          pressAction(nvda, "Tab"),
        ),
        ["Start", ROLE.button],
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
      );

      await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
        "Open in a new tab",
        ROLE.link,
      ]);

      await step(walk, 6, "Tab", pressAction(nvda, "Tab"), [
        "Finish",
        ROLE.button,
      ]);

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
      );

      await step(walk, 8, "Down", browseNextAction(nvda), [/Score: 0 of 3/i]);

      await step(walk, 9, "Down", browseNextAction(nvda), [
        /Copy this code and paste it where your instructor collects answers:/i,
      ]);

      await step(walk, 10, "Down", browseNextAction(nvda), [/NP1-[0-9A-Z-]+/]);

      await step(walk, 11, "Tab", pressAction(nvda, "Tab"), [
        "Copy code",
        ROLE.button,
      ]);
    });
  });
});

test.describe("Walk 12 — Grade page, CSV loading and results", () => {
  test("records NVDA speech for the grade-page walk", async ({ page, nvda }) => {
    await recordWalk("Walk 12 — Grade page, CSV loading and results", nvda, async (walk) => {
      await startWalk(page, nvda, "/?grade");

      await step(walk, 1, "Down", browseNextAction(nvda), [
        ROLE.heading1,
        "Grade",
      ]);

      await step(walk, 2, "Down", browseNextAction(nvda), [
        /Student data stays in the instructor's browser/i,
        /nothing is uploaded or stored/i,
      ]);

      await step(walk, 3, "Tab", pressAction(nvda, "Tab"), [
        "Assignment link",
        ROLE.edit,
      ]);

      await step(walk, 4, "Tab", pressAction(nvda, "Tab"), [
        "Load assignment",
        ROLE.button,
      ]);

      const fileInput = page.locator(
        'input[aria-label="Choose assignment and CSV files"]',
      );
      await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
        "Choose assignment and CSV files",
        /button|edit/i,
      ]);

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
      );

      await step(walk, 7, "Tab", pressAction(nvda, "Tab"), [
        "Student ID column",
        "Email address — column 3",
        ROLE.comboBox,
      ]);

      await step(walk, 8, "Tab", pressAction(nvda, "Tab"), [
        "Completion-code column",
        "Response 1 — column 9",
        ROLE.comboBox,
      ]);

      await step(walk, 9, "Tab", pressAction(nvda, "Tab"), [
        "Scoring rule",
        ROLE.comboBox,
      ]);

      await step(walk, 10, "Tab", pressAction(nvda, "Tab"), [
        "Grade responses",
        ROLE.button,
      ]);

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
      );

      await step(walk, 12, "Tab to results", pressAction(nvda, "Tab"), [
        "Grading results",
        ROLE.table,
        "Student ID",
        "Score",
        "Flags",
        "Task 1",
        "Task 2",
        "Other codes",
      ]);

      await step(
        walk,
        13,
        "Arrow through first row",
        pressAction(nvda, "ArrowRight", 4),
        [
          "ana.lopez@uni.example",
          "3 / 3",
          /first correct, final correct/i,
          /none/i,
        ],
      );

      await step(walk, 14, "Tab", pressAction(nvda, "Tab"), [
        "Download results CSV",
        ROLE.button,
      ]);
    });
  });
});

test.describe("Walk 13 — Header at 1920×1080, full icon tray", () => {
  test("records NVDA speech for the wide-header walk", async ({ page, nvda }) => {
    await recordWalk("Walk 13 — Header at 1920×1080, full icon tray", nvda, async (walk) => {
      await startWalk(page, nvda, "/?lesson=nj-basics", {
        width: 1920,
        height: 1080,
      });
      const nav = page.getByRole("navigation", { name: "Header navigation" });

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED);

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
        ["Guides", ROLE.menu],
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
      );

      await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
        "Dark mode",
        ROLE.toggleButton,
        /not pressed/i,
      ]);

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
        width: 1024,
        height: 768,
      });
      const nav = page.getByRole("navigation", { name: "Header navigation" });

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED);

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
        ["More", ROLE.menu, "Reading trees", "Accessibility report"],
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
      );

      await step(walk, 5, "Tab", pressAction(nvda, "Tab"), [
        "Dark mode",
        ROLE.toggleButton,
        /not pressed/i,
      ]);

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
        width: 768,
        height: 1024,
      });
      const nav = page.getByRole("navigation", { name: "Header navigation" });

      await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED);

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
        ["More", ROLE.menu, "Coming from PHYLIP?"],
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
      );

      await step(walk, 6, "Tab", pressAction(nvda, "Tab"), [
        "Dark mode",
        ROLE.toggleButton,
        /not pressed/i,
      ]);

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
          width: 360,
          height: 740,
        });

        await step(walk, 1, "Tab", pressAction(nvda, "Tab"), SKIP_EXPECTED);

        await step(walk, 2, "Tab", pressAction(nvda, "Tab"), [
          "Menu",
          ROLE.button,
          /collapsed|not expanded|expanded false/i,
        ]);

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
          ["Menu", ROLE.dialog],
        );

        const lessonsSheet = page.getByRole("dialog", { name: "Lessons" });
        await step(
          walk,
          9,
          "Enter on “Lessons”, then `Tab`",
          async () => {
            await tabToAction(page, nvda, tile("Lessons"), 20)();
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
        );

        const menuSheet = page.getByRole("dialog", { name: "Menu" });
        await step(
          walk,
          10,
          "Enter on Back",
          async () => {
            await tabToAction(
              page,
              nvda,
              lessonsSheet.getByRole("button", { name: "Back" }),
              12,
            )();
            await pressAction(nvda, "Enter")();
            await expect(menuSheet).toBeVisible();
          },
          ["Menu", ROLE.dialog, "Lessons"],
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
        );
      },
      "Touch emulation is requested with Playwright `hasTouch: true`. Guidepup sends the walk's keyboard commands; it does not synthesize touch input.",
    );
  });
});
