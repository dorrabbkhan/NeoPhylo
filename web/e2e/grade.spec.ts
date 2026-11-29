// Offline Grade page end-to-end coverage (v1.5 Task 9, spec §8):
// paste an assignment link, drop a messy LMS CSV, confirm columns, grade,
// download both exports, scan accessibility, and prove that no student
// data left the browser or entered storage/the URL.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { test, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

import lzString from "lz-string";

import { bindWasmExports, engine } from "../src/engine/index";
import { initSync } from "../src/engine/pkg/neophylo_wasm.js";
import type { TaskAnswer } from "../src/engine/generated/TaskAnswer";

const { compressToEncodedURIComponent } = lzString;

// The perf fixture's 300 codes are produced by the real engine in the
// Node test process; the timed run itself happens in the page's worker.
bindWasmExports(initSync({
  module: readFileSync(fileURLToPath(
    new URL("../src/engine/pkg/neophylo_wasm_bg.wasm", import.meta.url),
  )),
}));


interface TestAssignment {
  schema_version: 1;
  kind: "assignment";
  id: string;
  title: string;
  content: { exercise: unknown };
  id_prompt: { label: string; rule: string };
  mode: string;
  variation: boolean;
  tasks: { task: unknown; points: number }[];
}

function baseAssignment(): TestAssignment {
  const exercise = JSON.parse(readFileSync(resolve("..", "exercises", "nj-basics.json"), "utf8")) as unknown;
  return {
    schema_version: 1,
    kind: "assignment",
    id: "grade-fixture-assignment",
    title: "Homework: NJ by hand",
    content: { exercise },
    id_prompt: { label: "Email address", rule: "trim_lower" },
    mode: "practice",
    variation: true,
    tasks: [
      { task: { kind: "predict_pair", step: 1 }, points: 1 },
      { task: { kind: "numeric", step: 1, quantity: "q_value", role: "chosen" }, points: 2 },
    ],
  };
}

function assignmentLinkFor(assignment: TestAssignment): string {
  return `#a=${compressToEncodedURIComponent(JSON.stringify({ v: 1, assignment }))}`;
}

function assignmentLink(): string {
  return assignmentLinkFor(baseAssignment());
}

// Produced by the real engine through the grade unit-test helper for
// student01@example.edu at finished_min 10000; grade.test.ts verifies
// the same helper's codes decode before the fixtures use them.
const STUDENT01_CODE =
  "NP1-20954-N1AWV-MENJ6-AVKM6-0RM0S-BRC5P-Q0V35-5SJP8-X80G6-2M1NZ-ZZY8C-0G09R-G05ZF-C";

function responseCsv(): string {
  return [
    "Timestamp,Email Address,Paste your NeoPhylo completion code",
    `11/20/2026 10:00:00,student01@example.edu,${STUDENT01_CODE}`,
    "11/20/2026 10:05:00,student02@example.edu,",
    "",
  ].join("\n");
}

async function dropResponseCsv(
  page: import("@playwright/test").Page,
  csvText = responseCsv(),
): Promise<void> {
  const dataTransfer = await page.evaluateHandle((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], "responses.csv", { type: "text/csv" }));
    return dt;
  }, csvText);
  await page.locator(".grade-drop").dispatchEvent("drop", { dataTransfer });
  await dataTransfer.dispose();
}

function branchAssignment(): { file: TestAssignment; json: string } {
  const base = baseAssignment();
  const exercise = structuredClone(base.content.exercise) as {
    bootstrap?: { replicates: number; seed: number };
    data: { sim?: { length: number } };
  };
  exercise.bootstrap = { replicates: 100, seed: 39 };
  if (exercise.data.sim !== undefined) exercise.data.sim.length = 300;
  const file: TestAssignment = {
    ...base,
    id: "grade-branch-perf",
    content: { exercise },
    tasks: [{ task: { kind: "predict_branch" }, points: 1 }],
  };
  return { file, json: JSON.stringify(file) };
}

function branchPerfCsv(json: string): string {
  const wrong: TaskAnswer[] = [{ kind: "branch", value: ["A", "B"] }];
  const rows = Array.from({ length: 300 }, (_, i) => {
    const id = `student${String(i + 1).padStart(3, "0")}@example.edu`;
    const variant = engine.makeVariant(json, id);
    if (!variant.ok) throw new Error("perf variant failed");
    const code = engine.encodeCode(
      json,
      variant.value,
      id,
      wrong.map((first) => ({ first, last: null, attempts: 1 })),
      46_000 + i,
    );
    if (!code.ok) throw new Error("perf code failed");
    return `${id},${code.value}`;
  });
  return `Email address,Answer\n${rows.join("\n")}\n`;
}

async function driveToResults(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/?grade");
  await page.getByLabel("Assignment link").fill(assignmentLink());
  await page.getByRole("button", { name: "Load assignment" }).click();
  await expect(page.getByText(/Assignment loaded/)).toBeVisible();
  await dropResponseCsv(page);
  await page.getByRole("button", { name: "Grade responses" }).click();
  await expect(page.getByRole("table", { name: "Grading results" })).toBeVisible({
    timeout: 10_000,
  });
}

test("grade page grades offline, exports both CSVs and stores nothing", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== "http://localhost:4173" && !["blob:", "data:"].includes(url.protocol)) {
      external.push(request.url());
    }
  });
  await page.goto("/?grade");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  await page.getByLabel("Assignment link").fill(assignmentLink());
  await page.getByRole("button", { name: "Load assignment" }).click();
  await expect(page.getByText(/Assignment loaded: Homework: NJ by hand/)).toBeVisible();

  await dropResponseCsv(page);
  await expect(page.getByText(/detected export: google-forms/)).toBeVisible();
  await expect(page.getByLabel("Student ID column")).toHaveValue("1");
  await expect(page.getByLabel("Completion-code column")).toHaveValue("2");
  await page.getByLabel("Scoring rule").selectOption({ label: "Final attempt" });
  await page.getByRole("button", { name: "Grade responses" }).click();

  const table = page.getByRole("table", { name: "Grading results" });
  await expect(table).toBeVisible({ timeout: 10_000 });
  await expect(table).toContainText("student01@example.edu");
  await expect(table).toContainText("missing");
  await expect(page.getByText(/2 students\./)).toBeVisible();

  const resultsDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download results CSV" }).click();
  expect((await resultsDownload).suggestedFilename()).toBe("neophylo-results.csv");

  const gradebook = readFileSync(
    resolve("e2e", "..", "src", "grade", "__fixtures__", "moodle-gradebook.csv"),
  );
  await page.getByLabel("Choose gradebook CSV").setInputFiles({
    name: "moodle-gradebook.csv",
    mimeType: "text/csv",
    buffer: gradebook,
  });
  await page.getByLabel("Gradebook assignment column").selectOption("6");
  const filledDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download filled gradebook" }).click();
  expect((await filledDownload).suggestedFilename()).toBe("filled-moodle-gradebook.csv");

  const scan = await new AxeBuilder({ page }).analyze();
  const serious = scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => v.id)).toEqual([]);

  const stored = await page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    cookie: document.cookie,
    indexed: await indexedDB.databases(),
    url: window.location.href,
  }));
  expect(stored.local).toEqual([]);
  expect(stored.session).toEqual([]);
  expect(stored.cookie).toBe("");
  expect(stored.indexed).toEqual([]);
  expect(stored.url).not.toContain(STUDENT01_CODE);
  expect(external).toEqual([]);
});


test("coarse-pointer Grade controls are at least 40 by 40 px", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: "http://localhost:4173",
    viewport: { width: 360, height: 740 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await driveToResults(page);
  await page.getByLabel("Choose gradebook CSV").setInputFiles({
    name: "moodle-gradebook.csv",
    mimeType: "text/csv",
    buffer: readFileSync(resolve("e2e", "..", "src", "grade", "__fixtures__", "moodle-gradebook.csv")),
  });
  await page.getByLabel("Gradebook assignment column").selectOption("6");
  const targets: [string, import("@playwright/test").Locator][] = [
    ["assignment link", page.getByLabel("Assignment link")],
    ["load assignment", page.getByRole("button", { name: "Load assignment" })],
    ["file drop zone", page.locator(".grade-drop")],
    ["file picker", page.getByLabel("Choose assignment and CSV files")],
    ["ID column select", page.getByLabel("Student ID column")],
    ["code column select", page.getByLabel("Completion-code column")],
    ["rule picker", page.getByLabel("Scoring rule")],
    ["grade button", page.getByRole("button", { name: "Grade responses" })],
    ["results export", page.getByRole("button", { name: "Download results CSV" })],
    ["gradebook picker", page.getByLabel("Choose gradebook CSV")],
    ["gradebook column select", page.getByLabel("Gradebook assignment column")],
    ["gradebook export", page.getByRole("button", { name: "Download filled gradebook" })],
  ];
  for (const [name, target] of targets) {
    const box = await target.boundingBox();
    expect(box, `${name} has a box`).not.toBeNull();
    // Gecko reports 40 px as 39.99998 (the tolerance narrow.spec.ts uses).
    expect(box!.width, `${name} width`).toBeGreaterThanOrEqual(39.95);
    expect(box!.height, `${name} height`).toBeGreaterThanOrEqual(39.95);
  }
  await context.close();
});

test("@perf grades 300 predict_branch students in the worker under 60 seconds with advancing progress", async ({ page }) => {
  test.setTimeout(90_000);
  const { file, json } = branchAssignment();
  const csvText = branchPerfCsv(json);
  await page.goto("/?grade");
  await page.getByLabel("Assignment link").fill(assignmentLinkFor(file));
  await page.getByRole("button", { name: "Load assignment" }).click();
  await expect(page.getByText(/Assignment loaded/)).toBeVisible();
  await dropResponseCsv(page, csvText);
  await page.getByLabel("Scoring rule").selectOption({ label: "First attempt" });
  await page.evaluate(() => {
    const w = window as unknown as {
      __gradeProgressSeen?: Set<number>;
      __gradeProgressObserver?: MutationObserver;
    };
    w.__gradeProgressSeen = new Set();
    const scan = () => {
      for (const el of document.querySelectorAll(".grade-status")) {
        const m = el.textContent?.match(/(\d+) of 300 students graded/);
        if (m !== null && m !== undefined) w.__gradeProgressSeen?.add(Number(m[1]));
      }
    };
    w.__gradeProgressObserver = new MutationObserver(scan);
    w.__gradeProgressObserver.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    scan();
  });

  const started = Date.now();
  await page.getByRole("button", { name: "Grade responses" }).click();
  await expect(page.getByRole("table", { name: "Grading results" })).toBeVisible({
    timeout: 60_000,
  });
  const elapsed = Date.now() - started;
  expect(elapsed).toBeLessThan(60_000);
  const seen = await page.evaluate(() => {
    const w = window as unknown as { __gradeProgressSeen?: Set<number> };
    return [...(w.__gradeProgressSeen ?? new Set<number>())].sort((a, b) => a - b);
  });
  expect(seen.at(-1)).toBe(300);
  expect(seen.some((n) => n > 0 && n < 300)).toBe(true);
});
