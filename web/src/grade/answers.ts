// Wrong-answer display labels for Grade statistics (v1.5 Task 9, spec
// §8.3). This module never judges an answer: it only translates the
// engine-unpacked app-form answer back through the student's own variant
// name table so pair indices aggregate as the same species pair across
// students. Numeric formatting uses the engine precision table.

import { engine } from "../engine/index";
import type { Quantity } from "../engine/generated/Quantity";
import type { TaskAnswer } from "../engine/generated/TaskAnswer";
import type { TaskRef } from "../engine/generated/TaskRef";
import type { Tree } from "../engine/generated/Tree";
import type { Variant } from "../engine/generated/Variant";

function fmt(value: number, decimals: number): string {
  return (value / 10 ** decimals).toFixed(decimals).replace(/\.?0+$/, "");
}

function leafLabels(tree: Tree): string[] {
  const out: string[] = [];
  const walk = (id: number) => {
    const node = tree.nodes[id];
    if (node === undefined) return;
    if (node.children.length === 0 && node.label !== null) out.push(node.label);
    for (const child of node.children) walk(child);
  };
  walk(tree.root);
  return out;
}

/** The variant's name table, mirroring the engine's documented ordering:
 * exercise matrix rows for an exercise, sorted unique tree labels for a
 * reading set. Extraction uses engine parsers; no distances or correctness
 * are computed here. */
export function variantNameTable(variant: Variant): string[] | null {
  const content = variant.content;
  if (content.kind === "exercise") {
    const data = content.value.data;
    if (data.kind === "matrix") return [...data.names];
    if (data.kind === "embedded") {
      const aln = engine.parseFasta(data.fasta);
      return aln.ok ? [...aln.value.labels] : null;
    }
    if (data.sim.tip_order !== undefined) return [...data.sim.tip_order];
    const tree = engine.parseNewick(data.true_tree);
    return tree.ok ? leafLabels(tree.value) : null;
  }
  const all = new Set<string>();
  for (const rt of Object.values(content.value.trees)) {
    const tree = engine.parseNewick(rt.newick);
    if (!tree.ok) return null;
    for (const label of leafLabels(tree.value)) all.add(label);
  }
  return [...all].sort();
}

/** Make the student's variant only when a pair task needs index labels;
 * callers treat null as a fallback to the raw index display. */
export function nameTableForStudent(
  assignmentJson: string,
  studentId: string,
  needed: boolean,
): string[] | null {
  if (!needed || studentId === "") return null;
  const variant = engine.makeVariant(assignmentJson, studentId);
  return variant.ok ? variantNameTable(variant.value) : null;
}

/** Display one engine-unpacked wrong answer. Numbers are scaled back at
 * the precision table's decimals; pairs use variant labels when known. */
export function formatWrongAnswer(
  answer: TaskAnswer,
  task: TaskRef | undefined,
  precision: Map<Quantity, number>,
  nameTable: string[] | null,
): string {
  if (answer.kind === "number") {
    const quantity = task !== undefined && task.kind === "numeric" ? task.quantity : "q_value";
    return fmt(answer.value, precision.get(quantity) ?? 3);
  }
  if (answer.kind === "pair") {
    const [a, b] = answer.value;
    const la = nameTable?.[a] ?? `#${a}`;
    const lb = nameTable?.[b] ?? `#${b}`;
    return `${la} + ${lb}`;
  }
  if (answer.kind === "branch") return answer.value.join(" + ");
  return JSON.stringify(answer.value);
}
