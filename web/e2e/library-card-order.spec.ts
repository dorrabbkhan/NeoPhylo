// Owner SR-session finding 2026-12-02 (v1.5 Task 13): a card's tags are
// visual metadata above its title, but the title must come first in the
// DOM so heading navigation does not skip the tags' reading position.
// These probes pin both orders on the library and labs index: h3 before
// `.lib-tags` in DOM order, `.lib-tags` still above the h3 visually.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const EXERCISES = fileURLToPath(
  new URL("../../exercises/", import.meta.url),
);
const LIBRARY_INDEX = fileURLToPath(
  new URL("../public/library/index.json", import.meta.url),
);

const LESSON_COUNT = readdirSync(EXERCISES)
  .filter(
    (f) =>
      f.endsWith(".json") &&
      !f.endsWith("schema.json") &&
      f !== "content-hashes.json",
  )
  .length;
const LAB_COUNT = readdirSync(new URL("../../exercises/labs/", import.meta.url))
  .filter((f) => f.endsWith(".json"))
  .length;
const READING_COUNT = readdirSync(
  new URL("../../exercises/reading/", import.meta.url),
)
  .filter((f) => f.endsWith(".json") && f !== "trees-demo.json")
  .length;
const DATASET_COUNT = (
  JSON.parse(readFileSync(LIBRARY_INDEX, "utf8")) as unknown[]
).length;
const LIBRARY_COUNT =
  LESSON_COUNT + LAB_COUNT + READING_COUNT + DATASET_COUNT;

async function expectCardOrder(
  page: Page,
  route: string,
  expectedCount: number,
): Promise<void> {
  await page.goto(route);
  const cards = page.locator(".lib-card");
  await expect(cards).toHaveCount(expectedCount, { timeout: 30_000 });

  for (let i = 0; i < expectedCount; i++) {
    const probe = await cards.nth(i).evaluate((card) => {
      const title = card.querySelector("h3");
      const tags = card.querySelector(".lib-tags");
      if (title === null || tags === null) {
        return {
          complete: false,
          h3BeforeTags: false,
          tagsY: 0,
          titleY: 0,
          titleText: title?.textContent ?? "missing title",
        };
      }
      return {
        complete: true,
        h3BeforeTags:
          (title.compareDocumentPosition(tags) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
          0,
        tagsY: tags.getBoundingClientRect().y,
        titleY: title.getBoundingClientRect().y,
        titleText: title.textContent ?? `card ${i + 1}`,
      };
    });
    expect(probe.complete, `${route} card ${i + 1} has a title and tags`).toBe(
      true,
    );
    expect(
      probe.h3BeforeTags,
      `${route} card "${probe.titleText}": h3 precedes the tags in DOM order`,
    ).toBe(true);
    expect(
      probe.tagsY,
      `${route} card "${probe.titleText}": tags are drawn above the h3`,
    ).toBeLessThan(probe.titleY);
  }
}

test("library cards put the h3 before tags in the DOM and keep tags visually first", async ({
  page,
}) => {
  await expectCardOrder(page, "/?library", LIBRARY_COUNT);
});

test("labs index cards put the h3 before tags in the DOM and keep tags visually first", async ({
  page,
}) => {
  await expectCardOrder(page, "/?labs", LAB_COUNT);
});
