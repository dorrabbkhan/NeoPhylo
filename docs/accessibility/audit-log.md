# NeoPhylo v1.5 accessibility audit log

**Date:** 2026-12-01  
**Scope:** v1.5 Task 13 automated audit (axe, keyboard and focus evidence). This is not the owner's screen-reader findings log.

## Automated axe audit

Coverage added in `web/e2e/a11y.spec.ts` uses the existing `expectNoSeriousViolations` helper (serious/critical only) in both light and dark themes:

- sandbox `/`, the Lessons menu, the More menu and the phone sheet at 360×740;
- editor with the assignment builder open (`/?editor&assign=nj-basics`);
- assignment start, graded working state and Finish-with-code screens in practice and test modes;
- explicit embed mode (`/?embed#a=…`) at start and in the working state;
- Grade page empty, with the captured Moodle CSV loaded, and with results shown.

Existing blocks already cover the built-in lessons at first/final steps, worksheets/keys and the instructor gate, offline behavior, labs, guide and the reading area.

### Findings and fixes

| ID | Finding | Evidence | Fix | Pinning test |
|---|---|---|---|---|
| AXE-2026-12-01-01 | Dark theme: `.btn-primary` text dropped below the WCAG body-text contrast ratio while the pointer remained over the button after activating “Grade responses”. The 22% accent hover fill composited over the dark surface gave only about 4.34:1 for the accent-contrast text. | First Chromium dark-theme axe run of the Grade results state: `color-contrast (serious): .grade-actions:nth-child(8) > .btn-primary`. | In dark theme only, primary-button hover/active keeps the passing base accent tint; the existing lift and accent border still communicate the state. Normal resting rendering is unchanged. | `axe: the Grade page empty and with results has no serious violations (light/dark)` in `web/e2e/a11y.spec.ts`. |
| SR-2026-12-01-AUT-01 | Assignment identity inputs did not expose a type-ahead purpose when the instructor requested an email identifier. | Manual WCAG 1.3.5 inspection during the ACR evidence pass. | Inputs whose configured ID label mentions email now use `autocomplete="email"`; non-email identifiers use `off`. | `axe: assignment start, graded task and Finish screens …` asserts the email input's autocomplete attribute before the axe scan. |
| KB-2026-12-01-01 | Firefox keyboard focus reaching a matrix cell low in the center column was outside the visible viewport: Firefox did not scroll the focused SVG `<g>` into view. | First Firefox run of `keyboard-only pass: assignment start, working view and Finish` failed with `invisible focus at "A, A: 0.000"`. | `MatrixHeatmap` now scrolls its HTML matrix wrap into view and adjusts the wrap's overflow so the focused cell is visible. | The same Firefox keyboard-only e2e pass, plus the `MatrixHeatmap` unit test that a focused cell scrolls its matrix into view. |

No other serious or critical axe violation was found in the newly covered states. After the fixes above, the complete `web/e2e/a11y.spec.ts` run passed on Chromium, Firefox and WebKit (94 passed; the two pre-existing offline-test skips are Playwright's Firefox/WebKit offline-emulation limitation, not accessibility skips).

## Automated keyboard pass

`web/e2e/a11y.spec.ts` now includes an automated tab-ring pass for:

1. sandbox controls;
2. the editor assignment builder;
3. assignment start, working view and Finish;
4. Grade page empty and results.

The pass enumerates visible tabbable controls, accounts for native radio-group tab behaviour, anchors at the first tab stop (headless Firefox does not return focus from browser chrome into the page at the end of the document) and presses Tab until every enumerated control has been reached or a repeat/exit proves the ring ended. It fails if:
- any enumerated control is missing at the end (unreachable or trapped);
- a focused control is outside the viewport/invisible;
- a focused control's computed outline, border, background, box shadow, colour or text decoration is unchanged from its pre-focus state. For a visually hidden file input, the visible label/button partner is compared as well.

All four automated passes pass on Chromium, Firefox and WebKit after accounting for native radio-group tab behaviour. Dialog no-trap containment and reachability of the lesson, matrix, menu, dialog, phone-sheet, reading-tree and editor-canvas controls is pinned separately by the dedicated keyboard tests already in the suite; the new pass complements those tests rather than replacing them: keyboard-only `nj-basics` completion, matrix grid keys, menus/dialog focus containment, phone-sheet navigation, reading-tree keyboard editing and editor canvas keyboard editing remain separate pinned coverage.

## Owner screen-reader session (in progress — Walks 1–3)

The owner's NVDA + Firefox session in the Windows 11 VM has started from `docs/accessibility/sr-script.md`. Only observed findings are recorded here; later walks remain pending.

| ID | Walk/step | AT and browser | Heard | Expected | Fix or script correction | Pinning test |
|---|---|---|---|---|---|---|
| SR-2026-12-02-01 | Walk 1 steps 2–4 | NVDA + Firefox, Windows 11 VM | After activating “Skip to content”, NVDA read the Controls sidebar first at the wide breakpoint. The lesson h1 is in the header, outside the skip target, so the original steps 3–4 could never pass as written. | The skip link should bypass the repeated header/controls navigation and move directly to the lesson column that holds the prompts, matrix and trees. | Product fix: “Skip to content” now targets `#lesson-content`, the centre lesson column, which is focusable with `tabIndex={-1}`; `<main id="main-content">` remains the main landmark. The initial gated lesson position also now honours the existing focus-rescue contract and leaves the document-level Tab start alone, so the first Tab can reach the skip link. The h1 remains in the header and the script now says to reach it with heading navigation when needed. | `web/e2e/sheets.spec.ts`: “the skip link enters the nj-basics lesson column at 1920px” and “… at 768px” on Chromium, Firefox and WebKit; the pre-existing skip-link test now asserts `lesson-content`. |
| SR-2026-12-02-02 | Walk 1 steps 8–9 | NVDA + Firefox, Windows 11 VM | After the matrix, Tab reached the “Explanation mode” group (Concept pressed / Math not pressed) before the footer “Trace stepper” group (Previous step / Play / Next step). | The script had “Next step” before Concept/Math. The observed order follows the visual reading order — centre column, right column, then bottom bar — so WCAG 2.4.3 is met. | Script correction only; no product change. Walk 1 steps 8–9 now record matrix → “Explanation mode” → “Trace stepper”, and mention that `←`/`→` step from anywhere outside the matrix grid. | Covered by the corrected `docs/accessibility/sr-script.md`; no product-change test needed. |
| SR-2026-12-02-03 | Walk 2 step 3 | NVDA + Firefox, Windows 11 VM | Pass: pressing “Sandbox” also read the explanation panel (`aria-live="polite"`), for example “C and D are joined next…”, because the new session's explanation text replaced the old one. | Radio “Sandbox” checked and the sandbox controls appeared; the live explanation may be announced after the mode change. | Script correction only; no product change. Walk 2 step 3 now says the explanation text may be read after the mode change. | Covered by the corrected `docs/accessibility/sr-script.md`; no product-change test needed. |
| SR-2026-12-02-04 | Walk 3 step 1 | NVDA + Firefox, Windows 11 VM | `Down` read the three header links and then heading level 1 “Library”; Firefox's focus ring stayed on the logo while NVDA read the heading. | That is the correct reading order. Headings are not focusable, so in browse mode the system focus ring stays on the last focusable control; this is NVDA behaviour, not a WCAG 2.4.7 failure. | Script correction only; no product change. Walks 3–5 now say `Down ×3` reads the header links before the h1, and “Keys and wording” explains NVDA Vision's “Highlight browse mode cursor”. Walk 12 (Grade) was checked and stays unchanged because its h1 is the first content; that page has no header links before it. | Covered by the corrected `docs/accessibility/sr-script.md`; no product-change test needed. |
| SR-2026-12-02-05 | Walk 3 step 3 | NVDA + Firefox, Windows 11 VM | `Down` read “Lesson Intro” (the card tags) before the card's h3 title; with `H`, the user landed on the title and never heard the type/level tags. | The h3 should precede the tags in DOM order while the tags remain visually above the title. | Product fix: the shared library/labs card renderer now emits the h3 before `.lib-tags`, and flex `order` keeps the tags visually above the title with no intended visual change. Walk 3 steps 3–4 and Walk 4 steps 2–3 now use `H` for the title and `Down` for the tags. | `web/e2e/library-card-order.spec.ts`: on `/?library` and `/?labs`, every card's h3 precedes its tags by `compareDocumentPosition` and the tags' bounding box stays above the h3, on Chromium, Firefox and WebKit. |
