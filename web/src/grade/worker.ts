// The offline grading pipeline (v1.5 Task 9, spec §5.5 and §8). TypeScript
// only parses exports, finds and orders codes, detects copied codes and
// counts the engine's verdicts. Correctness, scores, mismatch flags and
// every answer decode/grade decision come from engine.grade/decodeCode.
//
// `gradeCsv` is transport-free so unit tests run it in-process; the bottom
// of the file wires the same function to a lazy dedicated worker.

import init from "../engine/pkg/neophylo_wasm.js";

import { formatWrongAnswer, nameTableForStudent } from "./answers";
import { parseCsv } from "./csv";
import { detectColumns } from "./columns";
import type { DetectedColumns } from "./columns";
import { bindWasmExports, engine } from "../engine/index";
import type { CodePayload } from "../engine/generated/CodePayload";
import type { Flag } from "../engine/generated/Flag";
import type { Quantity } from "../engine/generated/Quantity";
import type { Rule } from "../engine/generated/Rule";
import type { TaskResult } from "../engine/generated/TaskResult";
import type { TaskRef } from "../engine/generated/TaskRef";

export interface GradeJobInput {
  assignmentJson: string;
  csvText: string;
  /** Zero-based header column holding the LMS id; null means no id column. */
  idColumn: number | null;
  /** Zero-based column to search, or null to search every cell. */
  codeColumn: number | null;
  rule: Rule;
  /** In-process tests pass the callback here; worker messages use postMessage. */
  onProgress?: (done: number, total: number) => void;
}

export type GradeRowFlag = Flag | "tie";

export interface GradedStudent {
  key: string;
  /** First zero-based source row (the header is row 0). */
  row: number;
  /** Every source row grouped into this student. */
  rows: number[];
  /** The id exactly as it appeared in the LMS cell. */
  studentId: string;
  /** The exact code text that counted, or null when the row is missing. */
  code: string | null;
  /** Older Finish codes and undecodable extra candidates, exactly as pasted. */
  otherCodes: string[];
  score: number;
  max: number;
  flags: GradeRowFlag[];
  tasks: TaskResult[];
  /** Variant labels used only to aggregate/display pair answers. */
  nameTable: string[] | null;
}

export interface WrongAnswerCount {
  answer: string;
  count: number;
}

export interface TaskStat {
  task: number;
  graded: number;
  firstCorrect: number;
  finalCorrect: number;
  firstPercent: number;
  finalPercent: number;
  wrong: WrongAnswerCount[];
}

export interface GradeReport {
  rows: GradedStudent[];
  taskStats: TaskStat[];
  detection: DetectedColumns;
}

export type GradeOutcome =
  | { ok: true; report: GradeReport }
  | { ok: false; error: string };

interface Candidate {
  row: number;
  column: number;
  /** Zero-based order of this NP1- candidate within its cell. */
  position: number;
  text: string;
  payload: CodePayload | null;
  /** The exact trimmed text that decodes; for an invalid candidate, the longest paste. */
  decodedText: string;
}

const VALID_TAIL = /[0-9A-Za-z\s-]/;
const MAX_CANDIDATE_SOURCE = 320;

function normalizeId(id: string): string {
  return id.trim().toLowerCase();
}

/** Progressive-trim extraction: spreadsheet prose after a pasted code is
 * arbitrary letters, so no regex can know where the code ends. The CRC in
 * the real format can: try the longest candidate first and shorten it until
 * decodeCode accepts one. When none decodes, keep the longest candidate as
 * the row's invalid submission. */
function decodeCandidate(source: string): { payload: CodePayload; text: string } | null {
  const limit = Math.min(source.length, MAX_CANDIDATE_SOURCE);
  for (let end = limit; end >= 5; end -= 1) {
    const candidate = source.slice(0, end);
    const decoded = engine.decodeCode(candidate);
    if (decoded.ok) return { payload: decoded.value, text: candidate };
  }
  return null;
}

function candidatesInCell(cell: string, row: number, column: number): Candidate[] {
  const out: Candidate[] = [];
  const starts = /np1/gi;
  for (let m = starts.exec(cell); m !== null; m = starts.exec(cell)) {
    let end = m.index + 3;
    while (
      end < cell.length &&
      VALID_TAIL.test(cell[end]) &&
      end - m.index < MAX_CANDIDATE_SOURCE
    ) {
      end += 1;
    }
    const text = cell.slice(m.index, end).replace(/[\s-]+$/u, "");
    if (text.length > text.replace(/^np1-?/i, "").length) {
      const decoded = decodeCandidate(text);
      out.push({
        row,
        column,
        position: out.length,
        text: decoded?.text ?? text,
        payload: decoded?.payload ?? null,
        decodedText: decoded?.text ?? text,
      });
    }
    starts.lastIndex = m.index + 3;
  }
  return out;
}

function candidatesInRow(row: string[], rowIndex: number, codeColumn: number | null): Candidate[] {
  const cols = codeColumn === null
    ? row.map((_, i) => i)
    : codeColumn >= 0 && codeColumn < row.length
      ? [codeColumn]
      : [];
  return cols.flatMap((c) => candidatesInCell(row[c] ?? "", rowIndex, c));
}

function payloadKey(p: CodePayload): string {
  return JSON.stringify(p);
}

/** Latest Finish wins. An equal timestamp is deterministic instead of
 * input-order accidents: the later source row wins, then the later cell
 * in that row, then the later candidate within that cell. */
function compareCandidates(a: Candidate, b: Candidate): number {
  const finished = (b.payload?.finished_min ?? 0) - (a.payload?.finished_min ?? 0);
  if (finished !== 0) return finished;
  if (a.row !== b.row) return b.row - a.row;
  if (a.column !== b.column) return b.column - a.column;
  return b.position - a.position;
}

/** Count the engine's verdicts; this function never compares an answer
 * with a key itself. The most-common list uses the final submission. */
export function aggregateTaskStats(
  rows: GradedStudent[],
  tasks: { task: TaskRef; points: number }[],
  precision: Map<Quantity, number>,
): TaskStat[] {
  return tasks.map((gradedTask, taskIndex) => {
    let graded = 0;
    let firstCorrect = 0;
    let finalCorrect = 0;
    const wrong = new Map<string, number>();
    for (const row of rows) {
      const result = row.tasks.find((t) => t.task === taskIndex);
      if (result === undefined) continue;
      graded += 1;
      if (result.first_ok) firstCorrect += 1;
      if (result.final_ok) {
        finalCorrect += 1;
      } else {
        const answer = result.last ?? result.first;
        if (answer !== null) {
          const label = formatWrongAnswer(answer, gradedTask.task, precision, row.nameTable);
          wrong.set(label, (wrong.get(label) ?? 0) + 1);
        }
      }
    }
    return {
      task: taskIndex,
      graded,
      firstCorrect,
      finalCorrect,
      firstPercent: graded === 0 ? 0 : (100 * firstCorrect) / graded,
      finalPercent: graded === 0 ? 0 : (100 * finalCorrect) / graded,
      wrong: [...wrong.entries()]
        .map(([answer, count]) => ({ answer, count }))
        .sort((a, b) => b.count - a.count || a.answer.localeCompare(b.answer))
        .slice(0, 3),
    };
  });
}

/** Grade one LMS CSV. Empty and header-only files are error states named
 * for the instructor; unreadable data rows are kept as `missing` rows. */
export async function gradeCsv(input: GradeJobInput): Promise<GradeOutcome> {
  try {
    const loaded = engine.loadAssignment(input.assignmentJson);
    if (!loaded.ok) {
      return { ok: false, error: `The assignment is malformed: ${loaded.error.kind}` };
    }
    const rows = parseCsv(input.csvText);
    if (rows.length === 0) return { ok: false, error: "The CSV is empty." };
    if (rows.length === 1) {
      return { ok: false, error: "The CSV has a header but no student rows." };
    }
    const detection = detectColumns(rows);
    const max = loaded.value.tasks.reduce((sum, t) => sum + t.points, 0);
    const needsPairLabels = loaded.value.tasks.some((t) => t.task.kind === "predict_pair");
    const precisionEntries = engine.precision();
    const precision = new Map<Quantity, number>(
      precisionEntries.ok ? precisionEntries.value as [Quantity, number][] : [],
    );

    interface Group {
      key: string;
      studentId: string;
      rows: number[];
      candidates: Candidate[];
    }
    const groups = new Map<string, Group>();
    for (let r = 1; r < rows.length; r += 1) {
      const source = rows[r];
      if (source.every((c) => c.trim() === "")) continue;
      const idCell = input.idColumn !== null && input.idColumn >= 0
        ? source[input.idColumn] ?? ""
        : "";
      const id = idCell.trim();
      const key = id === "" ? `row:${r}` : normalizeId(id);
      let group = groups.get(key);
      if (group === undefined) {
        group = { key, studentId: id, rows: [], candidates: [] };
        groups.set(key, group);
      }
      group.rows.push(r);
      if (group.studentId === "") group.studentId = id;
      group.candidates.push(...candidatesInRow(source, r, input.codeColumn));
    }

    // The copied-code check compares decoded payloads across different
    // students; whitespace, hyphens and Crockford aliases therefore cannot
    // disguise a copy.
    const owners = new Map<string, Set<string>>();
    for (const group of groups.values()) {
      for (const c of group.candidates) {
        if (c.payload === null) continue;
        const key = payloadKey(c.payload);
        const set = owners.get(key) ?? new Set<string>();
        set.add(group.key);
        owners.set(key, set);
      }
    }
    const duplicatedPayloads = new Set(
      [...owners.entries()].filter(([, set]) => set.size > 1).map(([key]) => key),
    );

    const total = groups.size;
    let done = 0;
    const progress = input.onProgress;
    progress?.(0, total);
    const gradedRows: GradedStudent[] = [];
    for (const group of groups.values()) {
      const valid = group.candidates
        .filter((c) => c.payload !== null)
        .sort(compareCandidates);
      const chosen = valid[0] ?? group.candidates[0];
      const bestFinished = valid[0]?.payload?.finished_min;
      const tiedForLatest = bestFinished !== undefined &&
        valid.some((c) => c !== valid[0] && c.payload?.finished_min === bestFinished);
      let score = 0;
      let flags: GradeRowFlag[] = [];
      let tasks: TaskResult[] = [];
      let code: string | null = null;
      let otherCodes: string[] = [];
      let nameTable: string[] | null = null;
      if (chosen === undefined) {
        flags = ["missing"];
      } else {
        code = chosen.text;
        otherCodes = group.candidates.filter((c) => c !== chosen).map((c) => c.text);
        if (chosen.payload === null) {
          flags = ["checksum"];
        } else {
          const result = engine.grade(
            input.assignmentJson,
            group.studentId === "" || input.idColumn === null ? null : group.studentId,
            chosen.text,
            input.rule,
          );
          if (!result.ok) {
            flags = ["checksum"];
          } else {
            score = result.value.score;
            flags = [...result.value.flags];
            tasks = result.value.tasks;
          }
          nameTable = nameTableForStudent(
            input.assignmentJson,
            chosen.payload.student_id,
            needsPairLabels,
          );
        }
        if (tiedForLatest && !flags.includes("tie")) flags.push("tie");
        const sharedCopy = group.candidates.some((c) =>
          c.payload !== null && duplicatedPayloads.has(payloadKey(c.payload)),
        );
        if (sharedCopy && !flags.includes("duplicate")) flags.push("duplicate");
      }
      gradedRows.push({
        key: group.key,
        row: group.rows[0],
        rows: group.rows,
        studentId: group.studentId,
        code,
        otherCodes,
        score,
        max,
        flags,
        tasks,
        nameTable,
      });
      done += 1;
      progress?.(done, total);
      // Let a real worker flush progress messages during very long runs.
      if (done % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    gradedRows.sort((a, b) => a.row - b.row);
    return {
      ok: true,
      report: {
        rows: gradedRows,
        taskStats: aggregateTaskStats(gradedRows, loaded.value.tasks, precision),
        detection,
      },
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "The CSV could not be graded.",
    };
  }
}

export type GradeWorkerToPage =
  | { type: "progress"; jobId: number; done: number; total: number }
  | { type: "result"; jobId: number; outcome: GradeOutcome };

export type GradePageToWorker = Omit<GradeJobInput, "onProgress"> & {
  type: "grade";
  jobId: number;
};

const isDedicatedWorker =
  typeof (globalThis as { importScripts?: unknown }).importScripts === "function" &&
  typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== "undefined";

if (isDedicatedWorker) {
  const scope = globalThis as unknown as {
    postMessage(m: GradeWorkerToPage): void;
    onmessage: ((e: MessageEvent<GradePageToWorker>) => void) | null;
  };
  let initPromise: Promise<unknown> | null = null;
  const ready = () =>
    (initPromise ??= init().then((exports_) => {
      bindWasmExports(exports_);
    }));
  scope.onmessage = (e) => {
    void (async () => {
      await ready();
      if (e.data.type !== "grade") return;
      const { jobId, ...job } = e.data;
      const outcome = await gradeCsv({
        ...job,
        onProgress: (done, total) => scope.postMessage({ type: "progress", jobId, done, total }),
      });
      scope.postMessage({ type: "result", jobId, outcome });
    })();
  };
}
