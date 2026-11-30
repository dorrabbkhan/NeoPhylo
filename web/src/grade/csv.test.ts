// CSV parsing tests (v1.5 plan Task 9, spec §8.2): RFC 4180 quoting,
// delimiter sniffing and the messy real exports of Review Focus 3.

import { describe, expect, it } from "vitest";

import { engine } from "../engine/index";
import { parseCsv } from "./csv";
import { detectColumns } from "./columns";
import { gradeCsv } from "./worker";
import { fixtureCsv, makeCode, ASSIGNMENT_JSON } from "./testUtils";

describe("parseCsv", () => {
  it("parses RFC 4180 rows, quoted commas, escaped quotes and quoted newlines", () => {
    const text = 'a,b\r\n"one, two","say ""hi"""\r\n"line one\nline two",z\r\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b"],
      ["one, two", 'say "hi"'],
      ["line one\nline two", "z"],
    ]);
  });

  it("sniffs commas, semicolons and tabs outside quotes", () => {
    expect(parseCsv("a,b\n1,2\n")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a;b\n1;2\n")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2\n")).toEqual([["a", "b"], ["1", "2"]]);
    // A delimiter inside a quoted header must not win the sniff.
    expect(parseCsv('"a;b",c\n1,2\n')).toEqual([["a;b", "c"], ["1", "2"]]);
  });

  it("strips one BOM and keeps ragged rows ragged", () => {
    expect(parseCsv("\ufeffa,b\n1\n2,3,4\n")).toEqual([
      ["a", "b"],
      ["1"],
      ["2", "3", "4"],
    ]);
  });

  it("messy exports", async () => {
    const early = makeCode("student01@example.edu", 10_000);
    const late = makeCode("student02@example.edu", 10_100);
    // The fixture codes are real engine codes and still decode.
    for (const code of [early, late]) {
      const decoded = engine.decodeCode(code);
      expect(decoded.ok).toBe(true);
    }
    const split = `${early.slice(0, 17)}\n  ${early.slice(17)}`;
    const text =
      "\ufeffSurname;First name;Email address;Email address;Response 1;Response 1\r\n" +
      `One;Student;student01@example.edu;duplicate@example.edu;"my code is ${split}\nthank you";unused\r\n` +
      `Two;Student;student02@example.edu;duplicate2@example.edu;unused;"paste this: ${late} — thanks"\r\n` +
      "Broken;Row;student03@example.edu\r\n";
    const rows = parseCsv(text);
    expect(rows[1]?.[4]).toContain("my code is");
    expect(rows[1]?.[4]).toContain("\n");
    const detected = detectColumns(rows);
    expect(detected.lms).toBe("moodle");
    expect(detected.id).toBe(2);
    expect(detected.codeCells).toHaveLength(2);
    const out = await gradeCsv({
      assignmentJson: ASSIGNMENT_JSON,
      csvText: text,
      idColumn: detected.id ?? null,
      codeColumn: null,
      rule: { kind: "first" },
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.report.rows).toHaveLength(3);
    expect(out.report.rows[0]?.score).toBe(out.report.rows[0]?.max);
    expect(out.report.rows[1]?.score).toBe(out.report.rows[1]?.max);
    expect(out.report.rows[2]?.flags).toContain("missing");
    expect(out.report.rows[2]?.studentId).toBe("student03@example.edu");
  });

  it("finds a real code broken by line breaks, spaces and extra hyphens", async () => {
    const id = "student01@example.edu";
    const code = makeCode(id, 11_000);
    const broken = `${code.slice(0, 12)}\n  - ${code.slice(12, 37)} -\t${code.slice(37)}`;
    const text = `Email address,Answer\n${id},"paste this: ${broken} — thanks"\n`;
    const out = await gradeCsv({
      assignmentJson: ASSIGNMENT_JSON,
      csvText: text,
      idColumn: 0,
      codeColumn: null,
      rule: { kind: "first" },
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.report.rows).toHaveLength(1);
    expect(out.report.rows[0]?.score).toBe(out.report.rows[0]?.max);
  });

  it("grades a tab-delimited export with the code in a later cell", async () => {
    const id = "student01@example.edu";
    const code = makeCode(id, 12_000);
    const text = `Email address\tNotes\tAnswer\n${id}\tno comma delimiter here\t${code}\n`;
    const rows = parseCsv(text);
    expect(rows[1]).toHaveLength(3);
    const detected = detectColumns(rows);
    expect(detected.codeCells).toEqual([[1, 2]]);
    const out = await gradeCsv({
      assignmentJson: ASSIGNMENT_JSON,
      csvText: text,
      idColumn: detected.id ?? null,
      codeColumn: null,
      rule: { kind: "first" },
    });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.report.rows[0]?.score).toBe(out.report.rows[0]?.max);
  });

  it("does not throw on an empty file, a header-only file, binary text or a 20 MB file", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a,b\n")).toEqual([["a", "b"]]);
    const binary = String.fromCharCode(0, 1, 31, 44, 65, 10, 0, 2);
    expect(() => parseCsv(binary)).not.toThrow();
    const big = `a,b\n${"x,y\n".repeat(5_000_000)}`;
    expect(big.length).toBeGreaterThan(20_000_000);
    const rows = parseCsv(big);
    expect(rows.length).toBe(5_000_001);
  }, 20_000);
});

describe("modelled LMS fixtures", () => {
  it("parses every response fixture after real-code substitution", () => {
    const codes = {
      student01: makeCode("student01@example.edu", 20_000),
      student02: makeCode("student02@example.edu", 20_100),
    };
    for (const name of [
      "canvas-classic-responses.csv",
      "canvas-new-responses.csv",
      "moodle-responses.csv",
      "google-forms-responses.csv",
      "ms-forms-responses.csv",
    ]) {
      const rows = parseCsv(fixtureCsv(name, codes));
      expect(rows.length, name).toBeGreaterThan(1);
      const detected = detectColumns(rows);
      expect(detected.codeCells.length, name).toBeGreaterThan(0);
    }
  });
});
