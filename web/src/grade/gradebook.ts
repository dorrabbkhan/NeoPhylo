// Byte-preserving gradebook filling and the spreadsheet-safe results CSV
// (v1.5 Task 9, spec §8.3). The scanner below keeps source string spans so
// a fill replaces only the inside of the chosen cells: the BOM, quoting,
// line endings, raggedness and every unrelated byte survive unchanged.

import { detectGradebook, gradebookIdColumns } from "./adapters";
import { sniffDelimiter, type CsvDelimiter } from "./csv";
import type { GradedStudent } from "./worker";

export interface GradebookScore {
  studentId: string;
  score: number;
  max: number;
}

export interface FillDetails {
  csv: string;
  matched: number;
  unmatchedResults: string[];
  /** Rows whose id matched but whose ragged row has no target cell. */
  unwritableRows: number[];
}

interface CellSpan {
  start: number;
  end: number;
  innerStart: number;
  innerEnd: number;
  value: string;
}

interface RowSpan {
  cells: CellSpan[];
}

function isNl(c: string): boolean {
  return c === "\n" || c === "\r";
}

function finishCell(
  text: string,
  start: number,
  end: number,
  value: string,
  offset: number,
): CellSpan {
  let lead = 0;
  while (lead < end - start && (text[start + lead] === " " || text[start + lead] === "\t")) lead += 1;
  let trail = 0;
  while (trail < end - start - lead) {
    const c = text[end - trail - 1];
    if (c !== " " && c !== "\t") break;
    trail += 1;
  }
  const first = start + lead;
  const last = end - trail - 1;
  const quoted = text[first] === '"' && text[last] === '"' && first < last;
  return {
    start: start + offset,
    end: end + offset,
    innerStart: (quoted ? first + 1 : first) + offset,
    innerEnd: (quoted ? last : end - trail) + offset,
    value,
  };
}

/** Lenient positional scan matching parseCsv's malformed-input behavior.
 * Values are parsed after the same leading-BOM skip parseCsv makes, while
 * every span is shifted back onto the original string so rewrites preserve
 * the BOM bytes exactly. */
export function scanCsvSpans(text: string): RowSpan[] {
  const offset = text.startsWith("\ufeff") ? 1 : 0;
  const input = offset === 1 ? text.slice(1) : text;
  const delim: CsvDelimiter = sniffDelimiter(input);
  const rows: RowSpan[] = [];
  let cells: CellSpan[] = [];
  let cellStart = 0;
  let value = "";
  let inQuotes = false;
  let quotedCell = false;
  let afterQuote = false;

  const endCell = (end: number) => {
    cells.push(finishCell(input, cellStart, end, value, offset));
    value = "";
    quotedCell = false;
    afterQuote = false;
  };
  const endRow = (end: number) => {
    endCell(end);
    rows.push({ cells });
    cells = [];
  };

  for (let i = 0; i < input.length; i += 1) {
    const c = input[i];
    if (inQuotes) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          value += '"';
          i += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else value += c;
      continue;
    }
    if (c === '"' && value.length === 0 && !quotedCell) {
      inQuotes = true;
      quotedCell = true;
      continue;
    }
    if (c === delim) {
      endCell(i);
      cellStart = i + 1;
      continue;
    }
    if (isNl(c)) {
      endRow(i);
      if (c === "\r" && input[i + 1] === "\n") i += 1;
      cellStart = i + 1;
      continue;
    }
    if (afterQuote && (c === " " || c === "\t")) continue;
    afterQuote = false;
    value += c;
  }
  if (value.length > 0 || cells.length > 0 || input.endsWith(delim)) endRow(input.length);
  return rows;
}

function norm(s: string): string {
  return s.replace(/^\ufeff/, "").trim().toLowerCase();
}

function columnIndex(header: string[], column: number | string): number | null {
  if (typeof column === "number") return column >= 0 && column < header.length ? column : null;
  const wanted = norm(column);
  const i = header.findIndex((h) => norm(h) === wanted);
  return i >= 0 ? i : null;
}

function scoreText(score: number): string {
  return String(score);
}

function displayNumber(score: number): string {
  return String(Number(score.toFixed(3)));
}

/** Fill the gradebook and report which results could not be written.
 * Matching uses only ID-like columns, never names, and duplicate IDs are
 * not guessed. */
export function fillGradebookDetailed(
  gradebookCsv: string,
  results: GradebookScore[],
  column: number | string,
): FillDetails {
  const rows = scanCsvSpans(gradebookCsv);
  const headerRow = rows[0];
  if (headerRow === undefined) {
    return {
      csv: gradebookCsv,
      matched: 0,
      unmatchedResults: results.map((r) => r.studentId),
      unwritableRows: [],
    };
  }
  const header = headerRow.cells.map((c) => c.value);
  const target = columnIndex(header, column);
  if (target === null) {
    return {
      csv: gradebookCsv,
      matched: 0,
      unmatchedResults: results.map((r) => r.studentId),
      unwritableRows: [],
    };
  }
  const kind = detectGradebook(header);
  const idCols = gradebookIdColumns(header, kind);
  const byId = new Map<string, GradebookScore[]>();
  for (const r of results) {
    const key = norm(r.studentId);
    if (key === "") continue;
    byId.set(key, [...(byId.get(key) ?? []), r]);
  }

  // An id repeated in the same gradebook column is ambiguous even when
  // its first row is reached before the duplicate; matching it would be
  // guessing. Count rows per column before matching anything.
  const keyRows = new Map<string, Set<number>>();
  for (let ri = 1; ri < rows.length; ri += 1) {
    for (const idCol of idCols) {
      const key = norm(rows[ri].cells[idCol]?.value ?? "");
      if (key === "") continue;
      const k = `${idCol}:${key}`;
      const set = keyRows.get(k) ?? new Set<number>();
      set.add(ri);
      keyRows.set(k, set);
    }
  }

  // Match rows in a first pass and count every row claiming the same
  // result. A repeated result is ambiguous even when the duplicates sit
  // in different ID columns; matching its first row would be guessing.
  const matchByRow = new Map<number, GradebookScore>();
  const rowsByResult = new Map<GradebookScore, Set<number>>();
  for (let ri = 1; ri < rows.length; ri += 1) {
    const row = rows[ri];
    const rowMatches = new Set<GradebookScore>();
    for (const idCol of idCols) {
      const key = norm(row.cells[idCol]?.value ?? "");
      if (key === "") continue;
      if ((keyRows.get(`${idCol}:${key}`)?.size ?? 0) !== 1) continue;
      const matches = byId.get(key) ?? [];
      if (matches.length === 1) rowMatches.add(matches[0]);
    }
    if (rowMatches.size !== 1) continue;
    const match = [...rowMatches][0];
    matchByRow.set(ri, match);
    const rowsForMatch = rowsByResult.get(match) ?? new Set<number>();
    rowsForMatch.add(ri);
    rowsByResult.set(match, rowsForMatch);
  }

  const replacements: { start: number; end: number; text: string }[] = [];
  const written = new Set<GradebookScore>();
  const unwritableRows: number[] = [];
  for (let ri = 1; ri < rows.length; ri += 1) {
    const match = matchByRow.get(ri);
    if (match === undefined || (rowsByResult.get(match)?.size ?? 0) !== 1) continue;
    const cell = rows[ri].cells[target];
    if (cell === undefined) {
      unwritableRows.push(ri);
      continue;
    }
    replacements.push({
      start: cell.innerStart,
      end: cell.innerEnd,
      text: scoreText(match.score),
    });
    written.add(match);
  }

  let csv = "";
  let pos = 0;
  for (const r of replacements.sort((a, b) => a.start - b.start)) {
    csv += gradebookCsv.slice(pos, r.start) + r.text;
    pos = r.end;
  }
  csv += gradebookCsv.slice(pos);
  return {
    csv,
    matched: written.size,
    unmatchedResults: results.filter((r) => !written.has(r)).map((r) => r.studentId),
    unwritableRows,
  };
}

/** The plan interface: only the filled CSV text. */
export function fillGradebook(
  gradebookCsv: string,
  results: GradebookScore[],
  column: number | string,
): string {
  return fillGradebookDetailed(gradebookCsv, results, column).csv;
}

const PLAIN_SIGNED_NUMBER = /^[+-]?[0-9][0-9 ().,-]*$/;

function csvCell(value: string): string {
  // Spreadsheet formula injection guard: a leading apostrophe makes Excel,
  // Sheets and LibreOffice treat the cell as text. Plain signed numbers and
  // phone-style IDs are legitimate numeric-looking text, not formulas.
  const alwaysDangerous = value.startsWith("=") || value.startsWith("@") ||
    value.startsWith("\t") || value.startsWith("\r");
  const signedDanger = (value.startsWith("+") || value.startsWith("-")) &&
    !PLAIN_SIGNED_NUMBER.test(value);
  const guarded = alwaysDangerous || signedDanger ? `'${value}` : value;
  return `"${guarded.replaceAll('"', '""')}"`;
}

/** Plain RFC 4180 results export. IDs and codes keep their source text;
 * only formula-leading cells receive the spreadsheet-safe apostrophe. */
export function resultsCsv(rows: GradedStudent[]): string {
  const taskCount = rows.reduce((m, r) => Math.max(m, r.tasks.length), 0);
  const taskHeaders = Array.from({ length: taskCount }, (_, i) =>
    `task_${i + 1}_first,task_${i + 1}_final`,
  ).join(",");
  const header = `student_id,code,other_codes,score,max,percent,flags${taskCount > 0 ? `,${taskHeaders}` : ""}`;
  const lines = rows.map((r) => {
    const percent = r.max === 0 ? "0" : displayNumber((100 * r.score) / r.max);
    const taskCells = Array.from({ length: taskCount }, (_, i) => {
      const t = r.tasks[i];
      return t === undefined
        ? ","
        : `${t.first_ok ? "correct" : "incorrect"},${t.final_ok ? "correct" : "incorrect"}`;
    }).join(",");
    return [
      csvCell(r.studentId),
      csvCell(r.code ?? ""),
      csvCell(r.otherCodes.join("\n")),
      scoreText(r.score),
      scoreText(r.max),
      percent,
      csvCell(r.flags.join(";")),
      ...(taskCount > 0 ? [taskCells] : []),
    ].join(",");
  });
  return `${header}\r\n${lines.join("\r\n")}${lines.length > 0 ? "\r\n" : ""}`;
}
