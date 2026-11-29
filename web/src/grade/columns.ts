// Column detection for the instructor's confirmation step (v1.5 Task 9,
// spec §8.2). Codes are found by the literal NP1- prefix in any cell;
// the engine later decides whether each candidate really decodes.

import { detectLms, responseIdColumn, type LmsKind } from "./adapters";

export interface DetectedColumns {
  id?: number;
  codeCells: [row: number, col: number][];
  lms: LmsKind;
}

const CODE_RE = /NP1-[0-9A-Z]+/i;

export function containsCodePrefix(cell: string): boolean {
  return CODE_RE.test(cell);
}

export function detectColumns(rows: string[][]): DetectedColumns {
  const header = rows[0] ?? [];
  const lms = detectLms(header);
  const codeCells: [number, number][] = [];
  for (let r = 1; r < rows.length; r += 1) {
    for (let c = 0; c < rows[r].length; c += 1) {
      if (containsCodePrefix(rows[r][c])) codeCells.push([r, c]);
    }
  }
  return { id: responseIdColumn(header, lms), codeCells, lms };
}

/** Distinct columns containing at least one detected code, sorted. */
export function codeColumnsFromCells(cells: [number, number][]): number[] {
  return [...new Set(cells.map(([, c]) => c))].sort((a, b) => a - b);
}
