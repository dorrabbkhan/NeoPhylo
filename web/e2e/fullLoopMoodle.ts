// Moodle-CSV half of the full classroom loop (v1.5 Task 10). These
// helpers write the response and gradebook layouts captured from the
// conductor's real Moodle 4.5 instance, then drive the offline Grade
// page. Scores are read only from engine.grade in the Node test process.

import { readFileSync } from "node:fs";

import { expect, type Page } from "@playwright/test";

import { engine } from "../src/engine/index";

import { ensureEngine } from "./assess";
import type { StudentRun } from "./fullLoopStudents";

const RESPONSE_HEADER =
  '"Last name","First name","Email address",Status,Started,Completed,Duration,Grade/10.00,"Response 1"';
const GRADEBOOK_HEADER =
  '"First name","Last name","ID number",Institution,Department,"Email address","Quiz: Submit your NeoPhylo code (Real)","NeoPhylo: Homework NJ (Real)","Course total (Real)","Last downloaded from this course"';
const DOWNLOAD_STAMP = "1796046654";

function csvCell(value: string): string {
  return /[\s",]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** The real Moodle artefact: pasted line breaks became three spaces.
 *  Some students additionally paste prose around the code. */
function responseText(code: string, n: number): string {
  let text = code;
  if (n % 5 === 2) {
    const split = Math.floor(code.length / 2);
    text = `${code.slice(0, split)}   ${code.slice(split)}`;
  }
  if (n % 5 === 3) text = `Here is my code:   ${text}   Thanks!`;
  return text;
}

export function responsesCsv(students: StudentRun[]): string {
  const rows = students.map((s) => [
    s.lastName,
    s.firstName,
    s.id,
    "Finished",
    "30 November 2026  1:44 PM",
    "30 November 2026  1:45 PM",
    "1 min 2 secs",
    "Not yet graded",
    responseText(s.code, s.n),
  ].map(csvCell).join(","));
  return `\ufeff${RESPONSE_HEADER}\n${rows.join("\n")}\n`;
}

function gradebookRows(students: StudentRun[]): StudentRun[] {
  // Real exports are not necessarily name-sorted; a fixed reverse order
  // keeps this test deterministic without sorting by name anywhere.
  return [...students].reverse();
}

export function gradebookCsv(students: StudentRun[]): string {
  const rows = gradebookRows(students).map((s) => [
    s.firstName,
    s.lastName,
    s.idNumber,
    "",
    "",
    s.id,
    "-",
    "-",
    "-",
    DOWNLOAD_STAMP,
  ].join(","));
  return `${GRADEBOOK_HEADER}\n${rows.join("\n")}\n`;
}

/** First-attempt scores for the exact codes collected in the browser.
 *  This is the oracle for the expected gradebook; no score arithmetic
 *  lives in TypeScript. */
export function expectedScores(
  assignmentJson: string,
  students: StudentRun[],
): Map<string, number> {
  ensureEngine();
  const out = new Map<string, number>();
  for (const student of students) {
    const graded = engine.grade(assignmentJson, student.id, student.code, {
      kind: "first",
    });
    if (!graded.ok) throw new Error(`grade failed: ${graded.error.kind}`);
    expect(graded.value.flags, student.id).toEqual([]);
    expect(graded.value.max, student.id).toBe(3);
    const tasks = graded.value.tasks;
    expect(tasks, student.id).toHaveLength(2);
    expect(tasks.map((result) => result.task), student.id).toEqual([0, 1]);
    expect(tasks[0].first_ok, student.id).toBe(student.plan.pairFirstCorrect);
    expect(tasks[0].final_ok, student.id).toBe(student.plan.pairFinalCorrect);
    expect(tasks[1].first_ok, student.id).toBe(student.plan.numericFirstCorrect);
    expect(tasks[1].final_ok, student.id).toBe(student.plan.numericFinalCorrect);
    out.set(student.id, graded.value.score);
  }
  return out;
}

export function expectedFilledGradebook(
  students: StudentRun[],
  scores: Map<string, number>,
): string {
  const rows = gradebookRows(students).map((s) => [
    s.firstName,
    s.lastName,
    s.idNumber,
    "",
    "",
    s.id,
    "-",
    String(scores.get(s.id)),
    "-",
    DOWNLOAD_STAMP,
  ].join(","));
  return `${GRADEBOOK_HEADER}\n${rows.join("\n")}\n`;
}

/** Grade one captured-layout response CSV on the real Grade page and
 *  return the downloaded filled gradebook's exact bytes. */
export async function gradeAndDownload(
  page: Page,
  link: string,
  students: StudentRun[],
): Promise<Buffer> {
  await page.goto("/?grade");
  await page.getByLabel("Assignment link").fill(link);
  await page.getByRole("button", { name: "Load assignment" }).click();
  await expect(page.getByText(/Assignment loaded/)).toBeVisible();
  await page.getByLabel("Choose assignment and CSV files").setInputFiles({
    name: "moodle-responses.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(responsesCsv(students), "utf8"),
  });
  await expect(page.getByText(/detected export: moodle/)).toBeVisible();
  await page.getByLabel("Scoring rule").selectOption({ label: "First attempt" });
  await page.getByRole("button", { name: "Grade responses" }).click();
  await expect(
    page.getByRole("table", { name: "Grading results" }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/15 students\./)).toBeVisible();

  await page.getByLabel("Choose gradebook CSV").setInputFiles({
    name: "moodle-gradebook.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(gradebookCsv(students), "utf8"),
  });
  await page.getByLabel("Gradebook assignment column").selectOption("7");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download filled gradebook" }).click();
  const download = await downloadEvent;
  return readFileSync(await download.path());
}
