# NeoPhylo v1.5 screen-reader script

**Status:** ready for the owner's v1.5 session. This file is the script, not the findings log.

Run **NVDA + Firefox in the Windows VM first**. VoiceOver + Safari in the macOS VM is optional. Use the deployed site in a fresh browser profile, light theme first; repeat a failing step in dark theme only when the finding looks theme-dependent.

## Keys and wording

`Tab`/`Shift+Tab` move between controls; `Enter`/`Space` activate; arrows move inside radio groups, menus, matrix grids, tab lists and reading trees. In NVDA browse mode, `Down`/`Up` read text and `NVDA+Space` toggles browse/focus mode if a control captures arrows. In VoiceOver use `VO+Right`/`VO+Left` and `VO+Space`.

In NVDA browse mode the system focus ring does not follow non-focusable text such as headings; it stays on the last focusable control while the browse-mode cursor reads ahead. Enable NVDA Vision → “Highlight browse mode cursor” to see the reading position.

The expected text gives role, accessible name and state, not exact screen-reader wording. “Button Start enabled” may be spoken as “Start button” or “clickable Start”; that passes. Silence, a missing/wrong name, a missing role, a wrong state or unusable keys is a failure.

Several walks begin by tabbing to “Skip to content” only because it is the first control. Unless a step says to press `Enter` on it, pass it without activating it. Activating it enters the centre lesson column; the page h1 remains in the header and is reachable with heading navigation (`H`/`Shift+H`).

## How to report

Use **one PR comment per finding**, containing:

1. walk and step number, for example “Walk 12 step 8”;
2. AT, browser and OS, for example “NVDA 2025.3 + Firefox 145, Windows 11 VM”;
3. what was heard;
4. what was expected;
5. whether the step works with the keyboard alone.

No comment is needed for passing steps.

## Walk 1 — Lesson

**Open:** `/?lesson=nj-basics`

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Tab` | link “Skip to content” |
| 2 | `Enter` | focus enters the lesson column; its first lesson content is announced, not the Controls sidebar |
| 3 | `Down` | the prediction prompt is read before the matrix |
| 4 | `Shift+H` only when checking the title; then `Ctrl+Home`, `Enter` | heading level 1 “How Neighbor-Joining works” is reachable in the header; it is not inside the lesson column, `Ctrl+Home` puts the browse caret on “Skip to content”, and `Enter` re-enters the lesson column before continuing |
| 5 | `Tab into the matrix` | grid “Distance matrix”; gridcell “A, A: 0.000” is focused |
| 6 | `ArrowDown` twice, then `ArrowRight` three times | gridcell “C, D: 0.205” is focused; each move names its two taxa and value |
| 7 | `Enter` | the answer verdict is read and “Next step” becomes enabled |
| 8 | `Tab` from the matrix, then `ArrowRight` | group “Explanation mode” with buttons “Concept” pressed and “Math” not pressed; outside the matrix grid, `←`/`→` step the trace when those keys reach the app; after the correct answer the trace is still at “step 0 of 4” |
| 9 | `Tab` to “Next step”, then `Enter` | button “Math” not pressed, then group “Trace stepper” buttons “Play” and “Next step” in that order (“Previous step” is disabled at step 0 and is skipped); `Enter` advances to “step 1 of 4”; the next prediction prompt does not appear until the following trace step |
| 10 | `Down to each tree panel` | image “True tree” or “Inferred tree”; full SVG topology is not yet exposed (known gap) |

## Walk 2 — Sandbox

**Open:** `/`
If the app opens in Sandbox already, skip the mode change.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Tab` | link “Skip to content” |
| 2 | `Tab to Mode` | radio group “Mode”; “Lesson” checked or the actual current state |
| 3 | `Tab to “Sandbox”`, then `Space` or `Enter` | radio “Sandbox” checked; sandbox controls appear (these are button-based radios; Tab, not arrows, moves between them); the explanation text may be read after the mode change because the live explanation panel updates |
| 4 | `Tab to paste field` | text area “Paste sequences or a tree”, empty |
| 5 | `Tab to Import` | button “Import” with correct enabled state |
| 6 | `Shift+Tab` five times, then arrows | moving back from “Import” passes text area “Paste sequences or a tree”, button “Weak-support example (DNA)”, button “Cytochrome c (protein)” and tab “Sequences or tree”, then reaches radio “Pairwise deletion” checked in group/fieldset “Gap treatment”; arrows move through Complete/Partial deletion states |
| 7 | `Tab to Open dataset` | button “Open dataset…” |
| 8 | `Enter` | dialog “Open dataset”; focus moves inside |
| 9 | `Escape` | dialog closes; focus returns to “Open dataset…” |

## Walk 3 — Library

**Open:** `/?library`

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down ×4` | the three header links are read first, then heading level 1 “Library” |
| 2 | `Tab through filters` | every type checkbox, the Level combo box and the ≤30-min checkbox has a name and checked/selected state |
| 3 | `H` twice | the first `H` lands on heading level 2 “Lessons”; the second lands on heading level 3 named by the lesson/lab/set title, which is text, not a link |
| 4 | `Down until the summary sentence` | the first kind line alone is not the whole card; continuing down reads tags (kind and level when present), minutes, chain when present and the objective summary |
| 5 | `Tab through the first card's actions` | links in this relative order: “Open lesson” (or “Open lab”/“Open set”), “In-app worksheet” when present, “Paper worksheet” when present, “Answer key” when present, “Make an assignment” |
| 6 | `Tab` | button “Copy assignment text”, expanded false |
| 7 | `Tab to a lab settings disclosure` | disclosure summary “Settings (…)” with expanded or collapsed state |

## Walk 4 — Labs

**Open:** `/?labs`

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down ×4` | the three header links are read first, then heading level 1 “Labs” |
| 2 | `H` twice | the first `H` lands on heading level 2 “PHYLIP labs”; the second lands on heading level 3 named by the lab title, which is text, not a link |
| 3 | `Down until the summary sentence` | the first kind line alone is not the whole card; continuing down reads tags (kind and level when present), minutes, the chain as code text and the objective summary |
| 4 | `Tab to “Open lab”`, then `Enter` | link “Open lab”; the lab page heading announces the lab title |
| 5 | `Tab` three times | link “Back to NeoPhylo”, link “Labs” and link “Load this lab” in that order |
| 6 | `Tab` | link “Exercise file” on a shipped lab, then button “Print handout” after it |
| 7 | `Tab` | region “PHYLIP defaults and the matching NeoPhylo settings” or the MEGA equivalent; the visible settings table follows |
| 8 | `Down through the table` | table column headers and rows are announced |

## Walk 5 — Instructor guide

**Open:** `/?guide`

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down ×4` | the three header links are read first, then heading level 1 “Instructor guide” |
| 2 | `Shift+Tab` three times | moving back from the h1 reaches link “Labs”, then link “Library”, then link “Back to NeoPhylo” |
| 3 | `Tab` | link “Library” |
| 4 | `Tab` | link “Labs” |
| 5 | `Tab` twice | button “Print guide”, then link “Accessibility Conformance Report for NeoPhylo v1.5” |
| 6 | `Down through introduction` | organisation paragraphs are readable |
| 7 | `Tab into a class plan` | ordered list items are links with title and minutes |
| 8 | `Down to Total` | text such as “Total: 180 min” is read |

## Walk 6 — Editor and assignment builder

**Open:** `/?editor&assign=nj-basics`

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down` twice, then `1` | link “Back to NeoPhylo” and grouping “What are you making?” are read first; the h1 “Assignment builder” sits after that grouping and is reached by level-1 heading navigation |
| 2 | `Shift+Tab` twice | moving back from the h1 reaches radio “Assignment” checked in group “What are you making?”, then link “Back to NeoPhylo” |
| 3 | `Tab` twice | radio “Assignment” is passed again, then combo box “Assignment content” with “How Neighbor-Joining works” selected |
| 4 | `Tab` | edit “Assignment title” with the current value |
| 5 | `Tab` | text area “Instructions (optional)” |
| 6 | `Tab` | combo box “Student id prompt” with its selected value |
| 7 | `Tab` | radio “Practice — students see each task's verdict as they go” or the actual mode state |
| 8 | `Tab` | checkbox “Each student gets their own variation” with correct state |
| 9 | `Tab` | checkbox “Predict the pair joined at step 1”; press `Space` to check it |
| 10 | `Tab through the numeric row` | combo boxes “Join step”, “Quantity” and “Target” announce names and values |
| 11 | `Tab` | button “Add numeric task” |
| 12 | `Tab` twice, then keep tabbing after the page order wraps | spinbutton “Points”, button “Remove”, then link “Back to NeoPhylo”, radio “Assignment” checked and button “Copy link” in that order; Copy link is enabled once at least one graded task is selected |
| 13 | `Down through sample students` | the three sample-student headings and any available answers or variant warnings are readable |

## Walk 7 — Reading area

**Open:** `/?read=trees-reading-a-tree`

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down` | question progress such as “Question 1 of …” |
| 2 | `Down` | question text is read before the answer controls |
| 3 | `Tab into first tree` | tree/treeitem structure; the tree label and focused node or tip are announced |
| 4 | `ArrowDown/ArrowRight` | parent/child/sibling movement announces the focused node or tip |
| 5 | `Tab` | button “Rotate here” when rotation is available |
| 6 | `Tab` | button “Show as text”, expanded false |
| 7 | `Enter` | focus moves to the “Tree as text” region and reads the text alternative |
| 8 | `Down` | nested list reads node contents and each tip once |
| 9 | `Tab to the answer choices` | each checkbox has a readable name and checked state; `Space` changes it |
| 10 | `Tab` | button “Check” or “Next” with correct state |

## Walk 8 — Assignment start → Finish, practice mode

**Open:** `/#a=N4IgbiBcCMA0IEMDOSCWBzAdgWwKaYBcpQkBjAC12wQH0xcAnNAe0yjhAGtVMATKRCgw58ReKn6QQAI1TNoABmgBaTACtl5AO7QQ8AqgIAbXAIASzPFuYNOkAAQA5AFL3pAT3vkEfPSB5IBAwArqQGrEgCAOo2nPYE5AzMwejk8ZT2aswB9j68uZhIWozpuPboDAi8uPkEyJxIAHT2AArIBGUJZaTM1fY8BMyl9gCyzL0m9gCOwagAXo1+PYSixCC4AB6MpKhIppAkFFS09ExybJAArOKSIOrK0siopJH6hibmzFpOuBjk0jZlM5spgeOh7NZbK8QEhgthqAx3AIAModAAO6SSKTSjl+qQBDCBILBDjRDBqzwI9lwCAomRBsFKmAhCAIdK68XJZWQe2w0hMi3geDqa2Y0jUuDCqHokUgAG0QC1ybxKRDyM80miEKgGD8-gSiTwwfScqzqbS0oFcGi-ABRDZooza5nkL7DACK9jINm6PjcNKpHKQ1CMJkC9hVgR8pFM8AASjT8gh7AAzI1ISj5Fyc3Dc9DO8OGJCc4KdLkgAC6Qp4wQ6soATAp4CZ6EYBAMkn4ydaEOSkDQUzYoAreJgqrsCKo8f8hxWAL7wBBGNHeaS4IhSUcIPy8Vnbg5cHi3NDYYJOjr8fQhXA0IK5gQACgfAEFIApGnAAEJvj+XACUP5wA+ADCgH1rAAAiP4KAAHAB77QNcD62oBsAAGI-vW8GNAo-4ANx+CeazYL0uBtlIzjAQAbAAnH4JiYOgCTsAorHwHsNRQAALPWc4LiA5Ipow+AxmsmC4FozycI+L6od+CH-qhIFgZB0FwYBSEoQh6GYdhuF-gR8DcL4UhBKWID8T4S7uGgsqgD0DDklKrACJRtF+MKrq3C4FnNswpCcJx8owqg2CNCR1RtouY5GDZuyNA5TnhGw0XWbZ4Xrl5lbwGSlhogQspyqArI0FaNowPo7hovsIDdiqYQ0FqOpLKwMb5QIuL6oCwJGoxXp1AwBWpkk2DDJGdSYDG9jUEEqAbM0UTquy1jxAgGzJlkPCpjqgQAPytFJuT2DGob9MyHIzQwc2MjYx1GIdBArSYCAymdR13rggogDN5Ada4m2FMMTW6tgRqg3Mxrug+qCwGof72AAvPYD6YIASERYQA7bw0Ow-DqP2HGNCoPY+OE2ozQAKp7MMEETtGuAAPSekUhjskMHH2J6KpJbF9iACgEwzBkuYZUswKYpsoKoIOgrBLvYYBLqWEIBIsC7FQQpXolAADMlXVQIdWUo12oMC1k3WhuIBockuqkEYwRWkw9jktQPAOMEcD2ME4H2LaBT5GhC1LZqJsmoD4kbAQ+0ACoZB02D5caPhFCUuzDHbzB7OGwP8-0xaGLtHmsr9UhQzDcOI8jaOY9j5d4wTRMkw3ahesE0hBLSQ00nSdsOx0DAAOTFi9jDS2UKqnOgImffYz72DnGfU4M5p0swXS236gSoKdRiZ50QzJjnWiutTeB8oww-kqmvbDZY1KnO4CTGmRexfeS9BLgIHv+179a5Ffi9cCBEZNIWsTh-ogmLH7PI9gMKlE8L2bou9qbknPNKfeXg3Qphvt3NIacUwjXvowR+6o+ov0+r5dWmtrRQGuCAAgVUaqYDXrGEAyw2qW1jmWXMedjp5RMB0BwcY0KVybF6IYuAH7lCxGiY0W0ORmW4WULQyBnaSmYKcGoX0foCGEXw4IhBixIEdEWeefZRBvVYEotwYDmGBgyGvSgDBmjRxWgYpILD8hUWUHUDYrAcxAOOn6FU4sSj+LNCRcM9YMYPioqjbW8MkZUS9CYgqqt5z8QkI1Ea7UDxOjXOREAtpXZGFyLwXgfZoQhA+KZK62AaC72KKbfiEUapkk7s8VhCsrqsnOFARR+h6iFVAHUJA0kDzGVuIbBqwNCJaxgPxNEIICrsDVvQ+oaxJkCEwHCRgzw5k0MgOBEAMwfAGAYQIKYdBFasKSDUthJ98C+Vqsshsc4MlAA`
Ready `#a=` link built from `web/src/grade/__fixtures__/captured/bio101-nj-hw1.neophylo-assignment.json`.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down` | heading level 1 “Homework: NJ by hand” |
| 2 | `Down` until “This assignment is graded” | instructions and the graded-assignment explanation are read through “This assignment is graded” |
| 3 | `Tab` | edit “Email address”, empty |
| 4 | `Type sr.student8@example.edu` | typed email is echoed |
| 5 | `Tab` | button “Start” |
| 6 | `Enter` | working view opens; focus moves to heading level 1 “Homework: NJ by hand” |
| 7 | `Down through the working view` | mode and progress (“Practice · 0 of 2 graded tasks answered”), text “Graded task” and task instructions are read; the graded-task card is not a Tab stop |
| 8 | `Tab into matrix` | gridcell names two taxa and value; arrows move |
| 9 | `Tab` through the workspace, then continue after the page order wraps | buttons “Concept” and “Math”, footer links “Source code (AGPL-3.0)”, “Licenses” and “Accessibility report”, then button “Finish”; disabled stepper controls are skipped while forward travel is gated |
| 10 | `Enter` | focus moves to heading level 2 “Assignment complete” |
| 11 | `Down` | score such as “Score: 0 of 3” is read |
| 12 | `Down` | instruction “Copy this code and paste it where your instructor collects answers:” is read |
| 13 | `Down` | completion code NP1-… is readable text |
| 14 | `Tab` | button “Copy code” |

## Walk 9 — Assignment start → Finish, test mode

**Open:** `/#a=N4IgbiBcCMA0IEMDOSCWBzAdgWwKaYBcpQkBjAC12wQH0xcAnNAe0yjhAGtVMATKRCgw58ReKn6QQAI1TNoABmgBaTACtl5AO7QQ8AqgIAbXAIASzPFuYNOkAAQA5AFL3pAT3vkEfPSB5IBAwArqQGrEgCAOo2nPYE5AzMwejk8ZT2aswB9j68uZhIWozpuPboDAi8uPkEyJxIAHT2AArIBGUJZaTM1fY8BMyl9gCyzL0m9gCOwagAXo1+PYSixCC4AB6MpKhIppAkFFS09ExybJAArOKSIOrK0siopJH6hibmzFpOuBjk0jZlM5spgeOh7NZbK8QEhgthqAx3AIAModAAO6SSKTSjl+qQBDCBILBDjRDBqzwI9lwCAomRBsFKmAhCAIdK68XJZWQe2w0hMi3geDqa2Y0jUuDCqHokUgAG0QC1ybxKRDyM80miEKgGD8-gSiTwwfScqzqbS0oFcGi-ABRDZooza5nkL7DACK9jINm6PjcNKpHKQ1CMJkC9hVgR8pFM8AASjT8gh7AAzI1ISj5Fyc3Dc9DO8OGJCc4KdLkgAC6Qp4wQ6soATAp4CZ6EYBAMkn4ydaEOSkDQUzYoAreJgqrsCKo8f8hxWAL7wBBGNHeaS4IhSUcIPy8Vnbg5cHi3NDYYJOjr8fQhXA0IK5gQACgfAEFIApGnAAEJvj+XACUP5wA+ADCgH1rAAAiP4KAAHAB77QNcD62oBsAAGI-vW8GNAo-4ANx+CeazYL0uBtlIzjAQAbAAnH4JiYOgCTsAorHwHsNRQAALPWc4LiA5Ipow+AxmsmC4FozycI+L6od+CH-qhIFgZB0FwYBSEoQh6GYdhuF-gR8DcL4UhBKWID8T4S7uGgsqgD0DDklKrACJRtF+MKrq3C4FnNswpCcJx8owqg2CNCR1RtouY5GDZuyNA5TnhGw0XWbZ4Xrl5lbwGSlhogQspyqArI0FaNowPo7hovsIDdiqYQ0FqOpLKwMb5QIuL6oCwJGoxXp1AwBWpkk2DDJGdSYDG9jUEEqAbM0UTquy1jxAgGzJlkPCpjqgQAPytFJuT2DGob9MyHIzQwc2MjYx1GIdBArSYCAymdR13rggogDN5Ada4m2FMMTW6tgRqg3Mxrug+qCwGof72AAvPYD6YIASERYQA7bw0Ow-DqP2HGNCoPY+OE2ozQAKp7MMEETtGuAAPSekUhjskMHH2J6KpJbF9iACgEwzBkuYZUswKYpsoKoIOgrBLvYYBLqWEIBIsC7FQQpXolAADMlXVQIdWUo12oMC1k3WhuIBockuqkEYwRWkw9jktQPAOMEcD2ME4H2LaBT5GhC1LZqJsmoD4kbAQ+0ACoZB02D5caPhFCUuzDHbzB7OGwP8-0xaGLtHmsr9UhQzDcOI8jaOY9j5d4wTRMkw3ahesE0hBLSQ00nSdsOx0DAAOTFi9jDS2UKqnOgImffYz72DnGfU4M5p0swXS236gSoKdRiZ50QzJjnWiutTeB8oww-kqmvbDZY1KnO4CTGmRexfeS9BLgIHv+179a5Ffi9cCBEZNIWsTh-ogmLH7PI9gMKlE8L2bou9qbknPNKfeXg3Qphvt3NIacUwjXvowR+6o+ov0+r5dWmtrRQGuCAAgVUaqYDXrGEAyw2qW1jmWXMedjp5RMB0BwcY0KVybF6IYuAH7lCxGiY0W0ORmW4WULQyBnaSmYKcGoX0foCGEXw4IhBixIEdEWeefZRBvVYEotwYDmGBgyGvSgDBmjRxWgYpILD8hUWUHUDYrAcxAOOn6FU4sSj+LNCRcM9YMYPioqjbW8MkZUS9CYgqqt5z8QkI1Ea7UDxOjXOREAtpXZGFyLwXgfZoQhA+KZK62AaC72KKbfiEUap1jEOAXsqBWTnCgIo-Q9RCqgDqEgaSB5jK3ENg1YGhEtYwH4miEEBV2Bq3ofUNYEyBCYDhIwZ4syaGQHAiAGYPgDAMIEFMOgitWFJBqWwk++BfK1SWQ2OcGSgA`
Ready `#a=` link built from `web/src/grade/__fixtures__/captured/bio101-nj-hw1.neophylo-assignment.json` with only its `mode` changed to `test`.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down` | heading level 1 “Homework: NJ by hand” |
| 2 | `Down` until “This assignment is graded” | instructions and the graded-assignment explanation are read through “This assignment is graded” |
| 3 | `Tab` | edit “Email address”, empty |
| 4 | `Type sr.student9@example.edu` | typed email is echoed |
| 5 | `Tab` | button “Start” |
| 6 | `Enter` | working view opens; focus moves to heading level 1 “Homework: NJ by hand” |
| 7 | `Down through the working view` | mode and progress (“Test · 0 of 2 graded tasks answered”), text “Graded task” and task instructions are read; the graded-task card is not a Tab stop |
| 8 | `Tab into matrix` | gridcell names two taxa and value; arrows move |
| 9 | `Tab` through the workspace, then continue after the page order wraps | buttons “Concept” and “Math”, footer links “Source code (AGPL-3.0)”, “Licenses” and “Accessibility report”, then button “Finish”; disabled stepper controls are skipped while forward travel is gated |
| 10 | `Enter` | focus moves to heading level 2 “Assignment complete” |
| 11 | `Down` | “Your answers are recorded in the completion code” is read |
| 12 | `Down` | instruction “Copy this code and paste it where your instructor collects answers:” is read |
| 13 | `Down` | completion code NP1-… is readable text |
| 14 | `Tab` | button “Copy code” |

## Walk 10 — Embed mode with ?embed

**Open:** `/?embed#a=N4IgbiBcCMA0IEMDOSCWBzAdgWwKaYBcpQkBjAC12wQH0xcAnNAe0yjhAGtVMATKRCgw58ReKn6QQAI1TNoABmgBaTACtl5AO7QQ8AqgIAbXAIASzPFuYNOkAAQA5AFL3pAT3vkEfPSB5IBAwArqQGrEgCAOo2nPYE5AzMwejk8ZT2aswB9j68uZhIWozpuPboDAi8uPkEyJxIAHT2AArIBGUJZaTM1fY8BMyl9gCyzL0m9gCOwagAXo1+PYSixCC4AB6MpKhIppAkFFS09ExybJAArOKSIOrK0siopJH6hibmzFpOuBjk0jZlM5spgeOh7NZbK8QEhgthqAx3AIAModAAO6SSKTSjl+qQBDCBILBDjRDBqzwI9lwCAomRBsFKmAhCAIdK68XJZWQe2w0hMi3geDqa2Y0jUuDCqHokUgAG0QC1ybxKRDyM80miEKgGD8-gSiTwwfScqzqbS0oFcGi-ABRDZooza5nkL7DACK9jINm6PjcNKpHKQ1CMJkC9hVgR8pFM8AASjT8gh7AAzI1ISj5Fyc3Dc9DO8OGJCc4KdLkgAC6Qp4wQ6soATAp4CZ6EYBAMkn4ydaEOSkDQUzYoAreJgqrsCKo8f8hxWAL7wBBGNHeaS4IhSUcIPy8Vnbg5cHi3NDYYJOjr8fQhXA0IK5gQACgfAEFIApGnAAEJvj+XACUP5wA+ADCgH1rAAAiP4KAAHAB77QNcD62oBsAAGI-vW8GNAo-4ANx+CeazYL0uBtlIzjAQAbAAnH4JiYOgCTsAorHwHsNRQAALPWc4LiA5Ipow+AxmsmC4FozycI+L6od+CH-qhIFgZB0FwYBSEoQh6GYdhuF-gR8DcL4UhBKWID8T4S7uGgsqgD0DDklKrACJRtF+MKrq3C4FnNswpCcJx8owqg2CNCR1RtouY5GDZuyNA5TnhGw0XWbZ4Xrl5lbwGSlhogQspyqArI0FaNowPo7hovsIDdiqYQ0FqOpLKwMb5QIuL6oCwJGoxXp1AwBWpkk2DDJGdSYDG9jUEEqAbM0UTquy1jxAgGzJlkPCpjqgQAPytFJuT2DGob9MyHIzQwc2MjYx1GIdBArSYCAymdR13rggogDN5Ada4m2FMMTW6tgRqg3Mxrug+qCwGof72AAvPYD6YIASERYQA7bw0Ow-DqP2HGNCoPY+OE2ozQAKp7MMEETtGuAAPSekUhjskMHH2J6KpJbF9iACgEwzBkuYZUswKYpsoKoIOgrBLvYYBLqWEIBIsC7FQQpXolAADMlXVQIdWUo12oMC1k3WhuIBockuqkEYwRWkw9jktQPAOMEcD2ME4H2LaBT5GhC1LZqJsmoD4kbAQ+0ACoZB02D5caPhFCUuzDHbzB7OGwP8-0xaGLtHmsr9UhQzDcOI8jaOY9j5d4wTRMkw3ahesE0hBLSQ00nSdsOx0DAAOTFi9jDS2UKqnOgImffYz72DnGfU4M5p0swXS236gSoKdRiZ50QzJjnWiutTeB8oww-kqmvbDZY1KnO4CTGmRexfeS9BLgIHv+179a5Ffi9cCBEZNIWsTh-ogmLH7PI9gMKlE8L2bou9qbknPNKfeXg3Qphvt3NIacUwjXvowR+6o+ov0+r5dWmtrRQGuCAAgVUaqYDXrGEAyw2qW1jmWXMedjp5RMB0BwcY0KVybF6IYuAH7lCxGiY0W0ORmW4WULQyBnaSmYKcGoX0foCGEXw4IhBixIEdEWeefZRBvVYEotwYDmGBgyGvSgDBmjRxWgYpILD8hUWUHUDYrAcxAOOn6FU4sSj+LNCRcM9YMYPioqjbW8MkZUS9CYgqqt5z8QkI1Ea7UDxOjXOREAtpXZGFyLwXgfZoQhA+KZK62AaC72KKbfiEUapkk7s8VhCsrqsnOFARR+h6iFVAHUJA0kDzGVuIbBqwNCJaxgPxNEIICrsDVvQ+oaxJkCEwHCRgzw5k0MgOBEAMwfAGAYQIKYdBFasKSDUthJ98C+Vqsshsc4MlAA`

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down` | heading level 1 “Homework: NJ by hand” |
| 2 | `Tab` | edit “Email address”, empty |
| 3 | `Type sr.embed@example.edu` | typed email is echoed |
| 4 | `Tab` | button “Start” |
| 5 | `Tab` | link “Open in a new tab” |
| 6 | `Shift+Tab`, then `Enter` | embedded working view opens; focus moves to heading level 1 “Homework: NJ by hand”; full header navigation is absent |
| 7 | `Down` | assignment title, mode and task progress are read |
| 8 | `Tab` | link “Open in a new tab” remains |
| 9 | `Tab` | button “Finish” |

## Walk 11 — Assignment inside an iframe

**Open:** `/?embed#a=N4IgbiBcCMA0IEMDOSCWBzAdgWwKaYBcpQkBjAC12wQH0xcAnNAe0yjhAGtVMATKRCgw58ReKn6QQAI1TNoABmgBaTACtl5AO7QQ8AqgIAbXAIASzPFuYNOkAAQA5AFL3pAT3vkEfPSB5IBAwArqQGrEgCAOo2nPYE5AzMwejk8ZT2aswB9j68uZhIWozpuPboDAi8uPkEyJxIAHT2AArIBGUJZaTM1fY8BMyl9gCyzL0m9gCOwagAXo1+PYSixCC4AB6MpKhIppAkFFS09ExybJAArOKSIOrK0siopJH6hibmzFpOuBjk0jZlM5spgeOh7NZbK8QEhgthqAx3AIAModAAO6SSKTSjl+qQBDCBILBDjRDBqzwI9lwCAomRBsFKmAhCAIdK68XJZWQe2w0hMi3geDqa2Y0jUuDCqHokUgAG0QC1ybxKRDyM80miEKgGD8-gSiTwwfScqzqbS0oFcGi-ABRDZooza5nkL7DACK9jINm6PjcNKpHKQ1CMJkC9hVgR8pFM8AASjT8gh7AAzI1ISj5Fyc3Dc9DO8OGJCc4KdLkgAC6Qp4wQ6soATAp4CZ6EYBAMkn4ydaEOSkDQUzYoAreJgqrsCKo8f8hxWAL7wBBGNHeaS4IhSUcIPy8Vnbg5cHi3NDYYJOjr8fQhXA0IK5gQACgfAEFIApGnAAEJvj+XACUP5wA+ADCgH1rAAAiP4KAAHAB77QNcD62oBsAAGI-vW8GNAo-4ANx+CeazYL0uBtlIzjAQAbAAnH4JiYOgCTsAorHwHsNRQAALPWc4LiA5Ipow+AxmsmC4FozycI+L6od+CH-qhIFgZB0FwYBSEoQh6GYdhuF-gR8DcL4UhBKWID8T4S7uGgsqgD0DDklKrACJRtF+MKrq3C4FnNswpCcJx8owqg2CNCR1RtouY5GDZuyNA5TnhGw0XWbZ4Xrl5lbwGSlhogQspyqArI0FaNowPo7hovsIDdiqYQ0FqOpLKwMb5QIuL6oCwJGoxXp1AwBWpkk2DDJGdSYDG9jUEEqAbM0UTquy1jxAgGzJlkPCpjqgQAPytFJuT2DGob9MyHIzQwc2MjYx1GIdBArSYCAymdR13rggogDN5Ada4m2FMMTW6tgRqg3Mxrug+qCwGof72AAvPYD6YIASERYQA7bw0Ow-DqP2HGNCoPY+OE2ozQAKp7MMEETtGuAAPSekUhjskMHH2J6KpJbF9iACgEwzBkuYZUswKYpsoKoIOgrBLvYYBLqWEIBIsC7FQQpXolAADMlXVQIdWUo12oMC1k3WhuIBockuqkEYwRWkw9jktQPAOMEcD2ME4H2LaBT5GhC1LZqJsmoD4kbAQ+0ACoZB02D5caPhFCUuzDHbzB7OGwP8-0xaGLtHmsr9UhQzDcOI8jaOY9j5d4wTRMkw3ahesE0hBLSQ00nSdsOx0DAAOTFi9jDS2UKqnOgImffYz72DnGfU4M5p0swXS236gSoKdRiZ50QzJjnWiutTeB8oww-kqmvbDZY1KnO4CTGmRexfeS9BLgIHv+179a5Ffi9cCBEZNIWsTh-ogmLH7PI9gMKlE8L2bou9qbknPNKfeXg3Qphvt3NIacUwjXvowR+6o+ov0+r5dWmtrRQGuCAAgVUaqYDXrGEAyw2qW1jmWXMedjp5RMB0BwcY0KVybF6IYuAH7lCxGiY0W0ORmW4WULQyBnaSmYKcGoX0foCGEXw4IhBixIEdEWeefZRBvVYEotwYDmGBgyGvSgDBmjRxWgYpILD8hUWUHUDYrAcxAOOn6FU4sSj+LNCRcM9YMYPioqjbW8MkZUS9CYgqqt5z8QkI1Ea7UDxOjXOREAtpXZGFyLwXgfZoQhA+KZK62AaC72KKbfiEUapkk7s8VhCsrqsnOFARR+h6iFVAHUJA0kDzGVuIbBqwNCJaxgPxNEIICrsDVvQ+oaxJkCEwHCRgzw5k0MgOBEAMwfAGAYQIKYdBFasKSDUthJ98C+Vqsshsc4MlAA`
Use the `?embed` URL as the iframe `src` in the LMS or in a local test iframe. The embedding page owns the iframe element and should give it `title="Homework: NJ by hand"`; NeoPhylo cannot set that attribute from inside the frame. This covers both the explicit parameter and the framed auto-detect path.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down` | frame boundary reads the embedding page's iframe title (“Homework: NJ by hand” here), set by the LMS rather than NeoPhylo and unnamed if the LMS sets none; the embedded document title is “Homework: NJ by hand — NeoPhylo” |
| 2 | `Tab into frame` | edit “Email address” |
| 3 | `Type sr.iframe@example.edu`, then `Tab` | button “Start” |
| 4 | `Enter` | embedded working view opens inside frame; focus moves to heading level 1 “Homework: NJ by hand” |
| 5 | `Tab` | link “Open in a new tab” |
| 6 | `Tab` | button “Finish” |
| 7 | `Enter` | focus moves to heading level 2 “Assignment complete” |
| 8 | `Down` | score such as “Score: 0 of 3” is read |
| 9 | `Down` | instruction “Copy this code and paste it where your instructor collects answers:” is read |
| 10 | `Down` | completion code NP1-… is readable text |
| 11 | `Tab` | button “Copy code” |

## Walk 12 — Grade page, CSV loading and results

**Open:** `/?grade`
Files: `web/src/grade/__fixtures__/captured/bio101-nj-hw1.neophylo-assignment.json` and `web/src/grade/__fixtures__/captured/moodle-responses.csv`. Choose them locally together in the file picker.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Down` | heading level 1 “Grade” |
| 2 | `Down` | privacy paragraph says student data stays in the instructor’s browser |
| 3 | `Tab` | text area “Assignment link” |
| 4 | `Tab` | button “Load assignment” |
| 5 | `Tab` | file input/button “Choose assignment and CSV files” |
| 6 | `Choose the two files below` | status text announces “Loaded moodle-responses.csv. Confirm the columns before grading.” |
| 7 | `Tab` | combo box “Student ID column”, “Email address — column 3” selected |
| 8 | `Tab` | combo box “Completion-code column”, “Response 1 — column 9” selected |
| 9 | `Tab` | combo box “Scoring rule”, selected rule announced |
| 10 | `Tab` | button “Grade responses” |
| 11 | `Enter` | status “Grading complete: 3 students” |
| 12 | `Tab to results` | focus lands on the focusable region “Scrollable grading results”; table “Grading results” follows |
| 13 | `Down through the first row` | row header email and cells announce score, flags and task results |
| 14 | `Tab` | button “Download results CSV” |

## Walk 13 — Header at 1920×1080, full icon tray

**Open:** `/?lesson=nj-basics`
Set the window/device emulation to **1920×1080** before opening the URL.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Tab` | link “Skip to content” |
| 2 | `Tab through tray` | each item has a readable name; “Lessons” announces current page |
| 3 | `Enter on “Guides”` | the first menu item is announced with its position: “Coming from PHYLIP?, 1 of 2” |
| 4 | `Escape` | menu closes; focus returns to “Guides” |
| 5 | `Tab` | button “Dark mode” with pressed state |
| 6 | `Tab to Mode` | radio group “Mode”; Lesson/Sandbox state accurate |

## Walk 14 — Header at 1024×768, medium header

**Open:** `/?lesson=nj-basics`
Set the window/device emulation to **1024×768** before opening the URL.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Tab` | link “Skip to content” |
| 2 | `Tab through tray` | each item has a readable name; “Lessons” announces current page |
| 3 | `Enter on “More”` | the first menu item is announced with its position: “Coming from PHYLIP?, 1 of 5”; the medium menu includes “Accessibility report” after “Reading trees” |
| 4 | `Escape` | menu closes; focus returns to “More” |
| 5 | `Tab` | button “Dark mode” with pressed state |
| 6 | `Tab to Mode` | radio group “Mode”; Lesson/Sandbox state accurate |

## Walk 15 — Header at 768×1024, narrow header

**Open:** `/?lesson=nj-basics`
Set the window/device emulation to **768×1024** before opening the URL.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Tab` | link “Skip to content” |
| 2 | `Tab through tray` | each item has a readable name; “Lessons” announces current page |
| 3 | `Enter on “More”` | the first menu item is announced with its position: “Coming from PHYLIP?, 1 of 10” |
| 4 | `ArrowDown` nine times | the open menu starts on “Coming from PHYLIP?”; each arrow reaches “Coming from MEGA?”, “Labs”, “Library”, “Reading trees”, “Take the tour”, “Licenses”, “Source code”, “Accessibility report” and “Help” in that order with readable names |
| 5 | `Escape` | menu closes; focus returns to “More” |
| 6 | `Tab` | button “Dark mode” with pressed state |
| 7 | `Tab to Mode` | radio group “Mode”; Lesson/Sandbox state accurate |

## Walk 16 — Header at 360×740 and phone sheet

**Open:** `/?lesson=nj-basics`
Set the window/device emulation to **360×740** before opening the URL.

| Step | Keys | Expected role/name/state announcement |
|---:|---|---|
| 1 | `Tab` | link “Skip to content” |
| 2 | `Tab` | button “Menu” with collapsed/expanded state |
| 3 | `Enter` | dialog “Menu”; focus moves to “Close menu” |
| 4 | `Tab through tiles` | Lessons, Guides, Library, Labs, Reading trees, Settings, tour, Licenses, Source, Accessibility report and Help have readable names |
| 5 | `Tab to Mode row` | radio group “Mode”; “Lesson” checked |
| 6 | `Tab to Dark mode row` | radio group “Dark mode”; Off/On accurate |
| 7 | `Tab to Presenter row` | radio group “Presenter mode”; Off/On accurate |
| 8 | `Tab 12 more times` | focus stays inside dialog, never in page behind; when Tab wraps, “Close menu” is announced without repeating the dialog name |
| 9 | `Shift+Tab` to “Lessons”, `Enter`, then `Tab` | the search starts in the tile list rather than tabbing around the whole sheet; the dialog retitles “Lessons”, focus reaches “Back”, then lesson picks announce names/current state |
| 10 | `Enter on Back` | focus returns to the “Lessons” tile as “Lessons, button, current page”; NVDA does not re-announce “Menu dialog” |
| 11 | `Escape` | dialog closes; focus returns to “Menu” |

## End

Report only observed findings. The known lesson/sandbox tree-topology gap is already in the draft ACR; report it only if actual behaviour differs from Walk 1 step 10.
