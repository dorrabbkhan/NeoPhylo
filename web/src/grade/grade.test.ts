// Class grading tests (v1.5 plan Task 9, spec §5.5 and §8): latest
// Finish wins, copied codes flag both rows, task statistics aggregate
// engine verdicts, gradebook filling is byte-preserving, and the
// 300-student budgets hold.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import type { TaskAnswer } from "../engine/generated/TaskAnswer";
import { engine } from "../engine/index";
import { fillGradebook, fillGradebookDetailed, resultsCsv } from "./gradebook";
import { gradeCsv } from "./worker";
import type { GradedStudent } from "./worker";
import {
  ASSIGNMENT_FILE,
  ASSIGNMENT_JSON,
  correctAnswers,
  makeCode,
  variantFor,
} from "./testUtils";

function csvRows(rows: string[]): string {
  return "Email address,Answer\n" + rows.join("\n") + "\n";
}

async function gradeText(csvText: string) {
  return gradeCsv({
    assignmentJson: ASSIGNMENT_JSON,
    csvText,
    idColumn: 0,
    codeColumn: null,
    rule: { kind: "weighted", partial: 0.5 },
  });
}

describe("gradeCsv", () => {
  it("two codes, latest counts", async () => {
    const id = "student01@example.edu";
    const variant = variantFor(id);
    const correct = correctAnswers(variant);
    const wrongNumeric: TaskAnswer = { kind: "number", value: 0 };
    const early = makeCode(id, 40_000, [correct[0], wrongNumeric]);
    const late = makeCode(id, 40_100);
    const out = await gradeText(csvRows([
      `${id},${early}`,
      `${id},${late}`,
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.report.rows).toHaveLength(1);
    const row = out.report.rows[0];
    expect(row.score).toBe(row.max);
    expect(row.code).toBe(late);
    expect(row.otherCodes).toEqual([early]);
    expect(row.flags).not.toContain("duplicate");
  });

  it("the same code under two students flags Duplicate on both", async () => {
    const code = makeCode("student01@example.edu", 41_000);
    const out = await gradeText(csvRows([
      `student01@example.edu,${code}`,
      `student02@example.edu,${code}`,
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.report.rows).toHaveLength(2);
    expect(out.report.rows[0]?.flags).toContain("duplicate");
    expect(out.report.rows[1]?.flags).toContain("duplicate");
    expect(out.report.rows[1]?.flags).toContain("id_mismatch");
  });

  it("aggregates first/final percentages and the three most common wrong answers", async () => {
    const rows: string[] = [];
    for (const n of [1, 2, 3, 4]) {
      const id = `student0${n}@example.edu`;
      const variant = variantFor(id);
      const correct = correctAnswers(variant);
      let code: string;
      if (n === 1) {
        code = makeCode(id, 42_000 + n);
      } else {
        const wrongZero: TaskAnswer = { kind: "number", value: 0 };
        const last = n === 2 ? correct[1] : null;
        code = makeCode(
          id,
          42_000 + n,
          [correct[0], wrongZero],
          [null, last],
        );
      }
      rows.push(`${id},${code}`);
    }
    const out = await gradeText(csvRows(rows));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const stat = out.report.taskStats[1];
    expect(stat.graded).toBe(4);
    expect(stat.firstCorrect).toBe(1);
    expect(stat.finalCorrect).toBe(2);
    expect(stat.wrong[0]).toEqual({ answer: "0", count: 2 });
    expect(stat.wrong.length).toBeLessThanOrEqual(3);
    const s2 = out.report.rows.find((r) => r.studentId === "student02@example.edu");
    expect(s2?.score).toBe(2);
    expect(s2?.max).toBe(3);
  });

  it("an invalid code is checksum and a missing code is missing; neither is dropped", async () => {
    const good = makeCode("student01@example.edu", 43_000);
    const mid = Math.floor(good.length / 2);
    const bad = `${good.slice(0, mid)}${good[mid] === "0" ? "1" : "0"}${good.slice(mid + 1)}`;
    const out = await gradeText(csvRows([
      `student01@example.edu,${bad}`,
      "student02@example.edu,",
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.report.rows).toHaveLength(2);
    expect(out.report.rows[0]?.flags).toContain("checksum");
    expect(out.report.rows[0]?.score).toBe(0);
    expect(out.report.rows[1]?.flags).toContain("missing");
    expect(out.report.rows[1]?.score).toBe(0);
  });

  it("reports progress that advances once per student", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `student${String(i + 1).padStart(2, "0")}@example.edu`);
    const csvText = csvRows(ids.map((id, i) =>
      `${id},${makeCode(id, 44_000 + i, [
        { kind: "pair", value: [0, 1] },
        { kind: "number", value: 0 },
      ])}`,
    ));
    const seen: [number, number][] = [];
    const out = await gradeCsv({
      assignmentJson: ASSIGNMENT_JSON,
      csvText,
      idColumn: 0,
      codeColumn: null,
      rule: { kind: "first" },
      onProgress: (done, total) => seen.push([done, total]),
    });
    expect(out.ok).toBe(true);
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.at(-1)).toEqual([12, 12]);
    for (let i = 1; i < seen.length; i += 1) {
      expect(seen[i][0]).toBeGreaterThan(seen[i - 1][0]);
    }
  });

  it("@perf grades 300 synthetic students without bootstrap in under 10 seconds", async () => {
    const ids = Array.from({ length: 300 }, (_, i) => `student${String(i + 1).padStart(3, "0")}@example.edu`);
    const wrong: TaskAnswer[] = [
      { kind: "pair", value: [0, 1] },
      { kind: "number", value: 0 },
    ];
    const csvText = csvRows(ids.map((id, i) => `${id},${makeCode(id, 45_000 + i, wrong)}`));
    const start = performance.now();
    const out = await gradeCsv({
      assignmentJson: ASSIGNMENT_JSON,
      csvText,
      idColumn: 0,
      codeColumn: null,
      rule: { kind: "first" },
    });
    const elapsed = performance.now() - start;
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.report.rows).toHaveLength(300);
    expect(elapsed).toBeLessThan(10_000);
  }, 20_000);

  it("@perf grades 300 predict_branch students in under 60 seconds with advancing progress", async () => {
    const exercise = structuredClone((ASSIGNMENT_FILE.content as { exercise: unknown }).exercise) as {
      bootstrap?: { replicates: number; seed: number };
      data: { sim?: { length: number } };
    };
    exercise.bootstrap = { replicates: 100, seed: 39 };
    if (exercise.data.sim !== undefined) exercise.data.sim.length = 300;
    const file = {
      ...ASSIGNMENT_FILE,
      id: "grade-branch-perf",
      content: { exercise },
      tasks: [{ task: { kind: "predict_branch" as const }, points: 1 }],
    };
    const json = JSON.stringify(file);
    const wrong: TaskAnswer[] = [{ kind: "branch", value: ["A", "B"] }];
    const ids = Array.from({ length: 300 }, (_, i) => `student${String(i + 1).padStart(3, "0")}@example.edu`);
    const rows = ids.map((id, i) => {
      const variant = engine.makeVariant(json, id);
      expect(variant.ok).toBe(true);
      if (!variant.ok) throw new Error("variant failed");
      const code = engine.encodeCode(json, variant.value, id, wrong.map((first) => ({
        first,
        last: null,
        attempts: 1,
      })), 46_000 + i);
      expect(code.ok).toBe(true);
      if (!code.ok) throw new Error("encode failed");
      return `${id},${code.value}`;
    });
    const seen: number[] = [];
    const start = performance.now();
    const out = await gradeCsv({
      assignmentJson: json,
      csvText: csvRows(rows),
      idColumn: 0,
      codeColumn: null,
      rule: { kind: "first" },
      onProgress: (done) => seen.push(done),
    });
    const elapsed = performance.now() - start;
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.report.rows).toHaveLength(300);
    expect(seen.length).toBeGreaterThan(10);
    expect(seen.at(-1)).toBe(300);
    expect(elapsed).toBeLessThan(60_000);
  }, 75_000);
});

describe("fillGradebook", () => {
  const scores = [
    { studentId: "student01@example.edu", score: 9.5, max: 10 },
    { studentId: "student02@example.edu", score: 7.25, max: 10 },
    { studentId: "student03@example.edu", score: 4, max: 10 },
  ];

  it("writes only the chosen Canvas column and keeps every other byte exactly", () => {
    const input = readFileSync(resolve("src", "grade", "__fixtures__", "canvas-gradebook.csv"), "utf8");
    const out = fillGradebook(input, scores, 5);
    const expected = '\ufeffStudent,ID,SIS User ID,SIS Login ID,Section,Homework: NJ by hand,Other assignment,Course total\r\n' +
      'Points Possible,,,,,10,20,30\r\n' +
      '"One, Student",101,student01@example.edu,s01-login,Section A,9.5,"keep, comma","line one\nline two"\r\n' +
      '"Two, Student",102,student02@example.edu,s02-login,Section A,"7.25",7,28\r\n';
    expect(out).toBe(expected);
  });

  it("writes only the chosen Moodle column and keeps quoting, the BOM and CRLF bytes", () => {
    const input = readFileSync(resolve("src", "grade", "__fixtures__", "moodle-gradebook.csv"), "utf8");
    const out = fillGradebook(input, scores, "Assignment: Homework: NJ by hand");
    const expected = '\ufeff"First name",Surname,"ID number",Institution,Department,"Email address","Assignment: Homework: NJ by hand","Feedback: Homework: NJ by hand","Course total"\r\n' +
      'Student,One,student01@example.edu,Example University,Biology,student01@example.edu,9.5,"keep ""quoted"" feedback",18.00\r\n' +
      'Student,Two,student02@example.edu,Example University,Biology,student02@example.edu,7.25,,15.00\r\n';
    expect(out).toBe(expected);
  });

  it("writes the engine score exactly rather than a display-rounded number", () => {
    const input = readFileSync(resolve("src", "grade", "__fixtures__", "moodle-gradebook.csv"), "utf8");
    const third = 1 / 3;
    const out = fillGradebook(input, [
      { studentId: "student01@example.edu", score: third, max: 1 },
    ], 6);
    expect(out).toContain(`student01@example.edu,${String(third)},`);
    expect(out).not.toContain("student01@example.edu,0.333,");
  });

  it("duplicate IDs in the gradebook are ambiguous and are not guessed", () => {
    const input = readFileSync(resolve("src", "grade", "__fixtures__", "moodle-gradebook.csv"), "utf8")
      .replaceAll("student02@example.edu", "student01@example.edu");
    const detailed = fillGradebookDetailed(input, scores, 6);
    expect(detailed.matched).toBe(0);
    expect(detailed.unmatchedResults).toEqual([
      "student01@example.edu",
      "student02@example.edu",
      "student03@example.edu",
    ]);
  });

  it("conflicting ID columns in one gradebook row are ambiguous and stay byte-identical", () => {
    const fixture = readFileSync(resolve("src", "grade", "__fixtures__", "moodle-gradebook.csv"), "utf8");
    const input = fixture
      .split("\r\n")
      .slice(0, 2)
      .join("\r\n")
      .replace(
        "Student,One,student01@example.edu,Example University,Biology,student01@example.edu,",
        "Student,One,student01@example.edu,Example University,Biology,student02@example.edu,",
      ) + "\r\n";
    const detailed = fillGradebookDetailed(input, [
      { studentId: "student01@example.edu", score: 1, max: 10 },
      { studentId: "student02@example.edu", score: 2, max: 10 },
    ], 6);
    expect(detailed.matched).toBe(0);
    expect(detailed.unmatchedResults).toEqual([
      "student01@example.edu",
      "student02@example.edu",
    ]);
    expect(detailed.csv).toBe(input);
  });

  it("the same result id in different rows and ID columns is ambiguous", () => {
    const input = [
      "Email address,ID number,Assignment",
      "student01@example.edu,other1,",
      "student02@example.edu,student01@example.edu,",
      "",
    ].join("\r\n");
    const detailed = fillGradebookDetailed(input, [
      { studentId: "student01@example.edu", score: 1, max: 10 },
    ], 2);
    expect(detailed.matched).toBe(0);
    expect(detailed.unmatchedResults).toEqual(["student01@example.edu"]);
    expect(detailed.csv).toBe(input);
  });

  it("reports unmatched results and never appends or guesses rows", () => {
    const input = readFileSync(resolve("src", "grade", "__fixtures__", "moodle-gradebook.csv"), "utf8");
    const detailed = fillGradebookDetailed(input, scores, 6);
    expect(detailed.matched).toBe(2);
    expect(detailed.unmatchedResults).toEqual(["student03@example.edu"]);
    expect(detailed.csv).not.toContain("student03@example.edu,");
    expect(detailed.csv.split("\r\n")).toHaveLength(input.split("\r\n").length);
  });
});

describe("resultsCsv", () => {
  it("is RFC 4180 quoted and guards spreadsheet formula cells", () => {
    const row: GradedStudent = {
      key: "=student01@example.edu",
      row: 1,
      rows: [1],
      studentId: "=student01@example.edu",
      code: "NP1-EXACTLY-as pasted",
      otherCodes: [],
      score: 1,
      max: 3,
      flags: ["missing"],
      tasks: [],
      nameTable: null,
    };
    const text = resultsCsv([row]);
    expect(text).toContain("'=student01@example.edu");
    expect(text).toContain('"NP1-EXACTLY-as pasted"');
    expect(text).toContain("missing");
    expect(text.split("\r\n")[0]).toContain("student_id");
  });
});
