// Accessible class-results table (v1.5 Task 9, spec §8.1): semantic
// rows and scoped column headers, a sticky header inside one keyboard-
// scrollable region, and text verdicts that never rely on colour.

import type { GradedStudent } from "../../grade/worker";

function taskText(first: boolean, final: boolean): string {
  return `first ${first ? "correct" : "incorrect"}, final ${final ? "correct" : "incorrect"}`;
}

export function ResultsTable({ rows }: { rows: GradedStudent[] }) {
  const taskCount = rows.reduce((m, r) => Math.max(m, r.tasks.length), 0);
  return (
    <div className="grade-table-wrap" role="region" aria-label="Scrollable grading results" tabIndex={0}>
      <table className="grade-results-table">
        <caption>Grading results</caption>
        <thead>
          <tr>
            <th scope="col">Student ID</th>
            <th scope="col">Score</th>
            <th scope="col">Flags</th>
            {Array.from({ length: taskCount }, (_, i) => (
              <th scope="col" key={i}>Task {i + 1}</th>
            ))}
            <th scope="col">Other codes</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.studentId || <span className="grade-muted">missing id</span>}</th>
              <td>{row.score} / {row.max}</td>
              <td>{row.flags.length > 0 ? row.flags.join(", ") : "none"}</td>
              {Array.from({ length: taskCount }, (_, i) => {
                const task = row.tasks[i];
                return (
                  <td key={i}>
                    {task === undefined
                      ? "not graded"
                      : taskText(task.first_ok, task.final_ok)}
                  </td>
                );
              })}
              <td>
                {row.otherCodes.length === 0
                  ? "none"
                  : (
                    <details className="grade-other-codes">
                      <summary>
                        {row.otherCodes.length === 1 ? "1 other code" : `${row.otherCodes.length} other codes`}
                      </summary>
                      <ul>
                        {row.otherCodes.map((other, i) => (
                          <li key={`${i}:${other}`}><code>{other}</code></li>
                        ))}
                      </ul>
                    </details>
                  )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
