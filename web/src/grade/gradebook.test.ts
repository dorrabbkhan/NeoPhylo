// Gradebook filling and results-CSV export tests (v1.5 plan Task 9,
// spec §8.3): byte-preserving rewrites, BOM/quoted headers, ambiguous-ID
// refusal and spreadsheet-formula guarding.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { detectGradebook } from "./adapters";
import { fillGradebook, fillGradebookDetailed, resultsCsv, scanCsvSpans } from "./gradebook";
import { makeCode } from "./testUtils";
import type { GradedStudent } from "./worker";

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

  it("parses a BOM-prefixed quoted Canvas header and preserves every other byte", () => {
    const fixture = readFileSync(resolve("src", "grade", "__fixtures__", "canvas-gradebook.csv"), "utf8");
    const input = fixture.replace("\ufeffStudent,", '\ufeff"Student",');
    expect(input).not.toBe(fixture);
    const header = scanCsvSpans(input)[0]?.cells.map((c) => c.value) ?? [];
    expect(header[0]).toBe("Student");
    expect(detectGradebook(header)).toBe("canvas");
    const detailed = fillGradebookDetailed(input, scores, 5);
    expect(detailed.matched).toBe(2);
    const expected = input
      .replace('Section A,,"keep, comma"', 'Section A,9.5,"keep, comma"')
      .replace('Section A,"",7,28', 'Section A,"7.25",7,28');
    expect(detailed.csv).toBe(expected);
    expect(Buffer.from(detailed.csv, "utf8")).toEqual(Buffer.from(expected, "utf8"));
  });

  it("matches a BOM-prefixed quoted Moodle gradebook whose only id column is username", () => {
    const input = '\ufeff"First name",Surname,username,Assignment\r\n' +
      "Student,One,student01@example.edu,\r\n" +
      "Student,Two,student02@example.edu,\r\n";
    const header = scanCsvSpans(input)[0]?.cells.map((c) => c.value) ?? [];
    expect(header[0]).toBe("First name");
    expect(detectGradebook(header)).toBe("moodle");
    const detailed = fillGradebookDetailed(input, scores.slice(0, 2), 3);
    expect(detailed.matched).toBe(2);
    const expected = '\ufeff"First name",Surname,username,Assignment\r\n' +
      "Student,One,student01@example.edu,9.5\r\n" +
      "Student,Two,student02@example.edu,7.25\r\n";
    expect(detailed.csv).toBe(expected);
    expect(Buffer.from(detailed.csv, "utf8")).toEqual(Buffer.from(expected, "utf8"));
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
  function rowFor(studentId: string, code: string | null = null): GradedStudent {
    return {
      key: studentId,
      row: 1,
      rows: [1],
      studentId,
      code,
      otherCodes: [],
      score: 1,
      max: 3,
      flags: [],
      tasks: [],
      nameTable: null,
    };
  }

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

  it("writes the web-side tie flag in the flags column", () => {
    const row = { ...rowFor("student01@example.edu"), flags: ["tie" as const] };
    const text = resultsCsv([row]);
    expect(text.split("\r\n")[1]).toContain('"tie"');
  });

  it("guards formula-like ids without corrupting signed numbers, phone-style ids or codes", () => {
    const unchangedIds = ["+491234", "+49 (0) 30 1234", "-5"];
    const guardedIds = [
      "=1+1",
      "@SUM(A1)",
      "-1+1",
      "+cmd|' /C calc'!A0",
      "-SUM(A1)",
      "\t491234",
      "\r491234",
    ];
    const completionCode = makeCode("student01@example.edu", 54_000);
    const text = resultsCsv([
      ...unchangedIds.map((id) => rowFor(id)),
      ...guardedIds.map((id) => rowFor(id)),
      rowFor("student01@example.edu", completionCode),
    ]);
    for (const id of unchangedIds) expect(text).toContain(`"${id}"`);
    for (const id of guardedIds) expect(text).toContain(`"'${id}"`);
    expect(text).toContain(`"${completionCode}"`);
    expect(text).not.toContain(`"'${completionCode}"`);
  });
});
