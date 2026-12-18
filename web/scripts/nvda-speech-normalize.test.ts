import { describe, expect, it } from "vitest";

import {
  matchesNvdaExpectation,
  normalizeNvdaText,
} from "../sr-nvda/speechNormalize.ts";

describe("NVDA speech normalization", () => {
  it.each([
    [
      "Back to NeoPhylo",
      ["clickable, main landmark, visited, link, Back to Neo Phylo"],
    ],
    [
      "≤ 30 min",
      [
        "clickable, less- than or equal to 30 min, check box, not checked. Browse mode",
      ],
    ],
    [
      "dnadist → neighbor (F84)",
      [
        "list, with 3 items, dnadist right arrow neighbor (F 84), heading, level 3",
      ],
    ],
    [
      /Correction: F84/i,
      ["Neo Phylo, column 3, Correction: F 84"],
    ],
    [
      "Accessibility Conformance Report for NeoPhylo v1.5",
      ["Accessibility Conformance Report for Neo Phylo v 1.5, link"],
    ],
    [
      /NP1-[0-9A-Z-]+/,
      [
        "NP 1-20ER 3-XSAWV-J 5SMP-CWK 1D-NJM 0S-BRC 5P-Q 0V 35-5SJP 8-X 80G 6-00003-VGQ 86-VM 4",
      ],
    ],
    [
      /Loaded moodle-responses\.csv/i,
      [
        "Assignment loaded: Homework: NJ by hand. Loaded moodle-responses dot csv. Confirm the columns before grading.",
      ],
    ],
    [
      "ana.lopez@uni.example",
      ["row 2, Student ID, column 1, ana dot lopez at uni dot example"],
    ],
    ["3 / 3", ["Score, column 2, 3 slash 3"]],
    [
      /Practice · 0 of 2 graded tasks answered/i,
      ["Practice 0 of 2 graded tasks answered"],
    ],
    [
      "MEGA: 100 bootstrap replicates on 16S rRNA",
      ["MEGA: 100 bootstrap replicates on 16S r RNA"],
    ],
    [
      "MEGA: NJ vs UPGMA on vertebrate globins — 30 min",
      ["MEGA: NJ vs UPGMA on vertebrate globins — 30 min"],
    ],
    [
      "the pack embeds a FASTA alignment",
      [
        "n slash a — the pack embeds a FASTA alignment",
      ],
    ],
    [
      "n/a",
      ["n slash a"],
    ],
  ])("matches the real run-5 phrase for %s", (expected, spoken) => {
    expect(matchesNvdaExpectation(expected, spoken)).toBe(true);
  });

  it("joins mtDNA only where NVDA split the scientific name", () => {
    expect(
      matchesNvdaExpectation("mtDNA sequences", ["mt DNA sequences"]),
    ).toBe(true);
  });

  it("does not match a deliberately wrong phrase", () => {
    expect(
      matchesNvdaExpectation("Back to NeoPhylo", ["Back to phylogeny"]),
    ).toBe(false);
    expect(
      matchesNvdaExpectation(/Correction: F84/i, [
        "Neo Phylo, column 3, Correction: Jukes-Cantor",
      ]),
    ).toBe(false);
  });

  it("does not count negated control states as positive states", () => {
    expect(
      matchesNvdaExpectation(/checked/i, [
        "clickable, Lessons, check box, not checked",
      ]),
    ).toBe(false);
    expect(
      matchesNvdaExpectation(/pressed/i, [
        "Math, toggle button, not pressed",
      ]),
    ).toBe(false);
    expect(matchesNvdaExpectation("checked", ["unchecked"])).toBe(false);
    expect(matchesNvdaExpectation("expanded", ["collapsed"])).toBe(false);
  });

  it("still finds a positive state when another control is negated", () => {
    expect(
      matchesNvdaExpectation(/pressed/i, [
        "Concept, toggle button, pressed",
        "Math, toggle button, not pressed",
      ]),
    ).toBe(true);
    expect(
      matchesNvdaExpectation(/checked|selected/i, [
        "clickable, Lessons, check box, checked",
        "clickable, less- than or equal to 30 min, check box, not checked",
      ]),
    ).toBe(true);
  });

  it("still matches explicitly negated state expectations", () => {
    expect(
      matchesNvdaExpectation(/not pressed/i, [
        "Math, toggle button, not pressed",
      ]),
    ).toBe(true);
    expect(
      matchesNvdaExpectation(/not checked|unchecked/i, [
        "clickable, Lessons, check box, not checked",
      ]),
    ).toBe(true);
  });

  it("maps the percentage NVDA spoke after a number", () => {
    expect(
      matchesNvdaExpectation("first 100%, final 50%", [
        "Scoring rule, combo box, Weighted: first 100 percent , final 50 percent, collapsed",
      ]),
    ).toBe(true);
  });

  it("treats the unspoken middle dot in progress labels as optional", () => {
    expect(
      matchesNvdaExpectation(/Practice · 0 of 2 graded tasks answered/i, [
        "Practice 0 of 2 graded tasks answered",
      ]),
    ).toBe(true);
  });

  it("case-folds and collapses whitespace on both sides", () => {
    expect(normalizeNvdaText("  Neo   Phylo\n\tv 1.5 ")).toBe(
      "neophylo v1.5",
    );
    expect(matchesNvdaExpectation("neo phylo", ["NEOPHYLO"])).toBe(true);
  });
});
