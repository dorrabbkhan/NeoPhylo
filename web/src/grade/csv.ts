// Dependency-free CSV parsing for LMS exports (v1.5 Task 9, spec §8.2).
// The parser is deliberately lenient: malformed exports still produce
// rows so the instructor can see what is missing, and no input shape can
// throw. It understands RFC 4180 quoting, quoted newlines, a leading
// BOM, and comma/semicolon/tab-delimited files.

export type CsvDelimiter = "," | ";" | "\t";

function isNewline(c: string): boolean {
  return c === "\n" || c === "\r";
}

/** Sniff the delimiter from the first non-empty physical line, ignoring
 * delimiter characters inside quotes. Commas win ties because they are
 * the RFC default; a single-column file falls back to comma. */
export function sniffDelimiter(text: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let inQuotes = false;
  let seen = 0;
  for (let i = 0; i < text.length && seen < 5; i += 1) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') i += 1;
        else inQuotes = false;
      }
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === "," || c === ";" || c === "\t") counts[c] += 1;
    else if (isNewline(c)) seen += 1;
  }
  if (counts["\t"] > counts[","] && counts["\t"] >= counts[";"]) return "\t";
  if (counts[";"] > counts[","]) return ";";
  return ",";
}

/** Parse CSV text into row-major cell strings. Rows may be ragged; a
 * missing close quote consumes the rest of the file rather than throwing.
 * One leading U+FEFF is stripped (Excel's UTF-8 BOM). */
export function parseCsv(text: string): string[][] {
  if (text.length === 0) return [];
  const input = text.startsWith("\ufeff") ? text.slice(1) : text;
  const delim = sniffDelimiter(input);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let quotedCell = false;
  let afterQuote = false;

  const endCell = () => {
    row.push(cell);
    cell = "";
    quotedCell = false;
    afterQuote = false;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i += 1) {
    const c = input[i];
    if (inQuotes) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        cell += c;
      }
      continue;
    }

    if (!inQuotes && c === '"' && cell.length === 0 && !quotedCell) {
      inQuotes = true;
      quotedCell = true;
      continue;
    }
    if (c === delim) {
      endCell();
      continue;
    }
    if (isNewline(c)) {
      if (c === "\r" && input[i + 1] === "\n") i += 1;
      endRow();
      continue;
    }
    // Whitespace after a close quote is ignored, as spreadsheets do.
    if (afterQuote && (c === " " || c === "\t")) continue;
    afterQuote = false;
    cell += c;
  }

  // Do not invent a phantom final row after a trailing newline.
  if (cell.length > 0 || row.length > 0 || input.endsWith(delim)) endRow();
  return rows;
}
