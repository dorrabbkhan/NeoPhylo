// Grade-page exports (v1.5 Task 9, spec §8.3): the plain results CSV and
// byte-preserving gradebook refill. Downloads are object URLs created for
// the click and revoked immediately; nothing is stored.

import { useState } from "react";

import { parseCsv } from "../../grade/csv";
import { fillGradebookDetailed, resultsCsv } from "../../grade/gradebook";
import type { GradedStudent } from "../../grade/worker";
import { columnLabel } from "./columnLabel";

const MAX_FILE_BYTES = 20 * 1024 * 1024;

interface GradebookState {
  name: string;
  text: string;
  rows: string[][];
}

function download(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ExportPanel({ rows }: { rows: GradedStudent[] }) {
  const [gradebook, setGradebook] = useState<GradebookState | null>(null);
  const [gradebookColumn, setGradebookColumn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  async function acceptGradebook(files: File[]): Promise<void> {
    setError(null);
    const f = files[0];
    if (f === undefined) return;
    try {
      if (f.size > MAX_FILE_BYTES) {
        setError(`The gradebook '${f.name}' is larger than 20 MB.`);
        return;
      }
      const bytes = await f.arrayBuffer();
      const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
      setGradebook({ name: f.name, text, rows: parseCsv(text) });
      setGradebookColumn("");
      setStatus(`Loaded gradebook ${f.name}; choose the assignment column.`);
    } catch {
      setError(`The gradebook '${f.name}' could not be read.`);
    }
  }

  function exportResults(): void {
    download("neophylo-results.csv", resultsCsv(rows));
    setStatus("Results CSV downloaded.");
  }

  function exportGradebook(): void {
    if (gradebook === null) return;
    const index = Number(gradebookColumn);
    if (!Number.isInteger(index) || index < 0) {
      setError("Choose the gradebook assignment column before exporting.");
      return;
    }
    const filled = fillGradebookDetailed(
      gradebook.text,
      rows.map((r) => ({ studentId: r.studentId, score: r.score, max: r.max })),
      index,
    );
    if (filled.matched === 0) {
      setError("No result IDs matched the gradebook's ID columns; no rows were changed.");
      return;
    }
    download(`filled-${gradebook.name}`, filled.csv);
    setStatus(
      filled.unmatchedResults.length === 0
        ? `Filled gradebook downloaded for ${filled.matched} students.`
        : `Filled gradebook downloaded; unmatched: ${filled.unmatchedResults.join(", ")}.`,
    );
  }

  const headers = gradebook?.rows[0] ?? [];
  return (
    <section className="grade-panel" aria-labelledby="grade-exports-heading">
      <h2 id="grade-exports-heading">Exports</h2>
      <div className="grade-export-row">
        <button type="button" className="btn btn-secondary" onClick={exportResults}>
          Download results CSV
        </button>
      </div>
      <div className="grade-field">
        <label htmlFor="gradebook-file">Choose gradebook CSV</label>
        <input
          id="gradebook-file"
          className="grade-file-input"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            const files = e.target.files === null ? [] : [...e.target.files];
            e.target.value = "";
            void acceptGradebook(files);
          }}
        />
      </div>
      {gradebook !== null && (
        <>
          <p className="grade-status">Gradebook: {gradebook.name}</p>
          <div className="grade-field">
            <label htmlFor="gradebook-column">Gradebook assignment column</label>
            <select
              id="gradebook-column"
              value={gradebookColumn}
              onChange={(e) => setGradebookColumn(e.target.value)}
            >
              <option value="">Choose a column</option>
              {headers.map((h, i) => (
                <option key={i} value={i}>{columnLabel(h, i)}</option>
              ))}
            </select>
          </div>
          <div className="grade-export-row">
            <button type="button" className="btn btn-secondary" onClick={exportGradebook}>
              Download filled gradebook
            </button>
          </div>
        </>
      )}
      {error !== null && <div className="grade-error" role="alert">{error}</div>}
      {status !== "" && <div className="grade-status" role="status" aria-live="polite">{status}</div>}
    </section>
  );
}
