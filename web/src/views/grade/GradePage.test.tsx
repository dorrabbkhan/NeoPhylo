// Grade page component tests (v1.5 Task 9, spec §8): assignment input,
// CSV confirmation, accessible results, malformed-input error states and
// the page's no-storage privacy rule.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { encodeAssignmentLink } from "../../assess/url";
import { ASSIGNMENT_FILE, makeCode } from "../../grade/testUtils";
import { GradePage } from "./GradePage";

afterEach(cleanup);

function file(name: string, text: string): File {
  return new File([text], name, { type: name.endsWith(".json") ? "application/json" : "text/csv" });
}

describe("GradePage", () => {
  it("quotes the privacy note and reports a malformed assignment without throwing", async () => {
    render(<GradePage />);
    expect(screen.getByText(
      "Student data stays in the instructor's browser; nothing is uploaded or stored after the tab closes.",
    )).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Assignment link"), { target: { value: "#a=zzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Load assignment" }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not be decompressed");
  });

  it("loads a link, grades a dropped CSV, shows a real table and writes no storage", async () => {
    localStorage.clear();
    sessionStorage.clear();
    const createUrl = vi.fn(() => "blob:results");
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createUrl, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeUrl, configurable: true });
    render(<GradePage />);
    fireEvent.change(screen.getByLabelText("Assignment link"), {
      target: { value: encodeAssignmentLink(ASSIGNMENT_FILE) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Load assignment" }));
    await screen.findByText(/Assignment loaded/);
    const code = makeCode("student01@example.edu", 50_000);
    const csv = `Email address,Answer\nstudent01@example.edu,${code}\n`;
    fireEvent.change(screen.getByLabelText("Choose assignment and CSV files"), {
      target: { files: [file("responses.csv", csv)] },
    });
    await screen.findByText("Loaded responses.csv. Confirm the columns before grading.");
    fireEvent.click(screen.getByRole("button", { name: "Grade responses" }));
    const table = await screen.findByRole("table", { name: "Grading results" }, { timeout: 5_000 });
    expect(table.textContent).toContain("student01@example.edu");
    expect(screen.getByRole("columnheader", { name: "Student ID" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download results CSV" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download results CSV" }));
    expect(createUrl).toHaveBeenCalled();
    await waitFor(() => expect(localStorage.length).toBe(0));
    expect(sessionStorage.length).toBe(0);
  }, 10_000);

  it("accepts an assignment file dropped together with the response CSV", async () => {
    render(<GradePage />);
    const code = makeCode("student01@example.edu", 51_000);
    fireEvent.change(screen.getByLabelText("Choose assignment and CSV files"), {
      target: {
        files: [
          file("class.neophylo-assignment.json", JSON.stringify(ASSIGNMENT_FILE)),
          file("responses.csv", `Email address,Answer\nstudent01@example.edu,${code}\n`),
        ],
      },
    });
    await screen.findByText("Assignment: Homework: NJ by hand");
    await screen.findByText("Loaded responses.csv. Confirm the columns before grading.");
    expect(screen.getByRole("button", { name: "Grade responses" })).toBeTruthy();
  });

  it("lists the student's other codes in the results table", async () => {
    render(<GradePage />);
    fireEvent.change(screen.getByLabelText("Assignment link"), {
      target: { value: encodeAssignmentLink(ASSIGNMENT_FILE) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Load assignment" }));
    await screen.findByText(/Assignment loaded/);
    const id = "student01@example.edu";
    const older = makeCode(id, 52_000);
    const newer = makeCode(id, 52_100);
    const csv = `Email address,Answer\n${id},${older}\n${id},${newer}\n`;
    fireEvent.change(screen.getByLabelText("Choose assignment and CSV files"), {
      target: { files: [file("responses.csv", csv)] },
    });
    await screen.findByText("Loaded responses.csv. Confirm the columns before grading.");
    fireEvent.click(screen.getByRole("button", { name: "Grade responses" }));
    const table = await screen.findByRole("table", { name: "Grading results" }, { timeout: 5_000 });
    expect(table.textContent).toContain("1 other code");
    expect(table.textContent).toContain(older);
  }, 10_000);

  it("shows the tie flag in the results table", async () => {
    render(<GradePage />);
    fireEvent.change(screen.getByLabelText("Assignment link"), {
      target: { value: encodeAssignmentLink(ASSIGNMENT_FILE) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Load assignment" }));
    await screen.findByText(/Assignment loaded/);
    const id = "student01@example.edu";
    const first = makeCode(id, 53_000);
    const second = makeCode(id, 53_000);
    const csv = `Email address,Answer\n${id},${first}\n${id},${second}\n`;
    fireEvent.change(screen.getByLabelText("Choose assignment and CSV files"), {
      target: { files: [file("responses.csv", csv)] },
    });
    await screen.findByText("Loaded responses.csv. Confirm the columns before grading.");
    fireEvent.click(screen.getByRole("button", { name: "Grade responses" }));
    const table = await screen.findByRole("table", { name: "Grading results" }, { timeout: 5_000 });
    expect(table.textContent).toContain("tie");
  }, 10_000);

  it("an empty or header-only CSV shows a named error state, never a crash", async () => {
    render(<GradePage />);
    fireEvent.change(screen.getByLabelText("Assignment link"), {
      target: { value: encodeAssignmentLink(ASSIGNMENT_FILE) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Load assignment" }));
    await screen.findByText(/Assignment loaded/);
    fireEvent.change(screen.getByLabelText("Choose assignment and CSV files"), {
      target: { files: [file("empty.csv", "")] },
    });
    await screen.findByText("Loaded empty.csv. Confirm the columns before grading.");
    fireEvent.click(screen.getByRole("button", { name: "Grade responses" }));
    expect((await screen.findByRole("alert")).textContent).toContain("The CSV is empty");
  });
});
