// Student-flow half of the full classroom loop (v1.5 Task 10). The
// browser is driven exactly as a student uses it; the correct/incorrect
// answer choices are derived with the real wasm engine in the Node test
// process, as assignment_flow.spec.ts does. No score is computed here.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, type Page } from "@playwright/test";
import lzString from "lz-string";

import { engine } from "../src/engine/index";
import type { TaskRef } from "../src/engine/generated/TaskRef";
import type { Variant } from "../src/engine/generated/Variant";

import { decodeCodeOrThrow, ensureEngine } from "./assess";
import { waitForApp } from "./helpers";

const { decompressFromEncodedURIComponent } = lzString;

const NJ_BASICS = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../exercises/nj-basics.json", import.meta.url)),
    "utf8",
  ),
) as unknown;

export type Mode = "practice" | "test";

export type AssignmentObject = Record<string, unknown> & {
  id: string;
  mode: Mode;
  variation: boolean;
  content: Record<string, unknown>;
  tasks: { task: TaskRef; points: number }[];
};

export interface AnswerPlan {
  pairFirstCorrect: boolean;
  pairFinalCorrect: boolean;
  numericFirstCorrect: boolean;
  numericFinalCorrect: boolean;
}

export interface StudentRun {
  n: number;
  id: string;
  firstName: string;
  lastName: string;
  idNumber: string;
  code: string;
  plan: AnswerPlan;
}

export const TASKS: { task: TaskRef; points: number }[] = [
  { task: { kind: "predict_pair", step: 1 }, points: 1 },
  {
    task: { kind: "numeric", step: 2, quantity: "q_value", role: "chosen" },
    points: 2,
  },
];

export function testAssignment(): AssignmentObject {
  return {
    schema_version: 1,
    kind: "assignment",
    id: "e2e-full-loop-test",
    title: "Full-loop test homework",
    instructions: "Work through the joins and answer the graded tasks.",
    content: { exercise: NJ_BASICS },
    id_prompt: { label: "Email address", rule: "trim_lower" },
    mode: "test",
    variation: true,
    tasks: TASKS,
  };
}

function plan(
  pairFirstCorrect: boolean,
  pairFinalCorrect: boolean,
  numericFirstCorrect: boolean,
  numericFinalCorrect: boolean,
): AnswerPlan {
  return { pairFirstCorrect, pairFinalCorrect, numericFirstCorrect, numericFinalCorrect };
}

/** Fixed per-student answer pattern — no randomness. Practice exercises
 *  first/final differences; test mode has one committed answer per task. */
function answerPlan(n: number, mode: Mode): AnswerPlan {
  if (mode === "test") {
    const pattern = (n - 1) % 4;
    const pairCorrect = pattern === 0 || pattern === 2;
    const numericCorrect = pattern === 0 || pattern === 1;
    return plan(pairCorrect, pairCorrect, numericCorrect, numericCorrect);
  }
  switch ((n - 1) % 5) {
    case 0: return plan(true, true, true, true);
    case 1: return plan(false, true, true, true);
    case 2: return plan(true, true, false, true);
    case 3: return plan(false, true, false, true);
    default: return plan(true, true, false, false);
  }
}

export function assignmentFromLink(link: string): AssignmentObject {
  const start = link.indexOf("#a=");
  if (start < 0) throw new Error("assignment link has no #a= fragment");
  const json = decompressFromEncodedURIComponent(link.slice(start + 3));
  const envelope = JSON.parse(json) as { assignment?: unknown };
  if (typeof envelope.assignment !== "object" || envelope.assignment === null) {
    throw new Error("assignment link carries no assignment");
  }
  const assignment = envelope.assignment as AssignmentObject;
  if (typeof assignment.id !== "string" || !Array.isArray(assignment.tasks)) {
    throw new Error("assignment link carries a malformed assignment");
  }
  return assignment;
}

/** The exact resolved JSON the student flow and Grade page hand the
 *  engine: built-in content is injected as content.file. */
export function resolvedAssignmentJson(assignment: AssignmentObject): string {
  const copy = structuredClone(assignment);
  const builtin = copy.content.builtin;
  if (typeof builtin === "string") {
    copy.content.file = readFileSync(
      fileURLToPath(new URL(`../../exercises/${builtin}.json`, import.meta.url)),
      "utf8",
    );
  }
  return JSON.stringify(copy);
}

function variantFor(assignmentJson: string, studentId: string): Variant {
  ensureEngine();
  const variant = engine.makeVariant(assignmentJson, studentId);
  if (!variant.ok) throw new Error(`makeVariant failed: ${variant.error.kind}`);
  return variant.value;
}

function pairKey(a: number, b: number): string {
  return [a, b].sort((x, y) => x - y).join(",");
}

function acceptedPairSet(variant: Variant, task: TaskRef): Set<string> {
  ensureEngine();
  const key = engine.taskKey(variant, task);
  if (!key.ok) throw new Error(`taskKey failed: ${key.error.kind}`);
  if (key.value.kind !== "pairs") throw new Error("expected pair task keys");
  return new Set(key.value.value.map(([a, b]) => pairKey(a, b)));
}

function numericAnswers(
  variant: Variant,
  task: TaskRef,
  studentNumber: number,
): { correct: string; wrong: string } {
  ensureEngine();
  const key = engine.taskKey(variant, task);
  if (!key.ok) throw new Error(`taskKey failed: ${key.error.kind}`);
  if (key.value.kind !== "number") throw new Error("expected a numeric key");
  const precision = engine.precision();
  if (!precision.ok) throw new Error("precision failed");
  const decimals = task.kind === "numeric"
    ? precision.value.find(([q]) => q === task.quantity)?.[1] ?? 3
    : 3;
  const delta = studentNumber % 2 === 0 ? 1 : -1;
  const format = (scaled: number) => (scaled / 10 ** decimals).toFixed(decimals);
  return { correct: format(key.value.value), wrong: format(key.value.value + delta) };
}

async function clickPairCell(page: Page, accepted: Set<string>, correct: boolean): Promise<void> {
  const cells = page.locator('[role="gridcell"]');
  const count = await cells.count();
  for (let c = 0; c < count; c += 1) {
    const cell = cells.nth(c);
    const i = Number(await cell.getAttribute("data-i"));
    const j = Number(await cell.getAttribute("data-j"));
    if (j <= i) continue;
    if (accepted.has(pairKey(i, j)) === correct) {
      await cell.click();
      await expect(page.locator(".assess-gate-answer")).toBeVisible();
      return;
    }
  }
  throw new Error(`no ${correct ? "correct" : "wrong"} matrix cell found`);
}

async function checkVerdict(page: Page, correct: boolean, mode: Mode): Promise<void> {
  if (mode === "test") return;
  await page.getByRole("button", { name: "Check" }).click();
  await expect(
    page.locator(correct ? ".assess-verdict-good" : ".assess-verdict-bad"),
  ).toBeVisible();
}

async function answerPairTask(
  page: Page,
  variant: Variant,
  task: TaskRef,
  plan: AnswerPlan,
  mode: Mode,
): Promise<void> {
  const accepted = acceptedPairSet(variant, task);
  await clickPairCell(page, accepted, plan.pairFirstCorrect);
  await checkVerdict(page, plan.pairFirstCorrect, mode);
  if (plan.pairFinalCorrect !== plan.pairFirstCorrect) {
    await clickPairCell(page, accepted, plan.pairFinalCorrect);
    await checkVerdict(page, plan.pairFinalCorrect, mode);
  }
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.locator(".assess-gate")).toContainText("Work out the Q-value");
}

async function answerNumericTask(
  page: Page,
  variant: Variant,
  task: TaskRef,
  plan: AnswerPlan,
  mode: Mode,
  studentNumber: number,
): Promise<void> {
  const answers = numericAnswers(variant, task, studentNumber);
  const input = page.locator(".assess-gate-input");
  const enter = async (correct: boolean) => {
    await input.fill(correct ? answers.correct : answers.wrong);
    await checkVerdict(page, correct, mode);
  };
  await enter(plan.numericFirstCorrect);
  if (plan.numericFinalCorrect !== plan.numericFirstCorrect) {
    await enter(plan.numericFinalCorrect);
  }
}

/** Take the two-task assignment once and return the Finish code. The
 *  caller reuses the page: after the first student the flow's own
 *  "Use a different ID" button starts the next student. */
export async function takeAssignment(
  page: Page,
  link: string,
  assignmentJson: string,
  mode: Mode,
  studentNumber: number,
  first: boolean,
): Promise<StudentRun> {
  const id = `student${String(studentNumber).padStart(2, "0")}@example.edu`;
  if (first) {
    await page.goto(link);
  } else {
    await page.getByRole("button", { name: "Use a different ID" }).click();
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  }
  await page.getByLabel("Email address").fill(id);
  await page.getByRole("button", { name: "Start" }).click();
  await waitForApp(page);

  const variant = variantFor(assignmentJson, id);
  const answers = answerPlan(studentNumber, mode);
  await answerPairTask(page, variant, TASKS[0].task, answers, mode);
  await answerNumericTask(page, variant, TASKS[1].task, answers, mode, studentNumber);
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.locator(".assess-code")).toBeVisible();
  const code = (await page.locator(".assess-code").innerText()).trim();
  expect(decodeCodeOrThrow(code).student_id).toBe(id);
  return {
    n: studentNumber,
    id,
    firstName: `Student${String(studentNumber).padStart(2, "0")}`,
    lastName: `Learner${String(studentNumber).padStart(2, "0")}`,
    idNumber: `S${1000 + studentNumber}`,
    code,
    plan: answers,
  };
}
