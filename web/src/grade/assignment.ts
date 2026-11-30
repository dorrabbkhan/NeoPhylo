// Grade-page assignment inputs (v1.5 Task 9, spec §8.1): a pasted #a=
// link or a dropped .neophylo-assignment.json file becomes the exact
// resolved assignment JSON engine.grade needs. Validation stays in
// decodeAssignmentLink + engine.loadAssignment; this module only unwraps
// the envelope and injects built-in served text, as the student flow does.

import { decompressFromEncodedURIComponent } from "lz-string";

import {
  builtinText,
  decodeAssignmentLink,
  type AssignmentFile,
} from "../assess/url";
import { engine, type Result } from "../engine/index";
import type { Assignment } from "../engine/generated/Assignment";
import type { NeoError } from "../engine/generated/NeoError";

export interface ResolvedAssignment {
  json: string;
  assignment: Assignment;
}

function invalid(msg: string): Result<ResolvedAssignment> {
  const error: NeoError = { kind: "InvalidAssignment", field: "assignment", msg };
  return { ok: false, error };
}

/** Resolve an authored file object, including a `builtin` reference,
 * and return the exact JSON string passed to the grading worker. */
export async function resolveAssignmentFile(
  file: AssignmentFile,
): Promise<Result<ResolvedAssignment>> {
  const copy = structuredClone(file) as AssignmentFile & {
    content: { builtin?: string; file?: string };
  };
  if (typeof copy.content.builtin === "string") {
    const text = await builtinText(copy.content.builtin);
    if (text === null) {
      return invalid(`the assignment references unknown built-in content '${copy.content.builtin}'`);
    }
    copy.content.file = text;
  }
  const json = JSON.stringify(copy);
  const loaded = engine.loadAssignment(json);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  return { ok: true, value: { json, assignment: loaded.value } };
}

/** Decode and resolve a pasted `#a=` link. The malformed-link wording is
 * the same decodeAssignmentLink wording the student flow uses. */
export async function assignmentFromLink(text: string): Promise<Result<ResolvedAssignment>> {
  const checked = await decodeAssignmentLink(text);
  if (!checked.ok) return { ok: false, error: checked.error };
  const start = text.indexOf("#a=");
  try {
    const json = decompressFromEncodedURIComponent(text.slice(start + 3));
    const envelope = JSON.parse(json) as { assignment?: AssignmentFile };
    if (envelope.assignment === undefined) {
      return invalid("the assignment link carries no assignment file");
    }
    return await resolveAssignmentFile(envelope.assignment);
  } catch {
    return invalid("the assignment link is not valid JSON");
  }
}

/** Parse and resolve a dropped `.neophylo-assignment.json` file. */
export async function assignmentFromFileText(text: string): Promise<Result<ResolvedAssignment>> {
  try {
    const file = JSON.parse(text.replace(/^\ufeff/, "")) as AssignmentFile;
    return await resolveAssignmentFile(file);
  } catch {
    return invalid("the assignment file is not valid JSON");
  }
}
