// Class grading tests (v1.5 plan Task 9, spec §5.5 and §8): latest
// Finish wins, copied codes flag both rows, task statistics aggregate
// engine verdicts, gradebook filling is byte-preserving, and the
// 300-student budgets hold.

import { describe, expect, it } from "vitest";

import type { TaskAnswer } from "../engine/generated/TaskAnswer";
import { engine } from "../engine/index";
import { gradeCsv } from "./worker";
import {
  ASSIGNMENT_FILE,
  ASSIGNMENT_JSON,
  correctAnswers,
  makeCode,
  makeCodeForAssignment,
  variantFor,
  wrongAnswer,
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

function wrongAnswers(studentId: string): TaskAnswer[] {
  const variant = variantFor(studentId);
  return ASSIGNMENT_FILE.tasks.map((t) => wrongAnswer(variant, t.task));
}

function corruptCode(code: string): string {
  const mid = Math.floor(code.length / 2);
  return `${code.slice(0, mid)}${code[mid] === "0" ? "1" : "0"}${code.slice(mid + 1)}`;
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

  it("copied non-counted codes flag both students while newer own codes score", async () => {
    const a = "student01@example.edu";
    const b = "student02@example.edu";
    const copied = makeCode(a, 41_100);
    const ownA = makeCode(a, 41_200);
    const ownB = makeCode(b, 41_300);
    const out = await gradeText(csvRows([
      `${a},${copied}`,
      `${a},${ownA}`,
      `${b},${copied}`,
      `${b},${ownB}`,
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const rowA = out.report.rows.find((r) => r.studentId === a);
    const rowB = out.report.rows.find((r) => r.studentId === b);
    expect(rowA?.code).toBe(ownA);
    expect(rowB?.code).toBe(ownB);
    expect(rowA?.score).toBe(rowA?.max);
    expect(rowB?.score).toBe(rowB?.max);
    expect(rowA?.flags).toContain("duplicate");
    expect(rowB?.flags).toContain("duplicate");
  });

  it("an equal finished_min tie counts the code from the later row when it is correct", async () => {
    const id = "student01@example.edu";
    const wrongCode = makeCode(id, 45_100, wrongAnswers(id));
    const rightCode = makeCode(id, 45_100);
    const out = await gradeText(csvRows([
      `${id},${wrongCode}`,
      `${id},${rightCode}`,
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const row = out.report.rows[0];
    expect(row.code).toBe(rightCode);
    expect(row.score).toBe(row.max);
    expect(row.flags).toContain("tie");
    expect(row.otherCodes).toEqual([wrongCode]);
  });

  it("an equal finished_min tie counts the later row even when that code is wrong", async () => {
    const id = "student01@example.edu";
    const rightCode = makeCode(id, 45_200);
    const wrongCode = makeCode(id, 45_200, wrongAnswers(id));
    const out = await gradeText(csvRows([
      `${id},${rightCode}`,
      `${id},${wrongCode}`,
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const row = out.report.rows[0];
    expect(row.code).toBe(wrongCode);
    expect(row.score).toBe(0);
    expect(row.flags).toContain("tie");
    expect(row.otherCodes).toEqual([rightCode]);
  });

  it("an equal finished_min tie within one row counts the later cell", async () => {
    const id = "student01@example.edu";
    const rightCode = makeCode(id, 45_300);
    const wrongCode = makeCode(id, 45_300, wrongAnswers(id));
    const out = await gradeText(
      `Email address,First answer,Later answer\n${id},${rightCode},${wrongCode}\n`,
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const row = out.report.rows[0];
    expect(row.code).toBe(wrongCode);
    expect(row.score).toBe(0);
    expect(row.flags).toContain("tie");
    expect(row.otherCodes).toEqual([rightCode]);
  });

  it("different finished_min codes choose the newest without a tie flag", async () => {
    const id = "student01@example.edu";
    const older = makeCode(id, 45_400, wrongAnswers(id));
    const newer = makeCode(id, 45_500);
    const out = await gradeText(csvRows([
      `${id},${older}`,
      `${id},${newer}`,
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const row = out.report.rows[0];
    expect(row.code).toBe(newer);
    expect(row.score).toBe(row.max);
    expect(row.flags).not.toContain("tie");
  });

  it("an undecodable newer-looking candidate does not beat a decodable older one", async () => {
    const id = "student01@example.edu";
    const older = makeCode(id, 45_600);
    const invalidNewer = corruptCode(makeCode(id, 45_700));
    const out = await gradeText(csvRows([
      `${id},${older}`,
      `${id},${invalidNewer}`,
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const row = out.report.rows[0];
    expect(row.code).toBe(older);
    expect(row.score).toBe(row.max);
    expect(row.otherCodes).toEqual([invalidNewer]);
  });

  it("a newer decodable code for another assignment wins and carries assignment_mismatch", async () => {
    const id = "student01@example.edu";
    const ownOlder = makeCode(id, 45_800);
    const otherAssignment = { ...ASSIGNMENT_FILE, id: "grade-other-assignment" };
    const otherNewer = makeCodeForAssignment(otherAssignment, id, 45_900);
    const out = await gradeText(csvRows([
      `${id},${ownOlder}`,
      `${id},${otherNewer}`,
    ]));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const row = out.report.rows[0];
    expect(row.code).toBe(otherNewer);
    expect(row.flags).toContain("assignment_mismatch");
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
