// Full classroom loop (v1.5 plan Task 10, spec §1 criterion 4 and
// §12): build one practice assignment in the real builder UI, build
// the matching test-mode assignment from JSON, run 30 synthetic
// students through the real student flow, put their codes into the
// captured Moodle layout, grade both groups on the Grade page and
// compare the downloaded gradebooks byte-for-byte. Expected scores
// are engine.grade results computed in this Node test process —
// never read back from the browser and never recomputed in TS.

import { expect, test, type Page } from "@playwright/test";

import { assignmentLink } from "./assess";
import {
  expectedFilledGradebook,
  expectedScores,
  gradeAndDownload,
} from "./fullLoopMoodle";
import {
  assignmentFromLink,
  resolvedAssignmentJson,
  takeAssignment,
  testAssignment,
  TASKS,
  type AssignmentObject,
  type Mode,
} from "./fullLoopStudents";

/** Build the practice assignment through the real builder UI. The
 *  seeded draft only pins the assignment id (the builder exposes no id
 *  field); every user-facing setting and task is then entered in the UI. */
async function buildPracticeLink(page: Page): Promise<string> {
  await page.addInitScript((draftJson) => {
    try {
      window.localStorage.setItem("neophylo:draft:assignment", draftJson);
    } catch {
      // The builder itself reports blocked storage; this spec's host allows it.
    }
  }, JSON.stringify({
    v: 1,
    id: "e2e-full-loop-practice",
    title: "",
    instructions: "",
    content: null,
    idLabel: "Student number (SIS ID)",
    customLabel: "",
    mode: "practice",
    variation: null,
    tasks: [],
  }));

  await page.goto("/?editor&assign=nj-basics");
  await expect(
    page.getByRole("checkbox", { name: "Predict the pair joined at step 1" }),
  ).toBeVisible({ timeout: 15_000 });
  await page
    .getByRole("textbox", { name: "Assignment title" })
    .fill("Full-loop practice homework");
  await page
    .getByRole("textbox", { name: "Instructions (optional)" })
    .fill("Work through the joins and answer the graded tasks.");
  await page.getByLabel("Student id prompt").selectOption("Email address");
  await page
    .getByRole("checkbox", { name: "Each student gets their own variation" })
    .check();
  await page
    .getByRole("checkbox", { name: "Predict the pair joined at step 1" })
    .check();
  await page.getByLabel("Join step").selectOption("2");
  await page.getByRole("button", { name: "Add numeric task" }).click();
  await expect(page.locator(".builder-task")).toHaveCount(2);
  await page.locator(".builder-task").nth(1).getByLabel("Points").fill("2");
  await page.getByRole("button", { name: "Copy link" }).click();
  const link = await page
    .getByRole("textbox", { name: "Assignment link" })
    .inputValue();
  expect(link).toContain("#a=");
  return link;
}

async function runLoop(
  page: Page,
  link: string,
  assignment: AssignmentObject,
  mode: Mode,
  firstStudent: number,
): Promise<void> {
  expect(assignment.mode).toBe(mode);
  expect(assignment.variation).toBe(true);
  expect(assignment.tasks).toEqual(TASKS);
  const assignmentJson = resolvedAssignmentJson(assignment);
  const students = [];
  for (let offset = 0; offset < 15; offset += 1) {
    students.push(await takeAssignment(
      page,
      link,
      assignmentJson,
      mode,
      firstStudent + offset,
      offset === 0,
    ));
  }

  const scores = expectedScores(assignmentJson, students);
  const values = [...scores.values()];
  // The fixed answer pattern must really produce both perfect and
  // imperfect work — otherwise the byte comparison would not exercise
  // wrong answers at all.
  expect(new Set(values).size).toBeGreaterThan(1);
  expect(values).toContain(0);
  expect(values).toContain(3);
  const expected = Buffer.from(expectedFilledGradebook(students, scores), "utf8");
  const downloaded = await gradeAndDownload(page, link, students);
  expect(downloaded.equals(expected)).toBe(true);
}

test("@full-loop practice assignment: builder link, 15 students, Moodle gradebook", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const link = await buildPracticeLink(page);
  await runLoop(page, link, assignmentFromLink(link), "practice", 1);
});

test("@full-loop test assignment: 15 students, Moodle gradebook", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const assignment = testAssignment();
  await runLoop(page, assignmentLink(assignment), assignment, "test", 16);
});
