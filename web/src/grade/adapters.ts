// LMS-specific header recognition for response CSVs and gradebook CSVs
// (v1.5 Task 9, spec §8.2–8.3). These are layout adapters only: they
// identify columns; every scientific judgement stays in the engine.

export type LmsKind =
  | "canvas-classic"
  | "canvas-new"
  | "moodle"
  | "google-forms"
  | "ms-forms"
  | "unknown";

export type GradebookKind = "canvas" | "moodle" | "unknown";

function norm(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

function hasAny(header: string[], names: string[]): boolean {
  const h = new Set(header.map(norm));
  return names.some((n) => h.has(n));
}

export function detectLms(header: string[]): LmsKind {
  if (
    hasAny(header, ["sis_id"]) &&
    hasAny(header, ["submitted"]) &&
    hasAny(header, ["n correct"])
  ) {
    return "canvas-classic";
  }
  if (
    hasAny(header, ["sisid"]) &&
    hasAny(header, ["overallscore"]) &&
    hasAny(header, ["numberofcorrect"])
  ) {
    return "canvas-new";
  }
  if (
    header.some((h) => /^response\s*\d+/i.test(h.trim())) &&
    (hasAny(header, ["email address"]) || hasAny(header, ["username"]))
  ) {
    return "moodle";
  }
  if (hasAny(header, ["timestamp"]) && hasAny(header, ["email address"])) {
    return "google-forms";
  }
  if (
    hasAny(header, ["start time"]) &&
    hasAny(header, ["completion time"]) &&
    hasAny(header, ["email"])
  ) {
    return "ms-forms";
  }
  return "unknown";
}

/** The LMS's identifier column, or undefined when the layout has no
 * reliable one. Duplicate headers resolve to the first occurrence. */
export function responseIdColumn(header: string[], lms: LmsKind): number | undefined {
  const names: Record<Exclude<LmsKind, "unknown">, string[]> = {
    "canvas-classic": ["sis_id", "id"],
    "canvas-new": ["sisid", "id"],
    moodle: ["email address", "username"],
    "google-forms": ["email address", "email"],
    "ms-forms": ["email"],
  };
  const wanted = (lms === "unknown"
    ? ["email address", "email", "username", "sis_id", "sisid", "id"]
    : names[lms]).map(norm);
  for (const name of wanted) {
    const i = header.findIndex((h) => norm(h) === name);
    if (i >= 0) return i;
  }
  return undefined;
}

export function detectGradebook(header: string[]): GradebookKind {
  if (hasAny(header, ["sis user id", "sis login id"]) && hasAny(header, ["student"])) {
    return "canvas";
  }
  if (
    (hasAny(header, ["id number"]) || hasAny(header, ["username"])) &&
    (hasAny(header, ["first name"]) || hasAny(header, ["surname"]))
  ) {
    return "moodle";
  }
  return "unknown";
}

/** ID-like gradebook columns in priority order. Names are deliberately
 * excluded: matching by a free-text student name would be guessing. */
export function gradebookIdColumns(header: string[], kind: GradebookKind): number[] {
  const wanted =
    kind === "canvas"
      ? ["sis user id", "sis login id", "integration id", "id"]
      : kind === "moodle"
        ? ["id number", "email address", "username"]
        : ["id number", "email address", "sis user id", "sis login id", "id"];
  const out: number[] = [];
  for (const name of wanted) {
    header.forEach((h, i) => {
      if (norm(h) === name && !out.includes(i)) out.push(i);
    });
  }
  return out;
}
