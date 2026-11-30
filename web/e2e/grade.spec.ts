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

async function driveToResults(
  page: import("@playwright/test").Page,
  csvText = responseCsv(),
): Promise<void> {
  await page.goto("/?grade");
  await page.getByLabel("Assignment link").fill(assignmentLink());
  await page.getByRole("button", { name: "Load assignment" }).click();
  await expect(page.getByText(/Assignment loaded/)).toBeVisible();
  await dropResponseCsv(page, csvText);
  await page.getByRole("button", { name: "Grade responses" }).click();
  await expect(page.getByRole("table", { name: "Grading results" })).toBeVisible({
    timeout: 10_000,
  });
}

interface AuditedRequest {
  source: "page" | "context";
  method: string;
  url: string;
  postData: string | null;
}

/** Static module/chunk/wasm GETs the lazy grader is allowed to load after
 * the drop. Everything else is a violation; data exfiltration never looks
 * like one of these immutable application files. */
const POST_DROP_STATIC_GETS = [
  /^\/assets\/[A-Za-z0-9._-]+\.(?:js|css|wasm)$/,
  /^\/src\/grade\/(?:worker|answers|csv|columns|adapters)\.ts$/,
  /^\/src\/engine\/index\.ts$/,
  /^\/src\/engine\/pkg\/neophylo_wasm\.js$/,
  /^\/src\/engine\/pkg\/neophylo_wasm_bg\.wasm$/,
  /^\/node_modules\/\.vite\/deps\/[A-Za-z0-9._-]+\.js$/,
  /^\/node_modules\/vite\/dist\/client\/env\.mjs$/,
];

function auditRequests(page: import("@playwright/test").Page): {
  requests: AuditedRequest[];
  start: () => void;
} {
  const requests: AuditedRequest[] = [];
  let recording = false;
  const record = (source: "page" | "context") => (request: import("@playwright/test").Request) => {
    if (!recording) return;
    requests.push({
      source,
      method: request.method(),
      url: request.url(),
      postData: request.postData(),
    });
  };
  page.on("request", record("page"));
  page.context().on("request", record("context"));
  return {
    requests,
    start: () => {
      recording = true;
    },
  };
}

function expectPostDropRequestsClean(
  requests: AuditedRequest[],
  pageUrl: string,
  secrets: string[],
): void {
  const origin = new URL(pageUrl).origin;
  const violations: string[] = [];
  for (const r of requests) {
    const label = `${r.source} ${r.method} ${r.url}`;
    if (r.method !== "GET") violations.push(`non-GET request: ${label}`);
    let url: URL;
    try {
      url = new URL(r.url);
    } catch {
      violations.push(`unparseable request URL: ${label}`);
      continue;
    }
    if (url.origin !== origin) violations.push(`request leaves the origin: ${label}`);
    if (!POST_DROP_STATIC_GETS.some((pattern) => pattern.test(url.pathname))) {
      violations.push(`request outside the static-asset allowlist: ${label}`);
    }
    const body = r.postData ?? "";
    if (r.method === "GET" && body !== "") violations.push(`GET request has a body: ${label}`);
    const haystack = `${r.url}\n${body}`;
    let decoded = haystack;
    try {
      decoded = decodeURIComponent(haystack);
    } catch {
      // A malformed escape is still checked in its raw form.
    }
    for (const secret of secrets) {
      if (haystack.includes(secret) || decoded.includes(secret)) {
        violations.push(`request carries student/CSV text: ${label}`);
      }
    }
  }
  expect(violations).toEqual([]);
}

test("grade page grades offline, exports both CSVs and stores nothing", async ({ page }) => {
  const audit = auditRequests(page);
  await page.goto("/?grade");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  await page.getByLabel("Assignment link").fill(assignmentLink());
  await page.getByRole("button", { name: "Load assignment" }).click();
  await expect(page.getByText(/Assignment loaded: Homework: NJ by hand/)).toBeVisible();

  await dropResponseCsv(page);
  audit.start();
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

  const resultsDownloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download results CSV" }).click();
  const resultsDownload = await resultsDownloadEvent;
  expect(resultsDownload.suggestedFilename()).toBe("neophylo-results.csv");
  const resultsText = readFileSync(await resultsDownload.path(), "utf8");
  const resultsLines = resultsText.split("\r\n");
  expect(resultsLines[0]).toBe(
    "student_id,code,other_codes,score,max,percent,flags," +
    "task_1_first,task_1_final,task_2_first,task_2_final",
  );
  expect(resultsLines).toContain(
    `"student01@example.edu","${STUDENT01_CODE}","",3,3,100,"",` +
    "correct,correct,correct,correct",
  );

  const gradebook = readFileSync(
    resolve("e2e", "..", "src", "grade", "__fixtures__", "moodle-gradebook.csv"),
  );
  await page.getByLabel("Choose gradebook CSV").setInputFiles({
    name: "moodle-gradebook.csv",
    mimeType: "text/csv",
    buffer: gradebook,
  });
  await page.getByLabel("Gradebook assignment column").selectOption("6");
  const filledDownloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download filled gradebook" }).click();
  const filledDownload = await filledDownloadEvent;
  expect(filledDownload.suggestedFilename()).toBe("filled-moodle-gradebook.csv");
  const filledBytes = readFileSync(await filledDownload.path());
  const gradebookText = gradebook.toString("utf8");
  const expectedGradebookText = gradebookText
    .replace('student01@example.edu,,"keep', 'student01@example.edu,3,"keep')
    .replace("student02@example.edu,7.5,,", "student02@example.edu,0,,");
  expect(expectedGradebookText).not.toBe(gradebookText);
  const expectedGradebookBytes = Buffer.from(expectedGradebookText, "utf8");
  expect(filledBytes.toString("utf8").split("\r\n")).toEqual(
    expectedGradebookText.split("\r\n"),
  );
  expect(filledBytes.equals(expectedGradebookBytes)).toBe(true);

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
  expect(audit.requests.length).toBeGreaterThan(0);
  expectPostDropRequestsClean(audit.requests, page.url(), [
    "student01@example.edu",
    "student02@example.edu",
    STUDENT01_CODE,
    "Timestamp,Email Address,Paste your NeoPhylo completion code",
    responseCsv(),
  ]);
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

test("coarse-pointer other-codes summary is at least 40 by 40 px", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: "http://localhost:4173",
    viewport: { width: 360, height: 740 },
    hasTouch: true,
  });
  const page = await context.newPage();
  const repeatedCodeCsv = [
    "Timestamp,Email Address,Paste your NeoPhylo completion code",
    `11/20/2026 10:00:00,student01@example.edu,${STUDENT01_CODE}`,
    `11/20/2026 10:05:00,student01@example.edu,${STUDENT01_CODE}`,
    "",
  ].join("\n");
  await driveToResults(page, repeatedCodeCsv);
  const summary = page.locator(".grade-other-codes summary");
  await expect(summary).toBeVisible();
  const box = await summary.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(39.95);
  expect(box!.height).toBeGreaterThanOrEqual(39.95);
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
