// Column and LMS adapter detection (v1.5 plan Task 9, spec §8.2).

import { describe, expect, it } from "vitest";

import { detectColumns, codeColumnsFromCells } from "./columns";
import { parseCsv } from "./csv";
import { fixtureCsv, makeCode } from "./testUtils";

const CODES = {
  student01: "",
  student02: "",
};

function rowsOf(name: string): string[][] {
  if (CODES.student01 === "") {
    CODES.student01 = makeCode("student01@example.edu", 30_000);
    CODES.student02 = makeCode("student02@example.edu", 30_100);
  }
  return parseCsv(fixtureCsv(name, CODES));
}

describe("detectColumns", () => {
  it.each([
    ["canvas-classic-responses.csv", "canvas-classic", 2],
    ["canvas-new-responses.csv", "canvas-new", 2],
    ["moodle-responses.csv", "moodle", 2],
    ["google-forms-responses.csv", "google-forms", 1],
    ["ms-forms-responses.csv", "ms-forms", 3],
  ] as const)("detects %s", (file, lms, id) => {
    const detected = detectColumns(rowsOf(file));
    expect(detected.lms).toBe(lms);
    expect(detected.id).toBe(id);
    expect(detected.codeCells).toEqual([
      [1, expect.any(Number)],
      [2, expect.any(Number)],
    ]);
  });

  it("uses the first duplicate header name and never crashes on duplicates", () => {
    const rows = [
      ["Email address", "Email address", "Answer"],
      ["student01@example.edu", "other@example.edu", "NP1-AAAAA"],
    ];
    expect(detectColumns(rows).id).toBe(0);
  });

  it("leaves id undefined for an unknown CSV but still finds NP1 cells", () => {
    const rows = [
      ["Whatever", "Answer"],
      ["not an id", "NP1-AAAAA"],
    ];
    const detected = detectColumns(rows);
    expect(detected.lms).toBe("unknown");
    expect(detected.id).toBeUndefined();
    expect(detected.codeCells).toEqual([[1, 1]]);
  });

  it("summarises the columns that contain detected code cells", () => {
    expect(
      codeColumnsFromCells([
        [1, 4],
        [2, 4],
        [3, 7],
      ]),
    ).toEqual([4, 7]);
  });
});
