// Offline instructor Grade page (v1.5 Task 9, spec §8). The page is a
// lazy route, grading runs in a lazy wasm worker, and no student data is
// written to storage, cookies, logs or the URL.

import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from "react";

import { assignmentFromFileText, assignmentFromLink, type ResolvedAssignment } from "../../grade/assignment";
import { parseCsv } from "../../grade/csv";
import { codeColumnsFromCells, detectColumns, type DetectedColumns } from "../../grade/columns";
import {
  gradeCsv,
  type GradeJobInput,
  type GradeOutcome,
  type GradeReport,
  type GradePageToWorker,
  type GradeWorkerToPage,
} from "../../grade/worker";
import type { Rule } from "../../engine/generated/Rule";
import { errorMessage } from "../../explain/errors";
import { initEngine } from "../../engine/index";
import { columnLabel } from "./columnLabel";
import { ExportPanel } from "./ExportPanel";
import { ResultsTable } from "./ResultsTable";
import { TaskStats } from "./TaskStats";
import "./grade.css";

const MAX_FILE_BYTES = 20 * 1024 * 1024;

interface CsvState {
  name: string;
  text: string;
  rows: string[][];
  detection: DetectedColumns;
}

let nextJobId = 0;

function gradeInWorker(
  job: Omit<GradeJobInput, "onProgress">,
  onProgress: (done: number, total: number) => void,
): Promise<GradeOutcome> {
  if (typeof Worker !== "function") {
    return gradeCsv({ ...job, onProgress });
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../../grade/worker.ts", import.meta.url), {
      type: "module",
    });
    const jobId = ++nextJobId;
    worker.onmessage = (e: MessageEvent<GradeWorkerToPage>) => {
      const m = e.data;
      if (m.jobId !== jobId) return;
      if (m.type === "progress") onProgress(m.done, m.total);
      else {
        worker.terminate();
        resolve(m.outcome);
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || "the grading worker failed"));
    };
    worker.postMessage({ type: "grade", jobId, ...job } satisfies GradePageToWorker);
  });
}

function readRule(kind: string): Rule {
  if (kind === "first") return { kind: "first" };
  if (kind === "final") return { kind: "final" };
  return { kind: "weighted", partial: 0.5 };
}

export function GradePage() {
  const [linkText, setLinkText] = useState(() =>
    window.location.hash.startsWith("#a=") ? window.location.hash : "",
  );
  const [assignment, setAssignment] = useState<ResolvedAssignment | null>(null);
  const [csv, setCsv] = useState<CsvState | null>(null);
  const [idColumn, setIdColumn] = useState<number | null>(null);
  const [codeColumn, setCodeColumn] = useState<number | null>(null);
  const [ruleKind, setRuleKind] = useState("weighted");
  const [report, setReport] = useState<GradeReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  // The lazy page owns the app-side wasm instance on this route (the
  // grading worker initialises its own). Vitest seeds wasm synchronously
  // in src/test/setup.ts, so tests must not take the browser init path.
  const engineReady = useMemo(
    () => (import.meta.env.MODE === "test" ? Promise.resolve() : initEngine()),
    [],
  );

  useEffect(() => {
    // Opening ?grade#a=… is the link-acceptance path; the fragment is read
    // once and never written back.
    const hash = window.location.hash;
    if (!hash.startsWith("#a=")) return;
    void engineReady.then(() => assignmentFromLink(hash)).then((r) => {
      if (r.ok) {
        setAssignment(r.value);
        setStatus(`Assignment loaded: ${r.value.assignment.title}`);
      } else setError(`The assignment is malformed: ${errorMessage(r.error).body}`);
    });
  }, [engineReady]);

  async function loadAssignmentLink(): Promise<void> {
    setError(null);
    if (linkText.trim() === "") {
      setError("Paste an assignment link first.");
      return;
    }
    await engineReady;
    const r = await assignmentFromLink(linkText.trim());
    if (!r.ok) {
      setError(`The assignment is malformed: ${errorMessage(r.error).body}`);
      return;
    }
    setAssignment(r.value);
    setReport(null);
    setStatus(`Assignment loaded: ${r.value.assignment.title}`);
  }

  async function acceptFiles(files: Iterable<File>): Promise<void> {
    setError(null);
    const list = [...files].sort((a, b) => Number(!a.name.endsWith(".json")) - Number(!b.name.endsWith(".json")));
    if (list.length === 0) return;
    let csvCount = 0;
    for (const f of list) {
      try {
        if (f.size > MAX_FILE_BYTES) {
          setError(`The file '${f.name}' is larger than 20 MB and cannot be graded safely.`);
          return;
        }
        const text = await f.text();
        if (f.name.endsWith(".json")) {
          await engineReady;
          const r = await assignmentFromFileText(text);
          if (!r.ok) {
            setError(`The assignment file is malformed: ${errorMessage(r.error).body}`);
            return;
          }
          setAssignment(r.value);
          setReport(null);
          setStatus(`Assignment loaded: ${r.value.assignment.title}`);
        } else {
          csvCount += 1;
          if (csvCount > 1) {
            setError("Drop only one response CSV at a time.");
            return;
          }
          const rows = parseCsv(text);
          const detection = detectColumns(rows);
          setCsv({ name: f.name, text, rows, detection });
          setIdColumn(detection.id ?? null);
          const codeCols = codeColumnsFromCells(detection.codeCells);
          setCodeColumn(codeCols.length === 1 ? codeCols[0] : null);
          setReport(null);
          setStatus(`Loaded ${f.name}. Confirm the columns before grading.`);
        }
      } catch {
        setError(`The file '${f.name}' could not be read.`);
        return;
      }
    }
  }

  function onFileInput(e: ChangeEvent<HTMLInputElement>): void {
    const files = e.target.files === null ? [] : [...e.target.files];
    e.target.value = "";
    void acceptFiles(files);
  }

  function onDrop(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    setDragActive(false);
    void acceptFiles([...e.dataTransfer.files]);
  }

  async function startGrading(): Promise<void> {
    setError(null);
    if (assignment === null) {
      setError("Load an assignment before grading.");
      return;
    }
    if (csv === null) {
      setError("Drop or choose a response CSV before grading.");
      return;
    }
    setBusy(true);
    setReport(null);
    setProgress({ done: 0, total: 0 });
    setStatus("Grading responses…");
    try {
      const outcome = await gradeInWorker(
        {
          assignmentJson: assignment.json,
          csvText: csv.text,
          idColumn,
          codeColumn,
          rule: readRule(ruleKind),
        },
        (done, total) => setProgress({ done, total }),
      );
      if (!outcome.ok) {
        setError(outcome.error);
        setStatus("Grading could not start.");
      } else {
        setReport(outcome.report);
        setStatus(`Grading complete: ${outcome.report.rows.length} students.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The grading worker failed.");
      setStatus("Grading could not finish.");
    } finally {
      setBusy(false);
    }
  }

  const headers = csv?.rows[0] ?? [];

  return (
    <main className="grade-page">
      <h1>Grade</h1>
      <p className="grade-privacy">
        Student data stays in the instructor's browser; nothing is uploaded or stored after the tab closes.
      </p>

      <section className="grade-panel" aria-labelledby="grade-inputs-heading">
        <h2 id="grade-inputs-heading">Assignment and responses</h2>
        <div className="grade-field">
          <label htmlFor="grade-assignment-link">Assignment link</label>
          <textarea
            id="grade-assignment-link"
            value={linkText}
            onChange={(e) => setLinkText(e.target.value)}
            placeholder="Paste the assignment's #a= link"
          />
        </div>
        <div className="grade-actions">
          <button type="button" className="btn btn-primary" onClick={() => void loadAssignmentLink()}>
            Load assignment
          </button>
        </div>
        {assignment !== null && (
          <p className="grade-status">Assignment: {assignment.assignment.title}</p>
        )}
        <div
          className="grade-drop"
          data-active={dragActive ? "true" : "false"}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={onDrop}
        >
          <label className="grade-drop-label">
            <span>Drop the response CSV here, or drop it together with a .neophylo-assignment.json file.</span>
            <input
              className="grade-file-input"
              type="file"
              multiple
              accept=".csv,.json,text/csv,application/json"
              aria-label="Choose assignment and CSV files"
              onChange={onFileInput}
            />
          </label>
        </div>
        {csv !== null && (
          <>
            <p className="grade-status">Response file: {csv.name}; detected export: {csv.detection.lms}.</p>
            <div className="grade-columns">
              <div className="grade-field">
                <label htmlFor="grade-id-column">Student ID column</label>
                <select
                  id="grade-id-column"
                  value={idColumn === null ? "none" : String(idColumn)}
                  onChange={(e) => setIdColumn(e.target.value === "none" ? null : Number(e.target.value))}
                >
                  <option value="none">No ID column</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>{columnLabel(h, i)}</option>
                  ))}
                </select>
              </div>
              <div className="grade-field">
                <label htmlFor="grade-code-column">Completion-code column</label>
                <select
                  id="grade-code-column"
                  value={codeColumn === null ? "all" : String(codeColumn)}
                  onChange={(e) => setCodeColumn(e.target.value === "all" ? null : Number(e.target.value))}
                >
                  <option value="all">Search every column</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>{columnLabel(h, i)}</option>
                  ))}
                </select>
              </div>
              <div className="grade-field">
                <label htmlFor="grade-rule">Scoring rule</label>
                <select id="grade-rule" value={ruleKind} onChange={(e) => setRuleKind(e.target.value)}>
                  <option value="first">First attempt</option>
                  <option value="final">Final attempt</option>
                  <option value="weighted">Weighted: first 100%, final 50%</option>
                </select>
              </div>
            </div>
            <div className="grade-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || assignment === null}
                onClick={() => void startGrading()}
              >
                {busy ? "Grading…" : "Grade responses"}
              </button>
            </div>
          </>
        )}
      </section>

      {error !== null && <div className="grade-error" role="alert">{error}</div>}
      <div className="grade-status" role="status" aria-live="polite">
        {status}
        {progress !== null && progress.total > 0 && ` ${progress.done} of ${progress.total} students graded.`}
      </div>
      {progress !== null && (
        <progress
          className="grade-progress"
          value={progress.done}
          max={Math.max(progress.total, 1)}
          aria-label="Grading progress"
        />
      )}

      {report !== null && assignment !== null && (
        <>
          <ResultsTable rows={report.rows} />
          <TaskStats stats={report.taskStats} tasks={assignment.assignment.tasks} />
          <ExportPanel rows={report.rows} />
        </>
      )}
    </main>
  );
}
