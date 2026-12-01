# Instructor guide

NeoPhylo is a browser-based teaching tool for distance-based phylogenetics. Everything runs in the student's browser — no account, no server, nothing to install.

## How NeoPhylo is organised

- The **sandbox** is the app itself: it opens an exercise and walks through it step by step — the data, the distance matrix, the running totals and the growing tree — with a prompt at each step the exercise marks.
- **Lessons** are the shipped exercises in the Lessons menu; each opens on a `?lesson=` link. **Labs** are printable PHYLIP and MEGA handouts that reproduce a real tool run and name the matching NeoPhylo settings; the lab index is `?labs`.
- The [library](?library) lists every lesson, lab, tree-reading set and dataset on one page and links back here from its header: lesson, lab and tree-reading cards carry level, minutes and objectives plus worksheet and answer-key links; dataset cards show the source and license and open the dataset.
- The **reading trees** area is the separate, tap-only space where students answer tree-reading questions — see **Teaching tree reading** below.
- **Worksheets** give an exercise an in-app companion sheet and, for small matrices, a printable paper sheet. **Answer keys** hold the engine's answers for each.
- The [editor](?editor) builds a custom exercise from a tree drawn on the canvas or pasted as Newick — or from a matrix typed, pasted or derived from the tree — and shares it as a link or a file.

## A 50-minute class plan

UPGMA's limit first, then Neighbor-Joining by hand, then why the raw distances need correcting.

1. [When UPGMA fails: the molecular clock](?lesson=upgma-fails)
2. [Neighbor-Joining, by hand](?lesson=nj-by-hand)
3. [Saturation and distance correction](?lesson=saturation)

## A 3-hour lab plan

A computer-lab session that runs the PHYLIP chain first, then repeats the analysis in MEGA. The lesson is the warm-up; the rest are labs.

1. [How Neighbor-Joining works](?lesson=nj-basics)
2. [dnadist → neighbor (F84)](?lab=dnadist-neighbor)
3. [seqboot → dnadist → neighbor → consense](?lab=seqboot-consense)
4. [MEGA: 100 bootstrap replicates on 16S rRNA](?lab=mega-bootstrap-100)
5. [MEGA: Interpreting bootstrap support on 16S rRNA](?lab=mega-interpreting-support)
6. [MEGA: NJ vs UPGMA on vertebrate globins](?lab=mega-nj-vs-upgma)

If MEGA twelve closes when it builds a Neighbor-Joining tree from a small matrix, its saved thread count is higher than the number of taxa — a MEGA bug, not a problem with the file. Run any sequence analysis once, set **Number of Threads** to one under **System Resource Usage**, then build the tree again — or use MEGA-CC, which is unaffected.

## What an answer key contains

Every key is computed by the engine when the page renders, at the precision the page displays — the values always match what the app computes for the same exercise.

- The **paper key** fills in the distance matrix and works every join the sheet asks for by hand: the step's matrix (the Q table for NJ), row sums or cluster sizes, the joined pair with every tied pair, whether picking the smallest distance would have been right, the branch lengths and the new distances. The joins the sheet leaves to the app are answered too, the finished tree is printed, and a common-mistake line names each join where the smallest distance is not the pair that joins. When a tie's pairs lead to the same tree the key says so. For UPGMA the tables are labelled as cluster averages.
- The **in-app key** answers each prompt — predicted pairs (every tied pair, plus which one NeoPhylo joins), the least-supported grouping for a bootstrap question, and a resampling step's support counts from the seeded run. Writing prompts have no engine answer.
- An exercise with a bootstrap run also carries the caption that a student's own MEGA or PHYLIP numbers will differ by sampling noise.

For one worked example, the [paper worksheet](?worksheet=nj-by-hand&kind=paper) and its [answer key](?key=nj-by-hand&kind=paper) cover the Neighbor-Joining-by-hand exercise — the library lists worksheet and key links like these for every lesson and lab.

## The answer-key gate is not access control

The answer-key links ask you to confirm you are an instructor before the key opens. That step is a signal, not a lock: anyone can click **I'm an instructor**, and the key is computed in the same browser your students use. There are no accounts — keep the printed keys out of students' hands yourself.

## Making and sharing a matrix exercise

In the [editor](?editor), set **Exercise data** to **Start from a matrix** — the drawn tree stops being the data and becomes a derive source.

- **Type a matrix…** opens a grid for typing distances; the paste box takes a lower-triangle or square matrix (PHYLIP, `.meg`, or a plain table with the taxon names first).
- **Derive from the drawn tree** computes the tree's additive distances into the matrix; **Round to** rounds them — while a rounding is set, a warning notes the rounded distances may no longer fit the tree exactly.
- Only the method setting survives the switch: pick Neighbor-Joining or UPGMA.

**Save file** writes a validated exercise file; **Share link** copies a `#x=` URL that a student opens directly. **Preview** opens the exercise as the student sees it, and the editor's **Import a file or #x= link** field takes either form back for later edits. The paper worksheet exists only for matrices of eight taxa or fewer — a larger exercise still gets the in-app worksheet and key.

## Running an assignment

An assignment wraps a lesson, lab, tree-reading set or editor exercise in a link that asks the student for an ID, marks chosen tasks as graded and finishes in a completion code. The variant, the answer checking and the code are all computed in the browser; there is no account and no server-side gradebook.

- Open the [editor](?editor) and choose **Assignment**, or open the [library](?library) and choose **Make an assignment** on a lesson, lab or reading card.
- Pick the content, title and instructions. Choose the ID prompt that matches the column your LMS export will carry — the presets cover Canvas, Moodle and forms, or write your own label.
- Choose **Practice** or **Test**. Practice lets the student check and retry before committing an answer and shows the score at Finish; test shows no right/wrong marks while the student works, and Finish says the answers are recorded. In both modes, moving past a stepper task locks that answer.
- Decide whether each student gets their own variation, then tick the gradable prompts or add numeric tasks by step, quantity and role. The preview's three sample-student cards each show a short description of that student's data and the engine's answer to every graded task; when the premises force a fallback, that sample is marked as having fallen back to the base.
- Copy the assignment link or save the `.neophylo-assignment.json` file. The builder refuses an assignment with no graded task, too many graded tasks, or a worst-case completion code over its length limit.

The typed ID is trimmed and lowercased before the variant is chosen, so ` Ana.Lopez@Uni.edu ` and `ana.lopez@uni.edu` are the same student; an empty ID is refused. Tell students exactly which ID to type. Its capitalization and surrounding spaces need not match the LMS export, but it must identify the same student as the ID column you later choose there.

Paste the assignment link into your LMS with your own instructions: open the link, type the requested ID, finish, copy the completion code and paste it where you collect answers. The **Copy assignment text** control on a library card copies LMS-ready text for using that card itself as an ungraded link; a graded assignment needs the builder's link. To embed an assignment, frame its ordinary link or add `?embed` before the `#a=` fragment. Embed mode removes the app chrome and offers **Open in a new tab**; if the frame blocks browser storage, the student can still finish and copy the code, but the page warns that progress will not survive a reload.

Progress is stored only in the student's browser. When that browser holds one student's record for the assignment, a reload resumes the same work and a finished link reopens the same code; another browser starts empty, although the same typed ID still produces the same variant.

## Grading a class

Open `?grade`, paste the assignment link and choose **Load assignment** — or drop the `.neophylo-assignment.json` file together with the response CSV. Drop the LMS's response export, confirm the student-ID and completion-code columns the page detected (or choose them yourself), pick the scoring rule and choose **Grade responses**. Grading runs locally in your browser, in a background worker when the browser provides one.

The response formats the page recognises are Canvas quiz Student Analysis CSVs for Classic and New Quizzes, Moodle quiz responses CSVs, Google Forms CSVs, Microsoft Forms responses saved as CSV, and any other CSV through manual column mapping. The CSV reader accepts a byte-order mark, comma, semicolon or tab delimiters, quoted line breaks and ragged rows. It finds completion codes in any cell, including a paste surrounded by prose or broken across lines; a row with no code stays in the results as missing, and an unreadable code is flagged rather than dropped.

The scoring rule is chosen after the fact: **First attempt**, **Final attempt**, or **Weighted** — under the weighted rule a task right on the first attempt earns full points, and one right only on the final attempt earns partial credit; the Grade page's rule list shows the exact split. A code records each task's first answer, the final answer when it differs, the number of submissions and the Finish time. When one student submits several valid codes, the code with the latest Finish time counts and the rest are listed under **Other codes**; equal Finish times are flagged `tie` and resolved deterministically.

Results show every student's score, per-task first/final verdicts and flags:

- `id_mismatch` — the LMS ID column and the ID inside the code do not match after the same trim-and-lowercase rule.
- `duplicate` — the same decoded code appears under more than one student.
- `assignment_mismatch` — the code belongs to another assignment or no longer matches the variant generator.
- `content_changed` — the built-in lesson, lab or reading file changed after the assignment was made.
- `checksum` — the submission could not be decoded or graded as a valid completion code (most often because its checksum failed).
- `missing` — no code was found for that row.
- `tie` — several valid codes share the latest Finish time; one counts by the deterministic tie-break and the rest stay listed.

The per-task table gives first-attempt and final-answer percent correct plus up to three common wrong answers. **Download results CSV** writes the class table. To fill a gradebook, choose a Canvas or Moodle gradebook CSV, pick the assignment column and download the filled copy: scores are written as raw points into that column, matching is by ID-like columns rather than names, duplicate or ambiguous IDs are not guessed, and for the captured Canvas and Moodle exports tested the rest of the gradebook file is left byte-for-byte unchanged.

## Privacy

NeoPhylo has no accounts and no server-side grading service: assignment links, student IDs, answers, completion codes, response CSVs and gradebook CSVs are processed locally in the browser that opened them. The Grade page does not upload student data or place it in a network request, does not write it to local storage, session storage, cookies, IndexedDB or the page URL, and stores nothing that remains after the tab closes; result and gradebook CSVs are generated locally as downloads when the instructor clicks them. The application itself is static and loads its own files from the site that serves it. The student assignment flow is different only because progress must survive a reload: it stores the student's work and issued code in that student's own browser, under the assignment and ID, and if storage is unavailable it says so and the work lasts only while the tab is open.

## What codes can and cannot prevent

A completion code is not a password and not proof of a single honest sitting. It carries the normalised student ID, the assignment fingerprint, the variant retry, each graded task's first and final answers, the submission count and the Finish time, protected by a checksum. Changing one valid code symbol is detected; a code made for another assignment is flagged; and when the export has a usable ID column, a code carrying another student's ID is flagged as a mismatch. If two students submit the same decoded code, both rows are flagged duplicate.

Codes therefore stop casual copying and make a forged passing code require the right answers. They do not stop a student who works the variant out with NeoPhylo itself, and they do not enforce one attempt or a time limit — impossible without a server. In particular, reloading in test mode can give a second attempt, and the attempts count only sees reloads in the same browser. A fresh browser, cleared storage or blocked storage starts a separate record, so read attempt counts and Finish times as evidence, not as proof.

Written answers are not inside the code. If the underlying lesson includes a written prompt, collect and mark that answer in the LMS as you would without NeoPhylo. The assignment fingerprint is a short hash: collisions are possible but rare, and when a fingerprint does not match the grader scores the row as an assignment mismatch instead of guessing.

## Asking for a Canvas export

Moodle 4.5 and open-source Canvas Classic Quizzes were tested with real exports captured from running systems. Canvas New Quizzes is a separate Instructure service that is not part of open-source Canvas, so its adapter is checked against the documented export format but has not yet been tested against a real export.

If your institution uses Canvas New Quizzes, please keep one real Student Analysis CSV from a pilot quiz — even one with test students — and share it with the NeoPhylo project before relying on that adapter for a class. Canvas's essay box is rich text, so a code pasted over two lines can arrive as two paragraphs, while Moodle turns line breaks into spaces; the Grade page handles both, and students do not need to fix their paste.

## Preloading lab machines

There is no separate offline lab pack to install. NeoPhylo is a static offline-capable app: the first online visit installs a service worker that precaches the app shell, the wasm engine, the lesson, lab and reading content, fonts and the lazy page chunks, including the lab, assignment and Grade pages.

Before a room loses network access, open NeoPhylo once on each machine while online and let the first load finish; the service worker installs and fills its cache in the background. Reload once so that worker controls the app. For a graded class, use the exact assignment link in the rehearsal. After that the machines can work offline; if the browser profile or site data is cleared, repeat the preload. For an important offline session, rehearse once with networking disabled before the class. The printable lab handouts remain available from the [lab index](?labs), but printing itself does not depend on the network.

## Teaching tree reading

The **reading trees** area is a separate, tap-only space where students answer tree-reading questions — relatedness, common ancestors, clades, rotation, node order and trait marks — on real-organism trees drawn in several styles. Every answer is computed by the engine; the only hand-keyed items are concept questions, labelled "authored answer" wherever they appear. Students reach it from the **Reading trees** header link or the Tree reading cards in the [library](?library&type=reading); every set also opens directly on a `?read=` link — handy for an LMS or a projected starter — and ships a printable paper worksheet plus an answer key behind the usual instructor step.

### The four lessons

Four practice-mode sets, all intro level, in teaching order:

- [Reading a tree](?read=trees-reading-a-tree) — the parts of a tree and the direction of time.
- [Rotation changes nothing](?read=trees-rotation) — the same relationships drawn in different styles; tip order carries no meaning.
- [Who is closest?](?read=trees-closest-relatives) — relatedness read from shared ancestry, not from tip proximity or resemblance.
- [Clades and shared traits](?read=trees-clades-traits) — monophyly and trait marks, including losses.

Practice-mode feedback is staged: a correct answer earns the verdict and the engine's plain-English explanation at once; a first wrong answer shows only "Not quite — try again." with nothing revealed, so the student changes the response and checks again; a second wrong answer — or pressing **Show answer** — resolves the item with the explanation and any teaching note, and a correct second answer shows them too. Back and Next move freely, and each item keeps its feedback state when the student returns to it.

### Using forms A and B

[Tree reading — form A](?read=trees-form-a) and [Tree reading — form B](?read=trees-form-b) are parallel test-mode sets: the same misconception categories on different trees and taxa, so a class can sit one before teaching and the other after. Test mode shows no per-item feedback; the Finish screen gives the score with each item's explanation. Both are labelled "NeoPhylo's own questions, not a validated instrument" — see **Measuring learning** below.

Both forms also print — [form A's paper worksheet](?worksheet=trees-form-a&kind=paper) with its [answer key](?key=trees-form-a&kind=paper), and [form B's worksheet](?worksheet=trees-form-b&kind=paper) with its [answer key](?key=trees-form-b&kind=paper) — for rooms without screens. The paper layer re-verbs the screen instructions ("Tap every tip that has…" prints as "Circle every tip that has…", "Select every true statement" as "Tick every true statement"), so the sheet reads like a paper task. A test-mode form ends in "Hand this sheet to your instructor." — no QR, no link back into the test itself — while a practice sheet keeps its scan-the-code block that opens the live set for a self-check. Keep the printed key for marking either way.

### Building a reading set in the editor

In the [editor](?editor), choose the **Tree reading set** mode. Give the set an id, title and summary and pick **practice** or **test** mode.

- Each stored tree takes pasted Newick — polytomies enter through Newick only; the shared draw canvas stays binary. **Edit on the canvas** loads a stored tree onto it, **Use canvas tree** stores the canvas back.
- Annotations are made by tapping: pick the annotate tool — letter, age, mark or point — tap a clade on the preview (or a node on the canvas) and apply. Letters name nodes for items to reference, ages drive a numeric time axis, marks record trait gains and losses on branches, and points mark positions on nodes or branches; the times axis and trait display names live in the same panel.
- Items are added by question type, and their tips, nodes and points are chosen by tapping — never by editing JSON. Trait-name fields (the trait a question asks about, including "has one trait, lacks another") are dropdowns offering the tree's own trait names from its marks and display names, so an item can never name a trait the tree does not know. The engine re-checks the whole set after every change: a refusal names the item and the field, and **Save file**, **Share link** and **Preview** stay disabled until the set loads. Each item shows its engine-computed answer as you build.
- **Share link** copies a `?read=` URL that carries the set in its `#r=` fragment; **Save file** writes a `<id>.neophylo-reading.json` file; **Preview** opens exactly what the student sees; **Import a file or #r= link** takes either form back for later edits.

### Measuring learning

Forms A and B are the before/after pair. Instructors who need a validated measure should reach for the published instruments: Baum et al. 2005's tree-thinking quizzes, Naegle's Tree-Thinking Concept Inventory (Gibson & Hoefnagels), and Kummer et al. 2019's Evolutionary Tree Concept Inventory (ETCI); Furrow & Hsu 2019 reviews evolution concept inventories more broadly. The coverage sets under `exercises/reading/coverage/` re-express each listed format in NeoPhylo's own wording, and a manifest there names the instrument and format each mirrors. They are not in the library but open directly: [Coverage — drawing styles and tree equivalence](?read=cov-styles), [Coverage — relatedness and what trees mean](?read=cov-relatedness), [Coverage — lettered nodes, points, clades and subtrees](?read=cov-structural), [Coverage — statements, node order and time](?read=cov-statements) and [Coverage — trait marks, gains, losses and groups](?read=cov-traits).

Read NeoPhylo's scores with every one of these caveats:

- NeoPhylo's items are new and unvalidated — form scores cannot be compared with published instrument results.
- A subset or reordering of any validated instrument loses its validity evidence.
- Multiple-choice guessing inflates a single score — compare before and after, not against a cut-off.
- Students do better on familiar than unfamiliar taxa, and trait loss is harder than gain — the forms deliberately mix both.
- Some instruments are available only from their authors (the ETCI) or carry no reuse licence (Baum's supplement reuses publishers' figures) — cite them, and ask the authors before typing their items into NeoPhylo.

**Known gaps.** The coverage manifest defers five formats, each until the named milestone:

- Character-matrix fit and most-parsimonious placement — v2.0; needs the matrix view and parsimony scoring.
- Branch lengths drawn to a scale bar and V-shaped unrooted trees — v2.0; reading sets carry topology only.
- Colour-mapped ancestral-state reconstructions and counting migrations on a map — v2.7; needs the planned geographic and ancestral-state renderer.
- Support values on branches — v2.x; reading trees have no support-value field yet.
- Error bars on node ages and external event lines on the axis — v2.6; needs age ranges and event markers on the time axis.

## A 50-minute tree-reading class plan

Form A cold, one lesson, then Form B. Only one lesson fits between the forms inside the slot; [Clades and shared traits](?read=trees-clades-traits) is the pick because it rehearses the two skill families the forms lean on most — clade membership and trait marks, including losses — on top of the relatedness the rest of each form probes.

1. [Tree reading — form A](?read=trees-form-a)
2. [Clades and shared traits](?read=trees-clades-traits)
3. [Tree reading — form B](?read=trees-form-b)

For a longer slot, the other three lessons slot between the forms in teaching order — Reading a tree, Rotation changes nothing, Who is closest? — or run as follow-up sessions.
