// Pronunciation-aware comparison for NVDA's spoken log.
//
// Run-5 substitution table (NVDA 2026.3.2 in the owner's Windows VM):
//   "right arrow" → the Unicode arrow →
//   "less- than or equal to" → ≤
//   "dot" → . inside a token (file names, versions, e-mail)
//   "at" → @ only inside an e-mail-like token
//   "slash" → / inside a token
//   "percent" → % directly after a number
//   "Neo Phylo", "r RNA" and "mt DNA" → their camel/compact names
//   digit-letter splits in identifiers: F 84, JC 69, NP 1-…, v 1.5
// These are written forms of what NVDA actually spoke, not loose matching.
// Both sides are normalised before comparison, so a phrase that lacks the
// expected words still does not match.

export type NvdaExpectation = string | RegExp;

const NAME_SPLITS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bneo\s+phylo\b/gi, "NeoPhylo"],
  [/\br\s+rna\b/gi, "rRNA"],
  [/\bmt\s+dna\b/gi, "mtDNA"],
];

function joinNamesAndModelTokens(text: string): string {
  let out = text;
  for (const [pattern, replacement] of NAME_SPLITS) {
    out = out.replace(pattern, replacement);
  }

  // Completion codes are one token in the app. NVDA inserts spaces around
  // digit groups while reading them, so compact only the code-shaped tail.
  out = out.replace(
    /\bNP\s+1-[A-Z0-9\s-]*[A-Z0-9]\b/g,
    (code) => code.replace(/\s+/g, ""),
  );

  // NVDA reads model and version identifiers as separate letter and number
  // groups: F 84, JC 69, NP 1, v 1.5. Keep the join narrow so prose such as
  // "Task 1", "level 1" and "row 2" keeps its word boundary.
  for (let pass = 0; pass < 2; pass += 1) {
    out = out
      .replace(/\b([A-Z]{1,3})\s+(\d)/g, "$1$2")
      .replace(/\b([vV])\s+(\d)/g, "$1$2");
  }
  return out;
}

const SYMBOL_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bright\s+arrow\b/gi, "→"],
  [/\bless-?\s+than\s+or\s+equal\s+to\b/gi, "≤"],
  [/(?<=\d)\s+percent\b/gi, "%"],
];

function replaceSymbolWords(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SYMBOL_WORDS) {
    out = out.replace(pattern, replacement);
  }

  // In file names, versions and e-mail addresses NVDA says punctuation as
  // words. Only join the spoken words when they sit inside a token; ordinary
  // prose uses of "dot", "at" or "slash" are left alone.
  out = out.replace(
    /(?<=[\p{L}\p{N}_+-])\s+dot\s+(?=[\p{L}\p{N}_+-])/giu,
    ".",
  );
  out = out.replace(
    /([\w.+-]+)\s+at\s+([\w.-]+)/gi,
    (whole, before: string, after: string) =>
      before.includes(".") || after.includes(".")
        ? `${before}@${after}`
        : whole,
  );
  out = out.replace(
    /(?<=[\p{L}\p{N})\]_.+-])\s+slash\s+(?=[\p{L}\p{N}([_.+-])/giu,
    "/",
  );
  return out;
}

function collapseCanonicalWhitespace(text: string): string {
  return text
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Canonical written form of one NVDA or expected-text fragment. */
export function normalizeNvdaText(text: string): string {
  return collapseCanonicalWhitespace(
    replaceSymbolWords(joinNamesAndModelTokens(text.normalize("NFC"))),
  );
}

const NEGATED_STATES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bnot\s+checked\b/g, "check-state-negative"],
  [/\bunchecked\b/g, "check-state-negative"],
  [/\bchecked\s+false\b/g, "check-state-negative"],
  [/\bnot\s+selected\b/g, "select-state-negative"],
  [/\bunselected\b/g, "select-state-negative"],
  [/\bselected\s+false\b/g, "select-state-negative"],
  [/\bnot\s+pressed\b/g, "press-state-negative"],
  [/\bunpressed\b/g, "press-state-negative"],
  [/\bpressed\s+false\b/g, "press-state-negative"],
  [/\bnot\s+expanded\b/g, "expand-state-negative"],
  [/\b(?:aria-)?expanded\s+false\b/g, "expand-state-negative"],
  [/\bnot\s+collapsed\b/g, "collapse-state-negative"],
];

function withoutNegatedPositiveStates(text: string): string {
  let out = text;
  for (const [pattern, replacement] of NEGATED_STATES) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

function normalisedSpeechForms(spoken: readonly string[]): string[] {
  const forms = [
    normalizeNvdaText(spoken.join("\n")),
    // NVDA often echoes typed text one character per log entry. The compact
    // form retains the harness's existing cross-entry matching for those.
    normalizeNvdaText(spoken.join("")),
  ];
  return [...new Set(forms.filter(Boolean))];
}

function hasNegativeStateIntent(source: string): boolean {
  return /\bnot\s+(?:checked|selected|pressed|expanded|collapsed)\b|\bun(?:checked|selected|pressed)\b|\bcollapsed\b|\b(?:checked|selected|pressed|expanded)\s+false\b/i.test(
    source,
  );
}

function hasPositiveStateIntent(source: string): boolean {
  return /\b(?:checked|selected|pressed|expanded)\b/i.test(source);
}

function stateGuardedForms(
  expectationSource: string,
  forms: readonly string[],
): string[] {
  if (
    hasPositiveStateIntent(expectationSource) &&
    !hasNegativeStateIntent(expectationSource)
  ) {
    return forms.map(withoutNegatedPositiveStates);
  }
  return [...forms];
}

function pronunciationAwareRegex(expectation: RegExp): RegExp {
  // NVDA does not voice the middle dot in the assignment progress label
  // ("Practice · 0 of 2 …"). Make that separator optional in regex
  // expectations rather than weakening their words.
  const source = expectation.source.replace(
    /\s*·\s*/g,
    "\\s*(?:·\\s*)?",
  );
  const flags = expectation.flags.includes("i")
    ? expectation.flags
    : `${expectation.flags}i`;
  return new RegExp(source, flags);
}

/** Test one script expectation against all speech captured for a step. */
export function matchesNvdaExpectation(
  expectation: NvdaExpectation,
  spoken: readonly string[],
): boolean {
  const forms = normalisedSpeechForms(spoken);
  if (forms.length === 0) return false;

  if (expectation instanceof RegExp) {
    const regex = pronunciationAwareRegex(expectation);
    return stateGuardedForms(expectation.source, forms).some((form) => {
      regex.lastIndex = 0;
      return regex.test(form);
    });
  }

  const needle = normalizeNvdaText(expectation);
  if (!needle) return false;
  return stateGuardedForms(expectation, forms).some((form) =>
    form.includes(needle),
  );
}
