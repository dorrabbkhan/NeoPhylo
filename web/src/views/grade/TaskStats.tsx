// Per-task aggregate statistics (v1.5 Task 9, spec §8.1): percentages
// counted from engine verdicts and up to three common wrong answers,
// rendered with the engine precision table by the grading pipeline.

import type { TaskStat } from "../../grade/worker";
import type { TaskRef } from "../../engine/generated/TaskRef";

function taskLabel(task: TaskRef | undefined, index: number): string {
  if (task === undefined) return `Task ${index + 1}`;
  if (task.kind === "numeric") return `Task ${index + 1}: ${task.quantity}, step ${task.step}`;
  if (task.kind === "predict_pair") return `Task ${index + 1}: pair, step ${task.step}`;
  return `Task ${index + 1}: ${task.kind.replaceAll("_", " ")}`;
}

function percent(v: number): string {
  return `${v.toFixed(1).replace(/\.0$/, "")}%`;
}

export function TaskStats({ stats, tasks }: {
  stats: TaskStat[];
  tasks: { task: TaskRef }[];
}) {
  return (
    <section className="grade-task-stats" aria-labelledby="grade-task-stats-heading">
      <h2 id="grade-task-stats-heading">Per-task statistics</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Task</th>
            <th scope="col">First correct</th>
            <th scope="col">Final correct</th>
            <th scope="col">Most common wrong answers</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => (
            <tr key={s.task}>
              <th scope="row">{taskLabel(tasks[s.task]?.task, s.task)}</th>
              <td>{s.firstCorrect} / {s.graded} ({percent(s.firstPercent)})</td>
              <td>{s.finalCorrect} / {s.graded} ({percent(s.finalPercent)})</td>
              <td>
                {s.wrong.length === 0
                  ? "none"
                  : s.wrong.map((w) => `${w.answer} (${w.count})`).join("; ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
