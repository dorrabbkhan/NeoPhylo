// Captured real-Moodle export tests (v1.5 plan Task 10, spec §12):
// the files in __fixtures__/captured came byte-for-byte from the
// conductor's Moodle 4.5 loop. The adapters must detect their real
// layout, the engine must grade every extracted code, and filling the
// gradebook must reproduce the exact file Moodle accepted.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import type { Rule } from "../engine/generated/Rule";
import { detectGradebook, detectLms, responseIdColumn } from "./adapters";
import { parseCsv } from "./csv";
import { fillGradebookDetailed } from "./gradebook";
import { gradeCsv, type GradeReport } from "./worker";

function captured(name: string): string {
  return readFileSync(
    resolve("src", "grade", "__fixtures__", "captured", name),
    "utf8",
  );
}

const RESPONSES = captured("moodle-responses.csv");
const GRADEBOOK = captured("moodle-gradebook.csv");
const FILLED_GRADEBOOK = captured("moodle-gradebook-filled.csv");
const ASSIGNMENT_JSON = captured("bio101-nj-hw1.neophylo-assignment.json");

async function gradeCaptured(rule: Rule): Promise<GradeReport> {
  const rows = parseCsv(RESPONSES);
  const idColumn = responseIdColumn(rows[0] ?? [], detectLms(rows[0] ?? []));
  const out = await gradeCsv({
    assignmentJson: ASSIGNMENT_JSON,
    csvText: RESPONSES,
    idColumn: idColumn ?? null,
    codeColumn: null,
    rule,
  });
  expect(out.ok).toBe(true);
  if (!out.ok) throw new Error(out.error);
  return out.report;
}

function scoresById(report: GradeReport): Map<string, number> {
  return new Map(report.rows.map((r) => [r.studentId, r.score]));
}

describe("captured Moodle 4.5 exports", () => {
  it("detects the real responses layout and finds exactly one code for each student", async () => {
    const rows = parseCsv(RESPONSES);
    const header = rows[0] ?? [];
    const lms = detectLms(header);
    expect(lms).toBe("moodle");
    const idColumn = responseIdColumn(header, lms);
    expect(idColumn).toBe(2);
    expect(header[idColumn ?? -1]).toBe("Email address");

    const report = await gradeCaptured({ kind: "first" });
    expect(report.rows.map((r) => r.studentId)).toEqual([
      "ana.lopez@uni.example",
      "jose.garcia@uni.example",
      "ben.okafor@uni.example",
    ]);
    for (const row of report.rows) {
      expect(row.code, row.studentId).toMatch(/^NP1-/);
      expect(row.otherCodes, row.studentId).toEqual([]);
    }
  });

  it("grades the captured codes with the real engine under First and Final attempt", async () => {
    const first = await gradeCaptured({ kind: "first" });
    expect(scoresById(first)).toEqual(
      new Map([
        ["ana.lopez@uni.example", 3],
        ["jose.garcia@uni.example", 1],
        ["ben.okafor@uni.example", 0],
      ]),
    );
    for (const row of first.rows) {
      expect(row.flags, row.studentId).toEqual([]);
      expect(row.max).toBe(3);
    }

    const final = await gradeCaptured({ kind: "final" });
    expect(scoresById(final)).toEqual(
      new Map([
        ["ana.lopez@uni.example", 3],
        ["jose.garcia@uni.example", 3],
        ["ben.okafor@uni.example", 3],
      ]),
    );
    for (const row of final.rows) {
      expect(row.flags, row.studentId).toEqual([]);
      expect(row.max).toBe(3);
    }
  });

  it("detects the real gradebook and filling column 7 reproduces the file Moodle accepted", async () => {
    const rows = parseCsv(GRADEBOOK);
    expect(detectGradebook(rows[0] ?? [])).toBe("moodle");

    const first = await gradeCaptured({ kind: "first" });
    const filled = fillGradebookDetailed(
      GRADEBOOK,
      first.rows.map((r) => ({
        studentId: r.studentId,
        score: r.score,
        max: r.max,
      })),
      7,
    );
    expect(filled.matched).toBe(3);
    expect(filled.unmatchedResults).toEqual([]);
    expect(filled.unwritableRows).toEqual([]);
    expect(Buffer.from(filled.csv, "utf8")).toEqual(
      Buffer.from(FILLED_GRADEBOOK, "utf8"),
    );
  });
});
