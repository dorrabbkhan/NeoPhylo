// Shared keyboard and accessibility-tree utilities for sr-walks.spec.ts
// (v1.5 Task 13 follow-up). The helpers deliberately use only Playwright's
// keyboard/input APIs: they never inspect NVDA speech and never install or
// invoke a screen reader.

import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

/** The subset of Page and FrameLocator used by the walk assertions. */
export type WalkScope = Pick<Page, "getByRole" | "locator">;

/** True when this exact element owns DOM focus. */
export async function isFocused(target: Locator): Promise<boolean> {
  return target
    .evaluate((el) => el.ownerDocument.activeElement === el)
    .catch(() => false);
}

/** Tab until `target` is focused. This is for steps written as "Tab to";
 * single-Tab expectations press Tab directly in the spec so a divergence in
 * the very next stop is visible rather than hidden here. */
export async function tabTo(
  page: Page,
  target: Locator,
  maxTabs = 50,
): Promise<void> {
  for (let i = 0; i < maxTabs; i += 1) {
    await page.keyboard.press("Tab");
    if (await isFocused(target)) {
      await expect(target).toBeFocused();
      return;
    }
  }
  const active = await page.evaluate(() => {
    const el = document.activeElement;
    return el === null
      ? "nothing"
      : `${el.tagName} ${el.getAttribute("role") ?? ""} ${(el.textContent ?? "").trim()}`;
  });
  throw new Error(
    `Tab did not reach the expected element within ${maxTabs} presses; focus is on ${active}`,
  );
}

/** Move the browser's sequential-focus anchor back to the document start.
 * NVDA's browse-mode cursor has no browser equivalent, and synthesized Tab
 * cannot pass through browser chrome to wrap at the document end in every
 * engine. This temporary body focus is the reproducible reset point; the
 * attribute is removed immediately. */
export async function resetFocusToDocumentTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.body.tabIndex = -1;
    document.body.focus();
    document.body.removeAttribute("tabindex");
  });
}

/** Assert focus, then optionally its accessible name, in one small helper. */
export async function expectFocused(
  target: Locator,
  name?: string | RegExp,
): Promise<void> {
  await expect(target).toBeFocused();
  if (name !== undefined) {
    await expect(target).toHaveAccessibleName(name);
  }
}

/** Assert that DOM focus is inside a dialog/menu/sheet container. */
export async function expectFocusInside(container: Locator): Promise<void> {
  await expect
    .poll(async () =>
      container.evaluate((el) =>
        el.ownerDocument.activeElement === null
          ? false
          : el.contains(el.ownerDocument.activeElement),
      ),
    )
    .toBe(true);
}

/** Assert that DOM focus has fallen back to the document body. Divergence
 * steps use this to pin the actual focus loss instead of letting later Tab
 * assertions depend on it silently. */
export async function expectDocumentBodyFocus(scope: WalkScope): Promise<void> {
  await expect
    .poll(async () =>
      scope
        .locator("body")
        .evaluate((body) => body.ownerDocument.activeElement === body),
    )
    .toBe(true);
}

export type SnapshotNeedle = string | RegExp;

/**
 * Assert that accessibility-tree lines occur in order in a region. Unlike a
 * contiguous YAML snapshot this permits unrelated intervening copy, which is
 * what the walk script's "then … then …" reading-order steps mean.
 */
export async function expectAriaOrder(
  scope: Locator,
  needles: readonly SnapshotNeedle[],
  label: string,
): Promise<void> {
  const snapshot = await scope.ariaSnapshot();
  let pos = -1;
  for (const needle of needles) {
    let at: number;
    if (typeof needle === "string") {
      at = snapshot.indexOf(needle, pos + 1);
    } else {
      const rel = snapshot.slice(pos + 1).search(needle);
      at = rel < 0 ? -1 : pos + 1 + rel;
    }
    expect(
      at,
      `${label}: accessibility tree is missing ${String(needle)} or has it out of order\n${snapshot}`,
    ).toBeGreaterThanOrEqual(0);
    pos = at;
  }
}

/** Assert a custom role=radio button's pressed-in-group state. */
export async function expectAriaRadioState(
  group: Locator,
  states: readonly (readonly [string, boolean])[],
): Promise<void> {
  for (const [name, checked] of states) {
    await expect(group.getByRole("radio", { name })).toHaveAttribute(
      "aria-checked",
      checked ? "true" : "false",
    );
  }
}

/** Assert a native radio input's state by accessible name. */
export async function expectNativeRadioState(
  scope: WalkScope,
  states: readonly (readonly [string | RegExp, boolean])[],
): Promise<void> {
  for (const [name, checked] of states) {
    const radio = scope.getByRole("radio", { name });
    if (checked) await expect(radio).toBeChecked();
    else await expect(radio).not.toBeChecked();
  }
}

/** Type an id and start an assignment, using only keyboard input once the
 * caller has focused the id field. */
export async function typeAndStart(
  page: Page,
  start: Locator,
  studentId: string,
): Promise<void> {
  await page.keyboard.type(studentId);
  await page.keyboard.press("Tab");
  await expectFocused(start, "Start");
  await page.keyboard.press("Enter");
}

/** The common end state of a completed assignment. */
export async function expectCompletionCode(scope: WalkScope): Promise<void> {
  const complete = scope.getByRole("region", { name: "Assignment complete" });
  await expect(complete).toBeVisible();
  await expect(complete.locator("code").first()).toHaveText(
    /^NP1(?:-[0-9A-Z]{5}){6,}(?:-[0-9A-Z]{1,4})?$/,
  );
}

/** Focus the matrix through whatever non-matrix teaching figures precede it
 * (the script's wording is "Tab into", not a one-key expectation). */
export async function tabIntoMatrix(
  page: Page,
  scope: WalkScope,
): Promise<Locator> {
  const firstCell = scope
    .getByRole("gridcell", { name: /^[A-Z], [A-Z]: / })
    .first();
  await tabTo(page, firstCell, 60);
  return firstCell;
}
