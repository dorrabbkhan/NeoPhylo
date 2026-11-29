// Test-only assignment and completion-code helpers for the Grade page
// fixtures. Every code comes from the real engine: makeVariant →
// taskKey for the correct answers → encodeCode.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { engine } from "../engine/index";
import type { AssignmentFile } from "../assess/url";
import type { AcceptedAnswer } from "../engine/generated/AcceptedAnswer";
import type { EncodeAttempt } from "../engine/generated/EncodeAttempt";
import type { TaskAnswer } from "../engine/generated/TaskAnswer";
import type { TaskRef } from "../engine/generated/TaskRef";
import type { Variant } from "../engine/generated/Variant";

const NJ_BASICS = JSON.parse(
  readFileSync(resolve("..", "exercises", "nj-basics.json"), "utf8"),
) as unknown;

export const ASSIGNMENT_FILE: AssignmentFile = {
  schema_version: 1,
  kind: "assignment",
  id: "grade-fixture-assignment",
  title: "Homework: NJ by hand",
  content: { exercise: NJ_BASICS },
  id_prompt: { label: "Email address", rule: "trim_lower" },
  mode: "practice",
  variation: true,
  tasks: [
    { task: { kind: "predict_pair", step: 1 }, points: 1 },
    {
      task: {
        kind: "numeric",
        step: 1,
        quantity: "q_value",
        role: "chosen",
      },
      points: 2,
    },
  ],
};

export const ASSIGNMENT_JSON = JSON.stringify(ASSIGNMENT_FILE);

function unwrap<T>(r: { ok: true; value: T } | { ok: false }, what: string): T {
  if (!r.ok) throw new Error(`${what} failed in the grade test helper`);
  return r.value;
}

export function variantForAssignment(assignmentFile: AssignmentFile, studentId: string): Variant {
  return unwrap(
    engine.makeVariant(JSON.stringify(assignmentFile), studentId),
    "makeVariant",
  );
}

export function variantFor(studentId: string): Variant {
  return variantForAssignment(ASSIGNMENT_FILE, studentId);
}

function correctOne(variant: Variant, task: TaskRef): TaskAnswer {
  const key = unwrap(engine.taskKey(variant, task), "taskKey");
  switch (key.kind) {
    case "pairs": {
      const first = key.value[0];
      if (first === undefined) throw new Error("no accepted pair");
      return { kind: "pair", value: first };
    }
    case "number":
      return { kind: "number", value: key.value };
    case "branch":
      return { kind: "branch", value: key.value };
    case "reading":
      throw new Error("the exercise fixture has no reading answers");
  }
}

export function correctAnswersFor(assignmentFile: AssignmentFile, variant: Variant): TaskAnswer[] {
  const a = unwrap(engine.loadAssignment(JSON.stringify(assignmentFile)), "loadAssignment");
  return a.tasks.map((t) => correctOne(variant, t.task));
}

export function correctAnswers(variant: Variant): TaskAnswer[] {
  return correctAnswersFor(ASSIGNMENT_FILE, variant);
}

function wrongPair(variant: Variant, task: TaskRef): TaskAnswer {
  const key = unwrap(engine.taskKey(variant, task), "taskKey") as AcceptedAnswer;
  if (key.kind !== "pairs") throw new Error("wrongPair needs a pair task");
  for (let i = 0; i < 6; i += 1) {
    for (let j = i + 1; j < 6; j += 1) {
      if (!key.value.some(([a, b]) => a === i && b === j)) {
        return { kind: "pair", value: [i, j] };
      }
    }
  }
  throw new Error("every pair is accepted");
}

export function wrongAnswer(variant: Variant, task: TaskRef): TaskAnswer {
  if (task.kind === "predict_pair") return wrongPair(variant, task);
  const ok = correctOne(variant, task);
  if (ok.kind === "number") return { kind: "number", value: ok.value + 1 };
  if (ok.kind === "branch") return { kind: "branch", value: [...ok.value].reverse() };
  return ok;
}

/** Encode `firsts` (and optional differing `lasts`) as a real Finish
 *  code for `studentId` at `finishedMin` under any assignment file. */
export function makeCodeForAssignment(
  assignmentFile: AssignmentFile,
  studentId: string,
  finishedMin: number,
  firsts?: TaskAnswer[],
  lasts?: (TaskAnswer | null)[],
): string {
  const variant = variantForAssignment(assignmentFile, studentId);
  const correct = firsts === undefined || lasts !== undefined
    ? correctAnswersFor(assignmentFile, variant)
    : firsts;
  const attempts: EncodeAttempt[] = correct.map((ok, i) => ({
    first: firsts?.[i] ?? ok,
    last: lasts?.[i] ?? null,
    attempts: lasts?.[i] ? 2 : 1,
  }));
  return unwrap(
    engine.encodeCode(JSON.stringify(assignmentFile), variant, studentId, attempts, finishedMin),
    "encodeCode",
  );
}

/** Encode a real Finish code for the shared grade fixture assignment. */
export function makeCode(
  studentId: string,
  finishedMin: number,
  firsts?: TaskAnswer[],
  lasts?: (TaskAnswer | null)[],
): string {
  return makeCodeForAssignment(ASSIGNMENT_FILE, studentId, finishedMin, firsts, lasts);
}

/** Read a CSV fixture and substitute its `{{code:<id>}}` placeholders
 *  with the real engine codes supplied by the test. */
export function fixtureCsv(name: string, codes: Record<string, string>): string {
  let text = readFileSync(
    resolve("src", "grade", "__fixtures__", name),
    "utf8",
  );
  for (const [id, code] of Object.entries(codes)) {
    text = text.replaceAll(`{{code:${id}}}`, code);
  }
  return text;
}
