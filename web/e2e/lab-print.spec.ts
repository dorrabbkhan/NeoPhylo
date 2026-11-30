// Lab print fit (v1.5 Task 11, spec §9.2): a lab loaded into the app
// can print a very wide tree. The screen drawing is allowed to be wider
// than A4; in print the tree must refit instead of relying on the CSS
// max-width scale-down, which scales its text below the 12 px floor.

import { test, expect } from "@playwright/test";

import { stepToEnd, waitForApp } from "./helpers";

/** The A4 printable width in CSS px at the shared 15 mm @page margins
 * (210 − 2·15 = 180 mm at 96 dpi), matching TreeView's PRINT_PANEL_PX. */
const PRINTABLE_W = Math.round(((210 - 2 * 15) * 96) / 25.4); // 680

test("the widest lab tree keeps every tree text element at least 12 px in print", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "print emulation is Chromium-only");
  test.setTimeout(180_000);

  // mega-bootstrap-100 is the shipped lab with the widest tree figure by
  // leaf count (27 leaves; mega-interpreting-support uses the same 27-taxon
  // alignment). The very wide viewport is what exposes the print bug: the
  // screen figure is wider than the A4 printable box, so the print CSS would
  // scale it down unless TreeView refits the figure for print.
  await page.setViewportSize({ width: 2560, height: 1080 });
  await page.goto("/?lab=mega-bootstrap-100");
  await expect(
    page.getByRole("heading", {
      name: "MEGA: 100 bootstrap replicates on 16S rRNA",
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Load this lab" }).click();
  await waitForApp(page);
  await stepToEnd(page);

  // The support labels are the tree's smallest text (12 px before any
  // print scaling), so the seeded bootstrap run is part of the figure
  // being checked.
  const controls = page.locator(".col-controls");
  await controls.getByRole("button", { name: /Run bootstrap/ }).click();
  await expect(controls.getByText(/Run complete: /)).toBeVisible({
    timeout: 120_000,
  });

  const svg = page.locator('svg[aria-label="Inferred tree"]');
  await expect(svg).toBeVisible();
  await page.emulateMedia({ media: "print" });
  // printFit reconciles the emulated print query on a light interval;
  // give that interval and the React render time to land before measuring.
  await page.waitForTimeout(600);

  const report = await svg.evaluate((el, printableW) => {
    const width = parseFloat(el.getAttribute("width") ?? "0");
    const rect = el.getBoundingClientRect();
    const viewW = (el as SVGSVGElement).viewBox.baseVal.width;
    const screenScale = viewW > 0 ? rect.width / viewW : 1;
    // Chromium's print-media emulation keeps the wide screen viewport, so
    // the svg is not scaled in the emulated layout. A real print layout is
    // printableW wide; when an unrefit svg is wider than that, the print
    // stylesheet's max-width rule scales it by printableW / width. Measure
    // the size text would render at in that print layout.
    const printScale = Math.min(1, printableW / width) * screenScale;
    return {
      width,
      screenScale,
      printScale,
      texts: [...el.querySelectorAll("text")].map((t) => ({
        text: t.textContent ?? "",
        fontSize: parseFloat(getComputedStyle(t).fontSize),
        rendered:
          parseFloat(getComputedStyle(t).fontSize) * printScale,
      })),
    };
  }, PRINTABLE_W);

  expect(report.texts.length, "the lab tree draws text").toBeGreaterThan(0);
  const rendered = report.texts.map((t) => t.rendered);
  const min = Math.min(...rendered);
  const smallest = report.texts[rendered.indexOf(min)];
  // SVG geometry lands on fractional device pixels (a 12 px font measures
  // about 11.9998 at scale 1), so compare at centi-pixel precision rather
  // than demanding exact floating-point equality.
  const minRounded = Math.round(min * 100) / 100;
  expect(
    minRounded,
    `smallest printed tree text is "${smallest.text}" at ${min.toFixed(4)} px ` +
      `(svg width ${report.width.toFixed(2)} px, print scale ${report.printScale.toFixed(4)})`,
  ).toBeGreaterThanOrEqual(12);
  expect(
    report.width,
    "the print-fit tree refits inside the A4 printable width",
  ).toBeLessThanOrEqual(PRINTABLE_W + 1);
});
